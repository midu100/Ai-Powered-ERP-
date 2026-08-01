const unitSchema = require('../models/unitSchema')
const propertySchema = require('../models/propertySchema')
const { nextNumber } = require('../../../services/docNumber')
const { withTransaction, sessionOption } = require('../../../services/transaction')
const {
    buildSearch,
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../../../services/queryBuilder')

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

// ====== Get Units
const getUnits = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)
        const search = buildSearch(req.query.search, ['unitNo', 'name', 'nameBn', 'code'])

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['propertyId', 'type', 'status', 'floor', 'facing', 'isActive']),
            ...(search || {}),
        }

        // ?minRent=15000&maxRent=40000
        if (req.query.minRent || req.query.maxRent) {
            query.rent = {}
            if (req.query.minRent) query.rent.$gte = Number(req.query.minRent)
            if (req.query.maxRent) query.rent.$lte = Number(req.query.maxRent)
        }

        // ?vacantDays=90 → 90 din er beshi khali (Phase 6 idle unit er base query)
        if (req.query.vacantDays) {
            const cutoff = new Date(Date.now() - Number(req.query.vacantDays) * 24 * 60 * 60 * 1000)
            query.status = 'vacant'
            query.vacantSince = { $lte: cutoff }
        }

        const sortMap = {
            unit_asc: { floor: 1, unitNo: 1 },
            rent_asc: { rent: 1 },
            rent_desc: { rent: -1 },
            vacant_longest: { vacantSince: 1 },
            newest: { createdAt: -1 },
        }

        const total = await unitSchema.countDocuments(query)
        const units = await unitSchema
            .find(query)
            .populate('propertyId', 'name nameBn code')
            .populate('currentPartyId', 'name nameBn phone code')
            .sort(sortMap[req.query.sort] || { floor: 1, unitNo: 1 })
            .skip(skip)
            .limit(limit)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: units,
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Unit
const getUnit = async (req, res) => {
    try {
        const unit = await unitSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('propertyId', 'name nameBn code address')
            .populate('currentPartyId', 'name nameBn phone code')

        if (!unit) return res.status(404).send({ success: false, message: req.t('unit.notFound') })

        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: unit })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Create Unit
