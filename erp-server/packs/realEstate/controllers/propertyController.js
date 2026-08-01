const propertySchema = require('../models/propertySchema')
const unitSchema = require('../models/unitSchema')
const partySchema = require('../../../models/partySchema')
const { nextNumber } = require('../../../services/docNumber')
const {
    buildSearch,
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../../../services/queryBuilder')

// ====== Property list-er sathe unit count + occupancy ek shathe ashe,
// tai client ke protita property-r jonno alada call korte hoy na (N+1 problem)
const attachUnitStats = async (tenantId, properties) => {
    if (!properties.length) return properties

    const ids = properties.map((item) => item._id)

    const stats = await unitSchema.aggregate([
        { $match: { tenantId, propertyId: { $in: ids }, isActive: true } },
        { $group: { _id: { propertyId: '$propertyId', status: '$status' }, count: { $sum: 1 } } },
    ])

    const byProperty = {}
    stats.forEach((row) => {
        const key = String(row._id.propertyId)
        if (!byProperty[key]) byProperty[key] = { total: 0 }
        byProperty[key][row._id.status] = row.count
        byProperty[key].total += row.count
    })

    return properties.map((property) => {
        const stat = byProperty[String(property._id)] || { total: 0 }
        const occupied = (stat.occupied || 0) + (stat.sold || 0)

        return {
            ...property.toObject(),
            units: {
                total: stat.total,
                vacant: stat.vacant || 0,
                occupied: stat.occupied || 0,
                booked: stat.booked || 0,
                sold: stat.sold || 0,
                maintenance: stat.maintenance || 0,
                occupancyRate: stat.total ? Number(((occupied / stat.total) * 100).toFixed(1)) : 0,
            },
        }
    })
}

// ====== Get Properties
const getProperties = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)
        const search = buildSearch(req.query.search, ['name', 'nameBn', 'code', 'address.area'])

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['type', 'status', 'ownerId', 'isActive']),
            ...(search || {}),
        }

        const sortMap = {
            name_asc: { name: 1 },
            name_desc: { name: -1 },
            newest: { createdAt: -1 },
        }

        const total = await propertySchema.countDocuments(query)
        const properties = await propertySchema
            .find(query)
            .populate('ownerId', 'name nameBn phone code')
            .sort(sortMap[req.query.sort] || { createdAt: -1 })
            .skip(skip)
            .limit(limit)

        const data = await attachUnitStats(req.tenantId, properties)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data,
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Property
const getProperty = async (req, res) => {
    try {
        const property = await propertySchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('ownerId', 'name nameBn phone code')

        if (!property)
            return res.status(404).send({ success: false, message: req.t('property.notFound') })

        const [data] = await attachUnitStats(req.tenantId, [property])

        return res.status(200).send({ success: true, message: req.t('common.fetched'), data })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Create Property
const createProperty = async (req, res) => {
    try {
        const {
            name,
            nameBn,
            type,
            status,
            ownerId,
            address,
            geo,
            floors,
            landSizeKatha,
            facilities,
            defaultServiceCharge,
            notes,
        } = req.body

        if (!name)
            return res.status(400).send({ success: false, message: req.t('property.nameRequired') })

        // ====== Owner dile seta ei tenant-er party kina, ar sotti-i owner kina — dutoi check
        if (ownerId) {
            const owner = await partySchema.findOne({ _id: ownerId, tenantId: req.tenantId })
            if (!owner)
                return res.status(400).send({ success: false, message: req.t('party.notFound') })
            if (!owner.type.includes('owner'))
                return res
                    .status(400)
                    .send({ success: false, message: req.t('property.notAnOwner', { name: owner.name }) })
        }

        const code = await nextNumber({ tenantId: req.tenantId, prefix: 'PROP' })

        const property = await propertySchema.create({
            tenantId: req.tenantId,
            code,
            name,
            nameBn,
            type,
            status,
            ownerId: ownerId || null,
            address,
            geo,
            floors,
            landSizeKatha,
            facilities,
            defaultServiceCharge,
            notes,
        })

        req.audit = { module: 'pack', documentType: 'property', documentId: property._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('property.created'), data: property })
    } catch (error) {
        console.log(error)
        if (error.code === 11000)
            return res.status(400).send({ success: false, message: req.t('property.duplicate') })
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Update Property
const updateProperty = async (req, res) => {
    try {
        const property = await propertySchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!property)
            return res.status(404).send({ success: false, message: req.t('property.notFound') })

        if (req.body.ownerId) {
            const owner = await partySchema.findOne({ _id: req.body.ownerId, tenantId: req.tenantId })
            if (!owner)
                return res.status(400).send({ success: false, message: req.t('party.notFound') })
        }

        const editable = [
            'name',
            'nameBn',
            'type',
            'status',
            'ownerId',
            'address',
            'geo',
            'floors',
            'landSizeKatha',
            'facilities',
            'defaultServiceCharge',
            'notes',
            'isActive',
        ]

        editable.forEach((field) => {
            if (req.body[field] !== undefined) property[field] = req.body[field]
        })

        await property.save()

        req.audit = { module: 'pack', documentType: 'property', documentId: property._id }

        return res
            .status(200)
            .send({ success: true, message: req.t('property.updated'), data: property })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Delete Property — occupied unit thakle mucha jabe na
const deleteProperty = async (req, res) => {
    try {
        const property = await propertySchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!property)
            return res.status(404).send({ success: false, message: req.t('property.notFound') })

        const occupied = await unitSchema.countDocuments({
            tenantId: req.tenantId,
            propertyId: property._id,
            status: { $in: ['occupied', 'booked', 'sold'] },
            isActive: true,
        })

        if (occupied)
            return res
                .status(400)
                .send({ success: false, message: req.t('property.hasOccupiedUnits', { count: occupied }) })

        property.isActive = false
        await property.save()
        await unitSchema.updateMany(
            { tenantId: req.tenantId, propertyId: property._id },
            { isActive: false }
        )

        req.audit = { module: 'pack', action: 'delete', documentType: 'property', documentId: property._id }

        return res
            .status(200)
            .send({ success: true, message: req.t('property.deleted'), data: null })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { getProperties, getProperty, createProperty, updateProperty, deleteProperty }
