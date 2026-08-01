const accountSchema = require('../models/accountSchema')
const journalEntrySchema = require('../models/journalEntrySchema')
const { nextNumber } = require('../services/docNumber')
const { withTransaction } = require('../services/transaction')
const { postJournal, clearAccountCache, line } = require('../services/posting/journalPosting')
const { buildPagination, paginationMeta, buildFilter } = require('../services/queryBuilder')

// ====== Flat list → tree. Client sidebar ar report dutoi ei shape use kore.
const buildTree = (accounts) => {
    const byId = {}
    const roots = []

    accounts.forEach((account) => {
        byId[String(account._id)] = { ...account, children: [] }
    })

    accounts.forEach((account) => {
        const node = byId[String(account._id)]
        const parent = account.parentId ? byId[String(account.parentId)] : null
        if (parent) parent.children.push(node)
        else roots.push(node)
    })

    return roots
}

// ====== Get Chart of Accounts
const getAccounts = async (req, res) => {
    try {
        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['type', 'isGroup', 'isActive']),
        }

        const accounts = await accountSchema.find(query).sort({ code: 1 }).lean()

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: req.query.flat === 'true' ? accounts : buildTree(accounts),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Create Account — user nijer khata add korte parbe
const createAccount = async (req, res) => {
    try {
        const { code, name, nameBn, type, parentId, isGroup, description } = req.body

        if (!name)
            return res.status(400).send({ success: false, message: req.t('account.nameRequired') })
        if (!type)
            return res.status(400).send({ success: false, message: req.t('account.typeRequired') })

        let parent = null
        if (parentId) {
            parent = await accountSchema.findOne({ _id: parentId, tenantId: req.tenantId })
            if (!parent)
                return res.status(404).send({ success: false, message: req.t('account.parentNotFound') })
            if (!parent.isGroup)
                return res
                    .status(400)
                    .send({ success: false, message: req.t('account.parentNotGroup') })
            // ====== Child sob somoy parent-er type-i pabe — na hole report vange
            if (parent.type !== type)
                return res
                    .status(400)
                    .send({ success: false, message: req.t('account.typeMismatch', { type: parent.type }) })
        }

        const finalCode = code || (await nextNumber({ tenantId: req.tenantId, prefix: 'ACC', width: 4 }))

        const account = await accountSchema.create({
            tenantId: req.tenantId,
            code: finalCode,
            name,
            nameBn,
            type,
            parentId: parentId || null,
            isGroup: Boolean(isGroup),
            isSystem: false,
            description,
        })

        req.audit = { module: 'accounting', documentType: 'account', documentId: account._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('account.created'), data: account })
    } catch (error) {
        console.log(error)
        if (error.code === 11000)
            return res.status(400).send({ success: false, message: req.t('account.duplicateCode') })
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Update Account — system account-er systemKey/type palte deoya jabe na
const updateAccount = async (req, res) => {
    try {
        const account = await accountSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!account)
            return res.status(404).send({ success: false, message: req.t('account.notFound') })

        // ====== Naam palte para thik ache — journalPosting systemKey die khoje, naam die na
        const editable = account.isSystem
            ? ['name', 'nameBn', 'description', 'isActive']
            : ['code', 'name', 'nameBn', 'description', 'isActive', 'parentId']

        const blocked = Object.keys(req.body).filter(
            (key) => ['type', 'systemKey', 'isSystem', 'currentBalance'].includes(key)
        )
        if (blocked.length)
            return res
                .status(400)
                .send({ success: false, message: req.t('account.fieldLocked', { field: blocked[0] }) })

        // ====== System account nishkriyo korle posting vengge jabe
        if (account.isSystem && req.body.isActive === false)
            return res
                .status(400)
                .send({ success: false, message: req.t('account.systemCannotDeactivate') })

        editable.forEach((field) => {
            if (req.body[field] !== undefined) account[field] = req.body[field]
        })

        await account.save()
        clearAccountCache()

        req.audit = { module: 'accounting', documentType: 'account', documentId: account._id }

        return res
            .status(200)
            .send({ success: true, message: req.t('account.updated'), data: account })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Delete — system account ba jekhane transaction ache, mucha jabe na
const deleteAccount = async (req, res) => {
    try {
        const account = await accountSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!account)
            return res.status(404).send({ success: false, message: req.t('account.notFound') })
        if (account.isSystem)
            return res.status(400).send({ success: false, message: req.t('account.systemCannotDelete') })

        const used = await journalEntrySchema.countDocuments({
            tenantId: req.tenantId,
            'lines.accountId': account._id,
        })
        if (used)
            return res
                .status(400)
                .send({ success: false, message: req.t('account.hasTransactions', { count: used }) })

        const children = await accountSchema.countDocuments({
            tenantId: req.tenantId,
            parentId: account._id,
        })
        if (children)
            return res.status(400).send({ success: false, message: req.t('account.hasChildren') })

        account.isActive = false
        await account.save()
        clearAccountCache()

        req.audit = { module: 'accounting', action: 'delete', documentType: 'account', documentId: account._id }

        return res.status(200).send({ success: true, message: req.t('account.deleted'), data: null })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Journal list
const getJournalEntries = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['refType', 'status', 'source']),
        }

        if (req.query.accountId) query['lines.accountId'] = req.query.accountId
        if (req.query.from || req.query.to) {
            query.date = {}
            if (req.query.from) query.date.$gte = new Date(req.query.from)
            if (req.query.to) query.date.$lte = new Date(req.query.to)
        }

        const total = await journalEntrySchema.countDocuments(query)
        const entries = await journalEntrySchema
            .find(query)
            .populate('postedBy', 'fullName')
            .sort({ date: -1, createdAt: -1 })
            .skip(skip)
            .limit(limit)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: entries,
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Manual journal voucher — accountant hate entry dite parbe
const createJournalEntry = async (req, res) => {
    try {
        const { date, narration, narrationBn, lines } = req.body

        if (!narration)
            return res.status(400).send({ success: false, message: req.t('journal.narrationRequired') })
        if (!Array.isArray(lines) || lines.length < 2)
            return res.status(400).send({ success: false, message: req.t('journal.twoLinesRequired') })

        const resolved = []
        for (const item of lines) {
            const account = await accountSchema.findOne({
                _id: item.accountId,
                tenantId: req.tenantId,
                isActive: true,
            })
            if (!account)
                return res.status(404).send({ success: false, message: req.t('account.notFound') })
            if (account.isGroup)
                return res
                    .status(400)
                    .send({ success: false, message: req.t('account.isGroup') })

            resolved.push(
                line(account, {
                    debit: Number(item.debit || 0),
                    credit: Number(item.credit || 0),
                    partyId: item.partyId,
                    propertyId: item.propertyId,
                    unitId: item.unitId,
                    note: item.note,
                })
            )
        }

        const totalDebit = resolved.reduce((sum, item) => sum + item.debit, 0)
        const totalCredit = resolved.reduce((sum, item) => sum + item.credit, 0)
        if (Math.abs(totalDebit - totalCredit) > 0.01)
            return res.status(400).send({
                success: false,
                message: req.t('journal.unbalanced', { debit: totalDebit, credit: totalCredit }),
            })

        const entry = await withTransaction((session) =>
            postJournal({
                tenantId: req.tenantId,
                date: date ? new Date(date) : new Date(),
                refType: 'manual',
                narration,
                narrationBn,
                lines: resolved,
                postedBy: req.user._id,
                source: 'manual',
                session,
            })
        )

        req.audit = { module: 'accounting', documentType: 'journalEntry', documentId: entry._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('journal.created'), data: entry })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = {
    getAccounts,
    createAccount,
    updateAccount,
    deleteAccount,
    getJournalEntries,
    createJournalEntry,
    buildTree,
}
