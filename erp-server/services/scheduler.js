const cron = require('node-cron')
const tenantSchema = require('../models/tenantSchema')
const { getPackJobs, getActivePack } = require('../packs')

// ====== Scheduled job runner.
// Core kono job-er kaj jane na — pack `jobs[]` dey, ekhane shudhu chalano hoy (Decision 6).
// Protita job protita active tenant-er jonno alada kore chole.

const registered = []

// ====== Ekta job sob tenant er jonno chalay. Ek tenant fail korle baki gulo atkabe na.
const runJobForAllTenants = async (job) => {
    const startedAt = new Date()

    try {
        const tenants = await tenantSchema.find({ isActive: true }).select('_id name')
        const results = []

        for (const tenant of tenants) {
            try {
                const output = await job.handler({ tenantId: tenant._id, tenant })
                results.push({ tenant: tenant.name, ok: true, output })
            } catch (error) {
                console.log(`[cron:${job.key}] ${tenant.name} failed:`, error.message)
                results.push({ tenant: tenant.name, ok: false, error: error.message })
            }
        }

        const failed = results.filter((row) => !row.ok).length
        console.log(
            `[cron:${job.key}] ${results.length} tenant(s) in ${Date.now() - startedAt}ms` +
                (failed ? `, ${failed} failed` : '')
        )

        return results
    } catch (error) {
        console.log(`[cron:${job.key}] fatal:`, error.message)
        return []
    }
}

const startScheduler = () => {
    // ====== Test/CI te cron chalale ojotha kaj hobe
    if (process.env.DISABLE_CRON === 'true') {
        console.log('Scheduler disabled (DISABLE_CRON=true)')
        return []
    }

    const jobs = getPackJobs()
    const timezone = process.env.CRON_TIMEZONE || 'Asia/Dhaka'

    jobs.forEach((job) => {
        if (!cron.validate(job.schedule)) {
            console.log(`Invalid cron expression for job "${job.key}": ${job.schedule}`)
            return
        }

        const task = cron.schedule(job.schedule, () => runJobForAllTenants(job), { timezone })
        registered.push({ key: job.key, schedule: job.schedule, task })
    })

    console.log(
        `Scheduler ready — ${registered.length} job(s) from pack "${getActivePack().key}" (${timezone})`
    )

    return registered
}

// ====== Hate chalano (admin panel theke "run now")
const runJobNow = async ({ key, tenantId }) => {
    const job = getPackJobs().find((item) => item.key === key)
    if (!job) throw new Error(`Unknown job: ${key}`)

    if (tenantId) return job.handler({ tenantId })
    return runJobForAllTenants(job)
}

const listJobs = () =>
    getPackJobs().map((job) => ({
        key: job.key,
        schedule: job.schedule,
        labelKey: job.labelKey,
        active: registered.some((item) => item.key === job.key),
    }))

const stopScheduler = () => {
    registered.forEach((item) => item.task.stop())
    registered.length = 0
}

module.exports = { startScheduler, stopScheduler, runJobNow, listJobs }
