const gemini = require('./providers/gemini')
const groq = require('./providers/groq')
const openrouter = require('./providers/openrouter')
const ollama = require('./providers/ollama')
const claude = require('./providers/claude')

// ====== Provider registry (Decision 1).
// Controller kokhono ekhan theke direct provider ney na — sob somoy aiService die jay.

const providers = { gemini, groq, openrouter, ollama, claude }

const getProvider = (name) => providers[name] || null

const getActiveProvider = () => {
    const name = process.env.AI_PROVIDER || 'gemini'
    const provider = providers[name]

    if (!provider) throw new Error(`Unknown AI_PROVIDER "${name}". Available: ${Object.keys(providers).join(', ')}`)

    return provider
}

// ====== 429 hole ei order-e porer provider try hobe
const getFallbackChain = () => {
    const raw = process.env.AI_FALLBACK_CHAIN || 'gemini,groq,openrouter,ollama'
    const active = process.env.AI_PROVIDER || 'gemini'

    const chain = raw
        .split(',')
        .map((item) => item.trim())
        .filter((item) => providers[item])

    // ====== Active provider sob somoy prothome
    return [active, ...chain.filter((item) => item !== active)]
        .filter((item, index, list) => list.indexOf(item) === index)
        .map((name) => providers[name])
        .filter(Boolean)
}

// ====== Vision/embedding sob provider e nai — je pare take khuje dey
const getCapableProvider = (capability) => {
    const flag = { vision: 'supportsVision', embedding: 'supportsEmbedding', tools: 'supportsTools' }[capability]

    const active = getActiveProvider()
    if (active[flag] && active.isConfigured()) return active

    return getFallbackChain().find((provider) => provider[flag] && provider.isConfigured()) || null
}

const listProviders = () =>
    Object.values(providers).map((provider) => ({
        key: provider.key,
        configured: provider.isConfigured(),
        supportsTools: provider.supportsTools,
        supportsVision: provider.supportsVision,
        supportsEmbedding: provider.supportsEmbedding,
        active: provider.key === (process.env.AI_PROVIDER || 'gemini'),
    }))

module.exports = { getProvider, getActiveProvider, getFallbackChain, getCapableProvider, listProviders }
