const accountSchema = require('../../models/accountSchema')
const journalEntrySchema = require('../../models/journalEntrySchema')
const { nextNumber } = require('../docNumber')
const { sessionOption } = require('../transaction')
const {
    DEFAULT_ACCOUNTS,
    PAYMENT_METHOD_ACCOUNT,
    MAINTENANCE_CATEGORY_ACCOUNT,
} = require('../chartOfAccounts')

// ====== Journal e lekhar EKMATRO jaigha (Decision 5).
// Business document → double-entry mapping sob ekhane. Controller-e kono account name
// hardcode kora jabe na — sob somoy systemKey die khuje neoya hoy, tai user account
// rename korleo posting vange na.

// ====== systemKey → account lookup cache.
// Ekhane shudhu OPORIBORTONIO field gulo (_id, code, name, type) rakhi — mongoose document
// rakhle stale currentBalance nie ghurbe. Balance sob somoy postJournal e fresh load kore.
// Account rename/deactivate korle accountController clearAccountCache() dake.
const accountCache = new Map()
const cacheKey = (tenantId, systemKey) => `${tenantId}:${systemKey}`

const clearAccountCache = () => accountCache.clear()

const findAccount = async (tenantId, systemKey, session = null) => {
    const key = cacheKey(tenantId, systemKey)
    if (accountCache.has(key)) return accountCache.get(key)

    const account = await accountSchema
        .findOne({ tenantId, systemKey, isActive: true }, null, sessionOption(session))
        .lean()

    if (!account)
        throw new Error(`Chart of accounts is missing a system account: ${systemKey}`)

    const slim = { _id: account._id, code: account.code, name: account.name, type: account.type }
    accountCache.set(key, slim)
    return slim
}

// ====== signUp / seed ei ta call kore — protita tenant-e default CoA boshay
const seedChartOfAccounts = async ({ tenantId, session = null }) => {
    const option = sessionOption(session)
    const byCode = {}

    // ====== Parent age toiri hote hobe, tai code order-e chali (DEFAULT_ACCOUNTS agei sajano)
    const docs = []
    for (const row of DEFAULT_ACCOUNTS) {
        docs.push({
            tenantId,
            code: row.code,
            name: row.name,
            nameBn: row.nameBn,
            type: row.type,
            isGroup: Boolean(row.isGroup),
            isSystem: true,
            systemKey: row.systemKey || null,
            parentId: null,
            _parentCode: row.parent || null,
        })
    }

    const created = await accountSchema.create(
        docs.map(({ _parentCode, ...doc }) => doc),
        { ...option, ordered: true }
    )

    created.forEach((account) => {
        byCode[account.code] = account
    })

    // ====== Ekhon parent link boshai
    for (let index = 0; index < docs.length; index += 1) {
        const parentCode = docs[index]._parentCode
        if (!parentCode) continue

        const account = created[index]
        account.parentId = byCode[parentCode]?._id || null
        await account.save(option)
    }

    return created
}

// ====== Line banano-r helper — account object theke line toiri kore
const line = (account, { debit = 0, credit = 0, partyId, propertyId, unitId, note } = {}) => ({
    accountId: account._id,
    accountCode: account.code,
    accountName: account.name,
    debit,
    credit,
    partyId,
    propertyId,
    unitId,
    note,
})

// ====== Journal entry post kore ar protita account-er currentBalance update kore
const postJournal = async ({
    tenantId,
    date,
    refType,
    refId,
    refNo,
    narration,
    narrationBn,
    lines,
    postedBy,
    source = 'system',
    session = null,
}) => {
    const option = sessionOption(session)

    const code = await nextNumber({ tenantId, prefix: 'JV', yearly: true, session })

    const entry = new journalEntrySchema({
        tenantId,
        code,
        date: date || new Date(),
        refType,
        refId,
        refNo,
        narration,
        narrationBn,
        lines,
        postedBy,
        source,
    })

    // ====== pre('validate') hook ekhane balance check kore — na milte parle throw korbe
    await entry.save(option)

    // ====== Account balance — normal balance direction onujayi
    for (const item of lines) {
        const account = await accountSchema.findOne(
            { _id: item.accountId, tenantId },
            null,
            option
        )
        if (!account) continue

        const isDebitNormal = account.type === 'asset' || account.type === 'expense'
        const delta = isDebitNormal
            ? (item.debit || 0) - (item.credit || 0)
            : (item.credit || 0) - (item.debit || 0)

        account.currentBalance += delta
        await account.save(option)
    }

    return entry
}

