const maintenanceSchema = require('../models/maintenanceSchema')
const propertySchema = require('../models/propertySchema')
const unitSchema = require('../models/unitSchema')
const partySchema = require('../../../models/partySchema')
const { nextNumber } = require('../../../services/docNumber')
const { emit } = require('../../../services/automation/eventBus')
const { postMaintenanceCost } = require('../../../services/posting/journalPosting')
const {
    buildSearch,
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../../../services/queryBuilder')

// ====== Ticket kon kon obostha theke kon obostha-y jete pare.
// Ei map na thakle 'closed' ticket abar 'open' kore deoya jeto.
const ALLOWED_TRANSITIONS = {
    open: ['assigned', 'inProgress', 'cancelled'],
    assigned: ['inProgress', 'open', 'cancelled'],
    inProgress: ['resolved', 'assigned', 'cancelled'],
    resolved: ['closed', 'inProgress'],
    closed: [],
    cancelled: [],
}

// ====== Get Tickets
const getTickets = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)
        const search = buildSearch(req.query.search, ['code', 'title', 'titleBn', 'description'])

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, [
                'status',
                'priority',
                'category',
                'propertyId',
                'unitId',
                'vendorId',
            ]),
            ...(search || {}),
        }

        // ?open=true → ekhono shesh hoy nai
        if (req.query.open === 'true')
            query.status = { $in: ['open', 'assigned', 'inProgress'] }

        const sortMap = {
            oldest: { createdAt: 1 },
            cost_desc: { actualCost: -1 },
            // ====== urgent age — priority string, tai explicit order lage
            priority: { priority: -1, createdAt: -1 },
        }

        const total = await maintenanceSchema.countDocuments(query)
        const tickets = await maintenanceSchema
            .find(query)
            .populate('propertyId', 'name nameBn code')
            .populate('unitId', 'unitNo floor')
            .populate('vendorId', 'name nameBn phone code')
            .populate('raisedByPartyId', 'name nameBn phone')
            .sort(sortMap[req.query.sort] || { createdAt: -1 })
            .skip(skip)
            .limit(limit)

        const [summary] = await maintenanceSchema.aggregate([
            { $match: query },
            {
                $group: {
                    _id: null,
                    estimated: { $sum: '$estimatedCost' },
                    actual: { $sum: '$actualCost' },
                },
            },
        ])

        const openCount = await maintenanceSchema.countDocuments({
            ...query,
            status: { $in: ['open', 'assigned', 'inProgress'] },
        })

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: tickets,
            summary: {
                estimatedCost: summary?.estimated || 0,
                actualCost: summary?.actual || 0,
                openCount,
            },
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Ticket
const getTicket = async (req, res) => {
    try {
        const ticket = await maintenanceSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('propertyId', 'name nameBn code address')
            .populate('unitId', 'unitNo floor type')
            .populate('vendorId', 'name nameBn phone code')
            .populate('raisedByPartyId', 'name nameBn phone language')
            .populate('assignedToUserId', 'fullName')

        if (!ticket)
            return res.status(404).send({ success: false, message: req.t('maintenance.notFound') })

        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: ticket })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Create Ticket
