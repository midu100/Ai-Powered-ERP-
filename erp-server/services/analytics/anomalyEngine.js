const expenseSchema = require('../../models/expenseSchema')
const paymentSchema = require('../../models/paymentSchema')
const journalEntrySchema = require('../../models/journalEntrySchema')
const partySchema = require('../../models/partySchema')
const userSchema = require('../../models/userSchema')
const { getPackModels } = require('../../packs')
const { addDays, daysAgo } = require('../dateUtils')
const { mean, stdDev } = require('./forecastEngine')

// ====== Fraud Detection (#18) + Expense Intelligence (#9).
//
// Ei detector gulor kono-tay LLM nai. Fraud dhorte hoy niyom ar onko die — LLM ke
// "eta fraud kina" jiggesh korle se ondaj korbe, ar nirdosh manush ke doshi bolbe.
// Ekhane protita flag-er pichone gonona ache, tai user ke proman dekhano jay.

// ====== 1. Ek-i bill duibar — vendor + taka + kachakachi tarikh
const duplicateExpenses = async ({ tenantId, windowDays = 7 }) => {
    const expenses = await expenseSchema
        .find({ tenantId, status: 'posted' })
        .select('code title amount date partyId accountId createdByUserId')
        .sort({ date: 1 })
        .lean()

    const flags = []

    for (let i = 0; i < expenses.length; i += 1) {
        for (let j = i + 1; j < expenses.length; j += 1) {
            const a = expenses[i]
            const b = expenses[j]

            const gap = Math.abs(daysAgo(a.date, b.date))
            if (gap > windowDays) break

            if (a.amount !== b.amount) continue
            if (String(a.accountId) !== String(b.accountId)) continue

            // ====== Title kachakachi hole sondeho aro bare
            const sameTitle = String(a.title).trim().toLowerCase() === String(b.title).trim().toLowerCase()
            const sameParty = String(a.partyId || '') === String(b.partyId || '')

            if (!sameTitle && !sameParty) continue

            flags.push({
                type: 'duplicateExpense',
                severity: sameTitle && sameParty ? 'high' : 'medium',
                amount: a.amount,
                detail: `${a.code} and ${b.code} — same amount, same head, ${gap} day(s) apart`,
                refs: [
                    { docType: 'expense', docId: a._id, label: a.code },
                    { docType: 'expense', docId: b._id, label: b.code },
                ],
            })
        }
    }

    return flags
}

// ====== 2. Ek-i adaay duibar dhukiye deoya
const duplicatePayments = async ({ tenantId, windowHours = 24 }) => {
    const payments = await paymentSchema
        .find({ tenantId, status: 'posted' })
        .select('code amount date partyId method reference')
        .sort({ date: 1 })
        .lean()

    const flags = []
    const byKey = {}

    payments.forEach((payment) => {
        // ====== Reference (bKash TRX) same hole seta prai nishchit duplicate
        if (payment.reference) {
            const key = `${payment.partyId}:${payment.reference}`
            if (byKey[key]) {
                flags.push({
                    type: 'duplicatePayment',
                    severity: 'high',
                    amount: payment.amount,
                    detail: `${payment.code} and ${byKey[key].code} share reference "${payment.reference}"`,
                    refs: [
                        { docType: 'payment', docId: payment._id, label: payment.code },
                        { docType: 'payment', docId: byKey[key]._id, label: byKey[key].code },
                    ],
                })
            } else {
                byKey[key] = payment
            }
        }
    })

    // ====== Reference chara — ek-i party, ek-i taka, kachakachi somoy
    for (let i = 0; i < payments.length; i += 1) {
        for (let j = i + 1; j < payments.length; j += 1) {
            const a = payments[i]
            const b = payments[j]
            const hours = Math.abs(new Date(b.date) - new Date(a.date)) / (1000 * 60 * 60)
            if (hours > windowHours) break

            if (a.amount !== b.amount) continue
            if (String(a.partyId) !== String(b.partyId)) continue
            if (a.reference && b.reference) continue

            flags.push({
                type: 'duplicatePayment',
                severity: 'medium',
                amount: a.amount,
                detail: `${a.code} and ${b.code} — same person, same amount, ${Math.round(hours)}h apart`,
                refs: [
                    { docType: 'payment', docId: a._id, label: a.code },
                    { docType: 'payment', docId: b._id, label: b.code },
                ],
            })
        }
    }

    return flags
}

