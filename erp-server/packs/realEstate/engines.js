const unitSchema = require('./models/unitSchema')
const leaseSchema = require('./models/leaseSchema')
const rentInvoiceSchema = require('./models/rentInvoiceSchema')
const maintenanceSchema = require('./models/maintenanceSchema')
const { daysAgo, daysUntil, addDays } = require('../../services/dateUtils')

// ====== Real Estate pack-er analytics engine (Feature #5, #6, #7).
// Core engine gulo (forecast, profit, rfm, cashflow) sob vertical e ek-i;
// ei gulo shudhu property business-er.

// ====== Idle Unit (#7) — "৯০ দিন খালি, ৳X লোকসান"
const idleUnits = async ({ tenantId, minDays = 60, asOf = new Date() }) => {
    const cutoff = addDays(asOf, -minDays)

    const units = await unitSchema
        .find({ tenantId, status: 'vacant', isActive: true, vacantSince: { $lte: cutoff } })
        .populate('propertyId', 'name nameBn')
        .sort({ vacantSince: 1 })
        .lean()

    const rows = units.map((unit) => {
        const days = daysAgo(unit.vacantSince, asOf)
        return {
            unitId: String(unit._id),
            unitNo: unit.unitNo,
            property: unit.propertyId?.name,
            propertyBn: unit.propertyId?.nameBn,
            floor: unit.floor,
            sizeSqft: unit.sizeSqft,
            rent: unit.rent,
            daysVacant: days,
            // ====== Ei unit khali thakay ekhono porjonto koto taka hate ashe nai
            rentLost: Math.round((days / 30) * unit.rent),
            // ====== Ar protita mash e aro koto jabe
            monthlyLoss: unit.rent,
        }
    })

    return {
        count: rows.length,
        totalRentLost: rows.reduce((sum, row) => sum + row.rentLost, 0),
        monthlyLossRate: rows.reduce((sum, row) => sum + row.monthlyLoss, 0),
        units: rows,
    }
}

// ====== Vacancy Prediction (#5) — kon unit koto diner moddhe khali hobe
const vacancyForecast = async ({ tenantId, withinDays = 90, asOf = new Date() }) => {
    const until = addDays(asOf, withinDays)

    const leases = await leaseSchema
        .find({ tenantId, status: 'active', endDate: { $gte: asOf, $lte: until } })
        .populate('unitId', 'unitNo rent floor')
        .populate('partyId', 'name nameBn phone paymentBehaviourScore')
        .sort({ endDate: 1 })
        .lean()

    // ====== Ei tenant ki nobayon korbe? Purono behaviour dekhe ondaj.
    // Je somoy moto taka dey ar age nobayon koreche, se thakbe emon sombhabona beshi.
    const rows = []
    for (const lease of leases) {
        const renewedBefore = await leaseSchema.countDocuments({
            tenantId,
            partyId: lease.partyId?._id,
            status: 'renewed',
        })

        const behaviour = lease.partyId?.paymentBehaviourScore
        let renewalProbability = 0.5
        if (renewedBefore > 0) renewalProbability += 0.25
        if (behaviour !== null && behaviour !== undefined) {
            renewalProbability += (behaviour - 50) / 200
        }
        renewalProbability = Math.max(0.05, Math.min(0.95, renewalProbability))

        rows.push({
            leaseId: String(lease._id),
            unitNo: lease.unitId?.unitNo,
            tenant: lease.partyId?.name,
            tenantBn: lease.partyId?.nameBn,
            phone: lease.partyId?.phone,
            rent: lease.rent,
            endDate: lease.endDate,
            daysLeft: daysUntil(lease.endDate, asOf),
            renewedBefore,
            paymentBehaviourScore: behaviour ?? null,
            renewalProbability: Number(renewalProbability.toFixed(2)),
            // ====== Na thakle mash e koto taka jabe
            rentAtRisk: Math.round(lease.rent * (1 - renewalProbability)),
        })
    }

    return {
        withinDays,
        count: rows.length,
        totalRentAtRisk: rows.reduce((sum, row) => sum + row.rentAtRisk, 0),
        // ====== Age dhorte hobe jader chole jaoar sombhabona beshi
        leases: rows.sort((a, b) => a.renewalProbability - b.renewalProbability),
    }
}

