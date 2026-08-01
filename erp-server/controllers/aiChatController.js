const aiConversationSchema = require('../models/aiConversationSchema')
const roleSchema = require('../models/roleSchema')
const aiService = require('../services/ai/aiService')
const { getToolsFor, toDeclarations, runTools } = require('../services/ai/tools/registry')
const { chatSystemPrompt, narrativeSystemPrompt } = require('../services/ai/prompts')
const { getActivePack } = require('../packs')
const orchestrator = require('../services/agents/orchestrator')
const { listAgents } = require('../services/agents')
const { buildPagination, paginationMeta } = require('../services/queryBuilder')
const { toDateKey } = require('../services/dateUtils')
const { detectReplyLanguage } = require('../services/i18n')

// ====== AI Chat (Feature #1).
//
// Flow:
//   question → LLM tool bache → amra deterministically chalai → LLM uttor likhe
//
// LLM kokhono database dekhe na, kokhono number hishab kore na — shudhu kon tool lagbe
// seta bache ar result-ta bhasha-y likhe dey (Decision 2 + 3).

const MAX_TOOL_ROUNDS = 3

// ====== Local calendar date. toISOString() dile Dhaka-y rat 12tar por bhor 6ta
// porjonto AI-ke "kal"-er tarikh bola hoto — ar cache key-o bhul din-e boshto.
const todayString = () => toDateKey(new Date())

// ====== Ask
const ask = async (req, res) => {
    try {
        const { question, conversationId } = req.body

        if (!question || !String(question).trim())
            return res.status(400).send({ success: false, message: req.t('ai.questionRequired') })

        const role = await roleSchema.findOne({ tenantId: req.tenantId, key: req.user.role })
        const permissions = role?.permissions || []

        const tools = getToolsFor(permissions)
        if (!tools.length)
            return res.status(403).send({ success: false, message: req.t('ai.noToolAccess') })

        // ====== Purono kotha — context er jonno shudhu shesh 6-ta message (token bachate)
        let conversation = null
        if (conversationId) {
            conversation = await aiConversationSchema.findOne({
                _id: conversationId,
                tenantId: req.tenantId,
                userId: req.user._id,
            })
        }

        const history = (conversation?.messages || [])
            .slice(-6)
            .map((item) => ({ role: item.role, content: item.content }))

        const messages = [...history, { role: 'user', content: String(question).trim() }]

        // ====== Uttor kon bhasha-y jabe ta ekhane-i thik kore ni, LLM-ke
        // onuman korte dei na — tool result Bangla-y bhora thakle model
        // English proshner uttor-o Bangla-y likhe felto.
        const replyLanguage = detectReplyLanguage(question, req.user.language || req.lang)

        const system = chatSystemPrompt({
            tenant: req.tenant,
            user: req.user,
            pack: getActivePack().key,
            today: todayString(),
            language: replyLanguage,
            currency: req.tenant.currency?.symbol || '৳',
        })

        const declarations = toDeclarations(tools)

        // ====== Round 1 — LLM kon tool lagbe bole
        let result = await aiService.chatWithTools({
            tenantId: req.tenantId,
            messages,
            system,
            tools: declarations,
        })

        const usedCalls = []
        const usedResults = []
        let rounds = 0
        let totalTokens = result.usage?.totalTokens || 0

        // ====== Tool chalao → result ferot dao → LLM ar tool chaite pare (max 3 round)
        while (result.toolCalls?.length && rounds < MAX_TOOL_ROUNDS) {
            rounds += 1

            const results = await runTools({
                calls: result.toolCalls,
                tenantId: req.tenantId,
                user: req.user,
                permissions,
            })

            usedCalls.push(...result.toolCalls)
            usedResults.push(...results)

            const next = await aiService.chatToolResult({
                tenantId: req.tenantId,
                messages,
                system,
                tools: declarations,
                toolCalls: result.toolCalls,
                toolResults: results,
                // ====== Jei model functionCall banalo, tar kache-i result ferot jabe
                model: result.model,
            })

            totalTokens += next.usage?.totalTokens || 0
            result = next
        }

        const answer =
            result.text ||
            (usedResults.length
                ? req.t('ai.noAnswerFromData')
                : req.t('ai.noToolMatched'))

        // ====== History save
        if (!conversation) {
            conversation = new aiConversationSchema({
                tenantId: req.tenantId,
                userId: req.user._id,
                // ====== Prothom prosno-tai conversation-er title
                title: String(question).trim().slice(0, 80),
                language: req.lang,
                messages: [],
            })
        }

        conversation.messages.push({ role: 'user', content: String(question).trim() })
        conversation.messages.push({
            role: 'assistant',
            content: answer,
            toolCalls: usedCalls.map((callItem) => ({ name: callItem.name, args: callItem.args })),
            toolResults: usedResults,
            provider: result.provider,
            tokens: totalTokens,
        })
        conversation.lastMessageAt = new Date()
        await conversation.save()

        return res.status(200).send({
            success: true,
            message: req.t('ai.answered'),
            data: {
                conversationId: conversation._id,
                answer,
                // ====== Explainability — AI ki dekhe bollo, user jachai korte parbe
                toolsUsed: usedCalls.map((callItem) => callItem.name),
                sources: usedResults,
                provider: result.provider,
                tokens: totalTokens,
            },
        })
    } catch (error) {
        console.log(error)

        // ====== Budget shesh hole graceful degrade — deterministic screen gulo cholbe
        if (error.code === 'budgetExceeded')
            return res.status(429).send({ success: false, message: req.t('ai.budgetExceeded') })
        if (error.code === 'aiDisabled')
            return res.status(403).send({ success: false, message: req.t('ai.disabled') })

        return res
            .status(503)
            .send({ success: false, message: req.t('ai.unavailable'), data: { detail: error.message } })
    }
}

