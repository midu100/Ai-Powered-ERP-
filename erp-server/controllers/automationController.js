const automationRuleSchema = require('../models/automationRuleSchema')
const aiService = require('../services/ai/aiService')
const { nextNumber } = require('../services/docNumber')
const { matches, runRule } = require('../services/automation/ruleEngine')
const { getPackEvents } = require('../packs')
const { buildFilter, buildPagination, paginationMeta } = require('../services/queryBuilder')

// ====== AI Workflow Automation (Bonus feature).
//
// Bangla bakko → rule JSON. LLM EKBAR-i chole (ekhane), tarpor rule-ta pure JS.

// ====== Kon kon event-e rule bandha jay + tader payload field
const EVENT_CATALOG = {
    'rent:overdue': ['daysOverdue', 'dueAmount', 'partyName', 'partyPhone', 'unitNo', 'month'],
    'rent:invoiced': ['amount', 'partyName', 'unitNo', 'month', 'dueDate'],
    'rent:collected': ['amount', 'method', 'partyName', 'advance'],
    'lease:expiring': ['daysLeft', 'partyName', 'partyPhone', 'unitNo', 'rent'],
    'lease:created': ['partyName', 'unitNo', 'rent'],
    'lease:terminated': ['partyName', 'unitNo', 'outstandingDue'],
    'unit:vacant': ['unitNo', 'rent', 'propertyId'],
    'installment:due': ['daysOverdue', 'dueAmount', 'partyName', 'partyPhone', 'installmentNo'],
    'booking:created': ['netPayable', 'downPayment', 'partyName', 'unitNo'],
    'maintenance:raised': ['title', 'category', 'priority', 'propertyName', 'unitId'],
    'maintenance:resolved': ['actualCost', 'resolutionHours', 'vendorId'],
    'expense:created': ['title', 'amount', 'accountName'],
}

const rulePrompt = () =>
    `
You turn one sentence of Bangla, English or Banglish into an automation rule for a property ERP.

Return ONLY JSON:

{
  "name": "short English name for the rule",
  "trigger": { "event": "<one of the events below>", "conditions": [ { "field": "...", "op": ">=", "value": 7 } ] },
  "actions": [ { "type": "createReminder" | "notifyAdmin" | "sendEmail" | "sendWhatsApp",
                 "config": { "text": "message with {field} placeholders", "severity": "high" } } ],
  "confidence": 0.0-1.0,
  "unsupported": ["anything the user asked for that cannot be expressed"]
}

Available events and the fields each one carries:
${Object.entries(EVENT_CATALOG)
    .map(([event, fields]) => `  ${event} → ${fields.join(', ')}`)
    .join('\n')}

Operators: >, >=, <, <=, ==, !=, contains

Rules:
- Pick the event that matches what the user described. If none fits, use "unknown" and explain in "unsupported".
- Only use fields listed for the event you picked.
- Conditions are combined with AND.
- In action text, refer to values as {daysOverdue}, {partyName} and so on.
- Do not invent an action type outside the four listed.
`.trim()

// ====== Bangla bakko theke rule draft — save korar age user dekhbe
const parseRule = async (req, res) => {
    try {
        const { text } = req.body

        if (!text || !String(text).trim())
            return res.status(400).send({ success: false, message: req.t('automation.textRequired') })

        const result = await aiService.chatJson({
            tenantId: req.tenantId,
            feature: 'automation',
            temperature: 0,
            maxTokens: 2000,
            system: rulePrompt(),
            messages: [{ role: 'user', content: String(text).trim() }],
        })

        const parsed = result.data || {}

        if (!parsed.trigger?.event || parsed.trigger.event === 'unknown' || !EVENT_CATALOG[parsed.trigger.event])
            return res.status(200).send({
                success: true,
                message: req.t('automation.notUnderstood'),
                data: { understood: false, unsupported: parsed.unsupported || [] },
            })

        // ====== LLM ja bollo seta jachai kori — kono bhul field/op thakle bad
        const allowedFields = EVENT_CATALOG[parsed.trigger.event]
        const conditions = (parsed.trigger.conditions || []).filter((c) => allowedFields.includes(c.field))
        const droppedConditions = (parsed.trigger.conditions || []).length - conditions.length

        const validActions = ['createReminder', 'notifyAdmin', 'sendEmail', 'sendWhatsApp']
        const actions = (parsed.actions || []).filter((a) => validActions.includes(a.type))

        if (!actions.length)
            return res.status(200).send({
                success: true,
                message: req.t('automation.noAction'),
                data: { understood: false, unsupported: parsed.unsupported || [] },
            })

        return res.status(200).send({
            success: true,
            message: req.t('automation.parsed'),
            data: {
                understood: true,
                draft: {
                    nlText: String(text).trim(),
                    name: parsed.name || 'Automation rule',
                    trigger: { event: parsed.trigger.event, conditions },
                    actions,
                },
                confidence: parsed.confidence ?? 0.5,
                availableFields: allowedFields,
                droppedConditions,
                unsupported: parsed.unsupported || [],
            },
        })
    } catch (error) {
        console.log(error)
        if (error.code === 'budgetExceeded')
            return res.status(429).send({ success: false, message: req.t('ai.budgetExceeded') })
        return res.status(503).send({ success: false, message: req.t('ai.unavailable') })
    }
}

