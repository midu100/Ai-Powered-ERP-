// ====== Gemini provider (FREE tier — default).
// Chat + function-calling + vision(OCR) + embeddings — char-tai ekhane.

const BASE = 'https://generativelanguage.googleapis.com/v1beta'

const key = () => process.env.GEMINI_API_KEY
const model = () => process.env.GEMINI_MODEL || 'gemini-3.6-flash'
const liteModel = () => process.env.GEMINI_LITE_MODEL || model()
const embedModel = () => process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-001'

// ====== Free tier e quota PER MODEL, ar flagship model-er quota chhoto.
// Tai ekta model 429 dile onno provider e na giye age ei chain-er porer model try kori —
// sob gulo-i free, sudhu ektu kom shokti.
const modelChain = (primary) => {
    const fallback = (process.env.GEMINI_MODEL_FALLBACK || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)

    return [primary, ...fallback].filter((item, index, list) => list.indexOf(item) === index)
}

// ====== Amader common message shape → Gemini shape
const toContents = (messages) =>
    messages.map((item) => ({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: item.parts || [{ text: item.content }],
    }))

const usageOf = (body) => ({
    inputTokens: body?.usageMetadata?.promptTokenCount || 0,
    outputTokens: body?.usageMetadata?.candidatesTokenCount || 0,
    totalTokens: body?.usageMetadata?.totalTokenCount || 0,
})

const request = async (path, payload) => {
    if (!key()) throw new Error('GEMINI_API_KEY is not set')

    const res = await fetch(`${BASE}/${path}?key=${key()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    })

    const body = await res.json()

    if (!res.ok) {
        const error = new Error(body?.error?.message || `Gemini ${res.status}`)
        error.status = res.status
        // ====== rateLimiter ei flag dekhe porer provider e jay
        error.isRateLimit = res.status === 429 || res.status === 503
        throw error
    }

    return body
}

// ====== Ek model 429/503 dile chain-er porer model. Sob shesh hole error uporer
// rateLimiter-e jabe, tokhon se onno provider dhorbe.
const requestWithModelFallback = async (buildPath, payload, primary) => {
    const chain = modelChain(primary)
    let lastError = null

    for (const candidate of chain) {
        try {
            const body = await request(buildPath(candidate), payload)
            return { body, model: candidate }
        } catch (error) {
            lastError = error
            if (!error.isRateLimit) throw error
            if (candidate !== chain[chain.length - 1])
                console.log(`[ai] gemini ${candidate} exhausted — falling back to the next model`)
        }
    }

    throw lastError
}

const textOf = (body) =>
    (body?.candidates?.[0]?.content?.parts || [])
        .filter((part) => part.text)
        .map((part) => part.text)
        .join('')
        .trim()

// ====== `_raw` e purota part rakhi — thoughtSignature soho, porer call e hubahu lagbe
const toolCallsOf = (body) =>
    (body?.candidates?.[0]?.content?.parts || [])
        .filter((part) => part.functionCall)
        .map((part) => ({
            name: part.functionCall.name,
            args: part.functionCall.args || {},
            _raw: part,
        }))

// ====== Sadharon chat
const chat = async ({ messages, system, temperature = 0.3, maxTokens = 2048, json = false, lite = false }) => {
    const { body, model: used } = await requestWithModelFallback(
        (name) => `models/${name}:generateContent`,
        {
            contents: toContents(messages),
            ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
            generationConfig: {
                temperature,
                maxOutputTokens: maxTokens,
                ...(json ? { responseMimeType: 'application/json' } : {}),
            },
        },
        lite ? liteModel() : model()
    )

    return { text: textOf(body), usage: usageOf(body), model: used, raw: body }
}

// ====== Function calling — Decision 2-er engine.
// LLM tool bache, amra deterministically chalai.
const chatWithTools = async ({ messages, system, tools, temperature = 0.1, maxTokens = 2048 }) => {
    const { body, model: used } = await requestWithModelFallback(
        (name) => `models/${name}:generateContent`,
        {
            contents: toContents(messages),
            ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
            ...(tools?.length
                ? {
                      tools: [
                          {
                              functionDeclarations: tools.map((tool) => ({
                                  name: tool.name,
                                  description: tool.description,
                                  parameters: tool.parameters,
                              })),
                          },
                      ],
                  }
                : {}),
            generationConfig: { temperature, maxOutputTokens: maxTokens },
        },
        model()
    )

    return { text: textOf(body), toolCalls: toolCallsOf(body), usage: usageOf(body), model: used, raw: body }
}

// ====== Tool chalanor por result ফেরত পাঠিয়ে final uttor.
//
// NOTE: Gemini 3.x-e model-er functionCall part-ta HUBAHU ferot pathate hoy — er bhitore
// `thoughtSignature` thake. Nije {name, args} die notun kore banale API 400 dey:
// "Function call is missing a thought_signature". Tai `_raw` e original part ta rakhi.
const chatToolResult = async ({ messages, system, tools, toolCalls, toolResults, temperature = 0.2, model: pinned }) => {
    const contents = [
        ...toContents(messages),
        {
            role: 'model',
            parts: toolCalls.map(
                (callItem) =>
                    callItem._raw || { functionCall: { name: callItem.name, args: callItem.args } }
            ),
        },
        {
            role: 'user',
            parts: toolResults.map((result) => ({
                functionResponse: { name: result.name, response: { result: result.data } },
            })),
        },
    ]

    // ====== EI call-ta oi EK-I model e jete hobe je functionCall-ta banalo — thoughtSignature
    // model-specific. Tai ekhane model fallback kori na; fail korle uporer rateLimiter dhorbe.
    const body = await request(`models/${pinned || model()}:generateContent`, {
        contents,
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        ...(tools?.length
            ? {
                  tools: [
                      {
                          functionDeclarations: tools.map((tool) => ({
                              name: tool.name,
                              description: tool.description,
                              parameters: tool.parameters,
                          })),
                      },
                  ],
              }
            : {}),
        generationConfig: { temperature, maxOutputTokens: 2048 },
    })

    return {
        text: textOf(body),
        toolCalls: toolCallsOf(body),
        usage: usageOf(body),
        model: pinned || model(),
        raw: body,
    }
}

// ====== Vision — deed / lease / bill OCR (Phase 5)
const vision = async ({ imageBase64, mimeType = 'image/jpeg', prompt, system, json = true }) => {
    const { body, model: used } = await requestWithModelFallback(
        (name) => `models/${name}:generateContent`,
        {
            contents: [
                {
                    role: 'user',
                    parts: [{ inlineData: { mimeType, data: imageBase64 } }, { text: prompt }],
                },
            ],
            ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
            generationConfig: {
                temperature: 0,
                maxOutputTokens: 4096,
                ...(json ? { responseMimeType: 'application/json' } : {}),
            },
        },
        model()
    )

    return { text: textOf(body), usage: usageOf(body), model: used, raw: body }
}

// ====== Embedding — multilingual, tai Bangla query die English record pawa jay
const embed = async (text) => {
    const body = await request(`models/${embedModel()}:embedContent`, {
        model: `models/${embedModel()}`,
        content: { parts: [{ text }] },
    })

    return { vector: body?.embedding?.values || [], usage: { totalTokens: 0 } }
}

module.exports = {
    key: 'gemini',
    supportsTools: true,
    supportsVision: true,
    supportsEmbedding: true,
    isConfigured: () => Boolean(key()),
    chat,
    chatWithTools,
    chatToolResult,
    vision,
    embed,
}
