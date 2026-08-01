const partySchema = require('../../models/partySchema')
const paymentSchema = require('../../models/paymentSchema')
const { daysAgo } = require('../dateUtils')

// ====== Customer / Tenant Intelligence (Feature #12).
//
// RFM = Recency (shesh kobe taka dilo), Frequency (koto bar dilo), Monetary (koto dilo).
// Ei tin-tar score die manush ke bhag kori — kake dhore rakhte hobe, ke chole jachhe.
//
// Sathe payment-behaviour score: kar kisti/bhaRa deri hoy — collections agent (Phase 9)
// ei score dekhe age kake dhorbe thik kore.

// ====== Ekta list ke 1-5 e bhag kore (quintile). Sob same hole sobai 3.
const scoreQuintiles = (values) => {
    const sorted = [...values].sort((a, b) => a - b)
    if (!sorted.length || sorted[0] === sorted[sorted.length - 1]) {
        return () => 3
    }

    const at = (fraction) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))]
    const cuts = [at(0.2), at(0.4), at(0.6), at(0.8)]

    return (value) => {
        if (value <= cuts[0]) return 1
        if (value <= cuts[1]) return 2
        if (value <= cuts[2]) return 3
        if (value <= cuts[3]) return 4
        return 5
    }
}

// ====== R+F+M theke manusher bhasha-y segment
const segmentOf = ({ recency, frequency, monetary, daysSinceLast, hasDue }) => {
    if (daysSinceLast > 180) return 'lost'
    if (recency <= 2 && frequency >= 3) return 'atRisk'
    if (hasDue && recency <= 2) return 'atRisk'
    if (recency >= 4 && frequency >= 4 && monetary >= 4) return 'vip'
    if (monetary >= 4) return 'highValue'
    if (frequency >= 3) return 'returning'
    return 'returning'
}

// ====== Payment behaviour: koto bar deri kore, gore koto din deri
const behaviourScore = ({ onTime, late, averageDelayDays }) => {
    const total = onTime + late
    if (!total) return null

    const punctuality = onTime / total
    // ====== 0-100. 100 = sob somoy time-e dey.
    const delayPenalty = Math.min(1, (averageDelayDays || 0) / 30)

    return Math.round(Math.max(0, Math.min(100, punctuality * 100 - delayPenalty * 25)))
}

// ====== Sob party-r RFM hishab kore save kore dey
const computeSegments = async ({ tenantId, asOf = new Date(), persist = true }) => {
    const parties = await partySchema
        .find({ tenantId, isActive: true, type: { $in: ['tenant', 'buyer'] } })
        .select('name nameBn phone code dueBalance type')
        .lean()

    if (!parties.length) return { segments: [], counts: {} }

    const payments = await paymentSchema.aggregate([
        { $match: { tenantId, status: 'posted' } },
        {
            $group: {
                _id: '$partyId',
                lastPaymentAt: { $max: '$date' },
                paymentCount: { $sum: 1 },
                totalPaid: { $sum: '$amount' },
            },
        },
    ])

    const paymentMap = {}
    payments.forEach((row) => {
        paymentMap[String(row._id)] = row
    })

    // ====== Kar bhaRar bill koto deri-te shodh holo — punctuality
    const { getPackModels } = require('../../packs')
    const { rentInvoiceSchema } = getPackModels()

    const punctuality = {}
    if (rentInvoiceSchema) {
        const invoices = await rentInvoiceSchema
            .find({ tenantId, status: { $in: ['paid', 'partial', 'unpaid'] } })
            .select('partyId dueDate status paidAmount totalAmount updatedAt')
            .lean()

        invoices.forEach((invoice) => {
            const key = String(invoice.partyId)
            if (!punctuality[key]) punctuality[key] = { onTime: 0, late: 0, delays: [] }

            if (invoice.status === 'paid') {
                const settledAt = invoice.updatedAt || invoice.dueDate
                const delay = daysAgo(invoice.dueDate, settledAt)
                if (delay > 0) {
                    punctuality[key].late += 1
                    punctuality[key].delays.push(delay)
                } else {
                    punctuality[key].onTime += 1
                }
            } else if (invoice.dueDate < asOf) {
                punctuality[key].late += 1
                punctuality[key].delays.push(daysAgo(invoice.dueDate, asOf))
            }
        })
    }

    // ====== Quintile-er jonno raw value gulo
    const rows = parties.map((party) => {
        const stat = paymentMap[String(party._id)] || {}
        return {
            party,
            daysSinceLast: stat.lastPaymentAt ? daysAgo(stat.lastPaymentAt, asOf) : 9999,
            paymentCount: stat.paymentCount || 0,
            totalPaid: stat.totalPaid || 0,
        }
    })

    // ====== Recency e kom din = bhalo, tai ulte score kori
    const recencyScorer = scoreQuintiles(rows.map((row) => -row.daysSinceLast))
    const frequencyScorer = scoreQuintiles(rows.map((row) => row.paymentCount))
    const monetaryScorer = scoreQuintiles(rows.map((row) => row.totalPaid))

    const segments = rows.map((row) => {
        const recency = recencyScorer(-row.daysSinceLast)
        const frequency = frequencyScorer(row.paymentCount)
        const monetary = monetaryScorer(row.totalPaid)

        const punc = punctuality[String(row.party._id)] || { onTime: 0, late: 0, delays: [] }
        const averageDelayDays = punc.delays.length
            ? Math.round(punc.delays.reduce((sum, v) => sum + v, 0) / punc.delays.length)
            : 0

        const segment = segmentOf({
            recency,
            frequency,
            monetary,
            daysSinceLast: row.daysSinceLast,
            hasDue: row.party.dueBalance > 0,
        })

        return {
            partyId: String(row.party._id),
            name: row.party.name,
            nameBn: row.party.nameBn,
            phone: row.party.phone,
            code: row.party.code,
            recency,
            frequency,
            monetary,
            rfmScore: `${recency}${frequency}${monetary}`,
            daysSinceLastPayment: row.daysSinceLast === 9999 ? null : row.daysSinceLast,
            paymentCount: row.paymentCount,
            totalPaid: row.totalPaid,
            dueBalance: row.party.dueBalance,
            segment,
            paymentBehaviourScore: behaviourScore({
                onTime: punc.onTime,
                late: punc.late,
                averageDelayDays,
            }),
            averageDelayDays,
            latePayments: punc.late,
            onTimePayments: punc.onTime,
        }
    })

    // ====== Party doc-e likhe rakhi, jate list/filter e sorasori use kora jay
    if (persist) {
        for (const row of segments) {
            await partySchema.updateOne(
                { _id: row.partyId, tenantId },
                { $set: { segment: row.segment, paymentBehaviourScore: row.paymentBehaviourScore } }
            )
        }
    }

    const counts = segments.reduce((acc, row) => ({ ...acc, [row.segment]: (acc[row.segment] || 0) + 1 }), {})

    return {
        segments: segments.sort((a, b) => b.totalPaid - a.totalPaid),
        counts,
        // ====== Ei duita list-i marketing (#13) ar collections (#21) sorasori use korbe
        atRisk: segments.filter((row) => row.segment === 'atRisk'),
        lost: segments.filter((row) => row.segment === 'lost'),
        vip: segments.filter((row) => row.segment === 'vip'),
    }
}

module.exports = { computeSegments, behaviourScore, segmentOf, scoreQuintiles }
