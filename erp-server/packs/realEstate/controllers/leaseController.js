const leaseSchema = require('../models/leaseSchema')
const unitSchema = require('../models/unitSchema')
const propertySchema = require('../models/propertySchema')
const rentInvoiceSchema = require('../models/rentInvoiceSchema')
const partySchema = require('../../../models/partySchema')
const paymentSchema = require('../../../models/paymentSchema')
const { nextNumber } = require('../../../services/docNumber')
const { withTransaction, sessionOption } = require('../../../services/transaction')
const { postEntry } = require('../../../services/posting/ledgerPosting')
const { postLeaseAdvance } = require('../../../services/posting/journalPosting')
const { emit } = require('../../../services/automation/eventBus')
const {
    buildSearch,
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../../../services/queryBuilder')

// ====== Get Leases
const getLeases = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)
        const search = buildSearch(req.query.search, ['code'])

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['status', 'propertyId', 'unitId', 'partyId']),
            ...(search || {}),
        }

        // ?expiringInDays=30 → jader chukti shesh hoye ashche (vacancy prediction er base)
        if (req.query.expiringInDays) {
            const until = new Date(Date.now() + Number(req.query.expiringInDays) * 24 * 60 * 60 * 1000)
            query.status = 'active'
            query.endDate = { $lte: until, $gte: new Date() }
        }

        const sortMap = {
            ending_soon: { endDate: 1 },
            rent_desc: { rent: -1 },
            newest: { createdAt: -1 },
        }

        const total = await leaseSchema.countDocuments(query)
        const leases = await leaseSchema
            .find(query)
            .populate('partyId', 'name nameBn phone code language dueBalance')
            .populate('unitId', 'unitNo floor type code')
            .populate('propertyId', 'name nameBn code')
            .sort(sortMap[req.query.sort] || { createdAt: -1 })
            .skip(skip)
            .limit(limit)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: leases,
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Lease — sathe ei lease-er sob bill ar summary
const getLease = async (req, res) => {
    try {
        const lease = await leaseSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('partyId', 'name nameBn phone code language dueBalance advanceBalance')
            .populate('unitId', 'unitNo floor type code sizeSqft')
            .populate('propertyId', 'name nameBn code address')

        if (!lease) return res.status(404).send({ success: false, message: req.t('lease.notFound') })

        const invoices = await rentInvoiceSchema
            .find({ tenantId: req.tenantId, leaseId: lease._id })
            .sort({ month: -1 })

        const billed = invoices.reduce((sum, item) => sum + item.totalAmount, 0)
        const collected = invoices.reduce((sum, item) => sum + item.paidAmount, 0)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                lease,
                invoices,
                summary: {
                    totalInvoices: invoices.length,
                    billed,
                    collected,
                    outstanding: billed - collected,
                    collectionRate: billed ? Number(((collected / billed) * 100).toFixed(1)) : 0,
                },
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Create Lease — unit occupied kora, advance ledger e post kora, sob ek transaction e
const createLease = async (req, res) => {
    try {
        const {
            unitId,
            partyId,
            startDate,
            endDate,
            rent,
            serviceCharge,
            advanceMonths,
            advanceAmount,
            securityDeposit,
            billingDay,
            dueDay,
            escalation,
            collectAdvance,
            advanceMethod,
            advanceReference,
            notes,
        } = req.body

        if (!unitId) return res.status(400).send({ success: false, message: req.t('lease.unitRequired') })
        if (!partyId) return res.status(400).send({ success: false, message: req.t('lease.partyRequired') })
        if (!startDate || !endDate)
            return res.status(400).send({ success: false, message: req.t('lease.datesRequired') })

        const from = new Date(startDate)
        const to = new Date(endDate)
        if (to <= from)
            return res.status(400).send({ success: false, message: req.t('lease.endBeforeStart') })

        const unit = await unitSchema.findOne({ _id: unitId, tenantId: req.tenantId, isActive: true })
        if (!unit) return res.status(404).send({ success: false, message: req.t('unit.notFound') })
        if (unit.status !== 'vacant')
            return res
                .status(400)
                .send({ success: false, message: req.t('lease.unitNotVacant', { unitNo: unit.unitNo }) })

        const party = await partySchema.findOne({ _id: partyId, tenantId: req.tenantId, isActive: true })
        if (!party) return res.status(404).send({ success: false, message: req.t('party.notFound') })

        const property = await propertySchema.findOne({ _id: unit.propertyId, tenantId: req.tenantId })

        // ====== Rent na dile unit-er rent, seta-o na thakle error
        const finalRent = rent !== undefined ? Number(rent) : unit.rent
        if (!finalRent || finalRent <= 0)
            return res.status(400).send({ success: false, message: req.t('lease.rentRequired') })

        const finalService = serviceCharge !== undefined ? Number(serviceCharge) : unit.serviceCharge
        const finalAdvance = Number(advanceAmount || 0)
        const finalDeposit = Number(securityDeposit || 0)

        const result = await withTransaction(async (session) => {
            const option = sessionOption(session)

            const code = await nextNumber({
                tenantId: req.tenantId,
                prefix: 'LEASE',
                yearly: true,
                session,
            })

            const [lease] = await leaseSchema.create(
                [
                    {
                        tenantId: req.tenantId,
                        code,
                        propertyId: unit.propertyId,
                        unitId: unit._id,
                        partyId: party._id,
                        startDate: from,
                        endDate: to,
                        rent: finalRent,
                        serviceCharge: finalService,
                        advanceMonths: advanceMonths || 0,
                        advanceAmount: finalAdvance,
                        securityDeposit: finalDeposit,
                        billingDay: billingDay || 1,
                        dueDay: dueDay || 10,
                        escalation,
                        status: 'active',
                        notes,
                    },
                ],
                option
            )

            // ====== Je doc gulo ekhane bodlabe, segulo EKHANEI session soho load kori.
            // Baire load kora doc retry-te chupchap save hoy na (transaction.js dekho).
            const txUnit = await unitSchema.findOne({ _id: unit._id, tenantId: req.tenantId }, null, option)
            const txParty = await partySchema.findOne({ _id: party._id, tenantId: req.tenantId }, null, option)

            // ====== Unit occupied — ei ekmatro jaigha jekhane unit.status palte pare
            txUnit.status = 'occupied'
            txUnit.currentLeaseId = lease._id
            txUnit.currentPartyId = txParty._id
            txUnit.vacantSince = null
            await txUnit.save(option)

            // ====== Party ke bhaRatia hisebe mark kori (age na thakle)
            if (!txParty.type.includes('tenant')) {
                txParty.type.push('tenant')
                await txParty.save(option)
            }

            let payment = null

            // ====== Advance + deposit ekhon-i neoya hole payment + ledger credit
            const upfront = finalAdvance + finalDeposit
            if (collectAdvance && upfront > 0) {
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
                            date: from,
                            amount: upfront,
                            method: advanceMethod || 'cash',
                            reference: advanceReference,
                            allocations: [],
                            // ====== Kono bill e boshe nai — puro ta advance
                            unallocatedAmount: upfront,
                            propertyId: unit.propertyId,
                            unitId: unit._id,
                            receivedBy: req.user._id,
                        },
                    ],
                    option
                )

                await postEntry({
                    tenantId: req.tenantId,
                    partyId: party._id,
                    date: from,
                    refType: 'payment',
                    refId: payment._id,
                    refNo: payCode,
                    particulars: `Advance & security deposit — ${unit.unitNo}`,
                    particularsBn: `অগ্রিম ও জামানত — ${unit.unitNo}`,
                    credit: upfront,
                    propertyId: unit.propertyId,
                    unitId: unit._id,
                    postedBy: req.user._id,
                    session,
                })

                // ====== Double-entry: Dr Cash, Cr Tenant Advance + Security Deposit.
                // Advance/jamanat AY noy — pore ferot ba adjust hobe, tai liability.
                await postLeaseAdvance({
                    tenantId: req.tenantId,
                    payment,
                    advanceAmount: finalAdvance,
                    securityDeposit: finalDeposit,
                    postedBy: req.user._id,
                    session,
                })
            }

            return { lease, payment }
        })

        emit('lease:created', {
            tenantId: req.tenantId,
            leaseId: result.lease._id,
            code: result.lease.code,
            unitId: unit._id,
            unitNo: unit.unitNo,
            partyId: party._id,
            partyName: party.name,
            propertyId: unit.propertyId,
            propertyName: property?.name,
            rent: finalRent,
        })

        req.audit = { module: 'pack', documentType: 'lease', documentId: result.lease._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('lease.created'), data: result })
    } catch (error) {
        console.log(error)
        if (error.code === 11000)
            return res.status(400).send({ success: false, message: req.t('lease.duplicate') })
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Update Lease — active lease-er taka-poysar shortho palte deoya jabe na
const updateLease = async (req, res) => {
    try {
        const lease = await leaseSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!lease) return res.status(404).send({ success: false, message: req.t('lease.notFound') })

        if (['terminated', 'renewed'].includes(lease.status))
            return res.status(400).send({ success: false, message: req.t('lease.notEditable') })

        // ====== Bill toiri hoye gele rent palte deoya jabe na — purono bill mile jabe na
        const invoiceCount = await rentInvoiceSchema.countDocuments({
            tenantId: req.tenantId,
            leaseId: lease._id,
            status: { $ne: 'cancelled' },
        })

        const editable = invoiceCount
            ? ['endDate', 'billingDay', 'dueDay', 'escalation', 'notes']
            : [
                  'startDate',
                  'endDate',
                  'rent',
                  'serviceCharge',
                  'advanceMonths',
                  'advanceAmount',
                  'securityDeposit',
                  'billingDay',
                  'dueDay',
                  'escalation',
                  'notes',
              ]

        const blocked = Object.keys(req.body).filter(
            (key) => !editable.includes(key) && ['rent', 'serviceCharge', 'startDate'].includes(key)
        )
        if (blocked.length)
            return res
                .status(400)
                .send({ success: false, message: req.t('lease.lockedAfterBilling', { count: invoiceCount }) })

        editable.forEach((field) => {
            if (req.body[field] !== undefined) lease[field] = req.body[field]
        })

        if (new Date(lease.endDate) <= new Date(lease.startDate))
            return res.status(400).send({ success: false, message: req.t('lease.endBeforeStart') })

        await lease.save()

        req.audit = { module: 'pack', documentType: 'lease', documentId: lease._id }

        return res.status(200).send({ success: true, message: req.t('lease.updated'), data: lease })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Terminate — unit khali hoy, ekhan thekei vacantSince gona shuru (Phase 6)
const terminateLease = async (req, res) => {
    try {
        const { reason, terminationDate } = req.body

        const lease = await leaseSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!lease) return res.status(404).send({ success: false, message: req.t('lease.notFound') })
        if (lease.status !== 'active')
            return res.status(400).send({ success: false, message: req.t('lease.notActive') })

        const unit = await unitSchema.findOne({ _id: lease.unitId, tenantId: req.tenantId })
        const party = await partySchema.findOne({ _id: lease.partyId, tenantId: req.tenantId })

        const outstanding = await rentInvoiceSchema.aggregate([
            {
                $match: {
                    tenantId: req.tenantId,
                    leaseId: lease._id,
                    status: { $in: ['unpaid', 'partial'] },
                },
            },
            { $group: { _id: null, due: { $sum: '$dueAmount' } } },
        ])
        const dueAmount = outstanding[0]?.due || 0

        const terminatedAt = terminationDate ? new Date(terminationDate) : new Date()

        await withTransaction(async (session) => {
            const option = sessionOption(session)

            // ====== Retry-safe: bodlabe emon doc EKHANEI load kori (transaction.js dekho)
            const txLease = await leaseSchema.findOne({ _id: lease._id, tenantId: req.tenantId }, null, option)
            txLease.status = 'terminated'
            txLease.terminatedAt = terminatedAt
            txLease.terminationReason = reason
            await txLease.save(option)

            const txUnit = await unitSchema.findOne({ _id: lease.unitId, tenantId: req.tenantId }, null, option)
            if (txUnit) {
                txUnit.status = 'vacant'
                txUnit.currentLeaseId = null
                txUnit.currentPartyId = null
                txUnit.vacantSince = terminatedAt
                await txUnit.save(option)
            }
        })

        lease.status = 'terminated'
        lease.terminatedAt = terminatedAt

        emit('lease:terminated', {
            tenantId: req.tenantId,
            leaseId: lease._id,
            code: lease.code,
            unitId: lease.unitId,
            unitNo: unit?.unitNo,
            partyId: lease.partyId,
            partyName: party?.name,
            propertyId: lease.propertyId,
            outstandingDue: dueAmount,
            reason,
        })

        emit('unit:vacant', {
            tenantId: req.tenantId,
            unitId: lease.unitId,
            unitNo: unit?.unitNo,
            propertyId: lease.propertyId,
            rent: unit?.rent,
            vacantSince: lease.terminatedAt,
        })

        req.audit = { module: 'pack', action: 'update', documentType: 'lease', documentId: lease._id }

        return res.status(200).send({
            success: true,
            message: req.t('lease.terminated'),
            // ====== Baki taka thakle UI-te warning dekhabe, kintu terminate atkabo na
            data: { lease, outstandingDue: dueAmount, partyDueBalance: party?.dueBalance || 0 },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Renew — purono lease bondho, notun lease chalu, dutoi chain e jora
const renewLease = async (req, res) => {
    try {
        const { endDate, rent, serviceCharge, applyEscalation, notes } = req.body

        const lease = await leaseSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!lease) return res.status(404).send({ success: false, message: req.t('lease.notFound') })
        if (!['active', 'expired'].includes(lease.status))
            return res.status(400).send({ success: false, message: req.t('lease.notRenewable') })

        const unit = await unitSchema.findOne({ _id: lease.unitId, tenantId: req.tenantId })

        // ====== Notun lease purono ta shesh howar por din theke shuru
        const newStart = new Date(lease.endDate)
        newStart.setDate(newStart.getDate() + 1)

        const newEnd = endDate ? new Date(endDate) : new Date(newStart)
        if (!endDate) newEnd.setFullYear(newEnd.getFullYear() + 1)

        if (newEnd <= newStart)
            return res.status(400).send({ success: false, message: req.t('lease.endBeforeStart') })

        // ====== Rent — hate dile seta, na hole escalation, na hole age-r moto
        let newRent = lease.rent
        if (rent !== undefined) newRent = Number(rent)
        else if (applyEscalation && lease.escalation?.percent)
            newRent = Math.round(lease.rent * (1 + lease.escalation.percent / 100))

        const result = await withTransaction(async (session) => {
            const option = sessionOption(session)

            const code = await nextNumber({
                tenantId: req.tenantId,
                prefix: 'LEASE',
                yearly: true,
                session,
            })

            const [renewed] = await leaseSchema.create(
                [
                    {
                        tenantId: req.tenantId,
                        code,
                        propertyId: lease.propertyId,
                        unitId: lease.unitId,
                        partyId: lease.partyId,
                        startDate: newStart,
                        endDate: newEnd,
                        rent: newRent,
                        serviceCharge:
                            serviceCharge !== undefined ? Number(serviceCharge) : lease.serviceCharge,
                        advanceMonths: lease.advanceMonths,
                        advanceAmount: lease.advanceAmount,
                        securityDeposit: lease.securityDeposit,
                        billingDay: lease.billingDay,
                        dueDay: lease.dueDay,
                        escalation: lease.escalation,
                        status: 'active',
                        renewedFromId: lease._id,
                        notes,
                    },
                ],
                option
            )

            // ====== Retry-safe: bodlabe emon doc EKHANEI load kori (transaction.js dekho)
            const txLease = await leaseSchema.findOne({ _id: lease._id, tenantId: req.tenantId }, null, option)
            txLease.status = 'renewed'
            txLease.renewedToId = renewed._id
            await txLease.save(option)

            const txUnit = await unitSchema.findOne({ _id: lease.unitId, tenantId: req.tenantId }, null, option)
            if (txUnit) {
                txUnit.currentLeaseId = renewed._id
                await txUnit.save(option)
            }

            return renewed
        })

        lease.status = 'renewed'

        emit('lease:renewed', {
            tenantId: req.tenantId,
            leaseId: result._id,
            previousLeaseId: lease._id,
            code: result.code,
            unitId: lease.unitId,
            unitNo: unit?.unitNo,
            partyId: lease.partyId,
            oldRent: lease.rent,
            newRent,
        })

        req.audit = { module: 'pack', documentType: 'lease', documentId: result._id }

        return res.status(201).send({
            success: true,
            message: req.t('lease.renewed'),
            data: { lease: result, previous: lease, rentChange: newRent - lease.rent },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { getLeases, getLease, createLease, updateLease, terminateLease, renewLease }
