const { getFallbackChain } = require('./index')

// ====== Free tier e rate limit (429) khub sadharon.
// Ekta provider na parle porer ta chesta kore — tai product bondho hoy na.
// Free-tier survival rule #7.

// ====== Kon provider kokhon 429 diyeche — sathe sathe abar try kori na
const cooldown = new Map()
const COOLDOWN_MS = 60 * 1000
const RETRIES_PER_PROVIDER = 3
const RETRY_DELAY_MS = 1200

const isCoolingDown = (key) => {
    const until = cooldown.get(key)
    if (!until) return false
    if (Date.now() > until) {
        cooldown.delete(key)
        return false
    }
    return true
}

const markCoolingDown = (key) => cooldown.set(key, Date.now() + COOLDOWN_MS)

// ====== Kon error hole porer provider chesta korbo.
// 429/503 chara network error-o (Ollama chalu nai, DNS fail) retryable — na hole
// ekta bondho local provider puro chain-ta atkiye dey.
const NETWORK_CODES = ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN']

const isRetryable = (error) => {
    if (error.isRateLimit) return true
    if (error.cause?.code && NETWORK_CODES.includes(error.cause.code)) return true
    if (/fetch failed|network|socket hang up/i.test(error.message || '')) return true
    return false
}

// ====== withFallback(async (provider) => provider.chat({...}))
const withFallback = async (work, { capability = 'chat' } = {}) => {
    const flag = { vision: 'supportsVision', embedding: 'supportsEmbedding', tools: 'supportsTools' }[capability]

    const chain = getFallbackChain().filter((provider) => {
        if (!provider.isConfigured()) return false
        if (flag && !provider[flag]) return false
        return true
    })

    if (!chain.length)
        throw new Error(
            `No AI provider is configured for "${capability}". Set an API key in .env.`
        )

    const attempts = []

    for (const provider of chain) {
        if (isCoolingDown(provider.key)) {
            attempts.push({ provider: provider.key, skipped: 'cooling down after a rate limit' })
            continue
        }

        let lastError = null

        // ====== 503 (service overloaded) free tier e prai-i hoy ar khub-i khoniker.
        // Sathe sathe onno provider e na giye ei provider ke-i aro duibar chesta kori.
        for (let attempt = 0; attempt < RETRIES_PER_PROVIDER; attempt += 1) {
            try {
                const result = await work(provider)
                return { ...result, provider: provider.key, attempts }
            } catch (error) {
                lastError = error

                if (!isRetryable(error)) {
                    // ====== Bhul prompt/schema — chain e ghurale eki error bar bar hobe
                    throw error
                }

                // ====== 429 mane quota shesh — retry kore laav nai, sathe sathe porer provider
                if (error.isRateLimit && error.status === 429) break

                if (attempt < RETRIES_PER_PROVIDER - 1) {
                    const wait = RETRY_DELAY_MS * (attempt + 1)
                    console.log(`[ai] ${provider.key} ${error.status || ''} — retrying in ${wait}ms`)
                    await new Promise((resolve) => setTimeout(resolve, wait))
                }
            }
        }

        attempts.push({ provider: provider.key, error: lastError?.message })
        if (lastError?.isRateLimit) markCoolingDown(provider.key)
        console.log(`[ai] ${provider.key} gave up (${lastError?.message}) — trying the next provider`)
    }

    const summary = attempts.map((item) => `${item.provider}: ${item.error || item.skipped}`).join(' | ')
    throw new Error(`All AI providers failed — ${summary}`)
}

const resetCooldowns = () => cooldown.clear()

module.exports = { withFallback, resetCooldowns, isCoolingDown }
