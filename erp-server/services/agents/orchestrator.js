const aiService = require('../ai/aiService')
const { toDeclarations, runTools } = require('../ai/tools/registry')
const { AGENTS, toolsFor, route, agentSystemPrompt, executiveSystemPrompt } = require('./index')
const { toDateKey } = require('../dateUtils')

// ====== Multi-agent orchestrator (Feature #21).
//
// Flow:
//   prosno → router (keyword, free) → je agent gulo lagbe SHUDHU tara PARALLEL e chole
//          → protita nijer tool chalay → nijer chhoto uttor dey
//          → executive agent sob mila-y ekta briefing likhe
//
// Free tier e ei ta dami, tai:
//   - router agei chheke dey (sob agent protibar chole na)
//   - agent gulo parallel, tai wait kom
//   - executive summary cache kora jay (controller-e)

// ====== Local calendar date — toISOString() Dhaka-y ek din pichiye dey
const todayString = () => toDateKey(new Date())

// ====== Ekta agent — nijer tool die uttor ber kore
const runAgent = async ({ agent, question, tenantId, tenant, user, permissions, language }) => {
    const tools = toolsFor(agent.key, permissions)

    if (!tools.length) {
        return {
            agent: agent.key,
            skipped: 'no permission for this area',
            answer: null,
            toolsUsed: [],
            sources: [],
        }
    }

    const system = agentSystemPrompt({ agent, tenant, today: todayString(), language })
    const declarations = toDeclarations(tools)
    const messages = [{ role: 'user', content: question }]

    try {
        const first = await aiService.chatWithTools({
            tenantId,
            feature: 'agent',
            messages,
            system,
            tools: declarations,
        })

        if (!first.toolCalls?.length) {
            return {
                agent: agent.key,
                answer: first.text || null,
                toolsUsed: [],
                sources: [],
                tokens: first.usage?.totalTokens || 0,
            }
        }

        const results = await runTools({
            calls: first.toolCalls,
            tenantId,
            user,
            permissions,
        })

        const final = await aiService.chatToolResult({
            tenantId,
            feature: 'agent',
            messages,
            system,
            tools: declarations,
            toolCalls: first.toolCalls,
            toolResults: results,
            model: first.model,
        })

        return {
            agent: agent.key,
            answer: final.text || null,
            toolsUsed: first.toolCalls.map((call) => call.name),
            // ====== Proman — user chaile jachai korte parbe
            sources: results,
            tokens: (first.usage?.totalTokens || 0) + (final.usage?.totalTokens || 0),
        }
    } catch (error) {
        // ====== Ekta agent fail korle baki der uttor-o hariye jabe na
        console.log(`[agent:${agent.key}] failed:`, error.message)
        return { agent: agent.key, error: error.message, answer: null, toolsUsed: [], sources: [] }
    }
}

// ====== Puro orchestration
const ask = async ({ question, tenantId, tenant, user, permissions, language = 'bn', forceAgents }) => {
    const routing = forceAgents?.length
        ? { agents: AGENTS.filter((a) => forceAgents.includes(a.key)), mode: 'forced' }
        : route(question)

    if (!routing.agents.length) {
        return { answer: null, mode: routing.mode, agents: [], error: 'no agent matched' }
    }

    // ====== PARALLEL — ekta agent-er jonno onno gulo bose thakbe na
    const reports = await Promise.all(
        routing.agents.map((agent) =>
            runAgent({ agent, question, tenantId, tenant, user, permissions, language })
        )
    )

    const answered = reports.filter((report) => report.answer)

    if (!answered.length) {
        return {
            answer: null,
            mode: routing.mode,
            agents: reports,
            error: reports.find((r) => r.error)?.error || 'no agent could answer',
        }
    }

    // ====== Ekta agent-i uttor dile executive lagbe na — ekta extra LLM call bachlo
    if (answered.length === 1) {
        return {
            answer: answered[0].answer,
            mode: routing.mode,
            agents: reports,
            executiveUsed: false,
            tokens: reports.reduce((sum, r) => sum + (r.tokens || 0), 0),
        }
    }

    const summary = await aiService.chat({
        tenantId,
        feature: 'executive',
        temperature: 0.4,
        maxTokens: 2000,
        system: executiveSystemPrompt({ tenant, today: todayString(), language }),
        messages: [
            {
                role: 'user',
                content: `The owner asked: "${question}"\n\nSpecialist reports:\n\n${answered
                    .map((report) => `[${report.agent}] ${report.answer}`)
                    .join('\n\n')}`,
            },
        ],
    })

    return {
        answer: summary.text,
        mode: routing.mode,
        agents: reports,
        executiveUsed: true,
        provider: summary.provider,
        tokens:
            reports.reduce((sum, r) => sum + (r.tokens || 0), 0) + (summary.usage?.totalTokens || 0),
    }
}

module.exports = { ask, runAgent }
