const accountSchema = require('../models/accountSchema')
const journalEntrySchema = require('../models/journalEntrySchema')
const { NORMAL_BALANCE } = require('../services/chartOfAccounts')
const { getPackModels } = require('../packs')

// ====== Report engine.
// Sob report journal entry theke hishab hoy — kono report kokhono business document
// (invoice/payment) sorasori pore na. Tai ek-i number sob jaigha-y mile.
// Phase 4-er AI tool ar Phase 6-er profit engine dutoi ei function gulo-i call korbe.

// ====== Ekta somoy porjonto protita account-er debit/credit total
const accountTotals = async ({ tenantId, from, to, propertyId }) => {
    const match = { tenantId, status: 'posted' }
    if (from || to) {
        match.date = {}
        if (from) match.date.$gte = new Date(from)
        if (to) match.date.$lte = new Date(to)
    }

    const pipeline = [
        { $match: match },
        { $unwind: '$lines' },
    ]

    // ====== Per-property report — line-level dimension die filter
    if (propertyId) {
        pipeline.push({ $match: { 'lines.propertyId': propertyId } })
    }

    pipeline.push({
        $group: {
            _id: '$lines.accountId',
            debit: { $sum: '$lines.debit' },
            credit: { $sum: '$lines.credit' },
        },
    })

    const rows = await journalEntrySchema.aggregate(pipeline)

    const map = {}
    rows.forEach((row) => {
        map[String(row._id)] = { debit: row.debit, credit: row.credit }
    })

    return map
}

// ====== account.type onujayi balance kon dik e
const signedBalance = (type, debit, credit) =>
    NORMAL_BALANCE[type] === 'debit' ? debit - credit : credit - debit