// ====== Auto-renewal suggestion (#6) — kake ki rate e nobayon-er proshtab
const renewalSuggestions = async ({ tenantId, withinDays = 60, asOf = new Date() }) => {
    const forecast = await vacancyForecast({ tenantId, withinDays, asOf })

    // ====== Ei elakar cholti bhaRa — eki property-r ekhon-kar rate
    const suggestions = []
    for (const row of forecast.leases) {
        const lease = await leaseSchema.findById(row.leaseId).lean()
        if (!lease) continue

        const marketRate = await unitSchema.aggregate([
            { $match: { tenantId, propertyId: lease.propertyId, rent: { $gt: 0 } } },
            { $group: { _id: null, average: { $avg: '$rent' } } },
        ])

        const market = Math.round(marketRate[0]?.average || lease.rent)
        const escalation = lease.escalation?.percent || 0
        const escalated = Math.round(lease.rent * (1 + escalation / 100))

        // ====== Bajar-er cheye kom hole barano jay, kintu bhalo bhaRatia hole
        // beshi barale chole jabe — tai probability dekhe thik kori
        let suggestedRent = escalated
        if (market > escalated && row.renewalProbability > 0.6) {
            suggestedRent = Math.round((escalated + market) / 2)
        } else if (row.renewalProbability < 0.35) {
            // ====== Chole jaoar sombhabona beshi — ekhon bariye lav nai
            suggestedRent = lease.rent
        }

        suggestions.push({
            ...row,
            currentRent: lease.rent,
            marketRate: market,
            escalationPercent: escalation,
            suggestedRent,
            increase: suggestedRent - lease.rent,
            reason:
                row.renewalProbability < 0.35
                    ? 'keepFlat'
                    : suggestedRent > escalated
                      ? 'belowMarket'
                      : 'standardEscalation',
        })
    }

    return { count: suggestions.length, suggestions }
}

// ====== Occupancy trend — mash-wise, forecast engine-er input
const occupancyHistory = async ({ tenantId, months = 12, asOf = new Date() }) => {
    const rows = []

    for (let i = months - 1; i >= 0; i -= 1) {
        const monthEnd = new Date(asOf.getFullYear(), asOf.getMonth() - i + 1, 0, 23, 59, 59)
        const monthKey = `${monthEnd.getFullYear()}-${String(monthEnd.getMonth() + 1).padStart(2, '0')}`

        // ====== Oi mash-e koyta unit e active lease chilo
        const occupied = await leaseSchema.countDocuments({
            tenantId,
            startDate: { $lte: monthEnd },
            $or: [{ endDate: { $gte: monthEnd } }, { status: 'active' }],
        })

        const total = await unitSchema.countDocuments({ tenantId, isActive: true })

        rows.push({
            month: monthKey,
            occupied,
            total,
            occupancyRate: total ? Number(((occupied / total) * 100).toFixed(1)) : 0,
        })
    }

    return rows
}

// ====== Bhara adaay-er itihash — collection forecast-er input
const collectionHistory = async ({ tenantId, months = 12 }) => {
    const rows = await rentInvoiceSchema.aggregate([
        { $match: { tenantId, status: { $ne: 'cancelled' } } },
        {
            $group: {
                _id: '$month',
                billed: { $sum: '$totalAmount' },
                collected: { $sum: '$paidAmount' },
            },
        },
        { $sort: { _id: 1 } },
        { $limit: months },
    ])

    return rows.map((row) => ({
        month: row._id,
        billed: row.billed,
        collected: row.collected,
        collectionRate: row.billed ? Number(((row.collected / row.billed) * 100).toFixed(1)) : 0,
    }))
}

// ====== Kon building e khoroch beshi — per-property maintenance burden
const maintenanceBurden = async ({ tenantId, months = 6, asOf = new Date() }) => {
    const from = addDays(asOf, -months * 30)

    const rows = await maintenanceSchema.aggregate([
        { $match: { tenantId, createdAt: { $gte: from } } },
        {
            $group: {
                _id: '$propertyId',
                tickets: { $sum: 1 },
                cost: { $sum: '$actualCost' },
                open: {
                    $sum: { $cond: [{ $in: ['$status', ['open', 'assigned', 'inProgress']] }, 1, 0] },
                },
            },
        },
        { $sort: { cost: -1 } },
    ])

    return rows.map((row) => ({
        propertyId: String(row._id),
        tickets: row.tickets,
        cost: row.cost,
        openTickets: row.open,
        costPerMonth: Math.round(row.cost / months),
    }))
}

module.exports = {
    idleUnits,
    vacancyForecast,
    renewalSuggestions,
    occupancyHistory,
    collectionHistory,
    maintenanceBurden,
}
