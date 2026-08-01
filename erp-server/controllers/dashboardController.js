const roleSchema = require('../models/roleSchema')
const aiService = require('../services/ai/aiService')
const { runTool } = require('../services/ai/tools/registry')
const { narrativeSystemPrompt } = require('../services/ai/prompts')
const { toMonthKey, toDateKey, monthRange } = require('../services/dateUtils')

// ====== Executive Dashboard (Feature #20) + Report Summary (#14).
//
// KPI gulo SOB deterministic — tool handler theke ashe, ek-i number ja chat ar report dey.
// AI shudhu uporer narrative block ta likhe (Decision 3). AI na thakleo dashboard cholbe.

const monthStart = () => monthRange().from

// ====== Ei tool gulo chaliye dashboard banai
const DASHBOARD_TOOLS = [
    { name: 'getOccupancy', args: {} },
    { name: 'getRentRoll', args: {} },
    { name: 'getRentArrears', args: { limit: 5 } },
    { name: 'getCashPosition', args: {} },
    { name: 'getCollectionToday', args: {} },
    // ====== Ei mash-e HATE ashа taka. getRentRoll.collected er sathe gulano jabe na —
    // oita ei mash-er BILL-er koto ta shodh holo. July-te giye May-er bill ada korle
    // rentRoll.collected 0 thake kintu taka to ei mash-ei eseche.
    { name: 'getCollectionInPeriod', args: {} },
    { name: 'getLeasesExpiring', args: { withinDays: 30 } },
    { name: 'getVacantUnits', args: { minDaysVacant: 60, limit: 5 } },
    { name: 'getMaintenanceOverview', args: {} },
]

const collectSnapshot = async ({ tenantId, user, permissions }) => {
    const results = await Promise.all(
        DASHBOARD_TOOLS.map((item) =>
            runTool({ name: item.name, args: { ...item.args, from: monthStart() }, tenantId, user, permissions })
        )
    )

    const snapshot = {}
    results.forEach((result) => {
        if (result.data) snapshot[result.name] = result.data
    })

    // ====== P&L alada, karon ei mash-er period lage
    const profit = await runTool({
        name: 'getProfitAndLoss',
        args: { from: monthStart() },
        tenantId,
        user,
        permissions,
    })
    if (profit.data) snapshot.getProfitAndLoss = profit.data

    return snapshot
}

// ====== Alert — ei gulo rule-based, LLM lage na
const buildAlerts = (snapshot) => {
    const alerts = []

    const occupancy = snapshot.getOccupancy
    if (occupancy?.vacant > 0) {
        alerts.push({
            key: 'vacantUnits',
            severity: occupancy.occupancyRate < 70 ? 'high' : 'medium',
            titleKey: 'alert.vacantUnits',
            values: { count: occupancy.vacant, amount: occupancy.monthlyRentLostToVacancy },
            impactAmount: occupancy.monthlyRentLostToVacancy,
        })
    }

    const arrears = snapshot.getRentArrears
    if (arrears?.totalArrears > 0) {
        alerts.push({
            key: 'rentArrears',
            severity: 'high',
            titleKey: 'alert.rentArrears',
            values: { amount: arrears.totalArrears, count: arrears.tenants?.length || 0 },
            impactAmount: arrears.totalArrears,
        })
    }

    const rentRoll = snapshot.getRentRoll
    if (rentRoll?.billed > 0 && rentRoll.collectionRate < 80) {
        alerts.push({
            key: 'lowCollection',
            severity: rentRoll.collectionRate < 60 ? 'high' : 'medium',
            titleKey: 'alert.lowCollection',
            values: { rate: rentRoll.collectionRate, outstanding: rentRoll.outstanding },
            impactAmount: rentRoll.outstanding,
        })
    }

    const expiring = snapshot.getLeasesExpiring
    if (expiring?.count > 0) {
        alerts.push({
            key: 'leasesExpiring',
            severity: 'medium',
            titleKey: 'alert.leasesExpiring',
            values: { count: expiring.count, rent: expiring.monthlyRentAtRisk },
            impactAmount: expiring.monthlyRentAtRisk,
        })
    }

    const idle = snapshot.getVacantUnits
    if (idle?.count > 0) {
        alerts.push({
            key: 'idleUnits',
            severity: 'medium',
            titleKey: 'alert.idleUnits',
            values: { count: idle.count },
            impactAmount: (idle.units || []).reduce((sum, unit) => sum + (unit.rentLostSoFar || 0), 0),
        })
    }

    const maintenance = snapshot.getMaintenanceOverview
    if (maintenance?.openTickets > 0) {
        alerts.push({
            key: 'openTickets',
            severity: maintenance.openTickets > 5 ? 'high' : 'low',
            titleKey: 'alert.openTickets',
            values: { count: maintenance.openTickets },
            impactAmount: 0,
        })
    }

    // ====== Taka-r impact die sajano — sob cheye dami somossa age
    return alerts.sort((a, b) => b.impactAmount - a.impactAmount)
}