// ====== Trial Balance — sob account-er debit/credit, mot duita mile jete HOBE
const getTrialBalance = async (req, res) => {
    try {
        const totals = await accountTotals({
            tenantId: req.tenantId,
            from: req.query.from,
            to: req.query.to,
        })

        const accounts = await accountSchema
            .find({ tenantId: req.tenantId, isGroup: false })
            .sort({ code: 1 })
            .lean()

        const rows = accounts
            .map((account) => {
                const total = totals[String(account._id)] || { debit: 0, credit: 0 }
                const net = total.debit - total.credit

                return {
                    accountId: account._id,
                    code: account.code,
                    name: account.name,
                    nameBn: account.nameBn,
                    type: account.type,
                    debit: net > 0 ? net : 0,
                    credit: net < 0 ? Math.abs(net) : 0,
                }
            })
            .filter((row) => row.debit || row.credit)

        const totalDebit = rows.reduce((sum, row) => sum + row.debit, 0)
        const totalCredit = rows.reduce((sum, row) => sum + row.credit, 0)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                rows,
                totalDebit,
                totalCredit,
                // ====== Ei flag false hole kothao gorbor ache
                balanced: Math.abs(totalDebit - totalCredit) < 0.01,
                difference: Number((totalDebit - totalCredit).toFixed(2)),
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Profit & Loss — income - expense
const getProfitAndLoss = async (req, res) => {
    try {
        const totals = await accountTotals({
            tenantId: req.tenantId,
            from: req.query.from,
            to: req.query.to,
            propertyId: req.query.propertyId,
        })

        const accounts = await accountSchema
            .find({ tenantId: req.tenantId, isGroup: false, type: { $in: ['income', 'expense'] } })
            .sort({ code: 1 })
            .lean()

        const income = []
        const expense = []

        accounts.forEach((account) => {
            const total = totals[String(account._id)] || { debit: 0, credit: 0 }
            const amount = signedBalance(account.type, total.debit, total.credit)
            if (!amount) return

            const row = {
                accountId: account._id,
                code: account.code,
                name: account.name,
                nameBn: account.nameBn,
                amount,
            }

            if (account.type === 'income') income.push(row)
            else expense.push(row)
        })

        const totalIncome = income.reduce((sum, row) => sum + row.amount, 0)
        const totalExpense = expense.reduce((sum, row) => sum + row.amount, 0)
        const netProfit = totalIncome - totalExpense

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                period: { from: req.query.from || null, to: req.query.to || null },
                income: income.sort((a, b) => b.amount - a.amount),
                expense: expense.sort((a, b) => b.amount - a.amount),
                totalIncome,
                totalExpense,
                netProfit,
                margin: totalIncome ? Number(((netProfit / totalIncome) * 100).toFixed(1)) : 0,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Balance Sheet — asset = liability + equity + (income - expense)
const getBalanceSheet = async (req, res) => {
    try {
        // ====== Balance sheet 'as of' — shuru theke ei tarikh porjonto sob
        const totals = await accountTotals({ tenantId: req.tenantId, to: req.query.asOf })

        const accounts = await accountSchema
            .find({ tenantId: req.tenantId, isGroup: false })
            .sort({ code: 1 })
            .lean()

        const assets = []
        const liabilities = []
        const equity = []
        let totalIncome = 0
        let totalExpense = 0

        accounts.forEach((account) => {
            const total = totals[String(account._id)] || { debit: 0, credit: 0 }
            const amount = signedBalance(account.type, total.debit, total.credit)

            if (account.type === 'income') {
                totalIncome += amount
                return
            }
            if (account.type === 'expense') {
                totalExpense += amount
                return
            }
            if (!amount) return

            const row = {
                accountId: account._id,
                code: account.code,
                name: account.name,
                nameBn: account.nameBn,
                amount,
            }

            if (account.type === 'asset') assets.push(row)
            else if (account.type === 'liability') liabilities.push(row)
            else equity.push(row)
        })

        // ====== Chalti bochorer munafa equity-te jog hoy — ei ta na dhorle balance mele na
        const currentEarnings = totalIncome - totalExpense

        const totalAssets = assets.reduce((sum, row) => sum + row.amount, 0)
        const totalLiabilities = liabilities.reduce((sum, row) => sum + row.amount, 0)
        const totalEquity = equity.reduce((sum, row) => sum + row.amount, 0) + currentEarnings

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                asOf: req.query.asOf || null,
                assets: assets.sort((a, b) => b.amount - a.amount),
                liabilities: liabilities.sort((a, b) => b.amount - a.amount),
                equity: [
                    ...equity,
                    {
                        code: '3040',
                        name: 'Current Period Earnings',
                        nameBn: 'চলতি সময়ের মুনাফা',
                        amount: currentEarnings,
                        isComputed: true,
                    },
                ],
                totalAssets,
                totalLiabilities,
                totalEquity,
                // ====== Ei ta true na hole double-entry vengge gache
                balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
                difference: Number((totalAssets - (totalLiabilities + totalEquity)).toFixed(2)),
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Cash Book — cash/bank/mobile account-er protita movement
const getCashBook = async (req, res) => {
    try {
        const cashAccounts = await accountSchema
            .find({
                tenantId: req.tenantId,
                systemKey: { $in: ['cash', 'bank', 'mobileBanking'] },
            })
            .lean()

        const ids = cashAccounts.map((account) => account._id)

        const match = { tenantId: req.tenantId, status: 'posted', 'lines.accountId': { $in: ids } }
        if (req.query.from || req.query.to) {
            match.date = {}
            if (req.query.from) match.date.$gte = new Date(req.query.from)
            if (req.query.to) match.date.$lte = new Date(req.query.to)
        }

        const entries = await journalEntrySchema.find(match).sort({ date: 1, createdAt: 1 }).lean()

        const rows = []
        let running = 0

        entries.forEach((entry) => {
            entry.lines
                .filter((item) => ids.some((id) => String(id) === String(item.accountId)))
                .forEach((item) => {
                    running += item.debit - item.credit
                    rows.push({
                        date: entry.date,
                        code: entry.code,
                        refNo: entry.refNo,
                        narration: entry.narration,
                        narrationBn: entry.narrationBn,
                        account: item.accountName,
                        inflow: item.debit,
                        outflow: item.credit,
                        balance: running,
                    })
                })
        })

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                rows,
                totalInflow: rows.reduce((sum, row) => sum + row.inflow, 0),
                totalOutflow: rows.reduce((sum, row) => sum + row.outflow, 0),
                closingBalance: running,
                accounts: cashAccounts.map((a) => ({ code: a.code, name: a.name, balance: a.currentBalance })),
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Per-property NOI (Net Operating Income) — real estate-er sob cheye guruttopurno metric.
// Kon building theke sotti-i taka ashche, kon ta khoroch kheye felche.
const getPropertyNOI = async (req, res) => {
    try {
        const match = { tenantId: req.tenantId, status: 'posted' }
        if (req.query.from || req.query.to) {
            match.date = {}
            if (req.query.from) match.date.$gte = new Date(req.query.from)
            if (req.query.to) match.date.$lte = new Date(req.query.to)
        }

        const rows = await journalEntrySchema.aggregate([
            { $match: match },
            { $unwind: '$lines' },
            { $match: { 'lines.propertyId': { $ne: null } } },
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
                    _id: { propertyId: '$lines.propertyId', type: '$account.type' },
                    debit: { $sum: '$lines.debit' },
                    credit: { $sum: '$lines.credit' },
                },
            },
        ])

        const byProperty = {}
        rows.forEach((row) => {
            const key = String(row._id.propertyId)
            if (!byProperty[key]) byProperty[key] = { income: 0, expense: 0 }

            if (row._id.type === 'income') byProperty[key].income += row.credit - row.debit
            else byProperty[key].expense += row.debit - row.credit
        })

        // ====== Property model pack-er, tai pack contract theke nei (Decision 6).
        // Core kokhono packs/realEstate/... direct require kore na.
        const propertySchema = getPackModels().propertySchema
        const ids = Object.keys(byProperty)
        let properties = []

        if (propertySchema && ids.length) {
            properties = await propertySchema
                .find({ tenantId: req.tenantId, _id: { $in: ids } })
                .select('name nameBn code')
                .lean()
        }

        const data = Object.entries(byProperty)
            .map(([propertyId, value]) => {
                const noi = value.income - value.expense
                return {
                    propertyId,
                    property: properties.find((p) => String(p._id) === propertyId) || null,
                    income: value.income,
                    expense: value.expense,
                    noi,
                    margin: value.income ? Number(((noi / value.income) * 100).toFixed(1)) : 0,
                }
            })
            .sort((a, b) => b.noi - a.noi)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data,
            summary: {
                totalIncome: data.reduce((sum, row) => sum + row.income, 0),
                totalExpense: data.reduce((sum, row) => sum + row.expense, 0),
                totalNOI: data.reduce((sum, row) => sum + row.noi, 0),
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Mash-wise income/expense trend — Phase 6 forecast engine-er input
const getMonthlyTrend = async (req, res) => {
    try {
        const months = Math.min(36, Number(req.query.months) || 12)
        const now = new Date()
        const from = new Date(now.getFullYear(), now.getMonth() - months + 1, 1)

        const rows = await journalEntrySchema.aggregate([
            { $match: { tenantId: req.tenantId, status: 'posted', date: { $gte: from } } },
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
                    _id: {
                        year: { $year: '$date' },
                        month: { $month: '$date' },
                        type: '$account.type',
                    },
                    debit: { $sum: '$lines.debit' },
                    credit: { $sum: '$lines.credit' },
                },
            },
            { $sort: { '_id.year': 1, '_id.month': 1 } },
        ])

        const byMonth = {}
        rows.forEach((row) => {
            const key = `${row._id.year}-${String(row._id.month).padStart(2, '0')}`
            if (!byMonth[key]) byMonth[key] = { month: key, income: 0, expense: 0 }

            if (row._id.type === 'income') byMonth[key].income += row.credit - row.debit
            else byMonth[key].expense += row.debit - row.credit
        })

        const data = Object.values(byMonth)
            .map((row) => ({ ...row, netProfit: row.income - row.expense }))
            .sort((a, b) => a.month.localeCompare(b.month))

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data,
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = {
    accountTotals,
    signedBalance,
    getTrialBalance,
    getProfitAndLoss,
    getBalanceSheet,
    getCashBook,
    getPropertyNOI,
    getMonthlyTrend,
}
