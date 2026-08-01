const { getAllTools } = require('../ai/tools/registry')

// ====== Multi-Agent System (Feature #21).
//
// Ekta AI-r poriborte koyekta bisheshoggo agent. Protita agent-er nijer
// bishoy ache ar tool registry-r ekta CHOTO ongsho pay — tai se elomelo jaigha-y
// khoje na, ar uttor-o nirdishto hoy.
//
// Executive agent nijei kono tool pay na — se onno agent-der uttor mila-y.
//
// Free-tier guard: sob agent protibar chole na. Router age thik kore ke ke lagbe.

const AGENTS = [
    {
        key: 'finance',
        labelKey: 'agent.finance',
        // ====== Ei shobdo gulo prosno-y thakle ei agent lagbe
        keywords: ['profit', 'loss', 'income', 'expense', 'cash', 'money', 'balance', 'cost', 'spend',
            'লাভ', 'লোকসান', 'আয়', 'খরচ', 'নগদ', 'টাকা', 'ব্যয়',
            'lav', 'loksan', 'khoroch', 'taka', 'nogod'],
        tools: ['getProfitAndLoss', 'getCashPosition', 'getExpenseBreakdown', 'getMonthlyTrend', 'getCollectionToday'],
        focus: 'money in, money out, and whether the business is making a profit',
    },
    {
        key: 'leasing',
        labelKey: 'agent.leasing',
        keywords: ['occupancy', 'vacant', 'empty', 'lease', 'contract', 'unit', 'flat', 'renew',
            'খালি', 'ইউনিট', 'ফ্ল্যাট', 'চুক্তি', 'ভাড়াটিয়া', 'নবায়ন',
            'khali', 'flat', 'unit', 'chukti'],
        tools: ['getOccupancy', 'getVacantUnits', 'getLeasesExpiring', 'getPropertyList'],
        focus: 'which units are occupied or empty, and which contracts are ending',
    },
    {
        key: 'collections',
        labelKey: 'agent.collections',
        keywords: ['due', 'arrear', 'overdue', 'outstanding', 'collect', 'unpaid', 'owes',
            'বকেয়া', 'বাকি', 'আদায়', 'পাওনা',
            'bokeya', 'baki', 'adaay', 'paona'],
        tools: ['getRentRoll', 'getRentArrears', 'getDues', 'getPartyStatement', 'searchParty'],
        focus: 'who owes money, how much and for how long',
    },
    {
        key: 'crm',
        labelKey: 'agent.crm',
        keywords: ['customer', 'tenant', 'buyer', 'client',
            'গ্রাহক', 'ভাড়াটিয়া', 'ক্রেতা', 'কে',
            'grahok', 'customer'],
        tools: ['searchParty', 'getTopPayers', 'getPartyCount', 'getPartyStatement'],
        focus: 'the people behind the numbers — who pays well, who is drifting away',
    },
    {
        key: 'maintenance',
        labelKey: 'agent.maintenance',
        keywords: ['maintenance', 'repair', 'ticket', 'complaint', 'lift', 'broken', 'fix',
            'মেরামত', 'রক্ষণাবেক্ষণ', 'লিফট', 'নষ্ট', 'অভিযোগ',
            'meramot', 'lift', 'nosto'],
        tools: ['getMaintenanceOverview', 'getPropertyList'],
        focus: 'repairs, complaints and what they cost',
    },
    {
        key: 'sales',
        labelKey: 'agent.sales',
        keywords: ['sale', 'sold', 'booking', 'installment', 'buyer', 'flat sale',
            'বিক্রি', 'বুকিং', 'কিস্তি',
            'bikri', 'booking', 'kisti'],
        tools: ['getBookingSummary', 'getPropertyList'],
        focus: 'property sales, bookings and installment collection',
    },
]

