const partySchema = require('../models/partySchema')
const { nextNumber } = require('../services/docNumber')
const { PARTY_TYPES } = require('../services/constants')
const {
    buildSearch,
    buildFilter,
    buildPagination,
    paginationMeta,
} = require('../services/queryBuilder')

// ====== Get Parties
const getParties = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)
        const search = buildSearch(req.query.search, ['name', 'nameBn', 'code', 'phone', 'email'])

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['segment', 'isActive']),
            ...(search || {}),
        }

        // ?type=tenant → jader type array e 'tenant' ache
        if (req.query.type) query.type = { $in: String(req.query.type).split(',') }
        // ?hasDue=true → shudhu bakiwala
        if (req.query.hasDue === 'true') query.dueBalance = { $gt: 0 }

        const sortMap = {
            name_asc: { name: 1 },
            name_desc: { name: -1 },
            due_desc: { dueBalance: -1 },
            newest: { createdAt: -1 },
        }

        const total = await partySchema.countDocuments(query)
        const parties = await partySchema
            .find(query)
            .sort(sortMap[req.query.sort] || { createdAt: -1 })
            .skip(skip)
            .limit(limit)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: parties,
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Get Single Party
const getParty = async (req, res) => {
    try {
        const party = await partySchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!party)
            return res.status(404).send({ success: false, message: req.t('party.notFound') })

        return res
            .status(200)
            .send({ success: true, message: req.t('common.fetched'), data: party })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Create Party
const createParty = async (req, res) => {
    try {
        const { name, nameBn, type, phone, altPhone, email, address, nid, tin, language, creditLimit, notes } =
            req.body

        if (!name)
            return res.status(400).send({ success: false, message: req.t('party.nameRequired') })

        const types = Array.isArray(type) ? type : type ? [type] : ['tenant']
        const invalid = types.filter((item) => !PARTY_TYPES.includes(item))
        if (invalid.length)
            return res
                .status(400)
                .send({ success: false, message: req.t('party.invalidType', { type: invalid.join(', ') }) })

        // ====== Ek-i phone e agei keu ache kina — duplicate master data ERP-er boro problem
        if (phone) {
            const duplicate = await partySchema.findOne({ tenantId: req.tenantId, phone })
            if (duplicate)
                return res.status(400).send({
                    success: false,
                    message: req.t('party.phoneExists', { name: duplicate.name }),
                })
        }

        const code = await nextNumber({ tenantId: req.tenantId, prefix: 'PTY' })

        const party = await partySchema.create({
            tenantId: req.tenantId,
            code,
            name,
            nameBn,
            type: types,
            phone,
            altPhone,
            email,
            address,
            nid,
            tin,
            language: language || req.tenant.language,
            creditLimit,
            notes,
        })

        req.audit = { module: 'party', documentType: 'party', documentId: party._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('party.created'), data: party })
    } catch (error) {
        console.log(error)
        if (error.code === 11000)
            return res.status(400).send({ success: false, message: req.t('party.duplicate') })
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Update Party
const updateParty = async (req, res) => {
    try {
        const party = await partySchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!party)
            return res.status(404).send({ success: false, message: req.t('party.notFound') })

        // ====== Balance gulo posting service maintain kore — hate edit kora jabe na
        const editable = [
            'name',
            'nameBn',
            'type',
            'phone',
            'altPhone',
            'email',
            'address',
            'nid',
            'tin',
            'language',
            'creditLimit',
            'notes',
            'isActive',
        ]

        editable.forEach((field) => {
            if (req.body[field] !== undefined) party[field] = req.body[field]
        })

        await party.save()

        req.audit = { module: 'party', documentType: 'party', documentId: party._id }

        return res
            .status(200)
            .send({ success: true, message: req.t('party.updated'), data: party })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Delete Party — soft delete. ERP-e history mucha jay na, tai isActive false.
const deleteParty = async (req, res) => {
    try {
        const party = await partySchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!party)
            return res.status(404).send({ success: false, message: req.t('party.notFound') })

        if (party.dueBalance > 0)
            return res.status(400).send({ success: false, message: req.t('party.hasDue') })

        party.isActive = false
        await party.save()

        req.audit = { module: 'party', action: 'delete', documentType: 'party', documentId: party._id }

        return res
            .status(200)
            .send({ success: true, message: req.t('party.deleted'), data: null })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { getParties, getParty, createParty, updateParty, deleteParty }
