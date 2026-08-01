const accountSchema = require('../../models/accountSchema')
const expenseSchema = require('../../models/expenseSchema')
const { getPackModels } = require('../../packs')
const { addDays, daysAgo } = require('../dateUtils')
const { mean } = require('./forecastEngine')

// ====== Cash Flow Prediction (Feature #10).
//
// "১৫ দিনের মধ্যে টাকার টান পড়তে পারে" — ei kotha-ta bolte hole tin-ta jinis lage:
//   1. ekhon hate koto ache
//   2. agami din gulo-te koto ashar kotha (ar bastobe koto ashe — collection rate)
//   3. koto beriye jabe (regular khoroch-er gor)
//
// Sob-i deterministic. LLM sudhu "keno" ta likhe.

const currentCash = async (tenantId) => {
    const accounts = await accountSchema
        .find({ tenantId, systemKey: { $in: ['cash', 'bank', 'mobileBanking'] } })
        .select('name nameBn currentBalance systemKey')
        .lean()

    return {
        accounts: accounts.map((a) => ({ name: a.name, nameBn: a.nameBn, balance: a.currentBalance })),
        total: accounts.reduce((sum, a) => sum + a.currentBalance, 0),
    }
}

// ====== Bastobe koto shotangsho adaay hoy — ei ta die expected inflow discount kori.
// Bill 100% dhore hishab korle projection sob somoy bhul dik e dekhabe.
const historicalCollectionRate = async (tenantId) => {
    const { rentInvoiceSchema } = getPackModels()
    if (!rentInvoiceSchema) return 1

    const [totals] = await rentInvoiceSchema.aggregate([
        { $match: { tenantId, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, billed: { $sum: '$totalAmount' }, collected: { $sum: '$paidAmount' } } },
    ])

    if (!totals?.billed) return 1
    return Math.min(1, totals.collected / totals.billed)
}

// ====== Ase-pashe koyek mash-er regular khoroch-er gor
const averageMonthlyExpense = async (tenantId, months = 3) => {
    const from = addDays(new Date(), -months * 30)

    const rows = await expenseSchema.aggregate([
        { $match: { tenantId, status: 'posted', date: { $gte: from } } },
        {
            $group: {
                _id: { year: { $year: '$date' }, month: { $month: '$date' } },
                amount: { $sum: '$amount' },
            },
        },
    ])

    if (!rows.length) return 0
    return Math.round(mean(rows.map((row) => row.amount)))
}

// ====== 15 / 30 / 90 diner projection
const project = async ({ tenantId, horizons = [15, 30, 90], asOf = new Date() }) => {
    const { rentInvoiceSchema, installmentSchema } = getPackModels()

    const cash = await currentCash(tenantId)
    const collectionRate = await historicalCollectionRate(tenantId)
    const monthlyExpense = await averageMonthlyExpense(tenantId)

    const maxHorizon = Math.max(...horizons)
    const until = addDays(asOf, maxHorizon)

    // ====== Ashar kotha — bhaRar bill + kisti
    const inflowRows = []

    if (rentInvoiceSchema) {
        const invoices = await rentInvoiceSchema
            .find({
                tenantId,
                status: { $in: ['unpaid', 'partial'] },
                dueDate: { $lte: until },
            })
            .select('dueAmount dueDate code')
            .lean()

        invoices.forEach((invoice) => {
            inflowRows.push({
                type: 'rent',
                date: invoice.dueDate,
                amount: invoice.dueAmount,
                // ====== Due date pere geleo taka aste pare, kintu sombhabona kom
                weight: invoice.dueDate < asOf ? collectionRate * 0.6 : collectionRate,
                ref: invoice.code,
            })
        })
    }

    if (installmentSchema) {
        const installments = await installmentSchema
            .find({
                tenantId,
                status: { $in: ['unpaid', 'partial'] },
                dueDate: { $lte: until },
            })
            .select('dueAmount dueDate code')
            .lean()

        installments.forEach((installment) => {
            inflowRows.push({
                type: 'installment',
                date: installment.dueDate,
                amount: installment.dueAmount,
                weight: installment.dueDate < asOf ? collectionRate * 0.6 : collectionRate,
                ref: installment.code,
            })
        })
    }

    // ====== Beriye jaoar kotha — na deoya khoroch + regular khoroch-er gor
    const unpaidExpenses = await expenseSchema
        .find({ tenantId, status: 'posted', isPaid: false })
        .select('amount date title code')
        .lean()

    const projections = horizons.map((days) => {
        const horizonEnd = addDays(asOf, days)

        const expectedIn = inflowRows
            .filter((row) => new Date(row.date) <= horizonEnd)
            .reduce((sum, row) => sum + row.amount * row.weight, 0)

        const grossIn = inflowRows
            .filter((row) => new Date(row.date) <= horizonEnd)
            .reduce((sum, row) => sum + row.amount, 0)

        const payables = unpaidExpenses.reduce((sum, row) => sum + row.amount, 0)
        // ====== Regular khoroch din onujayi vag kore
        const runningCost = Math.round((monthlyExpense / 30) * days)

        const expectedOut = payables + runningCost
        const closing = cash.total + expectedIn - expectedOut

        return {
            days,
            date: horizonEnd,
            opening: cash.total,
            expectedInflow: Math.round(expectedIn),
            grossReceivableDue: Math.round(grossIn),
            expectedOutflow: Math.round(expectedOut),
            payables,
            runningCost,
            projectedClosing: Math.round(closing),
            // ====== Ei flag-ta-i asol alert
            shortfall: closing < 0 ? Math.abs(Math.round(closing)) : 0,
            atRisk: closing < 0,
        }
    })

    // ====== Sob cheye kachher bipod
    const firstRisk = projections.find((row) => row.atRisk) || null

    return {
        asOf,
        currentCash: cash.total,
        cashAccounts: cash.accounts,
        collectionRate: Number((collectionRate * 100).toFixed(1)),
        averageMonthlyExpense: monthlyExpense,
        // ====== Ekhon-kar taka die koto din chola jabe
        runwayDays: monthlyExpense ? Math.round((cash.total / monthlyExpense) * 30) : null,
        projections,
        firstRiskHorizon: firstRisk?.days || null,
        shortfallAmount: firstRisk?.shortfall || 0,
        // ====== Keno — LLM ei karon gulo-i bhasha-y sajabe
        drivers: {
            receivableDue: projections[projections.length - 1]?.grossReceivableDue || 0,
            unpaidBills: unpaidExpenses.map((row) => ({ title: row.title, amount: row.amount })),
            monthlyRunningCost: monthlyExpense,
        },
    }
}

module.exports = { project, currentCash, historicalCollectionRate, averageMonthlyExpense }
