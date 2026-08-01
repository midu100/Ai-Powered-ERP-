const aiUsageSchema = require('../../models/aiUsageSchema')
const tenantSchema = require('../../models/tenantSchema')
const { withFallback } = require('./rateLimiter')
const { getCapableProvider, listProviders } = require('./index')
const { toMonthKey } = require('../dateUtils')

// ====== AI-er EKMATRO entry point (Decision 1).
// Controller kokhono provider file direct require korbe na.
// Ekhane token meter, budget guard, ar fallback — tinta-i ek jaigha-y.

// ====== Kon tenant koto token kheyeche
const recordUsage = async ({ tenantId, provider, feature, usage, failed = false }) => {
    if (!tenantId) return

    try {
        await aiUsageSchema.findOneAndUpdate(
            { tenantId, month: toMonthKey(new Date()), provider, feature },
            {
                $inc: {
                    calls: 1,
                    errorCount: failed ? 1 : 0,
                    inputTokens: usage?.inputTokens || 0,
                    outputTokens: usage?.outputTokens || 0,
                    totalTokens: usage?.totalTokens || 0,
                },
            },
            { upsert: true, returnDocument: 'after' }
        )
    } catch (error) {
        // ====== Meter fail korle AI bondho korbo na
        console.log('[ai] usage meter failed:', error.message)
    }
}

// ====== Ei mash e ei tenant koto token kheyeche
const monthlyUsage = async (tenantId) => {
    const rows = await aiUsageSchema.find({ tenantId, month: toMonthKey(new Date()) })

    return {
        month: toMonthKey(new Date()),
        calls: rows.reduce((sum, row) => sum + row.calls, 0),
        totalTokens: rows.reduce((sum, row) => sum + row.totalTokens, 0),
        byProvider: rows.map((row) => ({
            provider: row.provider,
            feature: row.feature,
            calls: row.calls,
            totalTokens: row.totalTokens,
        })),
    }
}

// ====== Limit cross korle LLM bondho — deterministic uttor-i cholbe (graceful degrade)
const checkBudget = async (tenantId) => {
    const tenant = await tenantSchema.findById(tenantId).select('aiEnabled aiMonthlyTokenLimit')
    if (!tenant) return { allowed: false, reason: 'tenantMissing' }
    if (!tenant.aiEnabled) return { allowed: false, reason: 'aiDisabled' }

    const usage = await monthlyUsage(tenantId)
    if (tenant.aiMonthlyTokenLimit && usage.totalTokens >= tenant.aiMonthlyTokenLimit)
        return {
            allowed: false,
            reason: 'budgetExceeded',
            used: usage.totalTokens,
            limit: tenant.aiMonthlyTokenLimit,
        }

    return { allowed: true, used: usage.totalTokens, limit: tenant.aiMonthlyTokenLimit }
}

// ====== Common runner — budget check + fallback + usage record
const run = async ({ tenantId, feature, capability, work }) => {
    const budget = await checkBudget(tenantId)
    if (!budget.allowed) {
        const error = new Error(`AI unavailable: ${budget.reason}`)
        error.code = budget.reason
        error.budget = budget
        throw error
    }

    try {
        const result = await withFallback(work, { capability })
        await recordUsage({
            tenantId,
            provider: result.provider,
            feature,
            usage: result.usage,
        })
        return result
    } catch (error) {
        await recordUsage({ tenantId, provider: 'unknown', feature, usage: null, failed: true })
        throw error
    }
}

// ====== Sadharon chat
const chat = async ({ tenantId, messages, system, temperature, maxTokens, json, lite, feature = 'chat' }) =>
    run({
        tenantId,
        feature,
        capability: 'chat',
        work: (provider) => provider.chat({ messages, system, temperature, maxTokens, json, lite }),
    })

// ====== Function calling (Decision 2)
const chatWithTools = async ({ tenantId, messages, system, tools, temperature, maxTokens, feature = 'tools' }) =>
    run({
        tenantId,
        feature,
        capability: 'tools',
        work: (provider) => provider.chatWithTools({ messages, system, tools, temperature, maxTokens }),
    })

// ====== Tool chalanor por final uttor
// ====== `model` ta pass kora joruri: Gemini-r thoughtSignature model-specific,
// tool result oi EK-I model e ferot jete hobe.
const chatToolResult = async ({ tenantId, messages, system, tools, toolCalls, toolResults, temperature, model, feature = 'tools' }) =>
    run({
        tenantId,
        feature,
        capability: 'tools',
        work: (provider) =>
            provider.chatToolResult({ messages, system, tools, toolCalls, toolResults, temperature, model }),
    })

// ====== OCR (Phase 5)
const vision = async ({ tenantId, imageBase64, mimeType, prompt, system, json, feature = 'vision' }) =>
    run({
        tenantId,
        feature,
        capability: 'vision',
        work: (provider) => provider.vision({ imageBase64, mimeType, prompt, system, json }),
    })

// ====== Embedding — semantic search (Phase 4/5). Gemini free, multilingual.
const embed = async ({ tenantId, text, feature = 'embed' }) =>
    run({
        tenantId,
        feature,
        capability: 'embedding',
        work: (provider) => provider.embed(text),
    })

// ====== LLM theke JSON chai — model kokhono kokhono ```json fence die dey, seta chhile felи
const parseJson = (text) => {
    if (!text) return null

    const cleaned = String(text)
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```\s*$/, '')
        .trim()

    try {
        return JSON.parse(cleaned)
    } catch {
        // ====== Kotha-r majhe JSON thakle prothom { theke shesh } porjonto
        const start = cleaned.indexOf('{')
        const end = cleaned.lastIndexOf('}')
        if (start >= 0 && end > start) {
            try {
                return JSON.parse(cleaned.slice(start, end + 1))
            } catch {
                return null
            }
        }
        return null
    }
}

// ====== Schema-bound JSON output (Free-tier survival rule #5)
const chatJson = async ({ tenantId, messages, system, temperature = 0.1, maxTokens, lite, feature }) => {
    const result = await chat({
        tenantId,
        messages,
        system,
        temperature,
        maxTokens,
        json: true,
        lite,
        feature,
    })

    return { ...result, data: parseJson(result.text) }
}

const health = () => ({
    activeProvider: process.env.AI_PROVIDER || 'gemini',
    providers: listProviders(),
    visionProvider: getCapableProvider('vision')?.key || null,
    embeddingProvider: getCapableProvider('embedding')?.key || null,
})

module.exports = {
    chat,
    chatJson,
    chatWithTools,
    chatToolResult,
    vision,
    embed,
    parseJson,
    checkBudget,
    monthlyUsage,
    recordUsage,
    health,
}
