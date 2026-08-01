const accountSchema = require('../../../models/accountSchema')
const partySchema = require('../../../models/partySchema')
const expenseSchema = require('../../../models/expenseSchema')
const paymentSchema = require('../../../models/paymentSchema')
const journalEntrySchema = require('../../../models/journalEntrySchema')
const { accountTotals, signedBalance } = require('../../../controllers/reportController')
const { toDateKey } = require('../../dateUtils')

// ====== Finance tool.
// GURUTTOPURNO: ei function gulo report endpoint-er EKI hishab kore — tai
// "এই মাসে লাভ কত?" er uttor P&L report-er sathe exact mile. AI kokhono nijer
// theke number banay na, shudhu ei data-r upor kotha bole (Decision 3).

const DATE_PARAMS = {
    from: { type: 'string', description: 'Start date, YYYY-MM-DD. Omit for all time.' },
    to: { type: 'string', description: 'End date, YYYY-MM-DD. Omit for today.' },
}

module.exports = [
    {
        name: 'getProfitAndLoss',
        description:
            'Total income, total expense and net profit for a period, broken down by account head. Use this for any question about profit, loss, income or earnings.',
        module: 'report',
        action: 'view',
        parameters: {
            type: 'object',
            properties: {
                ...DATE_PARAMS,
                propertyId: { type: 'string', description: 'Limit to one property. Optional.' },
            },
        },
        handler: async ({ tenantId, args }) => {
            const totals = await accountTotals({
                tenantId,
                from: args.from,
                to: args.to,
                propertyId: args.propertyId,
            })

            const accounts = await accountSchema
                .find({ tenantId, isGroup: false, type: { $in: ['income', 'expense'] } })
                .lean()

            const income = []
            const expense = []

            accounts.forEach((account) => {
                const total = totals[String(account._id)] || { debit: 0, credit: 0 }
                const amount = signedBalance(account.type, total.debit, total.credit)
                if (!amount) return

                const row = { name: account.name, nameBn: account.nameBn, amount }
                if (account.type === 'income') income.push(row)
                else expense.push(row)
            })

            const totalIncome = income.reduce((sum, row) => sum + row.amount, 0)
            const totalExpense = expense.reduce((sum, row) => sum + row.amount, 0)

            return {
                period: { from: args.from || 'all time', to: args.to || 'today' },
                totalIncome,
                totalExpense,
                netProfit: totalIncome - totalExpense,
                margin: totalIncome ? Number((((totalIncome - totalExpense) / totalIncome) * 100).toFixed(1)) : 0,
                incomeBreakdown: income.sort((a, b) => b.amount - a.amount),
                expenseBreakdown: expense.sort((a, b) => b.amount - a.amount),
            }
        },
    },

    {
        name: 'getCashPosition',
        description:
            'How much money is currently in hand, in the bank and in mobile banking accounts. Use for questions about available cash or balance.',
        module: 'accounting',
        action: 'view',
        parameters: { type: 'object', properties: {} },
        handler: async ({ tenantId }) => {
            const accounts = await accountSchema
                .find({ tenantId, systemKey: { $in: ['cash', 'bank', 'mobileBanking'] } })
                .lean()

            const rows = accounts.map((account) => ({
                name: account.name,
                nameBn: account.nameBn,
                balance: account.currentBalance,
            }))

            return { accounts: rows, totalCash: rows.reduce((sum, row) => sum + row.balance, 0) }
        },
    },

    {
        name: 'getCollectionToday',
        description:
            'Money collected today or on a given date, split by payment method. Use for "how much cash came in today".',
        module: 'accounting',
        action: 'view',
        parameters: {
            type: 'object',
            properties: { date: { type: 'string', description: 'YYYY-MM-DD. Defaults to today.' } },
        },
        handler: async ({ tenantId, args }) => {
            const day = args.date ? new Date(args.date) : new Date()
            const start = new Date(day.getFullYear(), day.getMonth(), day.getDate())
            const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999)

            const rows = await paymentSchema.aggregate([
                { $match: { tenantId, status: 'posted', date: { $gte: start, $lte: end } } },
                { $group: { _id: '$method', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
                { $sort: { amount: -1 } },
            ])

            return {
                date: toDateKey(start),
                byMethod: rows.map((row) => ({ method: row._id, amount: row.amount, count: row.count })),
                total: rows.reduce((sum, row) => sum + row.amount, 0),
                transactionCount: rows.reduce((sum, row) => sum + row.count, 0),
            }
        },
    },

    {
        name: 'getCollectionInPeriod',
        description:
            'Cash actually received in a date range, by payment method. Different from getRentRoll — this counts money by the DAY IT CAME IN, no matter which month\'s bill it settled. Use for "how much did we collect this month".',
        module: 'accounting',
        action: 'view',
        parameters: { type: 'object', properties: DATE_PARAMS },
        handler: async ({ tenantId, args }) => {
            // ====== Purota din-ta dhorte hobe — 'to' ashle tar shesh muhurto porjonto
            const match = { tenantId, status: 'posted' }
            if (args.from || args.to) {
                match.date = {}
                if (args.from) match.date.$gte = new Date(args.from)
                if (args.to) match.date.$lte = new Date(`${args.to}T23:59:59.999`)
            }

            const rows = await paymentSchema.aggregate([
                { $match: match },
                { $group: { _id: '$method', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
                { $sort: { amount: -1 } },
            ])

            return {
                period: { from: args.from || 'all time', to: args.to || 'today' },
                byMethod: rows.map((row) => ({ method: row._id, amount: row.amount, count: row.count })),
                total: rows.reduce((sum, row) => sum + row.amount, 0),
                transactionCount: rows.reduce((sum, row) => sum + row.count, 0),
            }
        },
    },

    {
        name: 'getExpenseBreakdown',
        description:
            'Expenses grouped by head for a period, largest first. Use for "where is the money going" or "which expense went up".',
        module: 'expense',
        action: 'view',
        parameters: {
            type: 'object',
            properties: { ...DATE_PARAMS, limit: { type: 'number', description: 'Top N heads. Default 10.' } },
        },
        handler: async ({ tenantId, args }) => {
            const match = { tenantId, status: 'posted' }
            if (args.from || args.to) {
                match.date = {}
                if (args.from) match.date.$gte = new Date(args.from)
                if (args.to) match.date.$lte = new Date(args.to)
            }

            const rows = await expenseSchema.aggregate([
                { $match: match },
                { $group: { _id: '$accountId', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
                { $sort: { amount: -1 } },
                { $limit: Math.min(50, args.limit || 10) },
            ])

            const accounts = await accountSchema
                .find({ tenantId, _id: { $in: rows.map((row) => row._id) } })
                .select('name nameBn')
                .lean()

            return {
                period: { from: args.from || 'all time', to: args.to || 'today' },
                heads: rows.map((row) => {
                    const account = accounts.find((item) => String(item._id) === String(row._id))
                    return {
                        name: account?.name || 'Unknown',
                        nameBn: account?.nameBn,
                        amount: row.amount,
                        count: row.count,
                    }
                }),
                total: rows.reduce((sum, row) => sum + row.amount, 0),
            }
        },
    },

    {
        name: 'getDues',
        description:
            'Who owes money and how much, largest first. Use for "how much is outstanding", "who has not paid", "total receivable".',
        module: 'party',
        action: 'view',
        parameters: {
            type: 'object',
            properties: { limit: { type: 'number', description: 'Top N people. Default 10.' } },
        },
        handler: async ({ tenantId, args }) => {
            const parties = await partySchema
                .find({ tenantId, dueBalance: { $gt: 0 } })
                .sort({ dueBalance: -1 })
                .limit(Math.min(50, args.limit || 10))
                .select('name nameBn phone code dueBalance')
                .lean()

            const [total] = await partySchema.aggregate([
                { $match: { tenantId, dueBalance: { $gt: 0 } } },
                { $group: { _id: null, total: { $sum: '$dueBalance' }, count: { $sum: 1 } } },
            ])

            return {
                totalOutstanding: total?.total || 0,
                peopleWithDue: total?.count || 0,
                top: parties.map((party) => ({
                    name: party.name,
                    nameBn: party.nameBn,
                    phone: party.phone,
                    due: party.dueBalance,
                })),
            }
        },
    },

    {
        name: 'getMonthlyTrend',
        description:
            'Month-by-month income, expense and net profit. Use for trend, growth, comparison between months, or "is business improving".',
        module: 'report',
        action: 'view',
        parameters: {
            type: 'object',
            properties: { months: { type: 'number', description: 'How many months back. Default 6, max 24.' } },
        },
        handler: async ({ tenantId, args }) => {
            const months = Math.min(24, args.months || 6)
            const now = new Date()
            const from = new Date(now.getFullYear(), now.getMonth() - months + 1, 1)

            const rows = await journalEntrySchema.aggregate([
                { $match: { tenantId, status: 'posted', date: { $gte: from } } },
                { $unwind: '$lines' },
                {
                    $lookup: {
                        from: 'accounts',
                        localField: 'lines.accountId',
                        foreignField: '_id',
                        as: 'account',
                    },
                },
                { $unwind: '$account' },
                { $match: { 'account.type': { $in: ['income', 'expense'] } } },
                {
                    $group: {
                        _id: { year: { $year: '$date' }, month: { $month: '$date' }, type: '$account.type' },
                        debit: { $sum: '$lines.debit' },
                        credit: { $sum: '$lines.credit' },
                    },
                },
            ])

            const byMonth = {}
            rows.forEach((row) => {
                const key = `${row._id.year}-${String(row._id.month).padStart(2, '0')}`
                if (!byMonth[key]) byMonth[key] = { month: key, income: 0, expense: 0 }
                if (row._id.type === 'income') byMonth[key].income += row.credit - row.debit
                else byMonth[key].expense += row.debit - row.credit
            })

            return {
                months: Object.values(byMonth)
                    .map((row) => ({ ...row, netProfit: row.income - row.expense }))
                    .sort((a, b) => a.month.localeCompare(b.month)),
            }
        },
    },
]