// ====== Executive Dashboard
const getDashboard = async (req, res) => {
    try {
        const role = await roleSchema.findOne({ tenantId: req.tenantId, key: req.user.role })
        const permissions = role?.permissions || []

        const snapshot = await collectSnapshot({
            tenantId: req.tenantId,
            user: req.user,
            permissions,
        })

        const profit = snapshot.getProfitAndLoss || {}
        const rentRoll = snapshot.getRentRoll || {}
        const occupancy = snapshot.getOccupancy || {}
        const cash = snapshot.getCashPosition || {}
        const today = snapshot.getCollectionToday || {}
        const monthCash = snapshot.getCollectionInPeriod || {}
        const arrears = snapshot.getRentArrears || {}

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                month: toMonthKey(new Date()),
                kpi: {
                    // ====== todayCollection ar monthCollected duitai payment-er tarikh
                    // theke — tai "ajker adaay > ei mash-er adaay" kokhono hote parbe na.
                    todayCollection: today.total || 0,
                    monthCollected: monthCash.total || 0,
                    // ====== Ei duita rent-roll-er songa: ei mash-e koto bill holo ar
                    // tar koto ongsho shodh holo. Alada jinis, tai alada naam.
                    monthBilled: rentRoll.billed || 0,
                    billCollectionRate: rentRoll.collectionRate || 0,
                    outstanding: arrears.totalArrears || 0,
                    cashInHand: cash.totalCash || 0,
                    occupancyRate: occupancy.occupancyRate || 0,
                    vacantUnits: occupancy.vacant || 0,
                    totalUnits: occupancy.totalUnits || 0,
                    monthIncome: profit.totalIncome || 0,
                    monthExpense: profit.totalExpense || 0,
                    monthProfit: profit.netProfit || 0,
                    margin: profit.margin || 0,
                },
                alerts: buildAlerts(snapshot),
                topArrears: arrears.tenants || [],
                expiringLeases: (snapshot.getLeasesExpiring?.leases || []).slice(0, 5),
                idleUnits: snapshot.getVacantUnits?.units || [],
                // ====== Client chaile /api/ai/narrative alada kore dakbe (AI slow, KPI fast)
                narrative: null,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== AI narrative (#20 upor-er block + #14 summary).
// Alada endpoint — dashboard sathe sathe dekhabe, narrative pore ashbe.
const getNarrative = async (req, res) => {
    try {
        const role = await roleSchema.findOne({ tenantId: req.tenantId, key: req.user.role })
        const permissions = role?.permissions || []

        const snapshot = await collectSnapshot({
            tenantId: req.tenantId,
            user: req.user,
            permissions,
        })

        const alerts = buildAlerts(snapshot)

        const result = await aiService.chat({
            tenantId: req.tenantId,
            feature: 'narrative',
            temperature: 0.4,
            // ====== Gemini 3.x-er thinking token-o ei budget theke-i kate. Kom dile
            // chinta korte korte budget shesh hoye jay ar dekha uttor-ta majhkhane kete jay.
            maxTokens: 2500,
            system: narrativeSystemPrompt({
                tenant: req.tenant,
                today: toDateKey(new Date()),
                language: req.lang,
            }),
            messages: [
                {
                    role: 'user',
                    content: `Here are today's figures for the business.\n\n${JSON.stringify(
                        { ...snapshot, alerts },
                        null,
                        1
                    )}`,
                },
            ],
        })

        return res.status(200).send({
            success: true,
            message: req.t('ai.narrativeReady'),
            data: {
                narrative: result.text,
                provider: result.provider,
                tokens: result.usage?.totalTokens || 0,
                basedOn: Object.keys(snapshot),
            },
        })
    } catch (error) {
        console.log(error)

        // ====== AI na thakleo dashboard vangbe na — narrative null hoye jabe
        if (error.code === 'budgetExceeded')
            return res.status(429).send({ success: false, message: req.t('ai.budgetExceeded') })

        return res
            .status(503)
            .send({ success: false, message: req.t('ai.unavailable'), data: { detail: error.message } })
    }
}

module.exports = { getDashboard, getNarrative, collectSnapshot, buildAlerts }
