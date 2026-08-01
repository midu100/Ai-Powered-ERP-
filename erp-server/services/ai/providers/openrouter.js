const { createProvider } = require('./openaiCompatible')

// ====== OpenRouter — ':free' model gulo diye ekdom free fallback
module.exports = createProvider({
    key: 'openrouter',
    baseUrl: () => process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
    apiKey: () => process.env.OPENROUTER_API_KEY,
    model: () => process.env.OPENROUTER_MODEL || 'deepseek/deepseek-chat-v3.1:free',
    liteModel: () => process.env.OPENROUTER_LITE_MODEL || process.env.OPENROUTER_MODEL || 'deepseek/deepseek-chat-v3.1:free',
})