// ====== Rent invoice → Dr Receivable, Cr Rent/Service/Utility income
const postRentInvoice = async ({ tenantId, invoice, postedBy, session = null }) => {
    const receivable = await findAccount(tenantId, 'accountsReceivable', session)
    const rentIncome = await findAccount(tenantId, 'rentIncome', session)
    const serviceIncome = await findAccount(tenantId, 'serviceChargeIncome', session)
    const utilityIncome = await findAccount(tenantId, 'utilityIncome', session)
    const otherIncome = await findAccount(tenantId, 'otherIncome', session)

    const dimension = {
        partyId: invoice.partyId,
        propertyId: invoice.propertyId,
        unitId: invoice.unitId,
    }

    const lines = [line(receivable, { debit: invoice.totalAmount, ...dimension })]

    if (invoice.rent > 0) lines.push(line(rentIncome, { credit: invoice.rent, ...dimension }))
    if (invoice.serviceCharge > 0)
        lines.push(line(serviceIncome, { credit: invoice.serviceCharge, ...dimension }))

    const utilities = (invoice.utilities || []).reduce((sum, item) => sum + (item.amount || 0), 0)
    if (utilities > 0) lines.push(line(utilityIncome, { credit: utilities, ...dimension }))

    const others = (invoice.otherCharges || []).reduce((sum, item) => sum + (item.amount || 0), 0)
    if (others > 0) lines.push(line(otherIncome, { credit: others, ...dimension }))

    // ====== Discount income kome jay — tai income theke bad, receivable-o kom
    if (invoice.discount > 0) {
        const rentLine = lines.find((item) => item.accountCode === rentIncome.code)
        if (rentLine) rentLine.credit = Math.max(0, rentLine.credit - invoice.discount)
    }

    return postJournal({
        tenantId,
        date: invoice.periodFrom,
        refType: 'rentInvoice',
        refId: invoice._id,
        refNo: invoice.code,
        narration: `Rent invoice ${invoice.code} for ${invoice.month}`,
        narrationBn: `${invoice.month} মাসের ভাড়ার বিল ${invoice.code}`,
        lines,
        postedBy,
        session,
    })
}

// ====== Payment → Dr Cash/Bank/Mobile, Cr Receivable (ba advance liability)
//
// `allocatedAmount` override deoya jay: booking-er down payment kono bill-e bosheni,
// kintu booking-er somoy-i puro netPayable receivable e debit hoye gache — tai oi taka
// advance na, receivable-i komabe.
const postPayment = async ({
    tenantId,
    payment,
    advanceKey = 'tenantAdvance',
    allocatedAmount,
    postedBy,
    session = null,
}) => {
    const cashKey = PAYMENT_METHOD_ACCOUNT[payment.method] || 'cash'
    const cashAccount = await findAccount(tenantId, cashKey, session)
    const receivable = await findAccount(tenantId, 'accountsReceivable', session)

    const dimension = {
        partyId: payment.partyId,
        propertyId: payment.propertyId,
        unitId: payment.unitId,
    }

    const allocated =
        allocatedAmount !== undefined
            ? allocatedAmount
            : (payment.allocations || []).reduce((sum, item) => sum + (item.amount || 0), 0)
    const unallocated = payment.amount - allocated

    const lines = [line(cashAccount, { debit: payment.amount, ...dimension })]

    if (allocated > 0) lines.push(line(receivable, { credit: allocated, ...dimension }))

    // ====== Kono bill e bosheni — eta amader dai (pore adjust hobe), tai liability
    if (unallocated > 0) {
        const advance = await findAccount(tenantId, advanceKey, session)
        lines.push(line(advance, { credit: unallocated, ...dimension }))
    }

    return postJournal({
        tenantId,
        date: payment.date,
        refType: 'payment',
        refId: payment._id,
        refNo: payment.code,
        narration: `Payment ${payment.code} received via ${payment.method}`,
        narrationBn: `${payment.code} — ${payment.method} এর মাধ্যমে আদায়`,
        lines,
        postedBy,
        session,
    })
}

// ====== Advance + security deposit — dutoi liability, income noy
const postLeaseAdvance = async ({
    tenantId,
    payment,
    advanceAmount,
    securityDeposit,
    postedBy,
    session = null,
}) => {
    const cashKey = PAYMENT_METHOD_ACCOUNT[payment.method] || 'cash'
    const cashAccount = await findAccount(tenantId, cashKey, session)

    const dimension = {
        partyId: payment.partyId,
        propertyId: payment.propertyId,
        unitId: payment.unitId,
    }

    const lines = [line(cashAccount, { debit: payment.amount, ...dimension })]

    if (advanceAmount > 0) {
        const advance = await findAccount(tenantId, 'tenantAdvance', session)
        lines.push(line(advance, { credit: advanceAmount, ...dimension }))
    }
    if (securityDeposit > 0) {
        const deposit = await findAccount(tenantId, 'securityDeposit', session)
        lines.push(line(deposit, { credit: securityDeposit, ...dimension }))
    }

    return postJournal({
        tenantId,
        date: payment.date,
        refType: 'payment',
        refId: payment._id,
        refNo: payment.code,
        narration: `Advance & security deposit ${payment.code}`,
        narrationBn: `অগ্রিম ও জামানত ${payment.code}`,
        lines,
        postedBy,
        session,
    })
}

