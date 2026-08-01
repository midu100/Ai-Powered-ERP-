const reminderSchema = require('../models/reminderSchema')
const expenseSchema = require('../models/expenseSchema')
const { getPackModels } = require('../packs')
const { addDays, daysUntil, daysAgo } = require('./dateUtils')
const { emit } = require('./automation/eventBus')

// ====== AI Reminder scanner (Feature #16).
// Cron protidin chalay. Protita reminder-er ekta unique `key` ache, tai ek jinis-er
// jonno protidin notun reminder toiri hoy na — thakle sudhu update hoy.

const SEVERITY_RANK = { high: 3, medium: 2, low: 1 }

const upsert = async ({ tenantId, key, severity = 'medium', ...rest }) => {
    return reminderSchema.findOneAndUpdate(
        { tenantId, key },
        {
            $set: {
                tenantId,
                key,
                severity,
                // ====== findOneAndUpdate query middleware — document pre('validate') hook
                // ekhane chole na, tai rank ta ekhanei boshate hobe
                severityRank: SEVERITY_RANK[severity] || 2,
                ...rest,
            },
        },
        { upsert: true, returnDocument: 'after' }
    )
}

// ====== Bhara due / bokeya
const scanRentDue = async ({ tenantId, aheadDays = 5, asOf = new Date() }) => {
    const { rentInvoiceSchema } = getPackModels()
    if (!rentInvoiceSchema) return []

    const until = addDays(asOf, aheadDays)

    const invoices = await rentInvoiceSchema
        .find({ tenantId, status: { $in: ['unpaid', 'partial'] }, dueDate: { $lte: until } })
        .populate('partyId', 'name nameBn phone language')
        .populate('unitId', 'unitNo')
        .lean()

    const created = []
    for (const invoice of invoices) {
        const overdue = new Date(invoice.dueDate) < asOf

        created.push(
            await upsert({
                tenantId,
                key: `rentDue:${invoice._id}`,
                type: 'rentDue',
                titleKey: overdue ? 'reminder.rentOverdue' : 'reminder.rentDueSoon',
                values: {
                    name: invoice.partyId?.name,
                    unitNo: invoice.unitId?.unitNo,
                    amount: invoice.dueAmount,
                    days: overdue ? daysAgo(invoice.dueDate, asOf) : daysUntil(invoice.dueDate, asOf),
                    month: invoice.month,
                },
                dueDate: invoice.dueDate,
                severity: overdue ? 'high' : 'medium',
                amount: invoice.dueAmount,
                partyId: invoice.partyId?._id,
                refType: 'rentInvoice',
                refId: invoice._id,
            })
        )
    }

    return created
}

// ====== Kisti due
const scanInstallmentDue = async ({ tenantId, aheadDays = 7, asOf = new Date() }) => {
    const { installmentSchema } = getPackModels()
    if (!installmentSchema) return []

    const until = addDays(asOf, aheadDays)

    const installments = await installmentSchema
        .find({ tenantId, status: { $in: ['unpaid', 'partial'] }, dueDate: { $lte: until } })
        .populate('partyId', 'name nameBn phone')
        .populate('unitId', 'unitNo')
        .lean()

    const created = []
    for (const installment of installments) {
        const overdue = new Date(installment.dueDate) < asOf

        created.push(
            await upsert({
                tenantId,
                key: `installmentDue:${installment._id}`,
                type: 'installmentDue',
                titleKey: overdue ? 'reminder.installmentOverdue' : 'reminder.installmentDueSoon',
                values: {
                    name: installment.partyId?.name,
                    unitNo: installment.unitId?.unitNo,
                    amount: installment.dueAmount,
                    no: installment.installmentNo,
                    days: overdue ? daysAgo(installment.dueDate, asOf) : daysUntil(installment.dueDate, asOf),
                },
                dueDate: installment.dueDate,
                severity: overdue ? 'high' : 'medium',
                amount: installment.dueAmount,
                partyId: installment.partyId?._id,
                refType: 'installment',
                refId: installment._id,
            })
        )
    }

    return created
}

// ====== Chukti shesh hoye ashche
const scanLeaseExpiry = async ({ tenantId, aheadDays = 45, asOf = new Date() }) => {
    const { leaseSchema } = getPackModels()
    if (!leaseSchema) return []

    const until = addDays(asOf, aheadDays)

    const leases = await leaseSchema
        .find({ tenantId, status: 'active', endDate: { $gte: asOf, $lte: until } })
        .populate('partyId', 'name nameBn phone')
        .populate('unitId', 'unitNo')
        .lean()

    const created = []
    for (const lease of leases) {
        created.push(
            await upsert({
                tenantId,
                key: `leaseExpiring:${lease._id}`,
                type: 'leaseExpiring',
                titleKey: 'reminder.leaseExpiring',
                values: {
                    name: lease.partyId?.name,
                    unitNo: lease.unitId?.unitNo,
                    days: daysUntil(lease.endDate, asOf),
                    rent: lease.rent,
                },
                dueDate: lease.endDate,
                severity: daysUntil(lease.endDate, asOf) <= 15 ? 'high' : 'medium',
                amount: lease.rent,
                partyId: lease.partyId?._id,
                refType: 'lease',
                refId: lease._id,
            })
        )
    }

    return created
}

