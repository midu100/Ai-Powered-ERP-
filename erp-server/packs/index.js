// ====== Vertical Pack loader (Decision 6)
// Core code kokhono kono pack ke naam dhore chinbe na. Shudhu ei contract-er upor nirbhor korbe.
// ACTIVE_PACK env palte dile puro operational domain palte jabe, core e ek line o change chara.

const CONTRACT_KEYS = [
    'key',
    'models',
    'routes',
    // ====== Kon kon jinis-e taka bosano jay (core paymentController ei ta dekhe)
    // { rentInvoice: { model, labelKey } } — model e paidAmount/dueAmount/status/recalculate() lagbe
    'billing',
    'tools',
    'engines',
    'documents',
    'events',
    // ====== [{ key, schedule, handler }] — core scheduler ei gulo chalay
    'jobs',
    'navigation',
]

// ====== Registry — notun pack banale shudhu ekhane ek line
const registry = {
    realEstate: () => require('./realEstate'),
    // distribution: () => require('./distribution'),   // Phase 10
}

let activePack = null

// ====== Contract validate — bhul shape hole server-i uthbe na, silent bug hobe na
const validatePack = (pack, name) => {
    const missing = CONTRACT_KEYS.filter((key) => pack[key] === undefined)
    if (missing.length) {
        throw new Error(`Pack "${name}" is missing contract keys: ${missing.join(', ')}`)
    }
    if (pack.key !== name) {
        throw new Error(`Pack "${name}" declares key "${pack.key}" — dutoi eki hote hobe`)
    }
    return pack
}

// ====== Idempotent — routes/index.js ar index.js dutoi call kore, kintu ekbar-i load hobe
const loadPack = () => {
    if (activePack) return activePack

    const name = process.env.ACTIVE_PACK || 'realEstate'
    const loader = registry[name]

    if (!loader) {
        const available = Object.keys(registry).join(', ')
        throw new Error(`Unknown ACTIVE_PACK "${name}". Available: ${available}`)
    }

    activePack = validatePack(loader(), name)
    console.log(`Pack loaded: ${activePack.key}`)
    return activePack
}

const getActivePack = () => activePack || loadPack()

// ====== Core ei helper gulo die pack-er jinis pay — direct require kore na
const getPackModels = () => getActivePack().models || {}
const getPackBilling = () => getActivePack().billing || {}
const getPackTools = () => getActivePack().tools || []
const getPackEngines = () => getActivePack().engines || {}
const getPackEvents = () => getActivePack().events || []
const getPackJobs = () => getActivePack().jobs || []
const getPackDocuments = () => getActivePack().documents || []
const getPackNavigation = () => getActivePack().navigation || []
const getPackRoutes = () => getActivePack().routes

module.exports = {
    loadPack,
    getActivePack,
    getPackModels,
    getPackBilling,
    getPackTools,
    getPackEngines,
    getPackEvents,
    getPackJobs,
    getPackDocuments,
    getPackNavigation,
    getPackRoutes,
}
