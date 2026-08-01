const expenseSchema = require('../models/expenseSchema')
const accountSchema = require('../models/accountSchema')
const partySchema = require('../models/partySchema')
const journalEntrySchema = require('../models/journalEntrySchema')
const { nextNumber } = require('../services/docNumber')
const { withTransaction, sessionOption } = require('../services/transaction')
const { postExpense, reverseJournal } = require('../services/posting/journalPosting')
const { emit } = require('../services/automation/eventBus')
const {
    buildSearch,
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../services/queryBuilder')

// ====== Get Expenses
const getExpenses = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)
        const search = buildSearch(req.query.search, ['code', 'title', 'titleBn', 'reference'])

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['accountId', 'propertyId', 'partyId', 'method', 'status', 'isPaid']),
            ...(search || {}),
        }

        if (req.query.from || req.query.to) {
            query.date = {}
            if (req.query.from) query.date.$gte = new Date(req.query.from)
            if (req.query.to) query.date.$lte = new Date(req.query.to)
        }

        const sortMap = {
            amount_desc: { amount: -1 },
            oldest: { date: 1 },
        }

        const total = await expenseSchema.countDocuments(query)
        const expenses = await expenseSchema
            .find(query)
            .populate('accountId', 'code name nameBn')
            .populate('partyId', 'name nameBn phone code')
            .populate('propertyId', 'name nameBn code')
            .sort(sortMap[req.query.sort] || { date: -1 })
            .skip(skip)
            .limit(limit)

        // ====== Ei filter-e kon khate koto — Phase 6 "khoroch berche keno" er base
        const byCategory = await expenseSchema.aggregate([
            { $match: { ...query, status: 'posted' } },
            { $group: { _id: '$accountId', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
            { $sort: { amount: -1 } },
        ])

        const accounts = await accountSchema
            .find({ tenantId: req.tenantId, _id: { $in: byCategory.map((row) => row._id) } })
            .select('code name nameBn')

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: expenses,
            summary: {
                totalAmount: byCategory.reduce((sum, row) => sum + row.amount, 0),
                byCategory: byCategory.map((row) => ({
                    ...row,
                    account: accounts.find((item) => String(item._id) === String(row._id)) || null,
                })),
            },
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Expense
const getExpense = async (req, res) => {
    try {
        const expense = await expenseSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('accountId', 'code name nameBn type')
            .populate('partyId', 'name nameBn phone code')
            .populate('propertyId', 'name nameBn code')
            .populate('createdByUserId', 'fullName')

        if (!expense)
            return res.status(404).send({ success: false, message: req.t('expense.notFound') })

        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: expense })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Create Expense — journal-o ekhanei post hoy, ek transaction e
const createExpense = async (req, res) => {
    try {
        const {
            date,
            title,
            titleBn,
            description,
            accountId,
            amount,
            partyId,
            propertyId,
            unitId,
            isPaid,
            method,
            reference,
            notes,
        } = req.body

        if (!title)
            return res.status(400).send({ success: false, message: req.t('expense.titleRequired') })
        if (!accountId)
            return res.status(400).send({ success: false, message: req.t('expense.accountRequired') })

        const value = Number(amount)
        if (!value || value <= 0)
            return res.status(400).send({ success: false, message: req.t('expense.amountRequired') })

        const account = await accountSchema.findOne({ _id: accountId, tenantId: req.tenantId })
        if (!account)
            return res.status(404).send({ success: false, message: req.t('account.notFound') })
        // ====== Income account-e khoroch dhora jabe na — P&L ulte jabe
        if (account.type !== 'expense')
            return res
                .status(400)
                .send({ success: false, message: req.t('expense.notAnExpenseAccount', { name: account.name }) })
        if (account.isGroup)
            return res.status(400).send({ success: false, message: req.t('account.isGroup') })

        if (partyId) {
            const party = await partySchema.findOne({ _id: partyId, tenantId: req.tenantId })
            if (!party) return res.status(404).send({ success: false, message: req.t('party.notFound') })
        }

        const expense = await withTransaction(async (session) => {
            const option = sessionOption(session)

            const code = await nextNumber({
                tenantId: req.tenantId,
                prefix: 'EXP',
                yearly: true,
                session,
            })

            const [created] = await expenseSchema.create(
                [
                    {
                        tenantId: req.tenantId,
                        code,
                        date: date ? new Date(date) : new Date(),
                        title,
                        titleBn,
                        description,
                        accountId,
                        amount: value,
                        partyId: partyId || null,
                        propertyId: propertyId || null,
                        unitId: unitId || null,
                        isPaid: isPaid !== false,
                        method: method || 'cash',
                        reference,
                        createdByUserId: req.user._id,
                        notes,
                    },
                ],
                option
            )

            // ====== Dr Expense, Cr Cash/Bank (ba Payable jodi baki thake)
            await postExpense({
                tenantId: req.tenantId,
                expense: created,
                postedBy: req.user._id,
                session,
            })

            return created
        })

        emit('expense:created', {
            tenantId: req.tenantId,
            expenseId: expense._id,
            code: expense.code,
            title,
            amount: value,
            accountId,
            accountName: account.name,
            propertyId: propertyId || null,
        })

        req.audit = { module: 'expense', documentType: 'expense', documentId: expense._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('expense.created'), data: expense })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Cancel Expense — mucha jay na, journal e ulto entry
const cancelExpense = async (req, res) => {
    try {
        const { reason } = req.body

        const expense = await expenseSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!expense)
            return res.status(404).send({ success: false, message: req.t('expense.notFound') })
        if (expense.status === 'cancelled')
            return res.status(400).send({ success: false, message: req.t('expense.alreadyCancelled') })

        await withTransaction(async (session) => {
            const option = sessionOption(session)

            // ====== Retry-safe: bodlabe emon doc EKHANEI load kori (transaction.js dekho)
            const txExpense = await expenseSchema.findOne(
                { _id: expense._id, tenantId: req.tenantId },
                null,
                option
            )
            txExpense.status = 'cancelled'
            txExpense.cancelledAt = new Date()
            txExpense.cancelReason = reason
            await txExpense.save(option)

            const journal = await journalEntrySchema.findOne(
                { tenantId: req.tenantId, refType: 'expense', refId: expense._id, status: 'posted' },
                null,
                option
            )
            if (journal) {
                await reverseJournal({
                    tenantId: req.tenantId,
                    entryId: journal._id,
                    reason,
                    postedBy: req.user._id,
                    session,
                })
            }
        })

        req.audit = { module: 'expense', action: 'update', documentType: 'expense', documentId: expense._id }

        return res
            .status(200)
            .send({ success: true, message: req.t('expense.cancelled'), data: expense })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { getExpenses, getExpense, createExpense, cancelExpense }
