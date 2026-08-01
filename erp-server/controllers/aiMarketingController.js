const campaignSchema = require('../models/campaignSchema')
const partySchema = require('../models/partySchema')
const aiService = require('../services/ai/aiService')
const { computeSegments } = require('../services/analytics/rfmEngine')
const { nextNumber } = require('../services/docNumber')
const { getPackEngines, getPackModels } = require('../packs')
const { buildFilter, buildPagination, paginationMeta } = require('../services/queryBuilder')

// ====== AI Marketing Assistant (Feature #13).
//
// Kake pathano hobe seta deterministic (RFM segment / khali unit list).
// LLM shudhu lekha-ta likhe. Tai audience kokhono "ondaj" hoy na.

const CHANNEL_RULES = {
    facebook: 'A Facebook ad. 2-3 short lines, one emoji at most, end with a clear call to action.',
    whatsapp: 'A WhatsApp message. Personal, warm, under 60 words. Address the person by name.',
    sms: 'An SMS. HARD LIMIT 160 characters including spaces. No emoji. Include the phone number to call.',
    email: 'An email. A subject line on the first line prefixed "Subject: ", then a short body.',
    listing: 'A property listing description. 3-4 sentences, concrete details, no hype words.',
}

const marketingPrompt = ({ tenant, channel, language, tone }) =>
    `
You write marketing copy for ${tenant?.name || 'a property business'} in Bangladesh.

Channel: ${CHANNEL_RULES[channel]}
Language: write in ${language === 'bn' ? 'Bangla' : 'English'}.
Tone: ${tone}.

Rules:
- Use ONLY the facts given to you. Do not invent an amenity, a discount, a location or a deadline.
- Money is in Taka, written as ৳ with thousands separators.
- Output ONLY the message. No explanation, no options, no quotes around it.
`.trim()

// ====== Purpose theke deterministic audience + fact
const buildBrief = async ({ tenantId, purpose, unitIds }) => {
    const engines = getPackEngines()
    const { unitSchema } = getPackModels()

    if (purpose === 'vacantUnit') {
        const query = { tenantId, status: 'vacant', isActive: true }
        if (unitIds?.length) query._id = { $in: unitIds }

        const units = await unitSchema
            .find(query)
            .populate('propertyId', 'name nameBn address facilities')
            .limit(10)
            .lean()

        return {
            subject: 'vacant units',
            facts: units.map((unit) => ({
                unitNo: unit.unitNo,
                property: unit.propertyId?.name,
                area: unit.propertyId?.address?.area,
                sizeSqft: unit.sizeSqft,
                bedrooms: unit.bedrooms,
                bathrooms: unit.bathrooms,
                rent: unit.rent,
                serviceCharge: unit.serviceCharge,
                facilities: unit.propertyId?.facilities,
                facing: unit.facing,
            })),
            subjectRefs: units.map((unit) => ({
                docType: 'unit',
                docId: unit._id,
                label: `${unit.propertyId?.name || ''} ${unit.unitNo}`,
            })),
            audience: [],
        }
    }

    if (purpose === 'retention' || purpose === 'winBack') {
        const segments = await computeSegments({ tenantId, persist: false })
        const people = purpose === 'retention' ? segments.atRisk : segments.lost

        return {
            subject: purpose === 'retention' ? 'tenants who may be drifting away' : 'customers who have gone quiet',
            facts: {
                count: people.length,
                // ====== Byaktigoto naam LLM ke dei na — sudhu shape. Message-e naam
                // client-side e boshbe, tai ek-i lekha sobar jonno kaje lagbe.
                averageDaysSinceLastPayment: people.length
                    ? Math.round(people.reduce((sum, p) => sum + (p.daysSinceLastPayment || 0), 0) / people.length)
                    : 0,
            },
            subjectRefs: [],
            audience: people.map((person) => ({
                partyId: person.partyId,
                name: person.name,
                phone: person.phone,
                language: 'bn',
            })),
        }
    }

    if (purpose === 'rentReminder') {
        const parties = await partySchema
            .find({ tenantId, dueBalance: { $gt: 0 }, isActive: true })
            .select('name nameBn phone language dueBalance')
            .sort({ dueBalance: -1 })
            .limit(50)
            .lean()

        return {
            subject: 'tenants with overdue rent',
            facts: { count: parties.length, totalDue: parties.reduce((sum, p) => sum + p.dueBalance, 0) },
            subjectRefs: [],
            audience: parties.map((party) => ({
                partyId: party._id,
                name: party.name,
                phone: party.phone,
                language: party.language,
            })),
        }
    }

    return { subject: purpose, facts: {}, subjectRefs: [], audience: [] }
}