const createTicket = async (req, res) => {
    try {
        const {
            propertyId,
            unitId,
            title,
            titleBn,
            description,
            category,
            priority,
            raisedByPartyId,
            estimatedCost,
            costBearer,
            tenantSharePercent,
        } = req.body

        if (!propertyId)
            return res
                .status(400)
                .send({ success: false, message: req.t('maintenance.propertyRequired') })
        if (!title)
            return res.status(400).send({ success: false, message: req.t('maintenance.titleRequired') })

        const property = await propertySchema.findOne({ _id: propertyId, tenantId: req.tenantId })
        if (!property)
            return res.status(404).send({ success: false, message: req.t('property.notFound') })

        // ====== Unit dile seta ei property-r-i kina — onno building-er unit jora lagano jabe na
        if (unitId) {
            const unit = await unitSchema.findOne({ _id: unitId, tenantId: req.tenantId })
            if (!unit) return res.status(404).send({ success: false, message: req.t('unit.notFound') })
            if (String(unit.propertyId) !== String(propertyId))
                return res
                    .status(400)
                    .send({ success: false, message: req.t('maintenance.unitPropertyMismatch') })
        }

        const code = await nextNumber({ tenantId: req.tenantId, prefix: 'MNT', yearly: true })

        const ticket = await maintenanceSchema.create({
            tenantId: req.tenantId,
            code,
            propertyId,
            unitId: unitId || null,
            raisedByPartyId: raisedByPartyId || null,
            raisedByUserId: req.user._id,
            title,
            titleBn,
            description,
            category,
            priority,
            estimatedCost: Number(estimatedCost || 0),
            costBearer,
            tenantSharePercent: Number(tenantSharePercent || 0),
        })

        emit('maintenance:raised', {
            tenantId: req.tenantId,
            ticketId: ticket._id,
            code: ticket.code,
            propertyId,
            propertyName: property.name,
            unitId: unitId || null,
            title,
            category: ticket.category,
            priority: ticket.priority,
        })

        req.audit = { module: 'pack', documentType: 'maintenance', documentId: ticket._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('maintenance.created'), data: ticket })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Update Ticket — status transition niyom mene
const updateTicket = async (req, res) => {
    try {
        const { status, vendorId, assignedToUserId, actualCost, resolutionNote } = req.body

        const ticket = await maintenanceSchema.findOne({
            _id: req.params.id,
            tenantId: req.tenantId,
        })
        if (!ticket)
            return res.status(404).send({ success: false, message: req.t('maintenance.notFound') })

        if (status && status !== ticket.status) {
            const allowed = ALLOWED_TRANSITIONS[ticket.status] || []
            if (!allowed.includes(status))
                return res.status(400).send({
                    success: false,
                    message: req.t('maintenance.invalidTransition', {
                        from: ticket.status,
                        to: status,
                    }),
                })
        }

        if (vendorId) {
            const vendor = await partySchema.findOne({ _id: vendorId, tenantId: req.tenantId })
            if (!vendor)
                return res.status(400).send({ success: false, message: req.t('party.notFound') })
            ticket.vendorId = vendorId
            if (!ticket.assignedAt) ticket.assignedAt = new Date()
        }

        if (assignedToUserId !== undefined) ticket.assignedToUserId = assignedToUserId
        if (resolutionNote !== undefined) ticket.resolutionNote = resolutionNote

        const editable = ['title', 'titleBn', 'description', 'category', 'priority',
                          'estimatedCost', 'costBearer', 'tenantSharePercent', 'notes']
        editable.forEach((field) => {
            if (req.body[field] !== undefined) ticket[field] = req.body[field]
        })

        if (actualCost !== undefined) ticket.actualCost = Number(actualCost)

        if (status) {
            ticket.status = status
            if (status === 'resolved') {
                // ====== Resolve korte gele koto khoroch holo bolte hobe — na hole
                // per-property cost report ar fraud detection dutoi ondho hoye jabe
                if (!ticket.actualCost && !ticket.estimatedCost)
                    return res
                        .status(400)
                        .send({ success: false, message: req.t('maintenance.costRequired') })
                ticket.resolvedAt = new Date()
            }
            if (status === 'closed') ticket.closedAt = new Date()
        }

        await ticket.save()

        if (status === 'resolved' && ticket.actualCost > 0) {
            // ====== Khoroch journal e — na hole P&L e maintenance expense uthbe na
            await postMaintenanceCost({
                tenantId: req.tenantId,
                ticket,
                isPaid: req.body.isPaid !== false,
                postedBy: req.user._id,
            })
        }

        if (status === 'resolved') {
            emit('maintenance:resolved', {
                tenantId: req.tenantId,
                ticketId: ticket._id,
                code: ticket.code,
                propertyId: ticket.propertyId,
                unitId: ticket.unitId,
                vendorId: ticket.vendorId,
                actualCost: ticket.actualCost,
                resolutionHours: ticket.resolutionHours,
            })
        }

        req.audit = { module: 'pack', documentType: 'maintenance', documentId: ticket._id }

        return res
            .status(200)
            .send({ success: true, message: req.t('maintenance.updated'), data: ticket })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Per-property maintenance cost — Phase 6 profit analysis-e 'khoroch berche keno' er utto
const getMaintenanceSummary = async (req, res) => {
    try {
        const match = { tenantId: req.tenantId }
        if (req.query.from || req.query.to) {
            match.createdAt = {}
            if (req.query.from) match.createdAt.$gte = new Date(req.query.from)
            if (req.query.to) match.createdAt.$lte = new Date(req.query.to)
        }

        const byProperty = await maintenanceSchema.aggregate([
            { $match: match },
            {
                $group: {
                    _id: '$propertyId',
                    tickets: { $sum: 1 },
                    actualCost: { $sum: '$actualCost' },
                    estimatedCost: { $sum: '$estimatedCost' },
                    open: {
                        $sum: {
                            $cond: [{ $in: ['$status', ['open', 'assigned', 'inProgress']] }, 1, 0],
                        },
                    },
                },
            },
            { $sort: { actualCost: -1 } },
        ])

        const byCategory = await maintenanceSchema.aggregate([
            { $match: match },
            { $group: { _id: '$category', tickets: { $sum: 1 }, actualCost: { $sum: '$actualCost' } } },
            { $sort: { actualCost: -1 } },
        ])

        const byVendor = await maintenanceSchema.aggregate([
            { $match: { ...match, vendorId: { $ne: null } } },
            {
                $group: {
                    _id: '$vendorId',
                    jobs: { $sum: 1 },
                    actualCost: { $sum: '$actualCost' },
                    resolved: { $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] } },
                },
            },
            { $sort: { actualCost: -1 } },
            { $limit: 20 },
        ])

        const properties = await propertySchema
            .find({ tenantId: req.tenantId, _id: { $in: byProperty.map((row) => row._id) } })
            .select('name nameBn code')
        const vendors = await partySchema
            .find({ tenantId: req.tenantId, _id: { $in: byVendor.map((row) => row._id) } })
            .select('name nameBn phone code')

        const nameOf = (list, id) => list.find((item) => String(item._id) === String(id)) || null

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                byProperty: byProperty.map((row) => ({ ...row, property: nameOf(properties, row._id) })),
                byCategory,
                byVendor: byVendor.map((row) => ({ ...row, vendor: nameOf(vendors, row._id) })),
                total: {
                    tickets: byProperty.reduce((sum, row) => sum + row.tickets, 0),
                    actualCost: byProperty.reduce((sum, row) => sum + row.actualCost, 0),
                    open: byProperty.reduce((sum, row) => sum + row.open, 0),
                },
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { getTickets, getTicket, createTicket, updateTicket, getMaintenanceSummary }
