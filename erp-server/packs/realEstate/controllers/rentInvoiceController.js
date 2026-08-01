const rentInvoiceSchema = require('../models/rentInvoiceSchema')
const leaseSchema = require('../models/leaseSchema')
const partySchema = require('../../../models/partySchema')
const {
    runMonthlyBilling,
    generateInvoice,
    flagOverdue,
    toMonthKey,
} = require('../services/rentInvoiceService')
const { withTransaction } = require('../../../services/transaction')
const { postEntry } = require('../../../services/posting/ledgerPosting')
const {
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../../../services/queryBuilder')
const { daysAgo } = require('../../../services/dateUtils')

// ====== Get Rent Invoices
const getInvoices = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['status', 'month', 'leaseId', 'partyId', 'propertyId', 'unitId']),
        }

        // ?overdue=true → due date pere gache ar taka baki
        if (req.query.overdue === 'true') {
            query.status = { $in: ['unpaid', 'partial'] }
            query.dueDate = { $lt: new Date() }
        }

        if (req.query.from || req.query.to) {
            query.dueDate = query.dueDate || {}
            if (req.query.from) query.dueDate.$gte = new Date(req.query.from)
            if (req.query.to) query.dueDate.$lte = new Date(req.query.to)
        }

        const sortMap = {
            due_asc: { dueDate: 1 },
            due_desc: { dueDate: -1 },
            amount_desc: { totalAmount: -1 },
            oldest: { month: 1 },
        }

        const total = await rentInvoiceSchema.countDocuments(query)
        const invoices = await rentInvoiceSchema
            .find(query)
            .populate('partyId', 'name nameBn phone code language')
            .populate('unitId', 'unitNo floor')
            .populate('propertyId', 'name nameBn code')
            .sort(sortMap[req.query.sort] || { dueDate: -1 })
            .skip(skip)
            .limit(limit)

        // ====== Ei filter-er mot hishab — collection rate dashboard e lage
        const [summary] = await rentInvoiceSchema.aggregate([
            { $match: { ...query, status: { $ne: 'cancelled' } } },
            {
                $group: {
                    _id: null,
                    billed: { $sum: '$totalAmount' },
                    collected: { $sum: '$paidAmount' },
                    outstanding: { $sum: '$dueAmount' },
                },
            },
        ])

        const billed = summary?.billed || 0

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: invoices,
            summary: {
                billed,
                collected: summary?.collected || 0,
                outstanding: summary?.outstanding || 0,
                collectionRate: billed
                    ? Number((((summary?.collected || 0) / billed) * 100).toFixed(1))
                    : 0,
            },
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Invoice
const getInvoice = async (req, res) => {
    try {
        const invoice = await rentInvoiceSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('partyId', 'name nameBn phone code language address')
            .populate('unitId', 'unitNo floor type sizeSqft')
            .populate('propertyId', 'name nameBn code address')
            .populate('leaseId', 'code startDate endDate rent')

        if (!invoice)
            return res.status(404).send({ success: false, message: req.t('rent.notFound') })

        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: invoice })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Ek clicke ei mash-er sob bill. Cron-o eki service call kore — tai duita path e
