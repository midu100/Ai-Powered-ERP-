const partySchema = require('../../../models/partySchema')
const paymentSchema = require('../../../models/paymentSchema')
const { getStatement } = require('../../posting/ledgerPosting')

// ====== CRM tool — manush niye proshno. "কে সবচেয়ে বেশি দিয়েছে", "কার বাকি আছে"

module.exports = [
    {
        name: 'searchParty',
        description:
            'Find a person or organisation by name (Bangla or English) or phone number. Call this first when the user names someone, to get their id before asking for their details.',
        module: 'party',
        action: 'view',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Name or phone number, Bangla or English.' },
                type: {
                    type: 'string',
                    description: 'Optional filter: tenant, buyer, owner, vendor or agent.',
                },
            },
            required: ['query'],
        },
        handler: async ({ tenantId, args }) => {
            const escaped = String(args.query || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

            const query = {
                tenantId,
                $or: [
                    { name: { $regex: escaped, $options: 'i' } },
                    { nameBn: { $regex: escaped, $options: 'i' } },
                    { phone: { $regex: escaped, $options: 'i' } },
                    { code: { $regex: escaped, $options: 'i' } },
                ],
            }
            if (args.type) query.type = args.type

            const parties = await partySchema
                .find(query)
                .limit(10)
                .select('name nameBn phone code type dueBalance advanceBalance')
                .lean()

            return {
                found: parties.length,
                people: parties.map((party) => ({
                    id: String(party._id),
                    code: party.code,
                    name: party.name,
                    nameBn: party.nameBn,
                    phone: party.phone,
                    type: party.type,
                    due: party.dueBalance,
                    advance: party.advanceBalance,
                })),
            }
        },
    },

    {
        name: 'getTopPayers',
        description:
            'People who paid the most money in a period, largest first. Use for "who paid the most", "best customer".',
        module: 'party',
        action: 'view',
        parameters: {
            type: 'object',
            properties: {
                from: { type: 'string', description: 'Start date YYYY-MM-DD.' },
                to: { type: 'string', description: 'End date YYYY-MM-DD.' },
                limit: { type: 'number', description: 'Top N. Default 10.' },
            },
        },
        handler: async ({ tenantId, args }) => {
            const match = { tenantId, status: 'posted' }
            if (args.from || args.to) {
                match.date = {}
                if (args.from) match.date.$gte = new Date(args.from)
                if (args.to) match.date.$lte = new Date(args.to)
            }

            const rows = await paymentSchema.aggregate([
                { $match: match },
                { $group: { _id: '$partyId', paid: { $sum: '$amount' }, payments: { $sum: 1 } } },
                { $sort: { paid: -1 } },
                { $limit: Math.min(50, args.limit || 10) },
            ])

            const parties = await partySchema
                .find({ tenantId, _id: { $in: rows.map((row) => row._id) } })
                .select('name nameBn phone code')
                .lean()

            return {
                period: { from: args.from || 'all time', to: args.to || 'today' },
                people: rows.map((row) => {
                    const party = parties.find((item) => String(item._id) === String(row._id))
                    return {
                        name: party?.name || 'Unknown',
                        nameBn: party?.nameBn,
                        phone: party?.phone,
                        paid: row.paid,
                        payments: row.payments,
                    }
                }),
            }
        },
    },

    {
        name: 'getPartyStatement',
        description:
            'Full transaction history and running balance for one person. Call searchParty first to get the id.',
        module: 'accounting',
        action: 'view',
        parameters: {
            type: 'object',
            properties: {
                partyId: { type: 'string', description: 'The person id from searchParty.' },
                from: { type: 'string', description: 'Start date YYYY-MM-DD.' },
                to: { type: 'string', description: 'End date YYYY-MM-DD.' },
            },
            required: ['partyId'],
        },
        handler: async ({ tenantId, args }) => {
            const party = await partySchema.findOne({ _id: args.partyId, tenantId }).lean()
            if (!party) return { error: 'That person was not found' }

            const statement = await getStatement({
                tenantId,
                partyId: party._id,
                from: args.from,
                to: args.to,
            })

            return {
                person: { name: party.name, nameBn: party.nameBn, phone: party.phone },
                opening: statement.opening,
                closing: statement.closing,
                totalBilled: statement.totalDebit,
                totalPaid: statement.totalCredit,
                // ====== Free tier e token bachate shudhu shesh 20-ta row
                recentEntries: statement.entries.slice(-20).map((entry) => ({
                    date: entry.date,
                    particulars: entry.particulars,
                    debit: entry.debit,
                    credit: entry.credit,
                    balance: entry.runningBalance,
                })),
            }
        },
    },

    {
        name: 'getPartyCount',
        description: 'How many tenants, buyers, owners, vendors and agents are on record.',
        module: 'party',
        action: 'view',
        parameters: { type: 'object', properties: {} },
        handler: async ({ tenantId }) => {
            const rows = await partySchema.aggregate([
                { $match: { tenantId, isActive: true } },
                { $unwind: '$type' },
                { $group: { _id: '$type', count: { $sum: 1 } } },
            ])

            const total = await partySchema.countDocuments({ tenantId, isActive: true })

            return {
                total,
                byType: rows.reduce((acc, row) => ({ ...acc, [row._id]: row.count }), {}),
            }
        },
    },
]
