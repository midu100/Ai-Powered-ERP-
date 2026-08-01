const unitSchema = require('./models/unitSchema')
const propertySchema = require('./models/propertySchema')
const leaseSchema = require('./models/leaseSchema')
const rentInvoiceSchema = require('./models/rentInvoiceSchema')
const bookingSchema = require('./models/bookingSchema')
const installmentSchema = require('./models/installmentSchema')
const maintenanceSchema = require('./models/maintenanceSchema')
const partySchema = require('../../models/partySchema')
const { daysAgo, daysUntil } = require('../../services/dateUtils')

// ====== Real Estate pack-er AI tool.
// Registry ei gulo auto-register kore (Decision 2) — core code kichu jane na.
// Protita handler deterministic: kono LLM ei number gulo banay na.

module.exports = [
    {
        name: 'getOccupancy',
        description:
            'How many units are occupied, vacant, booked or sold, and the occupancy rate. Use for "how many flats are empty", "occupancy".',
        module: 'pack',
        action: 'view',
        parameters: {
            type: 'object',
            properties: { propertyId: { type: 'string', description: 'Limit to one building. Optional.' } },
        },
        handler: async ({ tenantId, args }) => {
            const match = { tenantId, isActive: true }
            if (args.propertyId) match.propertyId = args.propertyId

            const rows = await unitSchema.aggregate([
                { $match: match },
                { $group: { _id: '$status', count: { $sum: 1 }, rent: { $sum: '$rent' } } },
            ])

            const byStatus = rows.reduce((acc, row) => ({ ...acc, [row._id]: row.count }), {})
            const total = rows.reduce((sum, row) => sum + row.count, 0)
            const taken = (byStatus.occupied || 0) + (byStatus.sold || 0)

            // ====== Khali unit theke koto taka hate ashche na — idle cost
            const vacantRent = rows.find((row) => row._id === 'vacant')?.rent || 0

            return {
                totalUnits: total,
                occupied: byStatus.occupied || 0,
                vacant: byStatus.vacant || 0,
                booked: byStatus.booked || 0,
                sold: byStatus.sold || 0,
                underMaintenance: byStatus.maintenance || 0,
                occupancyRate: total ? Number(((taken / total) * 100).toFixed(1)) : 0,
                monthlyRentLostToVacancy: vacantRent,
            }
        },
    },

    {
        name: 'getVacantUnits',
        description:
            'List of empty units with how long they have been empty and their asking rent. Use for "which flats are empty", "idle units".',
        module: 'pack',
        action: 'view',
        parameters: {
            type: 'object',
            properties: {
                minDaysVacant: { type: 'number', description: 'Only units empty at least this many days.' },
                limit: { type: 'number', description: 'Max rows. Default 20.' },
            },
        },
        handler: async ({ tenantId, args }) => {
            const query = { tenantId, status: 'vacant', isActive: true }
            if (args.minDaysVacant) {
                query.vacantSince = {
                    $lte: new Date(Date.now() - args.minDaysVacant * 24 * 60 * 60 * 1000),
                }
            }

            const units = await unitSchema
                .find(query)
                .populate('propertyId', 'name nameBn')
                .sort({ vacantSince: 1 })
                .limit(Math.min(50, args.limit || 20))
                .lean()

            return {
                count: units.length,
                units: units.map((unit) => ({
                    unitNo: unit.unitNo,
                    property: unit.propertyId?.name,
                    floor: unit.floor,
                    sizeSqft: unit.sizeSqft,
                    rent: unit.rent,
                    daysVacant: unit.vacantSince ? daysAgo(unit.vacantSince) : null,
                    // ====== Ei unit khali thakay ekhono porjonto koto taka gache
                    rentLostSoFar: unit.vacantSince
                        ? Math.round((daysAgo(unit.vacantSince) / 30) * unit.rent)
                        : 0,
                })),
            }
        },
    },

    {
        name: 'getRentRoll',
        description:
            'Rent billed and collected for a month, with the collection rate. Use for "how much rent came in", "collection this month".',
        module: 'pack',
        action: 'view',
        parameters: {
            type: 'object',
            properties: {
                month: { type: 'string', description: 'YYYY-MM. Defaults to the current month.' },
                propertyId: { type: 'string', description: 'Limit to one building. Optional.' },
            },
        },
        handler: async ({ tenantId, args }) => {
            const now = new Date()
            const month =
                args.month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

            const match = { tenantId, month, status: { $ne: 'cancelled' } }
            if (args.propertyId) match.propertyId = args.propertyId

            const [totals] = await rentInvoiceSchema.aggregate([
                { $match: match },
                {
                    $group: {
                        _id: null,
                        billed: { $sum: '$totalAmount' },
                        collected: { $sum: '$paidAmount' },
                        outstanding: { $sum: '$dueAmount' },
                        invoices: { $sum: 1 },
                    },
                },
            ])

            const billed = totals?.billed || 0

            return {
                month,
                invoices: totals?.invoices || 0,
                billed,
                collected: totals?.collected || 0,
                outstanding: totals?.outstanding || 0,
                collectionRate: billed ? Number((((totals?.collected || 0) / billed) * 100).toFixed(1)) : 0,
            }
        },
    },

    {
        name: 'getRentArrears',
        description:
            'Tenants with overdue rent, how much and how long overdue, worst first. Use for "who has not paid rent", "overdue".',
        module: 'pack',
        action: 'view',
        parameters: {
            type: 'object',
            properties: { limit: { type: 'number', description: 'Top N. Default 10.' } },
        },
        handler: async ({ tenantId, args }) => {
            const asOf = new Date()

            const rows = await rentInvoiceSchema.aggregate([
                { $match: { tenantId, status: { $in: ['unpaid', 'partial'] }, dueDate: { $lt: asOf } } },
                {
                    $group: {
                        _id: '$partyId',
                        totalDue: { $sum: '$dueAmount' },
                        invoices: { $sum: 1 },
                        oldestDueDate: { $min: '$dueDate' },
                    },
                },
                { $sort: { totalDue: -1 } },
                { $limit: Math.min(50, args.limit || 10) },
            ])

            const parties = await partySchema
                .find({ tenantId, _id: { $in: rows.map((row) => row._id) } })
                .select('name nameBn phone')
                .lean()

            const [grand] = await rentInvoiceSchema.aggregate([
                { $match: { tenantId, status: { $in: ['unpaid', 'partial'] }, dueDate: { $lt: asOf } } },
                { $group: { _id: null, total: { $sum: '$dueAmount' } } },
            ])

            return {
                totalArrears: grand?.total || 0,
                tenants: rows.map((row) => {
                    const party = parties.find((item) => String(item._id) === String(row._id))
                    return {
                        name: party?.name || 'Unknown',
                        nameBn: party?.nameBn,
                        phone: party?.phone,
                        due: row.totalDue,
                        unpaidMonths: row.invoices,
                        daysOverdue: daysAgo(row.oldestDueDate, asOf),
                    }
                }),
            }
        },
    },

    {
        name: 'getLeasesExpiring',
        description:
            'Leases ending soon, so vacancies can be predicted and renewals chased. Use for "which contracts are ending", "who is leaving".',
        module: 'pack',
        action: 'view',
        parameters: {
            type: 'object',
            properties: { withinDays: { type: 'number', description: 'Look ahead this many days. Default 60.' } },
        },
        handler: async ({ tenantId, args }) => {
            const withinDays = args.withinDays || 60
            const until = new Date(Date.now() + withinDays * 24 * 60 * 60 * 1000)

            const leases = await leaseSchema
                .find({ tenantId, status: 'active', endDate: { $gte: new Date(), $lte: until } })
                .populate('partyId', 'name nameBn phone')
                .populate('unitId', 'unitNo')
                .sort({ endDate: 1 })
                .lean()

            return {
                withinDays,
                count: leases.length,
                monthlyRentAtRisk: leases.reduce((sum, lease) => sum + lease.rent, 0),
                leases: leases.map((lease) => ({
                    unitNo: lease.unitId?.unitNo,
                    tenant: lease.partyId?.name,
                    tenantBn: lease.partyId?.nameBn,
                    phone: lease.partyId?.phone,
                    rent: lease.rent,
                    endDate: lease.endDate,
                    daysLeft: daysUntil(lease.endDate),
                })),
            }
        },
    },

    {
        name: 'getBookingSummary',
        description:
            'Property sales bookings — total value, collected, outstanding installments. Use for "how many flats sold", "sales this year".',
        module: 'pack',
        action: 'view',
        parameters: {
            type: 'object',
            properties: {
                from: { type: 'string', description: 'Start date YYYY-MM-DD.' },
                to: { type: 'string', description: 'End date YYYY-MM-DD.' },
            },
        },
        handler: async ({ tenantId, args }) => {
            const match = { tenantId, status: { $ne: 'cancelled' } }
            if (args.from || args.to) {
                match.bookingDate = {}
                if (args.from) match.bookingDate.$gte = new Date(args.from)
                if (args.to) match.bookingDate.$lte = new Date(args.to)
            }

            const [bookings] = await bookingSchema.aggregate([
                { $match: match },
                { $group: { _id: null, count: { $sum: 1 }, value: { $sum: '$netPayable' }, down: { $sum: '$downPayment' } } },
            ])

            const [installments] = await installmentSchema.aggregate([
                { $match: { tenantId, status: { $ne: 'cancelled' } } },
                { $group: { _id: null, scheduled: { $sum: '$totalAmount' }, collected: { $sum: '$paidAmount' }, outstanding: { $sum: '$dueAmount' } } },
            ])

            return {
                bookings: bookings?.count || 0,
                totalValue: bookings?.value || 0,
                downPaymentsCollected: bookings?.down || 0,
                installmentsScheduled: installments?.scheduled || 0,
                installmentsCollected: installments?.collected || 0,
                installmentsOutstanding: installments?.outstanding || 0,
            }
        },
    },

    {
        name: 'getMaintenanceOverview',
        description:
            'Maintenance tickets — open count, cost by building and by category. Use for "repair cost", "how many complaints".',
        module: 'pack',
        action: 'view',
        parameters: {
            type: 'object',
            properties: {
                from: { type: 'string', description: 'Start date YYYY-MM-DD.' },
                to: { type: 'string', description: 'End date YYYY-MM-DD.' },
            },
        },
        handler: async ({ tenantId, args }) => {
            const match = { tenantId }
            if (args.from || args.to) {
                match.createdAt = {}
                if (args.from) match.createdAt.$gte = new Date(args.from)
                if (args.to) match.createdAt.$lte = new Date(args.to)
            }

            const byCategory = await maintenanceSchema.aggregate([
                { $match: match },
                { $group: { _id: '$category', tickets: { $sum: 1 }, cost: { $sum: '$actualCost' } } },
                { $sort: { cost: -1 } },
            ])

            const open = await maintenanceSchema.countDocuments({
                ...match,
                status: { $in: ['open', 'assigned', 'inProgress'] },
            })

            return {
                totalTickets: byCategory.reduce((sum, row) => sum + row.tickets, 0),
                openTickets: open,
                totalCost: byCategory.reduce((sum, row) => sum + row.cost, 0),
                byCategory: byCategory.map((row) => ({
                    category: row._id,
                    tickets: row.tickets,
                    cost: row.cost,
                })),
            }
        },
    },

    {
        name: 'getPropertyList',
        description:
            'All buildings with their unit counts and occupancy. Use when the user asks which buildings exist or wants a per-building comparison.',
        module: 'pack',
        action: 'view',
        parameters: { type: 'object', properties: {} },
        handler: async ({ tenantId }) => {
            const properties = await propertySchema
                .find({ tenantId, isActive: true })
                .select('name nameBn code')
                .lean()

            const stats = await unitSchema.aggregate([
                { $match: { tenantId, isActive: true } },
                { $group: { _id: { propertyId: '$propertyId', status: '$status' }, count: { $sum: 1 } } },
            ])

            return {
                properties: properties.map((property) => {
                    const rows = stats.filter(
                        (row) => String(row._id.propertyId) === String(property._id)
                    )
                    const total = rows.reduce((sum, row) => sum + row.count, 0)
                    const taken = rows
                        .filter((row) => ['occupied', 'sold'].includes(row._id.status))
                        .reduce((sum, row) => sum + row.count, 0)

                    return {
                        id: String(property._id),
                        name: property.name,
                        nameBn: property.nameBn,
                        totalUnits: total,
                        occupiedUnits: taken,
                        occupancyRate: total ? Number(((taken / total) * 100).toFixed(1)) : 0,
                    }
                }),
            }
        },
    },
]