// ====== Agent-er tool gulo — registry theke, kintu shudhu jei gulo tar
const toolsFor = (agentKey, permissions = []) => {
    const agent = AGENTS.find((item) => item.key === agentKey)
    if (!agent) return []

    const allowed = new Set()
    permissions.forEach((entry) => {
        ;(entry.actions || []).forEach((action) => allowed.add(`${entry.module}:${action}`))
    })

    return getAllTools().filter(
        (tool) => agent.tools.includes(tool.name) && allowed.has(`${tool.module}:${tool.action}`)
    )
}

// ====== Chhoto shobdo gulo puro shobdo hisebe milte hobe.
//
// Keno: sadharon `includes()` die 'কে' shobdo-ta 'কেমন' er bhitore mile jay —
// tate "ব্যবসার অবস্থা কেমন?" (broad prosno) bhul kore CRM agent e chole jachhilo.
// Boro shobdo (4+ okkhor) e ei somossa nai, tai sekhane substring-i thik.
const SHORT_KEYWORD_LIMIT = 3

const tokenize = (text) =>
    String(text || '')
        .toLowerCase()
        .split(/[\s,.!?;:'"()\-–—]+/)
        .filter(Boolean)

const keywordMatches = (text, tokens, keyword) => {
    const needle = keyword.toLowerCase()
    if (needle.length <= SHORT_KEYWORD_LIMIT) return tokens.includes(needle)
    return text.includes(needle)
}

// ====== Router — prosno dekhe kon agent lagbe.
//
// Ei ta ICCHE kore keyword-based, LLM-based na. Karon:
//   1. Free tier e router-er jonno ekta extra LLM call kora opochoy
//   2. Keyword match sob somoy eki uttor dey, tai debug kora jay
// Kichu-i na mille sob agent chole (broad prosno, jemon "obostha kemon").
const route = (question) => {
    const text = String(question || '').toLowerCase()
    const tokens = tokenize(question)

    const matched = AGENTS.filter((agent) =>
        agent.keywords.some((keyword) => keywordMatches(text, tokens, keyword))
    )

    if (matched.length) return { agents: matched, mode: 'targeted' }

    // ====== "ব্যবসার অবস্থা কেমন?" — sob dik dekhte hobe
    return { agents: AGENTS.filter((a) => ['finance', 'leasing', 'collections'].includes(a.key)), mode: 'broad' }
}

const agentSystemPrompt = ({ agent, tenant, today, language }) =>
    `
You are the ${agent.key} specialist inside an ERP used by ${tenant?.name || 'a business'} in Bangladesh.
Today is ${today}. Money is in Taka (৳).

Your job is narrow: ${agent.focus}. Stay inside it. If the question is outside your area,
say so in one line and stop — another specialist covers it.

Call your tools to get the figures. Never calculate or estimate a number yourself.
Every figure you state must have come from a tool result.

Answer in ${language === 'bn' ? 'Bangla' : 'English'}, in 2-4 sentences. No headings, no preamble.
`.trim()

const executiveSystemPrompt = ({ tenant, today, language }) =>
    `
You are the executive assistant to the owner of ${tenant?.name || 'a business'} in Bangladesh.
Today is ${today}.

You will be given short reports from specialists (finance, leasing, collections and others).
Combine them into ONE briefing for the owner.

Rules:
- Use ONLY figures that appear in the specialist reports. Never add, average or invent a number.
- Lead with the single most important thing. Then the next two.
- End with one concrete thing to do today.
- Answer in ${language === 'bn' ? 'Bangla' : 'English'}, under 130 words.
- No headings, no bullet lists, no repetition of the specialist reports verbatim.
`.trim()

const listAgents = () =>
    AGENTS.map((agent) => ({
        key: agent.key,
        labelKey: agent.labelKey,
        focus: agent.focus,
        toolCount: agent.tools.length,
    }))

module.exports = {
    AGENTS,
    toolsFor,
    route,
    keywordMatches,
    tokenize,
    agentSystemPrompt,
    executiveSystemPrompt,
    listAgents,
}