// ====== Save — ekhane ar AI nai, tai user hate-o rule banate pare
const createRule = async (req, res) => {
    try {
        const { nlText, name, trigger, actions, cooldownMinutes } = req.body

        if (!trigger?.event)
            return res.status(400).send({ success: false, message: req.t('automation.eventRequired') })
        if (!EVENT_CATALOG[trigger.event])
            return res
                .status(400)
                .send({ success: false, message: req.t('automation.unknownEvent', { event: trigger.event }) })
        if (!Array.isArray(actions) || !actions.length)
            return res.status(400).send({ success: false, message: req.t('automation.noAction') })

        const code = await nextNumber({ tenantId: req.tenantId, prefix: 'AUTO' })

        const rule = await automationRuleSchema.create({
            tenantId: req.tenantId,
            code,
            nlText: nlText || name,
            name: name || 'Automation rule',
            trigger,
            actions,
            cooldownMinutes: cooldownMinutes ?? 60,
            createdByUserId: req.user._id,
        })

        req.audit = { module: 'automation', documentType: 'automationRule', documentId: rule._id }

        return res
            .status(201)
            .send({ success: true, message: req.t('automation.created'), data: rule })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

const getRules = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['isActive']),
        }

        const total = await automationRuleSchema.countDocuments(query)
        const rules = await automationRuleSchema
            .find(query)
            .populate('createdByUserId', 'fullName')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: rules,
            // ====== Client ei list die dropdown banabe
            availableEvents: Object.entries(EVENT_CATALOG).map(([event, fields]) => ({ event, fields })),
            packEvents: getPackEvents(),
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

const updateRule = async (req, res) => {
    try {
        const rule = await automationRuleSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!rule)
            return res.status(404).send({ success: false, message: req.t('automation.notFound') })

        const editable = ['name', 'trigger', 'actions', 'isActive', 'cooldownMinutes']
        editable.forEach((field) => {
            if (req.body[field] !== undefined) rule[field] = req.body[field]
        })

        if (rule.trigger?.event && !EVENT_CATALOG[rule.trigger.event])
            return res
                .status(400)
                .send({ success: false, message: req.t('automation.unknownEvent', { event: rule.trigger.event }) })

        await rule.save()

        return res
            .status(200)
            .send({ success: true, message: req.t('automation.updated'), data: rule })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

const deleteRule = async (req, res) => {
    try {
        const rule = await automationRuleSchema.findOneAndDelete({
            _id: req.params.id,
            tenantId: req.tenantId,
        })
        if (!rule)
            return res.status(404).send({ success: false, message: req.t('automation.notFound') })

        return res.status(200).send({ success: true, message: req.t('common.deleted'), data: null })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Test run — niyom-ta thik kaj kore kina, sotti event-er jonno opekkha na kore
const testRule = async (req, res) => {
    try {
        const rule = await automationRuleSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!rule)
            return res.status(404).send({ success: false, message: req.t('automation.notFound') })

        const payload = {
            ...req.body.payload,
            tenantId: req.tenantId,
            event: rule.trigger.event,
        }

        const conditionsMet = matches(rule, payload)

        if (!conditionsMet)
            return res.status(200).send({
                success: true,
                message: req.t('automation.conditionsNotMet'),
                data: { fired: false, conditions: rule.trigger.conditions, payload },
            })

        const results = await runRule({ rule, payload })

        return res.status(200).send({
            success: true,
            message: req.t('automation.tested'),
            data: { fired: true, results },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { parseRule, createRule, getRules, updateRule, deleteRule, testRule, EVENT_CATALOG }
