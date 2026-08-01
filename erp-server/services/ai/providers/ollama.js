const { createProvider } = require('./openaiCompatible')

// ====== Ollama — local, puro free, kono quota nai.
// Dev-e prompt test korte ei ta use koro, tate Gemini-r free quota nosto hobe na.
module.exports = createProvider({
    key: 'ollama',
    baseUrl: () => `${process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'}/v1`,
    apiKey: () => null,
    model: () => process.env.OLLAMA_MODEL || 'llama3.1',
    liteModel: () => process.env.OLLAMA_LITE_MODEL || process.env.OLLAMA_MODEL || 'llama3.1',
})