// ====== Median ar MAD (Median Absolute Deviation).
//
// Keno sadharon mean/stdDev na: outlier NIJEI mean ar stdDev ke tene niye jay, tar
// fole se nijeke luKiye fele (masking). 95,000 takar ekta entry gore-ke etoi tene dey
// je se ar "asadharon" thake na. Median ar MAD outlier-e nore na, tai eta dhore.
const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const medianAbsoluteDeviation = (values) => {
    const center = median(values)
    return median(values.map((v) => Math.abs(v - center)))
}

// ====== 3. Kono khoroch gore-r cheye onek beshi (modified z-score)
const outlierExpenses = async ({ tenantId, z = 3.5 }) => {
    const rows = await expenseSchema.aggregate([
        { $match: { tenantId, status: 'posted' } },
        { $group: { _id: '$accountId', amounts: { $push: '$amount' }, docs: { $push: { id: '$_id', code: '$code', amount: '$amount', title: '$title' } } } },
    ])

    const flags = []

    rows.forEach((row) => {
        // ====== Kompokkhe 5-ta na thakle "sadharon" ki seta-i jana jay na
        if (row.amounts.length < 5) return

        const center = median(row.amounts)
        const mad = medianAbsoluteDeviation(row.amounts)
        // ====== Sob ek-i rokom hole MAD 0 — tokhon 50% er beshi barle-i asadharon dhori
        const fallback = !mad

        row.docs.forEach((doc) => {
            const suspicious = fallback
                ? center > 0 && doc.amount > center * 1.5
                // ====== 0.6745 — MAD ke standard deviation-er sathe milanor ধ্রুবক
                : (0.6745 * (doc.amount - center)) / mad > z

            if (!suspicious) return

            flags.push({
                type: 'outlierExpense',
                severity: 'medium',
                amount: doc.amount,
                detail: `${doc.code} "${doc.title}" is ৳${Math.round(doc.amount)} against a ৳${Math.round(center)} typical (median) amount`,
                refs: [{ docType: 'expense', docId: doc.id, label: doc.code }],
            })
        })
    })

    return flags
}

// ====== 4. Benford's Law — hate banano ongko-r prothom digit-er bonton bhinno hoy.
// Ekta ekta entry dekhe kichu bola jay na, kintu puro khata-r bonton bhengge gele
// seta khatiye dekhar moto ghotona.
const benfordCheck = async ({ tenantId, minSample = 100 }) => {
    const rows = await journalEntrySchema.aggregate([
        { $match: { tenantId, status: 'posted' } },
        { $unwind: '$lines' },
        { $match: { 'lines.debit': { $gt: 0 } } },
        { $project: { amount: '$lines.debit' } },
    ])

    if (rows.length < minSample) {
        return { applicable: false, sampleSize: rows.length, note: `needs at least ${minSample} entries` }
    }

    const observed = Array(10).fill(0)
    rows.forEach((row) => {
        const first = Number(String(Math.floor(Math.abs(row.amount)))[0])
        if (first >= 1 && first <= 9) observed[first] += 1
    })

    const total = observed.reduce((sum, v) => sum + v, 0)
    const expected = Array.from({ length: 10 }, (_, d) =>
        d >= 1 ? total * Math.log10(1 + 1 / d) : 0
    )

    // ====== Chi-square
    let chiSquare = 0
    for (let d = 1; d <= 9; d += 1) {
        if (!expected[d]) continue
        chiSquare += (observed[d] - expected[d]) ** 2 / expected[d]
    }

    // ====== 8 degrees of freedom, p=0.05 → 15.51
    const threshold = 15.51

    return {
        applicable: true,
        sampleSize: total,
        chiSquare: Number(chiSquare.toFixed(2)),
        threshold,
        suspicious: chiSquare > threshold,
        distribution: Array.from({ length: 9 }, (_, i) => ({
            digit: i + 1,
            observed: observed[i + 1],
            expected: Math.round(expected[i + 1]),
        })),
    }
}

// ====== 5. Ek-i lok bar bar boro chhaR/mafi dichhe
const suspiciousWaivers = async ({ tenantId, days = 90, threshold = 3 }) => {
    const from = addDays(new Date(), -days)

    const rows = await journalEntrySchema.aggregate([
        { $match: { tenantId, refType: 'adjustment', status: 'posted', date: { $gte: from } } },
        { $group: { _id: '$postedBy', count: { $sum: 1 }, total: { $sum: '$totalDebit' } } },
        { $match: { count: { $gte: threshold } } },
        { $sort: { total: -1 } },
    ])

    if (!rows.length) return []

    const users = await userSchema
        .find({ _id: { $in: rows.map((row) => row._id).filter(Boolean) } })
        .select('fullName')
        .lean()

    return rows
        .filter((row) => row._id)
        .map((row) => ({
            type: 'frequentWaivers',
            severity: row.count >= threshold * 2 ? 'high' : 'medium',
            amount: row.total,
            detail: `${users.find((u) => String(u._id) === String(row._id))?.fullName || 'A user'} posted ${row.count} adjustments worth ৳${Math.round(row.total)} in ${days} days`,
            refs: [{ docType: 'user', docId: row._id, label: 'user' }],
        }))
}

