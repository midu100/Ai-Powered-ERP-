const bookingSchema = require('../models/bookingSchema')
const installmentSchema = require('../models/installmentSchema')
const unitSchema = require('../models/unitSchema')
const partySchema = require('../../../models/partySchema')
const paymentSchema = require('../../../models/paymentSchema')
const { nextNumber } = require('../../../services/docNumber')
const { withTransaction, sessionOption } = require('../../../services/transaction')
const { postEntry } = require('../../../services/posting/ledgerPosting')
const { postBooking, postPayment } = require('../../../services/posting/journalPosting')
const { emit } = require('../../../services/automation/eventBus')
const { addMonths } = require('../../../services/dateUtils')
const {
    buildSearch,
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../../../services/queryBuilder')

const FREQUENCY_MONTHS = { monthly: 1, quarterly: 3, halfYearly: 6, yearly: 12 }

// ====== Kisti schedule toiri. Bhag korte gele paisa-r vognangsho poRe —
// tai sob kisti gol kori ar shesh kisti-te pothokko-ta boshai, jate mot ekdom mile.
const buildSchedule = ({ total, count, startDate, frequency }) => {
    const step = FREQUENCY_MONTHS[frequency] || 1
    const base = Math.floor(total / count)

    const rows = []
    let allocated = 0

    for (let index = 0; index < count; index += 1) {
        const isLast = index === count - 1
        const amount = isLast ? total - allocated : base
        allocated += amount

        rows.push({
            installmentNo: index + 1,
            dueDate: addMonths(startDate, index * step),
            amount,
        })
    }

    return rows
}

// ====== Get Bookings
const getBookings = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)
        const search = buildSearch(req.query.search, ['code'])

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['status', 'propertyId', 'unitId', 'partyId', 'agentId']),
            ...(search || {}),
        }

        const sortMap = {
            price_desc: { salePrice: -1 },
            oldest: { bookingDate: 1 },
            newest: { bookingDate: -1 },
        }

        const total = await bookingSchema.countDocuments(query)
        const bookings = await bookingSchema
            .find(query)
            .populate('partyId', 'name nameBn phone code language dueBalance')
            .populate('unitId', 'unitNo floor type code')
            .populate('propertyId', 'name nameBn code')
            .populate('agentId', 'name code')
            .sort(sortMap[req.query.sort] || { bookingDate: -1 })
            .skip(skip)
            .limit(limit)

        const [summary] = await bookingSchema.aggregate([
            { $match: { ...query, status: { $ne: 'cancelled' } } },
            { $group: { _id: null, value: { $sum: '$netPayable' }, count: { $sum: 1 } } },
        ])

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: bookings,
            summary: { totalValue: summary?.value || 0, bookingCount: summary?.count || 0 },
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Booking — sathe puro kisti schedule ar collection summary
const getBooking = async (req, res) => {
    try {
        const booking = await bookingSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('partyId', 'name nameBn phone code language address dueBalance advanceBalance')
            .populate('unitId', 'unitNo floor type code sizeSqft')
            .populate('propertyId', 'name nameBn code address')
            .populate('agentId', 'name nameBn phone code')

        if (!booking)
            return res.status(404).send({ success: false, message: req.t('booking.notFound') })

        const installments = await installmentSchema
            .find({ tenantId: req.tenantId, bookingId: booking._id })
            .sort({ installmentNo: 1 })

        const active = installments.filter((item) => item.status !== 'cancelled')
        const scheduled = active.reduce((sum, item) => sum + item.totalAmount, 0)
        const collected = active.reduce((sum, item) => sum + item.paidAmount, 0)
        const overdue = active
            .filter((item) => item.dueAmount > 0 && item.dueDate < new Date())
            .reduce((sum, item) => sum + item.dueAmount, 0)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                booking,
                installments,
                summary: {
                    netPayable: booking.netPayable,
                    downPayment: booking.downPayment,
                    scheduled,
                    collected,
                    outstanding: scheduled - collected,
                    overdue,
                    // ====== downPayment soho kotota adaay hoyeche
                    progressPercent: booking.netPayable
                        ? Number((((collected + booking.downPayment) / booking.netPayable) * 100).toFixed(1))
                        : 0,
                },
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Create Booking — unit booked, ledger debit, kisti schedule, down payment — ek transaction e
const createBooking = async (req, res) => {
    try {
        const {
            unitId,
            partyId,
            bookingDate,
            salePrice,
            discount,
            downPayment,
            installmentCount,
            installmentFrequency,
            installmentStartDate,
            agentId,
            commissionPercent,
            downPaymentMethod,
            downPaymentReference,
            notes,
        } = req.body

        if (!unitId)
            return res.status(400).send({ success: false, message: req.t('booking.unitRequired') })
        if (!partyId)
            return res.status(400).send({ success: false, message: req.t('booking.partyRequired') })

        const price = Number(salePrice)
        if (!price || price <= 0)
            return res.status(400).send({ success: false, message: req.t('booking.priceRequired') })

        const unit = await unitSchema.findOne({ _id: unitId, tenantId: req.tenantId, isActive: true })
        if (!unit) return res.status(404).send({ success: false, message: req.t('unit.notFound') })
        if (!['vacant', 'reserved'].includes(unit.status))
            return res
                .status(400)
                .send({ success: false, message: req.t('booking.unitNotAvailable', { unitNo: unit.unitNo }) })

        const party = await partySchema.findOne({ _id: partyId, tenantId: req.tenantId, isActive: true })
        if (!party) return res.status(404).send({ success: false, message: req.t('party.notFound') })

        const off = Number(discount || 0)
        const netPayable = price - off
        if (netPayable <= 0)
            return res.status(400).send({ success: false, message: req.t('booking.discountTooLarge') })

        const down = Number(downPayment || 0)
        if (down > netPayable)
            return res.status(400).send({ success: false, message: req.t('booking.downPaymentTooLarge') })

        const financed = netPayable - down
        const count = Number(installmentCount || 0)

        if (financed > 0 && count <= 0)
            return res
                .status(400)
                .send({ success: false, message: req.t('booking.installmentCountRequired') })
        if (count > 240)
            return res.status(400).send({ success: false, message: req.t('booking.tooManyInstallments') })

        const start = installmentStartDate
            ? new Date(installmentStartDate)
            : addMonths(bookingDate ? new Date(bookingDate) : new Date(), 1)

        if (agentId) {
            const agent = await partySchema.findOne({ _id: agentId, tenantId: req.tenantId })
            if (!agent)
                return res.status(400).send({ success: false, message: req.t('party.notFound') })
        }

        const result = await withTransaction(async (session) => {
            const option = sessionOption(session)

            const code = await nextNumber({
                tenantId: req.tenantId,
                prefix: 'BOOK',
                yearly: true,
                session,
            })

            const [booking] = await bookingSchema.create(
                [
                    {
                        tenantId: req.tenantId,
                        code,
                        propertyId: unit.propertyId,
                        unitId: unit._id,
                        partyId: party._id,
                        bookingDate: bookingDate ? new Date(bookingDate) : new Date(),
                        salePrice: price,
                        discount: off,
                        netPayable,
                        downPayment: down,
                        installmentCount: financed > 0 ? count : 0,
                        installmentFrequency: installmentFrequency || 'monthly',
                        installmentStartDate: financed > 0 ? start : undefined,
                        agentId: agentId || null,
                        commissionPercent: Number(commissionPercent || 0),
                        commissionAmount: Math.round((netPayable * Number(commissionPercent || 0)) / 100),
                        status: 'booked',
                        notes,
                    },
                ],
                option
            )

            // ====== Retry-safe: bodlabe emon doc EKHANEI load kori (transaction.js dekho)
            const txUnit = await unitSchema.findOne({ _id: unit._id, tenantId: req.tenantId }, null, option)
            const txParty = await partySchema.findOne({ _id: party._id, tenantId: req.tenantId }, null, option)

            // ====== Unit booked — lease-er moto, status shudhu ekhan theke-i palte pare
            txUnit.status = 'booked'
            txUnit.currentPartyId = txParty._id
            txUnit.vacantSince = null
            await txUnit.save(option)

            if (!txParty.type.includes('buyer')) {
                txParty.type.push('buyer')
                await txParty.save(option)
            }

            // ====== Puro netPayable ekbar-e debit — crta ei taka-ta dibe
            await postEntry({
                tenantId: req.tenantId,
                partyId: party._id,
                date: booking.bookingDate,
                refType: 'installment',
                refId: booking._id,
                refNo: code,
                particulars: `Sale agreement — ${unit.unitNo}`,
                particularsBn: `বিক্রয় চুক্তি — ${unit.unitNo}`,
                debit: netPayable,
                propertyId: unit.propertyId,
                unitId: unit._id,
                postedBy: req.user._id,
                session,
            })

            // ====== Double-entry: Dr Receivable, Cr Property Sales Income
            await postBooking({
                tenantId: req.tenantId,
                booking,
                postedBy: req.user._id,
                session,
            })

            // ====== Kisti schedule
            const schedule = financed > 0 ? buildSchedule({
                total: financed,
                count,
                startDate: start,
                frequency: installmentFrequency || 'monthly',
            }) : []

            const installmentDocs = []
            for (const row of schedule) {
                const instCode = await nextNumber({
                    tenantId: req.tenantId,
                    prefix: 'INST',
                    yearly: true,
                    session,
                })

                const doc = new installmentSchema({
                    tenantId: req.tenantId,
                    code: instCode,
                    bookingId: booking._id,
                    propertyId: unit.propertyId,
                    unitId: unit._id,
                    partyId: party._id,
                    installmentNo: row.installmentNo,
                    dueDate: row.dueDate,
                    amount: row.amount,
                })
                doc.recalculate()
                installmentDocs.push(doc.toObject())
            }

            const installments = installmentDocs.length
                ? await installmentSchema.create(installmentDocs, { ...option, ordered: true })
                : []

            // ====== Down payment neoya hole payment + ledger credit
            let payment = null
            if (down > 0) {
                const payCode = await nextNumber({
                    tenantId: req.tenantId,
                    prefix: 'PAY',
                    yearly: true,
                    session,
                })

                ;[payment] = await paymentSchema.create(
                    [
                        {
                            tenantId: req.tenantId,
                            code: payCode,
                            partyId: party._id,
                            date: booking.bookingDate,
                            amount: down,
                            method: downPaymentMethod || 'cash',
                            reference: downPaymentReference,
                            allocations: [],
                            unallocatedAmount: 0,
                            propertyId: unit.propertyId,
                            unitId: unit._id,
                            receivedBy: req.user._id,
                            notes: `Down payment for ${code}`,
                        },
                    ],
                    option
                )

                await postEntry({
                    tenantId: req.tenantId,
                    partyId: party._id,
                    date: booking.bookingDate,
                    refType: 'payment',
                    refId: payment._id,
                    refNo: payCode,
                    particulars: `Down payment — ${unit.unitNo}`,
                    particularsBn: `ডাউন পেমেন্ট — ${unit.unitNo}`,
                    credit: down,
                    propertyId: unit.propertyId,
                    unitId: unit._id,
                    postedBy: req.user._id,
                    session,
                })

                // ====== Dr Cash, Cr Receivable. `allocatedAmount` explicit dichhi karon
                // booking-er somoy-i puro netPayable receivable e chole gache — ei taka
                // advance liability na, sorasori receivable komabe.
                await postPayment({
                    tenantId: req.tenantId,
                    payment,
                    allocatedAmount: down,
                    postedBy: req.user._id,
                    session,
                })
            }

            return { booking, installments, payment }
        })

        emit('booking:created', {
            tenantId: req.tenantId,
            bookingId: result.booking._id,
            code: result.booking.code,
            unitId: unit._id,
            unitNo: unit.unitNo,
            partyId: party._id,
            partyName: party.name,
            propertyId: unit.propertyId,
            netPayable,
            downPayment: down,
            installmentCount: result.installments.length,
        })

        req.audit = { module: 'pack', documentType: 'booking', documentId: result.booking._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('booking.created'), data: result })
    } catch (error) {
        console.log(error)
        if (error.code === 11000)
            return res.status(400).send({ success: false, message: req.t('booking.duplicate') })
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Handover — sob taka adaay hole flat bujhiye deoya
const handoverBooking = async (req, res) => {
    try {
        const { handoverDate, force } = req.body

        const booking = await bookingSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!booking)
            return res.status(404).send({ success: false, message: req.t('booking.notFound') })
        if (booking.status === 'cancelled')
            return res.status(400).send({ success: false, message: req.t('booking.isCancelled') })
        if (booking.status === 'handedOver')
            return res.status(400).send({ success: false, message: req.t('booking.alreadyHandedOver') })

        const [due] = await installmentSchema.aggregate([
            {
                $match: {
                    tenantId: req.tenantId,
                    bookingId: booking._id,
                    status: { $in: ['unpaid', 'partial'] },
                },
            },
            { $group: { _id: null, outstanding: { $sum: '$dueAmount' } } },
        ])
        const outstanding = due?.outstanding || 0

        // ====== Taka baki thakle handover atkabo, kintu malik chaile force korte parbe
        if (outstanding > 0 && !force)
            return res.status(400).send({
                success: false,
                message: req.t('booking.outstandingBeforeHandover', { amount: outstanding }),
            })

        const unit = await unitSchema.findOne({ _id: booking.unitId, tenantId: req.tenantId })

        const handedOverAt = handoverDate ? new Date(handoverDate) : new Date()

        await withTransaction(async (session) => {
            const option = sessionOption(session)

            // ====== Retry-safe: bodlabe emon doc EKHANEI load kori (transaction.js dekho)
            const txBooking = await bookingSchema.findOne({ _id: booking._id, tenantId: req.tenantId }, null, option)
            txBooking.status = 'handedOver'
            txBooking.handoverDate = handedOverAt
            await txBooking.save(option)

            const txUnit = await unitSchema.findOne({ _id: booking.unitId, tenantId: req.tenantId }, null, option)
            if (txUnit) {
                txUnit.status = 'sold'
                await txUnit.save(option)
            }
        })

        booking.status = 'handedOver'
        booking.handoverDate = handedOverAt

        emit('booking:handedOver', {
            tenantId: req.tenantId,
            bookingId: booking._id,
            code: booking.code,
            unitId: booking.unitId,
            unitNo: unit?.unitNo,
            partyId: booking.partyId,
            outstanding,
        })

        req.audit = { module: 'pack', action: 'update', documentType: 'booking', documentId: booking._id }

        return res.status(200).send({
            success: true,
            message: req.t('booking.handedOver'),
            data: { booking, outstanding },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Cancel Booking — unit khali, kisti batil, ledger e ulto entry.
// Adaay kora taka refund kora hoy na ekhane — seta alada refund payment die hobe.
const cancelBooking = async (req, res) => {
    try {
        const { reason } = req.body

        const booking = await bookingSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!booking)
            return res.status(404).send({ success: false, message: req.t('booking.notFound') })
        if (booking.status === 'cancelled')
            return res.status(400).send({ success: false, message: req.t('booking.alreadyCancelled') })
        if (booking.status === 'handedOver')
            return res
                .status(400)
                .send({ success: false, message: req.t('booking.cannotCancelHandedOver') })

        const installments = await installmentSchema.find({
            tenantId: req.tenantId,
            bookingId: booking._id,
            status: { $ne: 'cancelled' },
        })

        // ====== Ekhono kon kisti-te taka boshe nai — sudhu oi gulo bad deoya jabe
        const collected = installments.reduce((sum, item) => sum + item.paidAmount, 0)
        const unpaidTotal = installments.reduce((sum, item) => sum + item.dueAmount, 0)

        const unit = await unitSchema.findOne({ _id: booking.unitId, tenantId: req.tenantId })

        const cancelledAt = new Date()

        await withTransaction(async (session) => {
            const option = sessionOption(session)

            // ====== Retry-safe: bodlabe emon doc EKHANEI load kori (transaction.js dekho)
            for (const row of installments) {
                const installment = await installmentSchema.findOne(
                    { _id: row._id, tenantId: req.tenantId },
                    null,
                    option
                )
                if (!installment) continue

                // ====== Taka bosa kisti bad deoya jabe na, shudhu baki ta shunno kori
                installment.status = 'cancelled'
                installment.cancelledAt = cancelledAt
                installment.cancelReason = reason
                installment.dueAmount = 0
                await installment.save(option)
            }

            const txBooking = await bookingSchema.findOne({ _id: booking._id, tenantId: req.tenantId }, null, option)
            txBooking.status = 'cancelled'
            txBooking.cancelledAt = cancelledAt
            txBooking.cancelReason = reason
            await txBooking.save(option)

            const txUnit = await unitSchema.findOne({ _id: booking.unitId, tenantId: req.tenantId }, null, option)
            if (txUnit) {
                txUnit.status = 'vacant'
                txUnit.currentPartyId = null
                txUnit.currentLeaseId = null
                txUnit.vacantSince = cancelledAt
                await txUnit.save(option)
            }

            // ====== Booking-er somoy netPayable debit hoyechilo — ekhon baki ta credit die katai.
            // Adaay kora taka credit-ei ache, tai seta advance hisebe theke jabe (refund er jonno).
            if (unpaidTotal > 0) {
                await postEntry({
                    tenantId: req.tenantId,
                    partyId: booking.partyId,
                    date: new Date(),
                    refType: 'reversal',
                    refId: booking._id,
                    refNo: booking.code,
                    particulars: `Booking cancelled — ${booking.code}${reason ? ` (${reason})` : ''}`,
                    particularsBn: `বুকিং বাতিল — ${booking.code}${reason ? ` (${reason})` : ''}`,
                    credit: unpaidTotal,
                    propertyId: booking.propertyId,
                    unitId: booking.unitId,
                    postedBy: req.user._id,
                    source: 'system',
                    session,
                })
            }
        })

        booking.status = 'cancelled'

        emit('booking:cancelled', {
            tenantId: req.tenantId,
            bookingId: booking._id,
            code: booking.code,
            unitId: booking.unitId,
            unitNo: unit?.unitNo,
            partyId: booking.partyId,
            collected,
            reason,
        })

        emit('unit:vacant', {
            tenantId: req.tenantId,
            unitId: booking.unitId,
            unitNo: unit?.unitNo,
            propertyId: booking.propertyId,
            rent: unit?.rent,
            vacantSince: new Date(),
        })

        req.audit = { module: 'pack', action: 'update', documentType: 'booking', documentId: booking._id }

        return res.status(200).send({
            success: true,
            message: req.t('booking.cancelled'),
            // ====== Adaay kora taka ekhon advance hisebe ache — refund korte hobe
            data: { booking, refundable: collected + booking.downPayment },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { getBookings, getBooking, createBooking, handoverBooking, cancelBooking, buildSchedule }
