const aiInsightSchema = require('../../models/aiInsightSchema')
const partySchema = require('../../models/partySchema')
const expenseSchema = require('../../models/expenseSchema')
const accountSchema = require('../../models/accountSchema')
const { getPackEngines, getPackModels } = require('../../packs')
const { explainProfitChange } = require('./profitEngine')
const { computeSegments } = require('./rfmEngine')
const { project } = require('./cashflowEngine')
const { forecast, mean, stdDev } = require('./forecastEngine')
const { toMonthKey, daysAgo, toDateKey } = require('../dateUtils')

// ====== Advisor + Recommendation engine (Feature #11 + #19).
//
// Protita detector ekta prosno-r uttor dey: "ei muhurte ei business-er sob cheye
// dami somossa ki, ar seta koto takar?" — tarpor sob ke taka die sajiye dey.
//
// GURUTTOPURNO: kono detector-e LLM nai. Sob-i hishab. Tai insight feed AI bondho
// thakleo kaj kore, ar protibar eki data-y eki uttor dey.

const todayKey = () => toDateKey(new Date())

// ====== Ekta insight banano-r helper
const insight = ({ type, severity, titleKey, values, impactAmount, evidence = [], actions = [] }) => ({
    type,
    severity,
    titleKey,
    values,
    impactAmount: Math.round(impactAmount || 0),
    evidence,
    suggestedActions: actions,
})

// ====== 1. Onek din khali unit
const detectIdleUnits = async ({ tenantId }) => {
    const engines = getPackEngines()
    if (!engines.idleUnits) return []

    const result = await engines.idleUnits({ tenantId, minDays: 60 })
    if (!result.count) return []

    return [
        insight({
            type: 'idleUnit',
            severity: result.monthlyLossRate > 50000 ? 'high' : 'medium',
            titleKey: 'insight.idleUnit',
            values: { count: result.count, lost: result.totalRentLost, monthly: result.monthlyLossRate },
            // ====== Ekhono porjonto ja gache, seta-i asol khoti
            impactAmount: result.totalRentLost,
            evidence: result.units.slice(0, 5).map((unit) => ({
                label: `${unit.property || ''} ${unit.unitNo}`,
                docType: 'unit',
                docId: unit.unitId,
                amount: unit.rentLost,
                detail: `${unit.daysVacant} days vacant · ৳${unit.rent}/month`,
            })),
            actions: [
                { key: 'discount', labelKey: 'action.offerDiscount', values: { percent: 10 } },
                { key: 'campaign', labelKey: 'action.runCampaign' },
                { key: 'review', labelKey: 'action.reviewRent' },
            ],
        }),
    ]
}

// ====== 2. Bokeya bhaRa
const detectArrears = async ({ tenantId }) => {
    const { rentInvoiceSchema } = getPackModels()
    if (!rentInvoiceSchema) return []

    const rows = await rentInvoiceSchema.aggregate([
        { $match: { tenantId, status: { $in: ['unpaid', 'partial'] }, dueDate: { $lt: new Date() } } },
        {
            $group: {
                _id: '$partyId',
                due: { $sum: '$dueAmount' },
                invoices: { $sum: 1 },
                oldest: { $min: '$dueDate' },
            },
        },
        { $sort: { due: -1 } },
    ])

    if (!rows.length) return []

    const total = rows.reduce((sum, row) => sum + row.due, 0)
    const parties = await partySchema
        .find({ tenantId, _id: { $in: rows.slice(0, 5).map((row) => row._id) } })
        .select('name nameBn phone')
        .lean()

    return [
        insight({
            type: 'rentArrears',
            severity: 'high',
            titleKey: 'insight.rentArrears',
            values: { amount: total, count: rows.length },
            impactAmount: total,
            evidence: rows.slice(0, 5).map((row) => {
                const party = parties.find((p) => String(p._id) === String(row._id))
                return {
                    label: party?.name || 'Unknown',
                    docType: 'party',
                    docId: row._id,
                    amount: row.due,
                    detail: `${row.invoices} unpaid month(s) · ${daysAgo(row.oldest)} days overdue`,
                }
            }),
            actions: [
                { key: 'dunning', labelKey: 'action.sendReminder', actionType: 'dunning' },
                { key: 'call', labelKey: 'action.callTenant' },
                { key: 'notice', labelKey: 'action.issueDemandNote' },
            ],
        }),
    ]
}

