const installmentSchema = require('../models/installmentSchema')
const bookingSchema = require('../models/bookingSchema')
const partySchema = require('../../../models/partySchema')
const { postEntry } = require('../../../services/posting/ledgerPosting')
const { emit } = require('../../../services/automation/eventBus')
const { daysAgo } = require('../../../services/dateUtils')
const {
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../../../services/queryBuilder')

// ====== Get Installments
const getInstallments = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['status', 'bookingId', 'partyId', 'propertyId', 'unitId']),
        }

        if (req.query.overdue === 'true') {
            query.status = { $in: ['unpaid', 'partial'] }
            query.dueDate = { $lt: new Date() }
        }

        // ?dueInDays=15 → agami 15 diner moddhe je kisti gulo poRbe
        if (req.query.dueInDays) {
            const until = new Date(Date.now() + Number(req.query.dueInDays) * 24 * 60 * 60 * 1000)
            query.status = { $in: ['unpaid', 'partial'] }
            query.dueDate = { $gte: new Date(), $lte: until }
        }

        const total = await installmentSchema.countDocuments(query)
        const installments = await installmentSchema
            .find(query)
            .populate('partyId', 'name nameBn phone code language')
            .populate('unitId', 'unitNo floor')
            .populate('bookingId', 'code netPayable')
            .sort({ dueDate: 1, installmentNo: 1 })
            .skip(skip)
            .limit(limit)

        const [summary] = await installmentSchema.aggregate([
            { $match: { ...query, status: { $ne: 'cancelled' } } },
            {
                $group: {
                    _id: null,
                    scheduled: { $sum: '$totalAmount' },
                    collected: { $sum: '$paidAmount' },
                    outstanding: { $sum: '$dueAmount' },
                },
            },
        ])

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: installments,
            summary: {
                scheduled: summary?.scheduled || 0,
                collected: summary?.collected || 0,
                outstanding: summary?.outstanding || 0,
            },
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Installment
const getInstallment = async (req, res) => {
    try {
        const installment = await installmentSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('partyId', 'name nameBn phone code language address')
            .populate('unitId', 'unitNo floor type')
            .populate('propertyId', 'name nameBn code address')
            .populate('bookingId', 'code netPayable bookingDate')

        if (!installment)
            return res.status(404).send({ success: false, message: req.t('installment.notFound') })

        return res
            .status(200)
            .send({ success: true, message: req.t('common.fetched'), data: installment })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Late fee / waiver. Total palte gele ledger-eo pothokko post hoy, na hole balance mile na.
const updateInstallmentCharges = async (req, res) => {
    try {
        const { lateFee, discount, dueDate, notes } = req.body

        const installment = await installmentSchema.findOne({
            _id: req.params.id,
            tenantId: req.tenantId,
        })
        if (!installment)
            return res.status(404).send({ success: false, message: req.t('installment.notFound') })
        if (installment.status === 'cancelled')
            return res.status(400).send({ success: false, message: req.t('installment.isCancelled') })

        const before = installment.totalAmount

        if (lateFee !== undefined) installment.lateFee = Number(lateFee)
        if (discount !== undefined) installment.discount = Number(discount)
        if (dueDate !== undefined) installment.dueDate = new Date(dueDate)
        if (notes !== undefined) installment.notes = notes

        installment.recalculate()

        if (installment.totalAmount < installment.paidAmount)
            return res.status(400).send({
                success: false,
                message: req.t('installment.belowPaid', { paid: installment.paidAmount }),
            })

        await installment.save()

        const delta = installment.totalAmount - before
        if (delta !== 0) {
            await postEntry({
                tenantId: req.tenantId,
                partyId: installment.partyId,
                date: new Date(),
                refType: 'adjustment',
                refId: installment._id,
                refNo: installment.code,
                particulars:
                    delta > 0
                        ? `Late fee — ${installment.code}`
                        : `Waiver — ${installment.code}`,
                particularsBn:
                    delta > 0
                        ? `বিলম্ব জরিমানা — ${installment.code}`
                        : `মওকুফ — ${installment.code}`,
                debit: delta > 0 ? delta : 0,
                credit: delta < 0 ? Math.abs(delta) : 0,
                propertyId: installment.propertyId,
                unitId: installment.unitId,
                postedBy: req.user._id,
            })
        }

        req.audit = { module: 'pack', documentType: 'installment', documentId: installment._id }

        return res.status(200).send({
            success: true,
            message: req.t('installment.updated'),
            data: { installment, adjustment: delta },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Kisti bokeya — booking-er collections agent (Phase 9) ei view use korbe
const getInstallmentArrears = async (req, res) => {
    try {
        const asOf = req.query.asOf ? new Date(req.query.asOf) : new Date()

        const rows = await installmentSchema.aggregate([
            {
                $match: {
                    tenantId: req.tenantId,
                    status: { $in: ['unpaid', 'partial'] },
                    dueDate: { $lt: asOf },
                },
            },
            {
                $group: {
                    _id: '$partyId',
                    totalDue: { $sum: '$dueAmount' },
                    installmentCount: { $sum: 1 },
                    oldestDueDate: { $min: '$dueDate' },
                    bookingIds: { $addToSet: '$bookingId' },
                },
            },
            { $sort: { totalDue: -1 } },
        ])

        const parties = await partySchema
            .find({ tenantId: req.tenantId, _id: { $in: rows.map((row) => row._id) } })
            .select('name nameBn phone code language')

        const partyMap = {}
        parties.forEach((party) => {
            partyMap[String(party._id)] = party
        })

        const data = rows.map((row) => {
            const days = daysAgo(row.oldestDueDate, asOf)
            return {
                party: partyMap[String(row._id)] || null,
                totalDue: row.totalDue,
                installmentCount: row.installmentCount,
                bookingCount: row.bookingIds.length,
                oldestDueDate: row.oldestDueDate,
                daysOverdue: days,
                bucket: days <= 30 ? '0-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+',
            }
        })

        const buckets = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 }
        data.forEach((row) => {
            buckets[row.bucket] += row.totalDue
        })

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data,
            summary: {
                totalArrears: data.reduce((sum, row) => sum + row.totalDue, 0),
                partyCount: data.length,
                aging: buckets,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Due date pere gele event fire — automation rule (Phase 9) ei ta dhorbe
const flagDueInstallments = async ({ tenantId, asOf = new Date() }) => {
    const overdue = await installmentSchema
        .find({
            tenantId,
            status: { $in: ['unpaid', 'partial'] },
            dueDate: { $lt: asOf },
        })
        .populate('partyId', 'name nameBn phone language')
        .populate('unitId', 'unitNo')

    overdue.forEach((installment) => {
        emit('installment:due', {
            tenantId,
            installmentId: installment._id,
            code: installment.code,
            bookingId: installment.bookingId,
            partyId: installment.partyId?._id,
            partyName: installment.partyId?.name,
            partyPhone: installment.partyId?.phone,
            partyLanguage: installment.partyId?.language,
            unitNo: installment.unitId?.unitNo,
            installmentNo: installment.installmentNo,
            dueAmount: installment.dueAmount,
            dueDate: installment.dueDate,
            daysOverdue: daysAgo(installment.dueDate, asOf),
        })
    })

    return { count: overdue.length }
}

// ====== Sob kisti adaay hoye gele booking 'completed'
const markCompletedBookings = async ({ tenantId }) => {
    const active = await bookingSchema.find({ tenantId, status: { $in: ['booked', 'active'] } })

    let completed = 0
    for (const booking of active) {
        const outstanding = await installmentSchema.countDocuments({
            tenantId,
            bookingId: booking._id,
            status: { $in: ['unpaid', 'partial'] },
        })

        if (outstanding === 0) {
            booking.status = 'completed'
            await booking.save()
            completed += 1

            emit('booking:completed', {
                tenantId,
                bookingId: booking._id,
                code: booking.code,
                partyId: booking.partyId,
                unitId: booking.unitId,
            })
        }
    }

    return { count: completed }
}

module.exports = {
    getInstallments,
    getInstallment,
    updateInstallmentCharges,
    getInstallmentArrears,
    flagDueInstallments,
    markCompletedBookings,
}