// eki logic, ar duibar challe-o duplicate hobe na.
const generateMonthlyInvoices = async (req, res) => {
    try {
        const month = req.body.month || toMonthKey(new Date())

        if (!/^\d{4}-\d{2}$/.test(month))
            return res.status(400).send({ success: false, message: req.t('rent.invalidMonth') })

        const result = await runMonthlyBilling({
            tenantId: req.tenantId,
            month,
            // ====== Hate chalale billingDay ashuk ba na ashuk, banabo
            force: true,
        })

        req.audit = {
            module: 'pack',
            action: 'create',
            documentType: 'rentInvoice',
            changes: { month, created: result.created.length, skipped: result.skipped.length },
        }

        return res.status(201).send({
            success: true,
            message: req.t('rent.generated', { count: result.created.length, month }),
            data: {
                month: result.month,
                created: result.created.length,
                skipped: result.skipped,
                failed: result.failed,
                invoices: result.created,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Ekta lease-er ekta mash-er bill hate banano (cron miss korle ba notun lease e)
const generateSingleInvoice = async (req, res) => {
    try {
        const { leaseId, month } = req.body

        if (!leaseId)
            return res.status(400).send({ success: false, message: req.t('rent.leaseRequired') })
        if (!month || !/^\d{4}-\d{2}$/.test(month))
            return res.status(400).send({ success: false, message: req.t('rent.invalidMonth') })

        const lease = await leaseSchema.findOne({ _id: leaseId, tenantId: req.tenantId })
        if (!lease) return res.status(404).send({ success: false, message: req.t('lease.notFound') })

        const exists = await rentInvoiceSchema.findOne({
            tenantId: req.tenantId,
            leaseId,
            month,
        })
        if (exists)
            return res
                .status(400)
                .send({ success: false, message: req.t('rent.alreadyBilled', { month }) })

        const invoice = await withTransaction((session) =>
            generateInvoice({
                tenantId: req.tenantId,
                lease,
                month,
                generatedBy: 'manual',
                session,
            })
        )

        if (!invoice)
            return res
                .status(400)
                .send({ success: false, message: req.t('rent.outsideLeasePeriod', { month }) })

        req.audit = { module: 'pack', documentType: 'rentInvoice', documentId: invoice._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('rent.created'), data: invoice })
    } catch (error) {
        console.log(error)
        if (error.code === 11000)
            return res.status(400).send({ success: false, message: req.t('rent.duplicate') })
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Utility / other charge add kora (বিদ্যুৎ বিল mash e mash e palte)
const updateInvoiceCharges = async (req, res) => {
    try {
        const { utilities, otherCharges, discount, notes } = req.body

        const invoice = await rentInvoiceSchema.findOne({
            _id: req.params.id,
            tenantId: req.tenantId,
        })
        if (!invoice)
            return res.status(404).send({ success: false, message: req.t('rent.notFound') })
        if (invoice.status === 'cancelled')
            return res.status(400).send({ success: false, message: req.t('rent.isCancelled') })

        const before = invoice.totalAmount

        if (utilities !== undefined) invoice.utilities = utilities
        if (otherCharges !== undefined) invoice.otherCharges = otherCharges
        if (discount !== undefined) invoice.discount = Number(discount)
        if (notes !== undefined) invoice.notes = notes

        invoice.recalculate()

        // ====== Taka bosano hoye gele total ta-r niche nama jabe na
        if (invoice.totalAmount < invoice.paidAmount)
            return res
                .status(400)
                .send({ success: false, message: req.t('rent.belowPaid', { paid: invoice.paidAmount }) })

        await invoice.save()

        // ====== Total palte gele ledger-eo pothokko post korte hobe, na hole balance mile na
        const delta = invoice.totalAmount - before
        if (delta !== 0) {
            await postEntry({
                tenantId: req.tenantId,
                partyId: invoice.partyId,
                date: new Date(),
                refType: 'adjustment',
                refId: invoice._id,
                refNo: invoice.code,
                particulars: `Charge adjustment — ${invoice.code}`,
                particularsBn: `চার্জ সংশোধন — ${invoice.code}`,
                debit: delta > 0 ? delta : 0,
                credit: delta < 0 ? Math.abs(delta) : 0,
                propertyId: invoice.propertyId,
                unitId: invoice.unitId,
                postedBy: req.user._id,
            })
        }

        req.audit = { module: 'pack', documentType: 'rentInvoice', documentId: invoice._id }

        return res.status(200).send({
            success: true,
            message: req.t('rent.updated'),
            data: { invoice, adjustment: delta },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Cancel Invoice — taka bosa thakle cancel kora jabe na, age payment cancel korte hobe
const cancelInvoice = async (req, res) => {
    try {
        const { reason } = req.body

        const invoice = await rentInvoiceSchema.findOne({
            _id: req.params.id,
            tenantId: req.tenantId,
        })
        if (!invoice)
            return res.status(404).send({ success: false, message: req.t('rent.notFound') })
        if (invoice.status === 'cancelled')
            return res.status(400).send({ success: false, message: req.t('rent.alreadyCancelled') })
        if (invoice.paidAmount > 0)
            return res.status(400).send({ success: false, message: req.t('rent.hasPayment') })

        const amount = invoice.totalAmount

        invoice.status = 'cancelled'
        invoice.cancelledAt = new Date()
        invoice.cancelReason = reason
        invoice.dueAmount = 0
        await invoice.save()

        // ====== Debit chilo → ekhon credit die katiye dei
        await postEntry({
            tenantId: req.tenantId,
            partyId: invoice.partyId,
            date: new Date(),
            refType: 'reversal',
            refId: invoice._id,
            refNo: invoice.code,
            particulars: `Invoice cancelled — ${invoice.code}${reason ? ` (${reason})` : ''}`,
            particularsBn: `বিল বাতিল — ${invoice.code}${reason ? ` (${reason})` : ''}`,
            credit: amount,
            propertyId: invoice.propertyId,
            unitId: invoice.unitId,
            postedBy: req.user._id,
            source: 'system',
        })

        req.audit = {
            module: 'pack',
            action: 'update',
            documentType: 'rentInvoice',
            documentId: invoice._id,
        }

        return res
            .status(200)
            .send({ success: true, message: req.t('rent.cancelled'), data: invoice })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Arrears — kar koto baki, koto din dhore. Collections agent (Phase 9) ei view-i use korbe.
const getArrears = async (req, res) => {
    try {
        const asOf = req.query.asOf ? new Date(req.query.asOf) : new Date()

        const rows = await rentInvoiceSchema.aggregate([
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
                    invoiceCount: { $sum: 1 },
                    oldestDueDate: { $min: '$dueDate' },
                    months: { $push: '$month' },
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

        const data = rows.map((row) => ({
            party: partyMap[String(row._id)] || null,
            totalDue: row.totalDue,
            invoiceCount: row.invoiceCount,
            oldestDueDate: row.oldestDueDate,
            daysOverdue: daysAgo(row.oldestDueDate, asOf),
            months: row.months.sort(),
            // ====== Aging bucket — standard AR report
            bucket: (() => {
                const days = daysAgo(row.oldestDueDate, asOf)
                if (days <= 30) return '0-30'
                if (days <= 60) return '31-60'
                if (days <= 90) return '61-90'
                return '90+'
            })(),
        }))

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

// ====== Overdue flag + event fire (collections agent trigger)
const runOverdueScan = async (req, res) => {
    try {
        const result = await flagOverdue({ tenantId: req.tenantId })

        return res.status(200).send({
            success: true,
            message: req.t('rent.overdueScanned', { count: result.count }),
            data: { count: result.count },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = {
    getInvoices,
    getInvoice,
    generateMonthlyInvoices,
    generateSingleInvoice,
    updateInvoiceCharges,
    cancelInvoice,
    getArrears,
    runOverdueScan,
}
