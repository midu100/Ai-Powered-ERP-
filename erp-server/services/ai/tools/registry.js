const financeTools = require('./financeTools')
const crmTools = require('./crmTools')
const { getPackTools } = require('../../../packs')

// ====== Tool registry (Decision 2).
// Core tool + active pack-er tool ek shathe. AI Chat (#1), Advisor (#11) ar
// Multi-Agent (#21) — tinta-i ei ek registry share kore.
//
// GURUTTOPURNO: protita tool-er nijer permission module/action ache. User-er je module e
// 'view' nai, sei tool AI-ke deoya-i hobe na — tai AI die permission bypass kora jabe na.

const coreTools = [...financeTools, ...crmTools]

const getAllTools = () => [...coreTools, ...getPackTools()]

// ====== User-er permission onujayi chaka list
const getToolsFor = (permissions = []) => {
    const allowed = new Set()
    permissions.forEach((entry) => {
        ;(entry.actions || []).forEach((action) => allowed.add(`${entry.module}:${action}`))
    })

    return getAllTools().filter((tool) => allowed.has(`${tool.module}:${tool.action}`))
}

// ====== LLM ke shudhu schema pathai, handler na
const toDeclarations = (tools) =>
    tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters || { type: 'object', properties: {} },
    }))

// ====== Kono kono model naam-e prefix lagay ('default_api:getRentRoll') — seta chhile fele
const findTool = (name) => {
    const clean = String(name || '').split(':').pop()
    return getAllTools().find((tool) => tool.name === clean) || null
}

// ====== Tool chalai. LLM je naam bolechhe seta registry-te na thakle chalabo na —
// injection-proof, karon LLM icche moto kono function dakte parbe na.
const runTool = async ({ name, args = {}, tenantId, user, permissions }) => {
    const tool = findTool(name)
    if (!tool) return { name, error: `Unknown tool: ${name}` }

    const allowed = (permissions || []).some(
        (entry) => entry.module === tool.module && (entry.actions || []).includes(tool.action)
    )
    if (!allowed) return { name, error: 'You do not have permission to see this' }

    try {
        const data = await tool.handler({ tenantId, args, user })
        return { name, data }
    } catch (error) {
        console.log(`[ai:tool] ${name} failed:`, error.message)
        return { name, error: error.message }
    }
}

// ====== Ekadhik tool ek shathe — parallel, tai wait kom
const runTools = async ({ calls, tenantId, user, permissions }) =>
    Promise.all(calls.map((callItem) => runTool({ ...callItem, tenantId, user, permissions })))

const listToolNames = () => getAllTools().map((tool) => tool.name)

module.exports = { getAllTools, getToolsFor, toDeclarations, findTool, runTool, runTools, listToolNames }