// ====== Conversation list
const getConversations = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query, 20)

        const query = { tenantId: req.tenantId, userId: req.user._id }
        const total = await aiConversationSchema.countDocuments(query)

        const conversations = await aiConversationSchema
            .find(query)
            .select('title language lastMessageAt createdAt')
            .sort({ lastMessageAt: -1 })
            .skip(skip)
            .limit(limit)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: conversations,
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Ekta conversation-er puro kotha
const getConversation = async (req, res) => {
    try {
        const conversation = await aiConversationSchema.findOne({
            _id: req.params.id,
            tenantId: req.tenantId,
            userId: req.user._id,
        })

        if (!conversation)
            return res.status(404).send({ success: false, message: req.t('ai.conversationNotFound') })

        return res
            .status(200)
            .send({ success: true, message: req.t('common.fetched'), data: conversation })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

const deleteConversation = async (req, res) => {
    try {
        const conversation = await aiConversationSchema.findOneAndDelete({
            _id: req.params.id,
            tenantId: req.tenantId,
            userId: req.user._id,
        })

        if (!conversation)
            return res.status(404).send({ success: false, message: req.t('ai.conversationNotFound') })

        return res.status(200).send({ success: true, message: req.t('common.deleted'), data: null })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== AI health + token meter — settings screen ei ta dekhabe
const getAiStatus = async (req, res) => {
    try {
        const budget = await aiService.checkBudget(req.tenantId)
        const usage = await aiService.monthlyUsage(req.tenantId)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                ...aiService.health(),
                budget,
                usage,
                toolCount: getToolsFor((await roleSchema.findOne({ tenantId: req.tenantId, key: req.user.role }))?.permissions || []).length,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Multi-Agent (Feature #21).
// Chat (#1) ekta AI, ei ta koyekta bisheshoggo agent + executive summary.
// Boro/broad prosno ("ব্যবসার অবস্থা কেমন?") er jonno ei ta bhalo.
const askAgents = async (req, res) => {
    try {
        const { question, agents: forceAgents } = req.body

        if (!question || !String(question).trim())
            return res.status(400).send({ success: false, message: req.t('ai.questionRequired') })

        const role = await roleSchema.findOne({ tenantId: req.tenantId, key: req.user.role })
        const permissions = role?.permissions || []

        const result = await orchestrator.ask({
            question: String(question).trim(),
            tenantId: req.tenantId,
            tenant: req.tenant,
            user: req.user,
            permissions,
            // ====== Header-er `req.lang` noy — user ja bhasha-y likheche seta.
            // Chat-er sathe ek-i niyom, na hole ek-i proshno duijaigha-y duirokom
            // bhasha-y uttor pabe.
            language: detectReplyLanguage(question, req.user.language || req.lang),
            forceAgents,
        })

        if (!result.answer)
            return res
                .status(200)
                .send({ success: true, message: req.t('ai.noToolMatched'), data: result })

        return res.status(200).send({
            success: true,
            message: req.t('ai.answered'),
            data: {
                answer: result.answer,
                mode: result.mode,
                executiveUsed: result.executiveUsed,
                // ====== Protita agent ki bollo — UI collapsible card e dekhabe
                agents: result.agents.map((report) => ({
                    agent: report.agent,
                    answer: report.answer,
                    toolsUsed: report.toolsUsed,
                    sources: report.sources,
                    skipped: report.skipped,
                    error: report.error,
                })),
                tokens: result.tokens,
            },
        })
    } catch (error) {
        console.log(error)
        if (error.code === 'budgetExceeded')
            return res.status(429).send({ success: false, message: req.t('ai.budgetExceeded') })
        return res.status(503).send({ success: false, message: req.t('ai.unavailable') })
    }
}

const getAgents = async (req, res) => {
    try {
        return res
            .status(200)
            .send({ success: true, message: req.t('common.fetched'), data: listAgents() })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = {
    ask,
    askAgents,
    getAgents,
    getConversations,
    getConversation,
    deleteConversation,
    getAiStatus,
}
