const leaseSchema = require('../models/leaseSchema')
const rentInvoiceSchema = require('../models/rentInvoiceSchema')
const { nextNumber } = require('../../../services/docNumber')
const { withTransaction, sessionOption } = require('../../../services/transaction')
const { postEntry } = require('../../../services/posting/ledgerPosting')
const { postRentInvoice } = require('../../../services/posting/journalPosting')
const { emit } = require('../../../services/automation/eventBus')
const {
    toUtcMidnight,
    inclusiveDays,
    daysInMonth,
    toMonthKey,
    parseMonthKey: parseMonth,
    daysAgo,
    daysUntil,
} = require('../../../services/dateUtils')

// ====== Mashik ভাড়ার বিল toiri.
// Cron protidin chalabe — je lease-er billingDay chole gache ar oi mash-er bill nai,
// shudhu sei gulor bill hobe. Tai ek din cron miss holeo porer din nije-i thik hoye jay.

const MONTH_NAMES_BN = [
    'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
    'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
]
const MONTH_NAMES_EN = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
]

// ====== Lease mash-er majhkhane shuru ba shesh hole puro mash-er bhaRa neoya onnay —
// koto din chilo sei onujayi hishab hoy.
// Din gona inclusiveDays() die — raw millisecond diff timezone-e vange (dateUtils dekho).
const proRate = (lease, year, monthIndex) => {
    const total = daysInMonth(year, monthIndex)
    const monthStart = new Date(year, monthIndex, 1)
    const monthEnd = new Date(year, monthIndex, total)

    const leaseStart = new Date(lease.startDate)
    const leaseEnd = new Date(lease.endDate)

    const start = toUtcMidnight(leaseStart) > toUtcMidnight(monthStart) ? leaseStart : monthStart
    const end = toUtcMidnight(leaseEnd) < toUtcMidnight(monthEnd) ? leaseEnd : monthEnd

    const days = toUtcMidnight(end) < toUtcMidnight(start) ? 0 : inclusiveDays(start, end)

    return {
        periodFrom: start,
        periodTo: end,
        days,
        factor: days >= total ? 1 : days / total,
    }
}

// ====== Ekta lease-er ekta mash-er bill
const generateInvoice = async ({ tenantId, lease, month, generatedBy = 'auto', session = null }) => {
    const { year, monthIndex } = parseMonth(month)
    const { periodFrom, periodTo, days, factor } = proRate(lease, year, monthIndex)

    if (days <= 0) return null

    const dueDate = new Date(year, monthIndex, Math.min(lease.dueDay || 10, daysInMonth(year, monthIndex)))

    const rent = Math.round(lease.rent * factor)
    const serviceCharge = Math.round(lease.serviceCharge * factor)

    const code = await nextNumber({ tenantId, prefix: 'RENT', yearly: true, session })

    const invoice = new rentInvoiceSchema({
        tenantId,
        code,
        leaseId: lease._id,
        propertyId: lease.propertyId,
        unitId: lease.unitId,
        partyId: lease.partyId,
        month,
        periodFrom,
        periodTo,
        dueDate,
        rent,
        serviceCharge,
        generatedBy,
        // ====== Pro-rated hole notes e keno kom, seta likhe rakhi
        notes: factor < 1 ? `Pro-rated for ${days} day(s)` : undefined,
    })

    invoice.recalculate()
    await invoice.save(sessionOption(session))

    // ====== Double-entry journal: Dr Receivable, Cr Rent/Service/Utility income
    await postRentInvoice({ tenantId, invoice, session })

    // ====== Bill = party amader taka dibe → debit
    await postEntry({
        tenantId,
        partyId: lease.partyId,
        date: periodFrom,
        refType: 'rentInvoice',
        refId: invoice._id,
        refNo: code,
        particulars: `Rent — ${MONTH_NAMES_EN[monthIndex]} ${year}`,
        particularsBn: `ভাড়া — ${MONTH_NAMES_BN[monthIndex]} ${year}`,
        debit: invoice.totalAmount,
        propertyId: lease.propertyId,
        unitId: lease.unitId,
        source: generatedBy === 'auto' ? 'system' : 'manual',
        session,
    })

    return invoice
}

