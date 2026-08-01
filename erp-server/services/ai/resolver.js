const partySchema = require('../../models/partySchema')
const accountSchema = require('../../models/accountSchema')
const { getPackModels } = require('../../packs')

// ====== "রহিম সাহেব" → asol party _id, "৪-বি" → asol unit _id.
//
// LLM shudhu naam-ta pore. Ei file-ta oi naam theke DB-r asol record khuje ber kore.
// Na pele guess kore na — `unresolved` e rekhe dey, UI tokhon user ke jiggesh korbe.

// ====== Bangla-English mishano naam-e regex safe kori
const escape = (text) => String(text || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ====== Bangla onko ('৪-বি') → English ('4-B') er jonno
const BN_LETTER_MAP = { 'এ': 'A', 'বি': 'B', 'সি': 'C', 'ডি': 'D', 'ই': 'E', 'এফ': 'F' }

const normalizeUnitNo = (text) => {
    let value = String(text || '').trim().toUpperCase()
    Object.entries(BN_LETTER_MAP).forEach(([bn, en]) => {
        value = value.replace(new RegExp(bn, 'g'), en)
    })
    return value.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
}

// ====== Party khoja — naam (bn/en), phone, code
const resolveParty = async ({ tenantId, name, phone, type }) => {
    if (!name && !phone) return { found: null, candidates: [] }

    const or = []
    if (phone) or.push({ phone: { $regex: escape(phone), $options: 'i' } })
    if (name) {
        or.push({ name: { $regex: escape(name), $options: 'i' } })
        or.push({ nameBn: { $regex: escape(name), $options: 'i' } })
        or.push({ code: { $regex: escape(name), $options: 'i' } })
    }

    const query = { tenantId, isActive: true, $or: or }
    if (type) query.type = type

    const matches = await partySchema
        .find(query)
        .limit(5)
        .select('name nameBn phone code type dueBalance')
        .lean()

    return {
        // ====== Ekdom ekta mile gele-i confirmed. Ekadhik hole user ke bachte hobe.
        found: matches.length === 1 ? matches[0] : null,
        candidates: matches,
    }
}

// ====== Unit khoja — '4-B'
const resolveUnit = async ({ tenantId, unitNo, propertyName }) => {
    const { unitSchema, propertySchema } = getPackModels()
    if (!unitSchema || !unitNo) return { found: null, candidates: [] }

    const normalized = normalizeUnitNo(unitNo)
    const query = { tenantId, isActive: true, unitNo: { $regex: `^${escape(normalized)}$`, $options: 'i' } }

    // ====== Building-er naam bola thakle sekhane khuji
    if (propertyName && propertySchema) {
        const property = await propertySchema
            .findOne({
                tenantId,
                $or: [
                    { name: { $regex: escape(propertyName), $options: 'i' } },
                    { nameBn: { $regex: escape(propertyName), $options: 'i' } },
                ],
            })
            .lean()
        if (property) query.propertyId = property._id
    }

    const matches = await unitSchema
        .find(query)
        .populate('propertyId', 'name nameBn')
        .limit(5)
        .select('unitNo floor rent serviceCharge status propertyId')
        .lean()

    return { found: matches.length === 1 ? matches[0] : null, candidates: matches }
}

const resolveProperty = async ({ tenantId, name }) => {
    const { propertySchema } = getPackModels()
    if (!propertySchema || !name) return { found: null, candidates: [] }

    const matches = await propertySchema
        .find({
            tenantId,
            isActive: true,
            $or: [
                { name: { $regex: escape(name), $options: 'i' } },
                { nameBn: { $regex: escape(name), $options: 'i' } },
            ],
        })
        .limit(5)
        .select('name nameBn code')
        .lean()

    return { found: matches.length === 1 ? matches[0] : null, candidates: matches }
}

// ====== Khoroch-er category ('বেতন') → chart of accounts-er expense account
const CATEGORY_HINTS = {
    salary: ['salaryExpense'],
    বেতন: ['salaryExpense'],
    wage: ['salaryExpense'],
    utility: ['utilityExpense'],
    electricity: ['utilityExpense'],
    বিদ্যুৎ: ['utilityExpense'],
    gas: ['utilityExpense'],
    water: ['utilityExpense'],
    maintenance: ['maintenanceExpense'],
    repair: ['maintenanceExpense'],
    মেরামত: ['maintenanceExpense'],
    security: ['securityExpense'],
    cleaning: ['securityExpense'],
    marketing: ['marketingExpense'],
    advertising: ['marketingExpense'],
    office: ['adminExpense'],
    rent: ['adminExpense'],
    ভাড়া: ['adminExpense'],
    commission: ['commissionExpense'],
    tax: ['taxExpense'],
    bank: ['bankCharges'],
}

const resolveExpenseAccount = async ({ tenantId, category, title }) => {
    const haystack = `${category || ''} ${title || ''}`.toLowerCase()

    let systemKey = null
    for (const [hint, keys] of Object.entries(CATEGORY_HINTS)) {
        if (haystack.includes(hint.toLowerCase())) {
            ;[systemKey] = keys
            break
        }
    }

    // ====== Kichu na mille 'Other Expenses' — taka harabo na, kintu flag kore debo
    const account = await accountSchema
        .findOne({ tenantId, systemKey: systemKey || 'otherExpense', isActive: true })
        .select('name nameBn code systemKey')
        .lean()

    return { found: account || null, matchedHint: systemKey, candidates: account ? [account] : [] }
}

// ====== Intent onujayi ja ja lagbe sob resolve kore dey
const resolveEntities = async ({ tenantId, intent, data }) => {
    const resolved = {}
    const unresolved = []
    const options = {}

    const record = async (field, result, label) => {
        if (result.found) {
            resolved[field] = result.found._id
            options[field] = result.found
        } else {
            unresolved.push(label)
            if (result.candidates?.length) options[`${field}Candidates`] = result.candidates
        }
    }

    if (['lease', 'booking'].includes(intent)) {
        await record('unitId', await resolveUnit({ tenantId, unitNo: data.unitNo, propertyName: data.propertyName }), 'unitNo')
        await record('partyId', await resolveParty({ tenantId, name: data.partyName, phone: data.phone }), 'partyName')
    }

    if (intent === 'payment') {
        await record('partyId', await resolveParty({ tenantId, name: data.partyName, phone: data.phone }), 'partyName')
    }

    if (intent === 'expense') {
        await record('accountId', await resolveExpenseAccount({ tenantId, category: data.category, title: data.title }), 'category')
        if (data.propertyName) {
            await record('propertyId', await resolveProperty({ tenantId, name: data.propertyName }), 'propertyName')
        }
    }

    if (intent === 'maintenance') {
        await record('propertyId', await resolveProperty({ tenantId, name: data.propertyName }), 'propertyName')
        if (data.unitNo) {
            await record('unitId', await resolveUnit({ tenantId, unitNo: data.unitNo, propertyName: data.propertyName }), 'unitNo')
        }
    }

    return { resolved, unresolved, options }
}

module.exports = {
    resolveParty,
    resolveUnit,
    resolveProperty,
    resolveExpenseAccount,
    resolveEntities,
    normalizeUnitNo,
}