// ====== 3. Munafa komeche — kon khat dayi
const detectProfitDecline = async ({ tenantId }) => {
    const analysis = await explainProfitChange({ tenantId })
    if (analysis.verdict !== 'declined' || !analysis.hurting.length) return []

    return [
        insight({
            type: 'profitDecline',
            severity: Math.abs(analysis.profitChange) > 50000 ? 'high' : 'medium',
            titleKey: 'insight.profitDecline',
            values: {
                amount: Math.abs(analysis.profitChange),
                percent: analysis.profitChangePercent,
                topDriver: analysis.hurting[0]?.name,
                topShare: analysis.hurting[0]?.shareOfDecline,
            },
            impactAmount: Math.abs(analysis.profitChange),
            // ====== Ei evidence-ta-i "keno" er uttor
            evidence: analysis.hurting.map((row) => ({
                label: row.name,
                docType: 'account',
                docId: row.accountId,
                amount: Math.abs(row.profitImpact),
                detail: `${row.previous} → ${row.current} (${row.shareOfDecline}% of the decline)`,
            })),
            actions: [
                { key: 'reviewExpense', labelKey: 'action.reviewExpenseHead', values: { name: analysis.hurting[0]?.name } },
                { key: 'compare', labelKey: 'action.compareMonths' },
            ],
        }),
    ]
}