// ====== Ek tenant-er jonno ek mash-er sob bill.
// Idempotent — duibar challe-o duita bill hobe na (unique index + agei check)
const runMonthlyBilling = async ({ tenantId, month, asOf = new Date(), force = false }) => {
    const monthKey = month || toMonthKey(asOf)
    const { year, monthIndex } = parseMonth(monthKey)

    const monthStart = new Date(year, monthIndex, 1)
    const monthEnd = new Date(year, monthIndex, daysInMonth(year, monthIndex), 23, 59, 59)

    // ====== Ei mash-e cholte thaka sob lease
    const leases = await leaseSchema.find({
        tenantId,
        status: 'active',
        startDate: { $lte: monthEnd },
        endDate: { $gte: monthStart },
    })

    // ====== Kar kar bill agei hoye gache
    const existing = await rentInvoiceSchema
        .find({ tenantId, month: monthKey })
        .select('leaseId')
    const done = new Set(existing.map((item) => String(item.leaseId)))

    const created = []
    const skipped = []
    const failed = []

    for (const lease of leases) {
        if (done.has(String(lease._id))) {
            skipped.push({ leaseId: lease._id, code: lease.code, reason: 'alreadyBilled' })
            continue
        }

        // ====== billingDay ashar age bill toiri kori na (force chara)
        if (!force && asOf.getDate() < (lease.billingDay || 1) && toMonthKey(asOf) === monthKey) {
            skipped.push({ leaseId: lease._id, code: lease.code, reason: 'notYetDue' })
            continue
        }

        try {
            const invoice = await withTransaction((session) =>
                generateInvoice({ tenantId, lease, month: monthKey, session })
            )

            if (!invoice) {
                skipped.push({ leaseId: lease._id, code: lease.code, reason: 'zeroDays' })
                continue
            }

            created.push(invoice)

            emit('rent:invoiced', {
                tenantId,
                invoiceId: invoice._id,
                code: invoice.code,
                leaseId: lease._id,
                partyId: lease.partyId,
                unitId: lease.unitId,
                propertyId: lease.propertyId,
                month: monthKey,
                amount: invoice.totalAmount,
                dueDate: invoice.dueDate,
            })
        } catch (error) {
            // ====== Ekta lease fail korle baki gulo atkabe na
            console.log(`Billing failed for lease ${lease.code}:`, error.message)
            failed.push({ leaseId: lease._id, code: lease.code, error: error.message })
        }
    }

    return { month: monthKey, created, skipped, failed }
}

// ====== Due date pere gele overdue mark + event (collections agent Phase 9 ei event dhorbe)
const flagOverdue = async ({ tenantId, asOf = new Date() }) => {
    const overdue = await rentInvoiceSchema
        .find({
            tenantId,
            status: { $in: ['unpaid', 'partial'] },
            dueDate: { $lt: asOf },
        })
        .populate('partyId', 'name nameBn phone language')
        .populate('unitId', 'unitNo')

    overdue.forEach((invoice) => {
        const daysOverdue = daysAgo(invoice.dueDate, asOf)

        emit('rent:overdue', {
            tenantId,
            invoiceId: invoice._id,
            code: invoice.code,
            partyId: invoice.partyId?._id,
            partyName: invoice.partyId?.name,
            partyPhone: invoice.partyId?.phone,
            partyLanguage: invoice.partyId?.language,
            unitNo: invoice.unitId?.unitNo,
            month: invoice.month,
            dueAmount: invoice.dueAmount,
            dueDate: invoice.dueDate,
            daysOverdue,
        })
    })

    return { count: overdue.length, invoices: overdue }
}

// ====== Chukti shesh hoye gele status 'expired' — vacancy prediction (Phase 6) ei ta dekhe
const expireFinishedLeases = async ({ tenantId, asOf = new Date() }) => {
    const finished = await leaseSchema.find({
        tenantId,
        status: 'active',
        endDate: { $lt: asOf },
    })

    for (const lease of finished) {
        lease.status = 'expired'
        await lease.save()

        emit('lease:expired', {
            tenantId,
            leaseId: lease._id,
            code: lease.code,
            unitId: lease.unitId,
            partyId: lease.partyId,
            endDate: lease.endDate,
        })
    }

    return { count: finished.length }
}

// ====== Shesh howar age alert — renewal agent (Phase 9) ei event e kaj kore
const flagExpiringLeases = async ({ tenantId, withinDays = 30, asOf = new Date() }) => {
    const until = new Date(asOf.getTime() + withinDays * 24 * 60 * 60 * 1000)

    const expiring = await leaseSchema
        .find({ tenantId, status: 'active', endDate: { $gte: asOf, $lte: until } })
        .populate('partyId', 'name phone language')
        .populate('unitId', 'unitNo rent')

    expiring.forEach((lease) => {
        emit('lease:expiring', {
            tenantId,
            leaseId: lease._id,
            code: lease.code,
            partyId: lease.partyId?._id,
            partyName: lease.partyId?.name,
            unitId: lease.unitId?._id,
            unitNo: lease.unitId?.unitNo,
            propertyId: lease.propertyId,
            endDate: lease.endDate,
            daysLeft: daysUntil(lease.endDate, asOf),
            rent: lease.rent,
        })
    })

    return { count: expiring.length, leases: expiring }
}

module.exports = {
    generateInvoice,
    runMonthlyBilling,
    flagOverdue,
    expireFinishedLeases,
    flagExpiringLeases,
    toMonthKey,
    proRate,
}
