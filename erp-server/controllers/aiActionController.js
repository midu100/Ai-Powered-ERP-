const aiActionSchema = require('../models/aiActionSchema')
const { executeAction, supportedTypes } = require('../services/ai/actionExecutor')
const { resolveEntities } = require('../services/ai/resolver')
const { emitToTenant } = require('../socket')
const {
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../services/queryBuilder')

// ====== AI Action approval inbox (Decision 4).
// AI ja-i proposal dik — NL entry, OCR, agent — sob ekhane ashe. User approve korle
// tobe asol document toiri hoy.

// ====== Get Actions
const getActions = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['status', 'type', 'source', 'agentKey']),
        }

        const total = await aiActionSchema.countDocuments(query)
        const actions = await aiActionSchema
            .find(query)
            .populate('createdByUserId', 'fullName')
            .populate('approvedBy', 'fullName')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)

        const pending = await aiActionSchema.countDocuments({ tenantId: req.tenantId, status: 'pending' })

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: actions,
            summary: { pendingCount: pending },
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

const getAction = async (req, res) => {
    try {
        const action = await aiActionSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('createdByUserId', 'fullName')
            .populate('approvedBy', 'fullName')

        if (!action)
            return res.status(404).send({ success: false, message: req.t('action.notFound') })

        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: action })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Approve korar age user draft ta thik kore nite parbe
const updateAction = async (req, res) => {
    try {
        const { payload, resolved } = req.body

        const action = await aiActionSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!action)
            return res.status(404).send({ success: false, message: req.t('action.notFound') })
        if (action.status !== 'pending')
            return res.status(400).send({ success: false, message: req.t('action.notPending') })

        if (payload) action.payload = { ...action.payload, ...payload }
        if (resolved) action.resolved = { ...action.resolved, ...resolved }

        // ====== User ja thik kore dilo, seta ar confirmation-e rakhbo na
        if (resolved) {
            action.needsConfirmation = action.needsConfirmation.filter(
                (field) => !Object.keys(resolved).some((key) => key.startsWith(field.replace(/Name|No$/, '')))
            )
        }

        // ====== Notun naam dile abar khuje dekhi
        if (payload && !resolved) {
            const again = await resolveEntities({
                tenantId: req.tenantId,
                intent: action.type,
                data: action.payload,
            })
            action.resolved = { ...action.resolved, ...again.resolved }
            action.needsConfirmation = again.unresolved
        }

        await action.save()

        req.audit = { module: 'ai', documentType: 'aiAction', documentId: action._id }

        return res.status(200).send({
            success: true,
            message: req.t('action.updated'),
            data: { action, readyToApprove: action.needsConfirmation.length === 0 },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Approve — EKHANE asol document toiri hoy
const approveAction = async (req, res) => {
    try {
        const action = await aiActionSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!action)
            return res.status(404).send({ success: false, message: req.t('action.notFound') })
        if (action.status !== 'pending')
            return res.status(400).send({ success: false, message: req.t('action.notPending') })

        if (!supportedTypes().includes(action.type))
            return res
                .status(400)
                .send({ success: false, message: req.t('action.cannotExecute', { type: action.type }) })

        // ====== Ekhono kichu resolve hoy nai — force chara approve kora jabe na
        if (action.needsConfirmation.length && !req.body.force)
            return res.status(400).send({
                success: false,
                message: req.t('action.needsConfirmation', {
                    fields: action.needsConfirmation.join(', '),
                }),
            })

        try {
            const result = await executeAction({
                action,
                user: req.user,
                tenant: req.tenant,
                tenantId: req.tenantId,
                lang: req.lang,
            })

            action.status = 'executed'
            action.executedDocType = result.docType
            action.executedDocId = result.docId
            action.executedAt = new Date()
            action.approvedBy = req.user._id
            action.approvedAt = new Date()
            await action.save()

            emitToTenant(req.tenantId, 'ai:action:executed', {
                actionId: action._id,
                code: action.code,
                type: action.type,
                docType: result.docType,
                docId: result.docId,
            })

            req.audit = {
                module: 'ai',
                action: 'approve',
                documentType: 'aiAction',
                documentId: action._id,
                source: 'ai',
                aiActionId: action._id,
            }

            return res.status(200).send({
                success: true,
                message: req.t('action.executed'),
                data: { action, document: { type: result.docType, id: result.docId }, result: result.response },
            })
        } catch (executionError) {
            // ====== Execution fail korle action-ta 'failed' hobe, kintu queue theke jabe na —
            // user thik kore abar chesta korte parbe
            action.status = 'failed'
            action.failureReason = executionError.message
            await action.save()

            return res.status(400).send({
                success: false,
                message: req.t('action.executionFailed', { reason: executionError.message }),
                data: { action },
            })
        }
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

const rejectAction = async (req, res) => {
    try {
        const action = await aiActionSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!action)
            return res.status(404).send({ success: false, message: req.t('action.notFound') })
        if (!['pending', 'failed'].includes(action.status))
            return res.status(400).send({ success: false, message: req.t('action.notPending') })

        action.status = 'rejected'
        action.rejectedBy = req.user._id
        action.rejectedAt = new Date()
        action.rejectReason = req.body.reason
        await action.save()

        req.audit = { module: 'ai', action: 'reject', documentType: 'aiAction', documentId: action._id }

        return res
            .status(200)
            .send({ success: true, message: req.t('action.rejected'), data: action })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Retry — failed action thik korar por abar chalano
const retryAction = async (req, res) => {
    try {
        const action = await aiActionSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!action)
            return res.status(404).send({ success: false, message: req.t('action.notFound') })
        if (action.status !== 'failed')
            return res.status(400).send({ success: false, message: req.t('action.notFailed') })

        action.status = 'pending'
        action.failureReason = null
        await action.save()

        return res
            .status(200)
            .send({ success: true, message: req.t('action.retryReady'), data: action })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { getActions, getAction, updateAction, approveAction, rejectAction, retryAction }
