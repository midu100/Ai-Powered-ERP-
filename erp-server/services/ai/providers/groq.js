const { createProvider } = require('./openaiCompatible')

// ====== Groq (FREE tier) — khub fast, Gemini-r theke alada quota.
// Tai Gemini 429 dile ekhane fallback holе product bondho hoy na.
module.exports = createProvider({
    key: 'groq',
    baseUrl: () => process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
    apiKey: () => process.env.GROQ_API_KEY,
    model: () => process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    liteModel: () => process.env.GROQ_LITE_MODEL || process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
})