// ====== Generate
const generateCampaign = async (req, res) => {
    try {
        const { purpose, channel, language, tone, unitIds, name } = req.body

        if (!purpose)
            return res.status(400).send({ success: false, message: req.t('campaign.purposeRequired') })
        if (!CHANNEL_RULES[channel])
            return res.status(400).send({ success: false, message: req.t('campaign.invalidChannel') })

        const brief = await buildBrief({ tenantId: req.tenantId, purpose, unitIds })

        const hasSubject = Array.isArray(brief.facts) ? brief.facts.length : Object.keys(brief.facts).length
        if (!hasSubject && !brief.audience.length)
            return res.status(400).send({ success: false, message: req.t('campaign.nothingToWriteAbout') })

        const lang = language || req.lang

        const result = await aiService.chat({
            tenantId: req.tenantId,
            feature: 'marketing',
            temperature: 0.7,
            maxTokens: 1500,
            system: marketingPrompt({ tenant: req.tenant, channel, language: lang, tone: tone || 'friendly' }),
            messages: [
                {
                    role: 'user',
                    content: `Write about: ${brief.subject}\n\nFacts:\n${JSON.stringify(brief.facts, null, 1)}`,
                },
            ],
        })

        const content = (result.text || '').trim()

        // ====== SMS 160-er beshi hole seta pathano jabe na — user ke agei bole dei
        const tooLong = channel === 'sms' && content.length > 160

        const code = await nextNumber({ tenantId: req.tenantId, prefix: 'CAMP', yearly: true })

        const campaign = await campaignSchema.create({
            tenantId: req.tenantId,
            code,
            name: name || `${purpose} — ${channel}`,
            purpose,
            channel,
            language: lang,
            tone: tone || 'friendly',
            subjectRefs: brief.subjectRefs,
            audience: brief.audience,
            content,
            characterCount: content.length,
            createdByUserId: req.user._id,
            provider: result.provider,
            tokens: result.usage?.totalTokens || 0,
        })

        req.audit = { module: 'marketing', documentType: 'campaign', documentId: campaign._id }

        return res.status(201).send({
            success: true,
            message: req.t('campaign.generated'),
            data: {
                campaign,
                audienceCount: brief.audience.length,
                warning: tooLong ? req.t('campaign.smsTooLong', { count: content.length }) : null,
            },
        })
    } catch (error) {
        console.log(error)
        if (error.code === 'budgetExceeded')
            return res.status(429).send({ success: false, message: req.t('ai.budgetExceeded') })
        return res.status(503).send({ success: false, message: req.t('ai.unavailable') })
    }
}

const getCampaigns = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['purpose', 'channel', 'status']),
        }

        const total = await campaignSchema.countDocuments(query)
        const campaigns = await campaignSchema
            .find(query)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: campaigns,
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Edit + approve. Pathano-r age manush porbe — eta-o Decision 4 er dhara.
const updateCampaign = async (req, res) => {
    try {
        const { content, status, name } = req.body

        const campaign = await campaignSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!campaign)
            return res.status(404).send({ success: false, message: req.t('campaign.notFound') })
        if (campaign.status === 'sent')
            return res.status(400).send({ success: false, message: req.t('campaign.alreadySent') })

        if (content !== undefined) {
            campaign.content = content
            campaign.characterCount = content.length
        }
        if (name !== undefined) campaign.name = name
        if (status && ['approved', 'discarded'].includes(status)) campaign.status = status

        await campaign.save()

        return res
            .status(200)
            .send({ success: true, message: req.t('campaign.updated'), data: campaign })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Pathanor jonno ready link/text ber kore dey.
// Sotti-i SMS/WhatsApp gateway integration pore — ekhon wa.me link + copy text.
const getSendPayload = async (req, res) => {
    try {
        const campaign = await campaignSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!campaign)
            return res.status(404).send({ success: false, message: req.t('campaign.notFound') })
        if (campaign.status === 'draft')
            return res.status(400).send({ success: false, message: req.t('campaign.approveFirst') })

        const recipients = campaign.audience
            .filter((person) => person.phone)
            .map((person) => {
                // ====== {name} placeholder protita manusher naam die bodle jay
                const text = campaign.content.replace(/\{name\}/g, person.name || '')
                const phone = String(person.phone).replace(/\D/g, '')
                // ====== 01711... → 8801711...
                const international = phone.startsWith('88') ? phone : `88${phone}`

                return {
                    partyId: person.partyId,
                    name: person.name,
                    phone: person.phone,
                    text,
                    whatsappUrl:
                        campaign.channel === 'whatsapp'
                            ? `https://wa.me/${international}?text=${encodeURIComponent(text)}`
                            : null,
                }
            })

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                channel: campaign.channel,
                content: campaign.content,
                recipients,
                recipientCount: recipients.length,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

const markSent = async (req, res) => {
    try {
        const campaign = await campaignSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!campaign)
            return res.status(404).send({ success: false, message: req.t('campaign.notFound') })

        campaign.status = 'sent'
        campaign.sentAt = new Date()
        campaign.sentCount = Number(req.body.count) || campaign.audience.length
        await campaign.save()

        return res.status(200).send({ success: true, message: req.t('campaign.sent'), data: campaign })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { generateCampaign, getCampaigns, updateCampaign, getSendPayload, markSent, buildBrief }
