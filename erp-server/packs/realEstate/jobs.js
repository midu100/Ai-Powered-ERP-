const {
    runMonthlyBilling,
    flagOverdue,
    expireFinishedLeases,
    flagExpiringLeases,
} = require('./services/rentInvoiceService')
const {
    flagDueInstallments,
    markCompletedBookings,
} = require('./controllers/installmentController')
const { scanAll: scanReminders } = require('../../services/reminderService')
const { generateInsights } = require('../../services/analytics/recommendationEngine')

// ====== Real Estate pack er scheduled job.
// Core scheduler ei list-ta chalay — core kono pack-er kaj jane na (Decision 6).
// Protita job idempotent: ek din miss holeo porer din nije-i dhore fele.

module.exports = [
    {
        key: 'monthlyRentBilling',
        // ====== Protidin sokal 6:00 — je lease-er billingDay chole gache tar bill hobe
        schedule: '0 6 * * *',
        labelKey: 'job.monthlyRentBilling',
        handler: async ({ tenantId }) => {
            const result = await runMonthlyBilling({ tenantId })
            return {
                month: result.month,
                created: result.created.length,
                skipped: result.skipped.length,
                failed: result.failed.length,
            }
        },
    },
    {
        key: 'expireLeases',
        // ====== Protidin sokal 6:10 — meyad shesh hoye gele status 'expired'
        schedule: '10 6 * * *',
        labelKey: 'job.expireLeases',
        handler: async ({ tenantId }) => expireFinishedLeases({ tenantId }),
    },
    {
        key: 'flagExpiringLeases',
        // ====== Protidin sokal 6:20 — 30 diner moddhe shesh hobe emon chukti alert
        schedule: '20 6 * * *',
        labelKey: 'job.flagExpiringLeases',
        handler: async ({ tenantId }) => {
            const result = await flagExpiringLeases({ tenantId, withinDays: 30 })
            return { count: result.count }
        },
    },
    {
        key: 'flagOverdueRent',
        // ====== Protidin sokal 9:00 — bokeya bill e event fire, collections agent (Phase 9) dhorbe
        schedule: '0 9 * * *',
        labelKey: 'job.flagOverdueRent',
        handler: async ({ tenantId }) => {
            const result = await flagOverdue({ tenantId })
            return { count: result.count }
        },
    },
    {
        key: 'flagDueInstallments',
        // ====== Protidin sokal 9:10 — bokeya kisti
        schedule: '10 9 * * *',
        labelKey: 'job.flagDueInstallments',
        handler: async ({ tenantId }) => flagDueInstallments({ tenantId }),
    },
    {
        key: 'markCompletedBookings',
        // ====== Protidin rat 11:00 — sob kisti shesh hole booking 'completed'
        schedule: '0 23 * * *',
        labelKey: 'job.markCompletedBookings',
        handler: async ({ tenantId }) => markCompletedBookings({ tenantId }),
    },
    {
        key: 'scanReminders',
        // ====== Protidin sokal 7:00 — ভাড়া, কিস্তি, চুক্তি, ভ্যাট deadline (Feature #16)
        schedule: '0 7 * * *',
        labelKey: 'job.scanReminders',
        handler: async ({ tenantId }) => {
            const result = await scanReminders({ tenantId })
            return { count: result.count }
        },
    },
    {
        key: 'generateInsights',
        // ====== Protidin sokal 5:00 — advisor feed. Sokale uthei owner dekhbe.
        // Free-tier survival rule #3: nightly batch, protita page load e na.
        schedule: '0 5 * * *',
        labelKey: 'job.generateInsights',
        handler: async ({ tenantId }) => {
            const result = await generateInsights({ tenantId })
            return { count: result.count, totalImpact: result.totalImpact }
        },
    },
]