// ====== Booking → Dr Receivable, Cr Sales income
const postBooking = async ({ tenantId, booking, postedBy, session = null }) => {
    const receivable = await findAccount(tenantId, 'accountsReceivable', session)
    const salesIncome = await findAccount(tenantId, 'salesIncome', session)

    const dimension = {
        partyId: booking.partyId,
        propertyId: booking.propertyId,
        unitId: booking.unitId,
    }

    return postJournal({
        tenantId,
        date: booking.bookingDate,
        refType: 'booking',
        refId: booking._id,
        refNo: booking.code,
        narration: `Sale agreement ${booking.code}`,
        narrationBn: `বিক্রয় চুক্তি ${booking.code}`,
        lines: [
            line(receivable, { debit: booking.netPayable, ...dimension }),
            line(salesIncome, { credit: booking.netPayable, ...dimension }),
        ],
        postedBy,
        session,
    })
}

// ====== Expense → Dr Expense account, Cr Cash/Bank (ba Payable jodi baki thake)
const postExpense = async ({ tenantId, expense, postedBy, session = null }) => {
    const expenseAccount = await accountSchema.findOne(
        { _id: expense.accountId, tenantId },
        null,
        sessionOption(session)
    )
    if (!expenseAccount) throw new Error('Expense account not found')

    const dimension = {
        partyId: expense.partyId,
        propertyId: expense.propertyId,
        unitId: expense.unitId,
    }

    const lines = [line(expenseAccount, { debit: expense.amount, ...dimension })]

    if (expense.isPaid) {
        const cashKey = PAYMENT_METHOD_ACCOUNT[expense.method] || 'cash'
        const cashAccount = await findAccount(tenantId, cashKey, session)
        lines.push(line(cashAccount, { credit: expense.amount, ...dimension }))
    } else {
        const payable = await findAccount(tenantId, 'accountsPayable', session)
        lines.push(line(payable, { credit: expense.amount, ...dimension }))
    }

    return postJournal({
        tenantId,
        date: expense.date,
        refType: 'expense',
        refId: expense._id,
        refNo: expense.code,
        narration: `Expense ${expense.code} — ${expense.title}`,
        narrationBn: `ব্যয় ${expense.code} — ${expense.titleBn || expense.title}`,
        lines,
        postedBy,
        session,
    })
}

// ====== Maintenance khoroch → category onujayi expense account
const postMaintenanceCost = async ({ tenantId, ticket, isPaid = true, postedBy, session = null }) => {
    const expenseKey = MAINTENANCE_CATEGORY_ACCOUNT[ticket.category] || 'maintenanceExpense'
    const expenseAccount = await findAccount(tenantId, expenseKey, session)
    const creditAccount = isPaid
        ? await findAccount(tenantId, 'cash', session)
        : await findAccount(tenantId, 'accountsPayable', session)

    const dimension = {
        partyId: ticket.vendorId,
        propertyId: ticket.propertyId,
        unitId: ticket.unitId,
    }

    return postJournal({
        tenantId,
        date: ticket.resolvedAt || new Date(),
        refType: 'maintenance',
        refId: ticket._id,
        refNo: ticket.code,
        narration: `Maintenance ${ticket.code} — ${ticket.title}`,
        narrationBn: `রক্ষণাবেক্ষণ ${ticket.code} — ${ticket.titleBn || ticket.title}`,
        lines: [
            line(expenseAccount, { debit: ticket.actualCost, ...dimension }),
            line(creditAccount, { credit: ticket.actualCost, ...dimension }),
        ],
        postedBy,
        session,
    })
}

// ====== Bhul entry mucha jay na — ulto entry post kore
const reverseJournal = async ({ tenantId, entryId, reason, postedBy, session = null }) => {
    const original = await journalEntrySchema.findOne({ _id: entryId, tenantId })
    if (!original) throw new Error('Journal entry not found')
    if (original.status === 'cancelled') throw new Error('This entry is already reversed')

    const reversal = await postJournal({
        tenantId,
        date: new Date(),
        refType: original.refType,
        refId: original.refId,
        refNo: original.refNo,
        narration: `Reversal of ${original.code}${reason ? ` — ${reason}` : ''}`,
        narrationBn: `${original.code} বাতিল${reason ? ` — ${reason}` : ''}`,
        // ====== debit ↔ credit ulte dei
        lines: original.lines.map((item) => ({
            ...item.toObject?.() || item,
            debit: item.credit,
            credit: item.debit,
        })),
        postedBy,
        session,
    })

    reversal.reversalOf = original._id
    await reversal.save(sessionOption(session))

    original.status = 'cancelled'
    original.cancelledAt = new Date()
    original.cancelReason = reason
    await original.save(sessionOption(session))

    return reversal
}

module.exports = {
    seedChartOfAccounts,
    findAccount,
    clearAccountCache,
    postJournal,
    postRentInvoice,
    postPayment,
    postLeaseAdvance,
    postBooking,
    postExpense,
    postMaintenanceCost,
    reverseJournal,
    line,
}
