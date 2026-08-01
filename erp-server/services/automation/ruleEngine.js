const automationRuleSchema = require('../../models/automationRuleSchema')
const reminderSchema = require('../../models/reminderSchema')
const notificationSchema = require('../../models/notificationSchema')
const { on } = require('./eventBus')
const { sendMail } = require('../emailServices')
const { emitToTenant } = require('../../socket')

// ====== Rule engine (Bonus feature).
//
// Ei file-e KONO AI nai. LLM ekbar-i chole — rule banano-r somoy, Bangla bakko theke
// JSON banate. Tarpor protibar event ashle ei puro-i JS code chole.
// Tai 10,000-ta event ashleo ek poisa-o AI kharoch hoy na, ar niyom kokhono
// "moner khushi mato" alada kaj kore na.

// ====== Ek-i rule ek-i ghotona-y bar bar jate na chole
const recentRuns = new Map()

const cooldownKey = (ruleId, payload) =>
    `${ruleId}:${payload.invoiceId || payload.leaseId || payload.partyId || payload.unitId || 'global'}`

const isCoolingDown = (rule, payload) => {
    const key = cooldownKey(rule._id, payload)
    const last = recentRuns.get(key)
    if (!last) return false
    return Date.now() - last < (rule.cooldownMinutes || 60) * 60 * 1000
}

const markRun = (rule, payload) => recentRuns.set(cooldownKey(rule._id, payload), Date.now())

// ====== 'daysOverdue' → payload.daysOverdue. Nested-o cholbe: 'party.name'
const readField = (payload, field) =>
    String(field || '')
        .split('.')
        .reduce((value, key) => (value === null || value === undefined ? value : value[key]), payload)

const compare = (actual, op, expected) => {
    if (actual === undefined || actual === null) return false

    switch (op) {
        case '>':
            return Number(actual) > Number(expected)
        case '>=':
            return Number(actual) >= Number(expected)
        case '<':
            return Number(actual) < Number(expected)
        case '<=':
            return Number(actual) <= Number(expected)
        case '==':
            return String(actual) === String(expected)
        case '!=':
            return String(actual) !== String(expected)
        case 'contains':
            return String(actual).toLowerCase().includes(String(expected).toLowerCase())
        default:
            return false
    }
}

// ====== Sob shorto mille tobe-i rule chalbe (AND)
const matches = (rule, payload) =>
    (rule.trigger.conditions || []).every((condition) =>
        compare(readField(payload, condition.field), condition.op, condition.value)
    )

// ====== '{name} er {amount} taka bokeya' → asol maan boshiye dey
const fill = (template, payload) =>
    String(template || '').replace(/\{(\w+(?:\.\w+)*)\}/g, (match, field) => {
        const value = readField(payload, field)
        return value === undefined || value === null ? match : String(value)
    })

// ====== Action executor
const ACTIONS = {
    createReminder: async ({ rule, payload, config }) => {
        const key = `automation:${rule._id}:${payload.invoiceId || payload.leaseId || payload.partyId || Date.now()}`

        await reminderSchema.findOneAndUpdate(
            { tenantId: payload.tenantId, key },
            {
                $set: {
                    tenantId: payload.tenantId,
                    key,
                    type: 'custom',
                    titleKey: 'reminder.fromAutomation',
                    values: { text: fill(config.text || rule.name, payload) },
                    dueDate: new Date(),
                    severity: config.severity || 'medium',
                    severityRank: { high: 3, medium: 2, low: 1 }[config.severity || 'medium'],
                    amount: payload.dueAmount || payload.amount || 0,
                    partyId: payload.partyId,
                },
            },
            { upsert: true }
        )

        return { ok: true, detail: 'reminder created' }
    },

    notifyAdmin: async ({ rule, payload, config }) => {
        await notificationSchema.create({
            tenantId: payload.tenantId,
            type: 'automation',
            titleKey: 'notification.fromAutomation',
            values: { rule: rule.name, text: fill(config.text || '', payload) },
            severity: config.severity || 'medium',
            refType: rule.trigger.event,
        })

        emitToTenant(payload.tenantId, 'automation:fired', {
            rule: rule.name,
            event: rule.trigger.event,
            text: fill(config.text || rule.name, payload),
        })

        return { ok: true, detail: 'admin notified' }
    },

    sendEmail: async ({ rule, payload, config }) => {
        const to = config.to === 'party' ? payload.partyEmail : config.to
        if (!to) return { ok: false, detail: 'no email address on the payload' }

        const sent = await sendMail({
            to,
            subject: fill(config.subject || rule.name, payload),
            html: `<p>${fill(config.text || '', payload)}</p>`,
        })

        return { ok: sent, detail: sent ? 'email sent' : 'email skipped (SMTP not configured)' }
    },

    // ====== WhatsApp gateway pore. Ekhon message-ta toiri kore rakhi, user pathabe.
    sendWhatsApp: async ({ rule, payload, config }) => {
        const phone = payload.partyPhone
        if (!phone) return { ok: false, detail: 'no phone number on the payload' }

        const text = fill(config.text || rule.name, payload)
        const digits = String(phone).replace(/\D/g, '')
        const international = digits.startsWith('88') ? digits : `88${digits}`

        emitToTenant(payload.tenantId, 'automation:whatsapp', {
            rule: rule.name,
            phone,
            text,
            url: `https://wa.me/${international}?text=${encodeURIComponent(text)}`,
        })

        return { ok: true, detail: 'WhatsApp message prepared' }
    },
}

// ====== Ekta rule chalao
const runRule = async ({ rule, payload }) => {
    const results = []

    for (const action of rule.actions || []) {
        const executor = ACTIONS[action.type]
        if (!executor) {
            results.push({ type: action.type, ok: false, detail: 'unknown action' })
            continue
        }

        try {
            const result = await executor({ rule, payload, config: action.config || {} })
            results.push({ type: action.type, ...result })
        } catch (error) {
            console.log(`[automation:${rule.name}] ${action.type} failed:`, error.message)
            results.push({ type: action.type, ok: false, detail: error.message })
        }
    }

    await automationRuleSchema.updateOne(
        { _id: rule._id },
        {
            $inc: { runCount: 1 },
            $set: {
                lastRunAt: new Date(),
                lastError: results.find((r) => !r.ok)?.detail || null,
            },
        }
    )

    return results
}

// ====== Event ashle jei rule gulo ei event-e bandha, tader chalai
const handleEvent = async (payload) => {
    if (!payload?.tenantId || !payload?.event) return

    try {
        const rules = await automationRuleSchema.find({
            tenantId: payload.tenantId,
            'trigger.event': payload.event,
            isActive: true,
        })

        for (const rule of rules) {
            if (!matches(rule, payload)) continue
            if (isCoolingDown(rule, payload)) continue

            markRun(rule, payload)
            await runRule({ rule, payload })
        }
    } catch (error) {
        console.log('[automation] handleEvent failed:', error.message)
    }
}

let started = false

// ====== eventBus-er '*' e ekbar-i bandhi
const startRuleEngine = () => {
    if (started) return
    on('*', handleEvent)
    started = true
    console.log('Automation rule engine listening')
}

const resetCooldowns = () => recentRuns.clear()

module.exports = { startRuleEngine, handleEvent, runRule, matches, compare, readField, fill, resetCooldowns, ACTIONS }
