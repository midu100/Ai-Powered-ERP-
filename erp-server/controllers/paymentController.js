const paymentSchema = require('../models/paymentSchema')
const partySchema = require('../models/partySchema')
const { nextNumber } = require('../services/docNumber')
const { withTransaction, sessionOption } = require('../services/transaction')
const { postEntry } = require('../services/posting/ledgerPosting')
const { postPayment, reverseJournal } = require('../services/posting/journalPosting')
const journalEntrySchema = require('../models/journalEntrySchema')
const { emit } = require('../services/automation/eventBus')
const { getPackBilling } = require('../packs')
const {
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../services/queryBuilder')

// ====== Payment core model, kintu kon bill e taka boshbe seta pack thik kore.
// Pack `billing` contract dey: { rentInvoice: { model, labelKey }, installment: {...} }
// Protita billable model e paidAmount / dueAmount / status / recalculate() thakte hobe.

const resolveBillable = (refType) => {
    const billing = getPackBilling()
    return billing[refType] || null
}

// ====== Sob cheye purono bakі age — standard collection practice
const autoAllocate = async ({ tenantId, partyId, amount }) => {
    const billing = getPackBilling()
    const candidates = []

    for (const [refType, config] of Object.entries(billing)) {
        const rows = await config.model
            .find({
                tenantId,
                partyId,
                status: { $in: ['unpaid', 'partial'] },
            })
            .sort({ dueDate: 1 })

        rows.forEach((row) => candidates.push({ refType, row }))
    }

    candidates.sort((a, b) => new Date(a.row.dueDate) - new Date(b.row.dueDate))

    const allocations = []
    let left = amount

    for (const { refType, row } of candidates) {
        if (left <= 0) break
        const take = Math.min(left, row.dueAmount)
        if (take <= 0) continue

        allocations.push({ refType, refId: row._id, refNo: row.code, amount: take })
        left -= take
    }

    return allocations
}

// ====== Collect Payment
const collectPayment = async (req, res) => {
    try {
        const {
            partyId,
            amount,
            date,
            method,
            reference,
            bankName,
            allocations: requested,
            autoAllocate: shouldAuto,
            notes,
        } = req.body

        if (!partyId)
            return res.status(400).send({ success: false, message: req.t('payment.partyRequired') })

        const total = Number(amount)
        if (!total || total <= 0)
            return res.status(400).send({ success: false, message: req.t('payment.amountRequired') })

        const party = await partySchema.findOne({ _id: partyId, tenantId: req.tenantId })
        if (!party) return res.status(404).send({ success: false, message: req.t('party.notFound') })

        // ====== Hate allocation dile seta, na hole purono baki theke auto
        let allocations = Array.isArray(requested) && requested.length ? requested : []
        if (!allocations.length && shouldAuto !== false) {
            allocations = await autoAllocate({ tenantId: req.tenantId, partyId, amount: total })
        }

        // ====== Protita allocation valid kina — onner bill e taka bosano jabe na
        const targets = []
        for (const allocation of allocations) {
            const config = resolveBillable(allocation.refType)
            if (!config)
                return res.status(400).send({
                    success: false,
                    message: req.t('payment.unknownRefType', { type: allocation.refType }),
                })

            const doc = await config.model.findOne({
                _id: allocation.refId,
                tenantId: req.tenantId,
            })
            if (!doc)
                return res.status(404).send({ success: false, message: req.t('payment.billNotFound') })

            if (String(doc.partyId) !== String(partyId))
                return res
                    .status(400)
                    .send({ success: false, message: req.t('payment.billPartyMismatch', { code: doc.code }) })

            if (doc.status === 'cancelled')
                return res
                    .status(400)
                    .send({ success: false, message: req.t('payment.billCancelled', { code: doc.code }) })

            const allocated = Number(allocation.amount)
            if (!allocated || allocated <= 0)
                return res
                    .status(400)
                    .send({ success: false, message: req.t('payment.allocationInvalid', { code: doc.code }) })

            if (allocated > doc.dueAmount)
                return res.status(400).send({
                    success: false,
                    message: req.t('payment.allocationTooLarge', {
                        code: doc.code,
                        due: doc.dueAmount,
                    }),
                })

            targets.push({ refType: allocation.refType, doc, amount: allocated })
        }

        const allocatedTotal = targets.reduce((sum, item) => sum + item.amount, 0)
        if (allocatedTotal > total)
            return res
                .status(400)
                .send({ success: false, message: req.t('payment.allocationExceedsAmount') })

        // ====== Baki taka advance hisebe party-r account e thakbe
        const unallocated = total - allocatedTotal

        const payment = await withTransaction(async (session) => {
            const option = sessionOption(session)

            const code = await nextNumber({
                tenantId: req.tenantId,
                prefix: 'PAY',
                yearly: true,
                session,
            })

            const [created] = await paymentSchema.create(
                [
                    {
                        tenantId: req.tenantId,
                        code,
                        partyId,
                        date: date ? new Date(date) : new Date(),
                        amount: total,
                        method: method || 'cash',
                        reference,
                        bankName,
                        allocations: targets.map((item) => ({
                            refType: item.refType,
                            refId: item.doc._id,
                            refNo: item.doc.code,
                            amount: item.amount,
                        })),
                        unallocatedAmount: unallocated,
                        propertyId: targets[0]?.doc?.propertyId,
                        unitId: targets[0]?.doc?.unitId,
                        receivedBy: req.user._id,
                        notes,
                    },
                ],
                option
            )

            // ====== Bill gulo update. Doc gulo EKHANEI abar load kori —
            // baire load kora doc retry-te chupchap save hoy na (transaction.js dekho).
            for (const target of targets) {
                const config = resolveBillable(target.refType)
                const doc = await config.model.findOne(
                    { _id: target.doc._id, tenantId: req.tenantId },
                    null,
                    option
                )
                doc.paidAmount += target.amount
                doc.recalculate()
                await doc.save(option)

                // ====== Response-e taja obostha dekhabo
                target.doc = doc
            }

            // ====== Ledger e ekta-i credit row — statement porar somoy sposhto thake
            await postEntry({
                tenantId: req.tenantId,
                partyId,
                date: created.date,
                refType: 'payment',
                refId: created._id,
                refNo: code,
                particulars: `Payment received — ${method || 'cash'}${reference ? ` (${reference})` : ''}`,
                particularsBn: `আদায় — ${method || 'cash'}${reference ? ` (${reference})` : ''}`,
                credit: total,
                propertyId: created.propertyId,
                unitId: created.unitId,
                postedBy: req.user._id,
                session,
            })

            // ====== Double-entry: Dr Cash/Bank, Cr Receivable (baki ta advance liability)
            await postPayment({
                tenantId: req.tenantId,
                payment: created,
                postedBy: req.user._id,
                session,
            })

            return created
        })

        const fresh = await partySchema.findById(partyId)

        emit('rent:collected', {
            tenantId: req.tenantId,
            paymentId: payment._id,
            code: payment.code,
            partyId,
            partyName: party.name,
            amount: total,
            method: payment.method,
            allocated: allocatedTotal,
            advance: unallocated,
            propertyId: payment.propertyId,
            unitId: payment.unitId,
        })

        req.audit = { module: 'party', documentType: 'payment', documentId: payment._id }

        return res.status(201).send({
            success: true,
            message: req.t('payment.collected'),
            data: {
                payment,
                settled: targets.map((item) => ({
                    code: item.doc.code,
                    paid: item.amount,
                    stillDue: item.doc.dueAmount,
                    status: item.doc.status,
                })),
                advance: unallocated,
                partyDueBalance: fresh?.dueBalance || 0,
                partyAdvanceBalance: fresh?.advanceBalance || 0,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Payments
const getPayments = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['partyId', 'method', 'status', 'propertyId']),
        }

        if (req.query.from || req.query.to) {
            query.date = {}
            if (req.query.from) query.date.$gte = new Date(req.query.from)
            if (req.query.to) query.date.$lte = new Date(req.query.to)
        }

        const total = await paymentSchema.countDocuments(query)
        const payments = await paymentSchema
            .find(query)
            .populate('partyId', 'name nameBn phone code')
            .populate('receivedBy', 'fullName')
            .sort({ date: -1, createdAt: -1 })
            .skip(skip)
            .limit(limit)

        // ====== Ei filter-e mot koto — client ke abar hishab korte hobe na
        const [sum] = await paymentSchema.aggregate([
            { $match: { ...query, status: 'posted' } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
        ])

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: payments,
            summary: { totalCollected: sum?.total || 0 },
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Payment
const getPayment = async (req, res) => {
    try {
        const payment = await paymentSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('partyId', 'name nameBn phone code language')
            .populate('receivedBy', 'fullName')

        if (!payment)
            return res.status(404).send({ success: false, message: req.t('payment.notFound') })

        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: payment })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Cancel Payment — mucha jay na, ulto entry post kore bill gulo ferot niye ashe
const cancelPayment = async (req, res) => {
    try {
        const { reason } = req.body

        const payment = await paymentSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!payment)
            return res.status(404).send({ success: false, message: req.t('payment.notFound') })
        if (payment.status === 'cancelled')
            return res
                .status(400)
                .send({ success: false, message: req.t('payment.alreadyCancelled') })

        await withTransaction(async (session) => {
            const option = sessionOption(session)

            // ====== Retry-safe: bodlabe emon doc EKHANEI load kori (transaction.js dekho)
            for (const allocation of payment.allocations) {
                const config = resolveBillable(allocation.refType)
                if (!config) continue

                const doc = await config.model.findOne(
                    { _id: allocation.refId, tenantId: req.tenantId },
                    null,
                    option
                )
                if (!doc) continue

                doc.paidAmount = Math.max(0, doc.paidAmount - allocation.amount)
                doc.recalculate()
                await doc.save(option)
            }

            const txPayment = await paymentSchema.findOne(
                { _id: payment._id, tenantId: req.tenantId },
                null,
                option
            )
            txPayment.status = 'cancelled'
            txPayment.cancelledAt = new Date()
            txPayment.cancelReason = reason
            await txPayment.save(option)

            // ====== Ledger e ulto row (credit chilo → ekhon debit)
            await postEntry({
                tenantId: req.tenantId,
                partyId: payment.partyId,
                date: new Date(),
                refType: 'reversal',
                refId: payment._id,
                refNo: payment.code,
                particulars: `Payment cancelled — ${payment.code}${reason ? ` (${reason})` : ''}`,
                particularsBn: `আদায় বাতিল — ${payment.code}${reason ? ` (${reason})` : ''}`,
                debit: payment.amount,
                propertyId: payment.propertyId,
                unitId: payment.unitId,
                postedBy: req.user._id,
                source: 'system',
                session,
            })

            // ====== Journal-eo ulto entry — na hole P&L ar cash book vul dekhabe
            const journal = await journalEntrySchema.findOne(
                { tenantId: req.tenantId, refType: 'payment', refId: payment._id, status: 'posted' },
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

        const fresh = await partySchema.findById(payment.partyId)
        payment.status = 'cancelled'

        req.audit = {
            module: 'party',
            action: 'update',
            documentType: 'payment',
            documentId: payment._id,
        }

        return res.status(200).send({
            success: true,
            message: req.t('payment.cancelled'),
            data: { payment, partyDueBalance: fresh?.dueBalance || 0 },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { collectPayment, getPayments, getPayment, cancelPayment }