const createUnit = async (req, res) => {
    try {
        const { propertyId, unitNo } = req.body

        if (!propertyId)
            return res.status(400).send({ success: false, message: req.t('unit.propertyRequired') })
        if (!unitNo)
            return res.status(400).send({ success: false, message: req.t('unit.unitNoRequired') })

        const property = await propertySchema.findOne({ _id: propertyId, tenantId: req.tenantId })
        if (!property)
            return res.status(404).send({ success: false, message: req.t('property.notFound') })

        const duplicate = await unitSchema.findOne({
            tenantId: req.tenantId,
            propertyId,
            unitNo: String(unitNo).trim(),
        })
        if (duplicate)
            return res
                .status(400)
                .send({ success: false, message: req.t('unit.duplicate', { unitNo }) })

        const code = await nextNumber({ tenantId: req.tenantId, prefix: 'UNIT' })

        const unit = await unitSchema.create({
            ...req.body,
            tenantId: req.tenantId,
            code,
            unitNo: String(unitNo).trim(),
            serviceCharge:
                req.body.serviceCharge !== undefined
                    ? req.body.serviceCharge
                    : property.defaultServiceCharge,
            // ====== Notun unit sob somoy vacant theke shuru — occupied kora jay shudhu lease die (Phase 2)
            status: 'vacant',
            currentLeaseId: null,
            currentPartyId: null,
        })

        req.audit = { module: 'pack', documentType: 'unit', documentId: unit._id }

        return res.status(201).send({ success: true, message: req.t('unit.created'), data: unit })
    } catch (error) {
        console.log(error)
        if (error.code === 11000)
            return res.status(400).send({ success: false, message: req.t('unit.duplicateCode') })
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Bulk Create — '৫ তলা, প্রতি তলায় ৪টি ফ্ল্যাট' → 20 ta unit ek clicke.
// Building tolar por hate 20 ta form bhorte hobe na.
const bulkCreateUnits = async (req, res) => {
    try {
        const {
            propertyId,
            fromFloor = 1,
            toFloor,
            unitsPerFloor,
            naming = 'letter',
            ...defaults
        } = req.body

        if (!propertyId)
            return res.status(400).send({ success: false, message: req.t('unit.propertyRequired') })
        if (!toFloor || !unitsPerFloor)
            return res.status(400).send({ success: false, message: req.t('unit.bulkRangeRequired') })

        const from = Number(fromFloor)
        const to = Number(toFloor)
        const perFloor = Number(unitsPerFloor)

        if (to < from)
            return res.status(400).send({ success: false, message: req.t('unit.bulkRangeInvalid') })
        if (perFloor > LETTERS.length && naming === 'letter')
            return res.status(400).send({ success: false, message: req.t('unit.bulkTooManyLetters') })

        const totalToCreate = (to - from + 1) * perFloor
        if (totalToCreate > 500)
            return res
                .status(400)
                .send({ success: false, message: req.t('unit.bulkTooMany', { max: 500 }) })

        const property = await propertySchema.findOne({ _id: propertyId, tenantId: req.tenantId })
        if (!property)
            return res.status(404).send({ success: false, message: req.t('property.notFound') })

        // ====== Kon unitNo agei ache — sudhu baki gulo banabo
        const existing = await unitSchema
            .find({ tenantId: req.tenantId, propertyId })
            .select('unitNo')
        const taken = new Set(existing.map((item) => item.unitNo))

        const rows = []
        const skipped = []

        for (let floor = from; floor <= to; floor += 1) {
            for (let index = 0; index < perFloor; index += 1) {
                const suffix = naming === 'letter' ? LETTERS[index] : String(index + 1).padStart(2, '0')
                const unitNo = `${floor}-${suffix}`

                if (taken.has(unitNo)) {
                    skipped.push(unitNo)
                    continue
                }

                rows.push({ floor, unitNo })
            }
        }

        if (!rows.length)
            return res.status(400).send({ success: false, message: req.t('unit.bulkAllExist') })

        // ====== Number generate + insert ek transaction e — majhkhane fail hole kichu-i thakbe na
        const units = await withTransaction(async (session) => {
            const option = sessionOption(session)
            const docs = []

            for (const row of rows) {
                const code = await nextNumber({
                    tenantId: req.tenantId,
                    prefix: 'UNIT',
                    session,
                })

                docs.push({
                    ...defaults,
                    tenantId: req.tenantId,
                    propertyId,
                    code,
                    unitNo: row.unitNo,
                    floor: row.floor,
                    status: 'vacant',
                    serviceCharge:
                        defaults.serviceCharge !== undefined
                            ? defaults.serviceCharge
                            : property.defaultServiceCharge,
                })
            }

            return unitSchema.create(docs, { ...option, ordered: true })
        })

        // ====== Property-r floor count ta-o thik kore dei
        if (property.floors < to) {
            property.floors = to
            await property.save()
        }

        req.audit = {
            module: 'pack',
            documentType: 'unit',
            documentId: propertyId,
            changes: { created: units.length, skipped },
        }

        return res.status(201).send({
            success: true,
            message: req.t('unit.bulkCreated', { count: units.length }),
            data: { created: units.length, skipped, units },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Update Unit
const updateUnit = async (req, res) => {
    try {
        const unit = await unitSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!unit) return res.status(404).send({ success: false, message: req.t('unit.notFound') })

        if (req.body.unitNo && req.body.unitNo !== unit.unitNo) {
            const duplicate = await unitSchema.findOne({
                tenantId: req.tenantId,
                propertyId: unit.propertyId,
                unitNo: String(req.body.unitNo).trim(),
                _id: { $ne: unit._id },
            })
            if (duplicate)
                return res.status(400).send({
                    success: false,
                    message: req.t('unit.duplicate', { unitNo: req.body.unitNo }),
                })
        }

        // ====== status / currentLeaseId / currentPartyId ekhane nai —
        // ogulo shudhu lease posting (Phase 2) palte parbe, hate na
        const editable = [
            'unitNo',
            'name',
            'nameBn',
            'type',
            'floor',
            'sizeSqft',
            'bedrooms',
            'bathrooms',
            'balconies',
            'facing',
            'rent',
            'serviceCharge',
            'advanceMonths',
            'salePrice',
            'pricePerSqft',
            'features',
            'notes',
            'isActive',
        ]

        editable.forEach((field) => {
            if (req.body[field] !== undefined) unit[field] = req.body[field]
        })

        await unit.save()

        req.audit = { module: 'pack', documentType: 'unit', documentId: unit._id }

        return res.status(200).send({ success: true, message: req.t('unit.updated'), data: unit })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Delete Unit — bhaRatia thakle mucha jabe na
const deleteUnit = async (req, res) => {
    try {
        const unit = await unitSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!unit) return res.status(404).send({ success: false, message: req.t('unit.notFound') })

        if (['occupied', 'booked', 'sold'].includes(unit.status))
            return res
                .status(400)
                .send({ success: false, message: req.t('unit.cannotDeleteOccupied') })

        unit.isActive = false
        await unit.save()

        req.audit = { module: 'pack', action: 'delete', documentType: 'unit', documentId: unit._id }

        return res.status(200).send({ success: true, message: req.t('unit.deleted'), data: null })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = {
    getUnits,
    getUnit,
    createUnit,
    bulkCreateUnits,
    updateUnit,
    deleteUnit,
}
