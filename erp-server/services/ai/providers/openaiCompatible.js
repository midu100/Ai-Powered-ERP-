// ====== Groq, OpenRouter, Ollama — tinta-i OpenAI-compatible /chat/completions bole
// ekta factory theke-i toiri hoy. Notun OpenAI-compatible provider add korte ek line-i lage.

const createProvider = ({ key, baseUrl, apiKey, model, liteModel, supportsTools = true }) => {
    const request = async (payload) => {
        const url = `${baseUrl()}/chat/completions`
        const token = apiKey()

        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(payload),
        })

        const body = await res.json()

        if (!res.ok) {
            const error = new Error(body?.error?.message || `${key} ${res.status}`)
            error.status = res.status
            error.isRateLimit = res.status === 429 || res.status === 503
            throw error
        }

        return body
    }

    const usageOf = (body) => ({
        inputTokens: body?.usage?.prompt_tokens || 0,
        outputTokens: body?.usage?.completion_tokens || 0,
        totalTokens: body?.usage?.total_tokens || 0,
    })

    const toMessages = (messages, system) => [
        ...(system ? [{ role: 'system', content: system }] : []),
        ...messages.map((item) => ({
            role: item.role === 'model' ? 'assistant' : item.role,
            content: item.content,
        })),
    ]

    const chat = async ({ messages, system, temperature = 0.3, maxTokens = 2048, json = false, lite = false }) => {
        const body = await request({
            model: lite ? liteModel() : model(),
            messages: toMessages(messages, system),
            temperature,
            max_tokens: maxTokens,
            ...(json ? { response_format: { type: 'json_object' } } : {}),
        })

        return {
            text: (body?.choices?.[0]?.message?.content || '').trim(),
            usage: usageOf(body),
            raw: body,
        }
    }

    const chatWithTools = async ({ messages, system, tools, temperature = 0.1, maxTokens = 2048 }) => {
        const body = await request({
            model: model(),
            messages: toMessages(messages, system),
            temperature,
            max_tokens: maxTokens,
            ...(tools?.length
                ? {
                      tools: tools.map((tool) => ({
                          type: 'function',
                          function: {
                              name: tool.name,
                              description: tool.description,
                              parameters: tool.parameters,
                          },
                      })),
                  }
                : {}),
        })

        const message = body?.choices?.[0]?.message || {}
        const toolCalls = (message.tool_calls || []).map((callItem) => ({
            id: callItem.id,
            name: callItem.function?.name,
            args: (() => {
                try {
                    return JSON.parse(callItem.function?.arguments || '{}')
                } catch {
                    return {}
                }
            })(),
        }))

        return { text: (message.content || '').trim(), toolCalls, usage: usageOf(body), raw: body }
    }

    const chatToolResult = async ({ messages, system, tools, toolCalls, toolResults, temperature = 0.2 }) => {
        const body = await request({
            model: model(),
            messages: [
                ...toMessages(messages, system),
                {
                    role: 'assistant',
                    tool_calls: toolCalls.map((callItem, index) => ({
                        id: callItem.id || `call_${index}`,
                        type: 'function',
                        function: { name: callItem.name, arguments: JSON.stringify(callItem.args) },
                    })),
                },
                ...toolResults.map((result, index) => ({
                    role: 'tool',
                    tool_call_id: toolCalls[index]?.id || `call_${index}`,
                    content: JSON.stringify(result.data),
                })),
            ],
            temperature,
            max_tokens: 2048,
            ...(tools?.length
                ? {
                      tools: tools.map((tool) => ({
                          type: 'function',
                          function: {
                              name: tool.name,
                              description: tool.description,
                              parameters: tool.parameters,
                          },
                      })),
                  }
                : {}),
        })

        const message = body?.choices?.[0]?.message || {}
        const nextCalls = (message.tool_calls || []).map((callItem) => ({
            id: callItem.id,
            name: callItem.function?.name,
            args: (() => {
                try {
                    return JSON.parse(callItem.function?.arguments || '{}')
                } catch {
                    return {}
                }
            })(),
        }))

        return { text: (message.content || '').trim(), toolCalls: nextCalls, usage: usageOf(body), raw: body }
    }

    return {
        key,
        supportsTools,
        supportsVision: false,
        supportsEmbedding: false,
        isConfigured: () => Boolean(apiKey()) || key === 'ollama',
        chat,
        chatWithTools,
        chatToolResult,
        // ====== Ei provider gulo vision/embed pare na — aiService fallback dhorbe
        vision: async () => {
            throw new Error(`${key} does not support vision`)
        },
        embed: async () => {
            throw new Error(`${key} does not support embeddings`)
        },
    }
}

module.exports = { createProvider }