// ====== 6. Vendor-er dam chupchap barche
const vendorPriceCreep = async ({ tenantId, minJobs = 3 }) => {
    const { maintenanceSchema } = getPackModels()
    if (!maintenanceSchema) return []

    const rows = await maintenanceSchema.aggregate([
        { $match: { tenantId, vendorId: { $ne: null }, actualCost: { $gt: 0 } } },
        { $sort: { createdAt: 1 } },
        {
            $group: {
                _id: { vendorId: '$vendorId', category: '$category' },
                costs: { $push: '$actualCost' },
            },
        },
        { $match: { $expr: { $gte: [{ $size: '$costs' }, minJobs] } } },
    ])

    const vendors = await partySchema
        .find({ tenantId, _id: { $in: rows.map((row) => row._id.vendorId) } })
        .select('name nameBn')
        .lean()

    const flags = []

    rows.forEach((row) => {
        const costs = row.costs
        const half = Math.floor(costs.length / 2)
        const earlier = mean(costs.slice(0, half))
        const later = mean(costs.slice(half))
        if (!earlier) return

        const increase = ((later - earlier) / earlier) * 100
        // ====== 30% er beshi bere gele dekhar moto
        if (increase < 30) return

        const vendor = vendors.find((v) => String(v._id) === String(row._id.vendorId))

        flags.push({
            type: 'vendorPriceCreep',
            severity: increase > 60 ? 'high' : 'medium',
            amount: Math.round((later - earlier) * costs.length),
            detail: `${vendor?.name || 'A vendor'} charges ${Math.round(increase)}% more for ${row._id.category} than before (৳${Math.round(earlier)} → ৳${Math.round(later)})`,
            refs: [{ docType: 'party', docId: row._id.vendorId, label: vendor?.name }],
        })
    })

    return flags
}

// ====== 7. Ek-i vendor je abar kormochari-o — ghost vendor
const vendorEmployeeOverlap = async ({ tenantId }) => {
    const vendors = await partySchema
        .find({ tenantId, type: 'vendor', isActive: true })
        .select('name phone')
        .lean()

    if (!vendors.length) return []

    const users = await userSchema.find({ tenantId, isActive: true }).select('fullName phone').lean()

    const flags = []
    vendors.forEach((vendor) => {
        if (!vendor.phone) return
        const match = users.find((user) => user.phone && user.phone === vendor.phone)
        if (!match) return

        flags.push({
            type: 'vendorEmployeeOverlap',
            severity: 'high',
            amount: 0,
            detail: `Vendor "${vendor.name}" shares a phone number with staff member "${match.fullName}"`,
            refs: [{ docType: 'party', docId: vendor._id, label: vendor.name }],
        })
    })

    return flags
}

// ====== Sob detector ek shathe
const scanAll = async ({ tenantId }) => {
    const detectors = [
        { key: 'duplicateExpenses', run: duplicateExpenses },
        { key: 'duplicatePayments', run: duplicatePayments },
        { key: 'outlierExpenses', run: outlierExpenses },
        { key: 'suspiciousWaivers', run: suspiciousWaivers },
        { key: 'vendorPriceCreep', run: vendorPriceCreep },
        { key: 'vendorEmployeeOverlap', run: vendorEmployeeOverlap },
    ]

    const flags = []
    for (const detector of detectors) {
        try {
            flags.push(...(await detector.run({ tenantId })))
        } catch (error) {
            console.log(`[anomaly] ${detector.key} failed:`, error.message)
        }
    }

    const benford = await benfordCheck({ tenantId })

    const severityRank = { high: 3, medium: 2, low: 1 }
    flags.sort((a, b) => (severityRank[b.severity] - severityRank[a.severity]) || b.amount - a.amount)

    return {
        flagCount: flags.length,
        highSeverity: flags.filter((f) => f.severity === 'high').length,
        totalAmount: flags.reduce((sum, f) => sum + (f.amount || 0), 0),
        flags,
        benford,
    }
}

module.exports = {
    duplicateExpenses,
    duplicatePayments,
    outlierExpenses,
    benfordCheck,
    suspiciousWaivers,
    vendorPriceCreep,
    vendorEmployeeOverlap,
    scanAll,
}