// ====== 4. Kono khoroch hoThat bere gache
const detectExpenseSpike = async ({ tenantId }) => {
    const rows = await expenseSchema.aggregate([
        { $match: { tenantId, status: 'posted' } },
        {
            $group: {
                _id: {
                    accountId: '$accountId',
                    year: { $year: '$date' },
                    month: { $month: '$date' },
                },
                amount: { $sum: '$amount' },
            },
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
    ])

    const byAccount = {}
    rows.forEach((row) => {
        const key = String(row._id.accountId)
        if (!byAccount[key]) byAccount[key] = []
        byAccount[key].push(row.amount)
    })

    const spikes = []

    for (const [accountId, series] of Object.entries(byAccount)) {
        // ====== Kompokkhe 4 mash na thakle "asawabhabik" bola jay na
        if (series.length < 4) continue

        const history = series.slice(0, -1)
        const latest = series[series.length - 1]
        const average = mean(history)
        const sigma = stdDev(history)

        // ====== 2 sigma-r bahire ar ontoto 25% beshi hole tobe-i spike
        if (!sigma || latest <= average + 2 * sigma) continue
        if (latest < average * 1.25) continue

        const account = await accountSchema.findById(accountId).select('name nameBn').lean()
        spikes.push({ account, latest, average, excess: latest - average })
    }

    if (!spikes.length) return []

    spikes.sort((a, b) => b.excess - a.excess)
    const top = spikes[0]

    return [
        insight({
            type: 'expenseSpike',
            severity: 'medium',
            titleKey: 'insight.expenseSpike',
            values: {
                name: top.account?.name,
                amount: Math.round(top.latest),
                average: Math.round(top.average),
                excess: Math.round(top.excess),
            },
            impactAmount: top.excess,
            evidence: spikes.slice(0, 5).map((row) => ({
                label: row.account?.name || 'Unknown',
                docType: 'account',
                docId: row.account?._id,
                amount: Math.round(row.excess),
                detail: `৳${Math.round(row.latest)} this month vs ৳${Math.round(row.average)} average`,
            })),
            actions: [
                { key: 'reviewBills', labelKey: 'action.reviewBills', values: { name: top.account?.name } },
            ],
        }),
    ]
}

// ====== 5. Taka-r tan porte pare
const detectCashShortfall = async ({ tenantId }) => {
    const cashflow = await project({ tenantId })
    if (!cashflow.firstRiskHorizon) return []

    return [
        insight({
            type: 'cashShortfall',
            severity: cashflow.firstRiskHorizon <= 15 ? 'high' : 'medium',
            titleKey: 'insight.cashShortfall',
            values: {
                days: cashflow.firstRiskHorizon,
                amount: cashflow.shortfallAmount,
                cash: cashflow.currentCash,
            },
            impactAmount: cashflow.shortfallAmount,
            evidence: [
                {
                    label: 'Receivable due',
                    amount: cashflow.drivers.receivableDue,
                    detail: `only ${cashflow.collectionRate}% is historically collected`,
                },
                {
                    label: 'Monthly running cost',
                    amount: cashflow.drivers.monthlyRunningCost,
                    detail: `runway ${cashflow.runwayDays ?? '?'} days`,
                },
                ...cashflow.drivers.unpaidBills.slice(0, 3).map((bill) => ({
                    label: bill.title,
                    amount: bill.amount,
                    detail: 'unpaid bill',
                })),
            ],
            actions: [
                { key: 'collect', labelKey: 'action.pushCollection' },
                { key: 'deferExpense', labelKey: 'action.deferExpense' },
            ],
        }),
    ]
}

// ====== 6. Chukti shesh hoye jachhe — khali howar jhuki
const detectVacancyRisk = async ({ tenantId }) => {
    const engines = getPackEngines()
    if (!engines.vacancyForecast) return []

    const result = await engines.vacancyForecast({ tenantId, withinDays: 60 })
    if (!result.count || !result.totalRentAtRisk) return []

    return [
        insight({
            type: 'vacancyRisk',
            severity: result.totalRentAtRisk > 40000 ? 'high' : 'medium',
            titleKey: 'insight.vacancyRisk',
            values: { count: result.count, amount: result.totalRentAtRisk },
            impactAmount: result.totalRentAtRisk,
            evidence: result.leases.slice(0, 5).map((row) => ({
                label: `${row.unitNo} · ${row.tenant}`,
                docType: 'lease',
                docId: row.leaseId,
                amount: row.rentAtRisk,
                detail: `${row.daysLeft} days left · ${Math.round(row.renewalProbability * 100)}% likely to renew`,
            })),
            actions: [
                { key: 'renew', labelKey: 'action.offerRenewal', actionType: 'renewal' },
                { key: 'advertise', labelKey: 'action.startAdvertising' },
            ],
        }),
    ]
}

// ====== 7. Bhalo bhaRatia chole jachhe / hariye gache
const detectCustomerRisk = async ({ tenantId }) => {
    const result = await computeSegments({ tenantId, persist: true })
    const out = []

    if (result.atRisk?.length) {
        const value = result.atRisk.reduce((sum, row) => sum + row.dueBalance, 0)
        out.push(
            insight({
                type: 'atRiskCustomer',
                severity: 'medium',
                titleKey: 'insight.atRiskCustomer',
                values: { count: result.atRisk.length, amount: value },
                impactAmount: value,
                evidence: result.atRisk.slice(0, 5).map((row) => ({
                    label: row.name,
                    docType: 'party',
                    docId: row.partyId,
                    amount: row.dueBalance,
                    detail: `last paid ${row.daysSinceLastPayment ?? '—'} days ago · behaviour ${row.paymentBehaviourScore ?? '—'}/100`,
                })),
                actions: [{ key: 'retention', labelKey: 'action.retentionCampaign' }],
            })
        )
    }

    if (result.lost?.length) {
        // ====== Hariye jaoa grahok-er khoti = age tara mash e gore joto dito.
        // Je kono din-i kichu dey nai, take "hariyechi" bola ortho-hin — tar impact 0,
        // ar 0-impact insight feed theke bad poRe jabe (generateInsights dekho).
        const monthlyValue = result.lost.reduce((sum, row) => {
            const months = row.paymentCount || 0
            return sum + (months ? row.totalPaid / months : 0)
        }, 0)

        out.push(
            insight({
                type: 'lostCustomer',
                severity: 'low',
                titleKey: 'insight.lostCustomer',
                values: { count: result.lost.length },
                impactAmount: monthlyValue,
                evidence: result.lost.slice(0, 5).map((row) => ({
                    label: row.name,
                    docType: 'party',
                    docId: row.partyId,
                    amount: row.totalPaid,
                    detail: `no payment for ${row.daysSinceLastPayment ?? '—'} days`,
                })),
                actions: [{ key: 'winback', labelKey: 'action.winBackCampaign' }],
            })
        )
    }

    return out
}

// ====== 8. Bajar-er cheye kom bhaRa
const detectBelowMarketRent = async ({ tenantId }) => {
    const engines = getPackEngines()
    if (!engines.renewalSuggestions) return []

    const result = await engines.renewalSuggestions({ tenantId, withinDays: 90 })
    const below = (result.suggestions || []).filter((row) => row.reason === 'belowMarket' && row.increase > 0)
    if (!below.length) return []

    const monthlyGain = below.reduce((sum, row) => sum + row.increase, 0)

    return [
        insight({
            type: 'belowMarketRent',
            severity: 'low',
            titleKey: 'insight.belowMarketRent',
            values: { count: below.length, monthly: monthlyGain, yearly: monthlyGain * 12 },
            // ====== Ei ta khoti na, sujog — bochor-e koto beshi pete pari
            impactAmount: monthlyGain * 12,
            evidence: below.slice(0, 5).map((row) => ({
                label: `${row.unitNo} · ${row.tenant}`,
                docType: 'lease',
                docId: row.leaseId,
                amount: row.increase,
                detail: `৳${row.currentRent} now, market ৳${row.marketRate}, suggest ৳${row.suggestedRent}`,
            })),
            actions: [{ key: 'renew', labelKey: 'action.offerRenewal', actionType: 'renewal' }],
        }),
    ]
}

const DETECTORS = [
    detectIdleUnits,
    detectArrears,
    detectProfitDecline,
    detectExpenseSpike,
    detectCashShortfall,
    detectVacancyRisk,
    detectCustomerRisk,
    detectBelowMarketRent,
]

// ====== Sob detector chaliye insight feed banay ar save kore
const generateInsights = async ({ tenantId }) => {
    const generatedFor = todayKey()
    const collected = []

    for (const detector of DETECTORS) {
        try {
            const rows = await detector({ tenantId })
            collected.push(...rows)
        } catch (error) {
            // ====== Ekta detector fail korle baki gulo atkabe na
            console.log(`[insight] ${detector.name} failed:`, error.message)
        }
    }

    // ====== Ei feed-er puro dhaRona holo "koto takar somossa". Jei jinis-er taka-r
    // ongko 0, seta owner ke kichu bole na — sudhu list lomba kore. Tai bad.
    const quantified = collected.filter((row) => row.impactAmount > 0)

    // ====== Taka die sajano — sob cheye dami somossa age
    quantified.sort((a, b) => b.impactAmount - a.impactAmount)

    const saved = []
    for (const row of quantified) {
        // ====== Ek din e ek type-er ekta-i insight (upsert)
        const doc = await aiInsightSchema.findOneAndUpdate(
            { tenantId, generatedFor, type: row.type },
            { $set: { ...row, tenantId, generatedFor } },
            { upsert: true, returnDocument: 'after' }
        )
        saved.push(doc)
    }

    return {
        generatedFor,
        count: saved.length,
        totalImpact: saved.reduce((sum, row) => sum + row.impactAmount, 0),
        insights: saved.sort((a, b) => b.impactAmount - a.impactAmount),
    }
}

module.exports = { generateInsights, DETECTORS, insight }