// ====== Na deoya bill
const scanUnpaidBills = async ({ tenantId, asOf = new Date() }) => {
    const bills = await expenseSchema
        .find({ tenantId, status: 'posted', isPaid: false })
        .populate('partyId', 'name nameBn')
        .lean()

    const created = []
    for (const bill of bills) {
        created.push(
            await upsert({
                tenantId,
                key: `unpaidBill:${bill._id}`,
                type: 'custom',
                titleKey: 'reminder.unpaidBill',
                values: { title: bill.title, amount: bill.amount, vendor: bill.partyId?.name },
                dueDate: bill.date,
                severity: 'medium',
                amount: bill.amount,
                partyId: bill.partyId?._id,
                refType: 'expense',
                refId: bill._id,
            })
        )
    }

    return created
}

// ====== VAT / Tax deadline — Bangladesh e Mushak protita mash-er 15 tarikh
const scanTaxDeadline = async ({ tenantId, asOf = new Date() }) => {
    const deadline = new Date(asOf.getFullYear(), asOf.getMonth(), 15)
    // ====== 15 tarikh pere gele porer mash-er ta
    if (asOf.getDate() > 15) deadline.setMonth(deadline.getMonth() + 1)

    const monthKey = `${deadline.getFullYear()}-${String(deadline.getMonth() + 1).padStart(2, '0')}`

    return [
        await upsert({
            tenantId,
            key: `vatDeadline:${monthKey}`,
            type: 'vatDeadline',
            titleKey: 'reminder.vatDeadline',
            values: { days: daysUntil(deadline, asOf), month: monthKey },
            dueDate: deadline,
            severity: daysUntil(deadline, asOf) <= 3 ? 'high' : 'low',
        }),
    ]
}

// ====== Sob scanner ek shathe — cron ei ta dake
const scanAll = async ({ tenantId, asOf = new Date() }) => {
    const scanners = [
        { key: 'rentDue', run: scanRentDue },
        { key: 'installmentDue', run: scanInstallmentDue },
        { key: 'leaseExpiry', run: scanLeaseExpiry },
        { key: 'unpaidBills', run: scanUnpaidBills },
        { key: 'taxDeadline', run: scanTaxDeadline },
    ]

    const created = []
    for (const scanner of scanners) {
        try {
            created.push(...(await scanner.run({ tenantId, asOf })))
        } catch (error) {
            console.log(`[reminder] ${scanner.key} failed:`, error.message)
        }
    }

    // ====== Je jinis gulo mite gache, oi reminder gulo bondho kore dei
    await closeResolved({ tenantId })

    if (created.length) {
        emit('reminder:generated', { tenantId, count: created.length })
    }

    return { count: created.length, reminders: created }
}

// ====== Bill shodh hoye gele ba chukti nobayon holen reminder-ta ar dorkar nai
const closeResolved = async ({ tenantId }) => {
    const { rentInvoiceSchema, installmentSchema, leaseSchema } = getPackModels()

    const pending = await reminderSchema.find({ tenantId, status: 'pending' }).lean()
    let closed = 0

    for (const reminder of pending) {
        let resolved = false

        if (reminder.refType === 'rentInvoice' && rentInvoiceSchema) {
            const invoice = await rentInvoiceSchema.findById(reminder.refId).select('status').lean()
            resolved = !invoice || ['paid', 'cancelled'].includes(invoice.status)
        } else if (reminder.refType === 'installment' && installmentSchema) {
            const installment = await installmentSchema.findById(reminder.refId).select('status').lean()
            resolved = !installment || ['paid', 'cancelled'].includes(installment.status)
        } else if (reminder.refType === 'lease' && leaseSchema) {
            const lease = await leaseSchema.findById(reminder.refId).select('status').lean()
            resolved = !lease || ['renewed', 'terminated'].includes(lease.status)
        } else if (reminder.refType === 'expense') {
            const expense = await expenseSchema.findById(reminder.refId).select('isPaid status').lean()
            resolved = !expense || expense.isPaid || expense.status === 'cancelled'
        }

        if (resolved) {
            await reminderSchema.updateOne(
                { _id: reminder._id },
                { $set: { status: 'done', completedAt: new Date() } }
            )
            closed += 1
        }
    }

    return closed
}

module.exports = {
    scanAll,
    scanRentDue,
    scanInstallmentDue,
    scanLeaseExpiry,
    scanUnpaidBills,
    scanTaxDeadline,
    closeResolved,
}
