// ====== Claude provider (PAID) — future swap.
// `.env` e AI_PROVIDER=claude + ANTHROPIC_API_KEY dile ei ta chalu hobe,
// controller-e ek line-o change lagbe na (Decision 1).

const BASE = 'https://api.anthropic.com/v1'

const key = () => process.env.ANTHROPIC_API_KEY
const model = () => process.env.ANTHROPIC_MODEL || 'claude-sonnet-5'
const liteModel = () => process.env.ANTHROPIC_LITE_MODEL || 'claude-haiku-4-5-20251001'

const request = async (path, payload) => {
    if (!key()) throw new Error('ANTHROPIC_API_KEY is not set')

    const res = await fetch(`${BASE}/${path}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-api-key': key(),
            'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(payload),
    })

    const body = await res.json()

    if (!res.ok) {
        const error = new Error(body?.error?.message || `Claude ${res.status}`)
        error.status = res.status
        error.isRateLimit = res.status === 429 || res.status === 529
        throw error
    }

    return body
}

const usageOf = (body) => ({
    inputTokens: body?.usage?.input_tokens || 0,
    outputTokens: body?.usage?.output_tokens || 0,
    totalTokens: (body?.usage?.input_tokens || 0) + (body?.usage?.output_tokens || 0),
})

const textOf = (body) =>
    (body?.content || [])
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('')
        .trim()

const toolCallsOf = (body) =>
    (body?.content || [])
        .filter((block) => block.type === 'tool_use')
        .map((block) => ({ id: block.id, name: block.name, args: block.input || {} }))

const toMessages = (messages) =>
    messages.map((item) => ({
        role: item.role === 'model' ? 'assistant' : item.role,
        content: item.content,
    }))

const chat = async ({ messages, system, temperature = 0.3, maxTokens = 2048, lite = false }) => {
    const body = await request('messages', {
        model: lite ? liteModel() : model(),
        max_tokens: maxTokens,
        temperature,
        ...(system ? { system } : {}),
        messages: toMessages(messages),
    })

    return { text: textOf(body), usage: usageOf(body), raw: body }
}

const chatWithTools = async ({ messages, system, tools, temperature = 0.1, maxTokens = 2048 }) => {
    const body = await request('messages', {
        model: model(),
        max_tokens: maxTokens,
        temperature,
        ...(system ? { system } : {}),
        messages: toMessages(messages),
        ...(tools?.length
            ? {
                  tools: tools.map((tool) => ({
                      name: tool.name,
                      description: tool.description,
                      input_schema: tool.parameters,
                  })),
              }
            : {}),
    })

    return { text: textOf(body), toolCalls: toolCallsOf(body), usage: usageOf(body), raw: body }
}

const chatToolResult = async ({ messages, system, tools, toolCalls, toolResults, temperature = 0.2 }) => {
    const body = await request('messages', {
        model: model(),
        max_tokens: 2048,
        temperature,
        ...(system ? { system } : {}),
        messages: [
            ...toMessages(messages),
            {
                role: 'assistant',
                content: toolCalls.map((callItem, index) => ({
                    type: 'tool_use',
                    id: callItem.id || `call_${index}`,
                    name: callItem.name,
                    input: callItem.args,
                })),
            },
            {
                role: 'user',
                content: toolResults.map((result, index) => ({
                    type: 'tool_result',
                    tool_use_id: toolCalls[index]?.id || `call_${index}`,
                    content: JSON.stringify(result.data),
                })),
            },
        ],
        ...(tools?.length
            ? {
                  tools: tools.map((tool) => ({
                      name: tool.name,
                      description: tool.description,
                      input_schema: tool.parameters,
                  })),
              }
            : {}),
    })

    return { text: textOf(body), toolCalls: toolCallsOf(body), usage: usageOf(body), raw: body }
}

const vision = async ({ imageBase64, mimeType = 'image/jpeg', prompt, system }) => {
    const body = await request('messages', {
        model: model(),
        max_tokens: 4096,
        temperature: 0,
        ...(system ? { system } : {}),
        messages: [
            {
                role: 'user',
                content: [
                    { type: 'image', source: { type: 'base64', media_type: mimeType, data: imageBase64 } },
                    { type: 'text', text: prompt },
                ],
            },
        ],
    })

    return { text: textOf(body), usage: usageOf(body), raw: body }
}

module.exports = {
    key: 'claude',
    supportsTools: true,
    supportsVision: true,
    supportsEmbedding: false,
    isConfigured: () => Boolean(key()),
    chat,
    chatWithTools,
    chatToolResult,
    vision,
    // ====== Anthropic embedding dey na — embed sob somoy Gemini theke ashbe
    embed: async () => {
        throw new Error('claude does not support embeddings')
    },
}
