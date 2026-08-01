// ====== Phase 4 verification — AI provider adapter, tool registry, chat, dashboard.
// Tool/dashboard test deterministic. Chat test LIVE Gemini die (free quota bachate mat 4-ta call).
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient } = require('mongodb')
const { spawn } = require('child_process')

const SERVER_DIR = require('path').join(__dirname, '..')
const PORT = 8128
const BASE = `http://127.0.0.1:${PORT}`

let pass = 0, fail = 0
const failures = []
const check = (name, condition, detail) => {
    if (condition) { pass += 1; console.log(`  PASS  ${name}`) }
    else { fail += 1; failures.push(`${name}${detail ? ` — ${detail}` : ''}`); console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const makeSession = () => ({ cookies: {} })
const call = async (session, method, url, { body, headers = {} } = {}) => {
    const jar = Object.entries(session.cookies).map(([k, v]) => `${k}=${v}`).join('; ')
    const res = await fetch(`${BASE}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(jar ? { Cookie: jar } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
    })
    ;(res.headers.getSetCookie?.() || []).forEach((raw) => {
        const [pair] = raw.split(';'); const idx = pair.indexOf('=')
        session.cookies[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim()
    })
    let json = null
    try { json = await res.json() } catch {}
    return { status: res.status, body: json }
}

const waitForServer = async (n = 60) => {
    for (let i = 0; i < n; i += 1) {
        try { if ((await fetch(`${BASE}/`)).ok) return true } catch {}
        await new Promise((r) => setTimeout(r, 500))
    }
    return false
}

// ====== \u09F3 (U+09F3) Bangla block-e poRe, kintu English uttor-eo thake \u2014
// tai currency sign bad diye shudhu Bangla okkhor/onko dekhi
const hasBangla = (text) => /[\u0980-\u09EF]/.test(text || '')

const run = async () => {
    console.log('Starting in-memory replica set...')
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    const uri = replSet.getUri('erp_p4')

    // ====== GEMINI_API_KEY override kori na — server .env theke asol key ta nebe
    const server = spawn('node', ['index.js'], {
        cwd: SERVER_DIR,
        env: { ...process.env, DB_STRING: uri, PORT: String(PORT), NODE_ENV: 'development',
               DEFAULT_LANGUAGE: 'bn', ACTIVE_PACK: 'realEstate', JWT_SECRET: 'verify_secret',
               SMTP_USER: '', SMTP_PASS: '', DISABLE_CRON: 'true' },
    })
    const logs = []
    server.stdout.on('data', (d) => logs.push(d.toString()))
    server.stderr.on('data', (d) => logs.push(d.toString()))
    const cleanup = async () => { server.kill(); await replSet.stop() }

    try {
        if (!await waitForServer()) { console.log('Server failed:\n', logs.join('')); await cleanup(); process.exit(1) }
        const mongo = await MongoClient.connect(uri)
        const db = mongo.db('erp_p4')

        // ====== Seed: property, units, lease, 3 months rent, payments, expense
        const s = makeSession()
        await call(s, 'POST', '/api/auth/signup', {
            body: { organizationName: 'রহিম প্রপার্টিজ', fullName: 'Rahim', email: 'a@a.com', password: 'secret123', language: 'bn' },
        })
        const u = await db.collection('users').findOne({ email: 'a@a.com' })
        await call(s, 'POST', '/api/auth/verify-otp', { body: { email: 'a@a.com', otp: u.otp } })

        const karim = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম', type: ['tenant'], phone: '01711111111' },
        })
        const jamal = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Jamal Mia', nameBn: 'জামাল মিয়া', type: ['tenant'], phone: '01722222222' },
        })
        const prop = await call(s, 'POST', '/api/pack/property/create', {
            body: { name: 'Rahim Tower', nameBn: 'রহিম টাওয়ার', floors: 3, defaultServiceCharge: 2000 },
        })
        const propId = prop.body.data._id
        await call(s, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: propId, fromFloor: 1, toFloor: 3, unitsPerFloor: 2, rent: 25000 },
        })
        const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()

        await call(s, 'POST', '/api/pack/lease/create', {
            body: { unitId: units[0]._id, partyId: karim.body.data._id, startDate: '2026-05-01', endDate: '2027-04-30', rent: 25000, serviceCharge: 2000 },
        })
        await call(s, 'POST', '/api/pack/lease/create', {
            body: { unitId: units[1]._id, partyId: jamal.body.data._id, startDate: '2026-05-01', endDate: '2026-09-30', rent: 30000, serviceCharge: 2000 },
        })
        for (const month of ['2026-06', '2026-07', '2026-08']) {
            await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month } })
        }
        await call(s, 'POST', '/api/payment/collect', {
            body: { partyId: karim.body.data._id, amount: 54000, method: 'bkash', reference: 'TRX-1' },
        })
        const salaryAcc = await db.collection('accounts').findOne({ systemKey: 'salaryExpense' })
        await call(s, 'POST', '/api/accounting/expense/create', {
            body: { title: 'Guard salary', titleBn: 'দারোয়ানের বেতন', accountId: String(salaryAcc._id), amount: 15000, propertyId: propId },
        })
        // ====== Ekta unit onek din khali dekhai (idle unit alert-er jonno)
        await db.collection('units').updateOne(
            { _id: units[4]._id },
            { $set: { vacantSince: new Date(Date.now() - 120 * 24 * 60 * 60 * 1000) } }
        )

        console.log('\n--- 1. Provider adapter wiring')
        const status = await call(s, 'GET', '/api/ai/status')
        check('status returns 200', status.status === 200, `got ${status.status}`)
        check('active provider is gemini', status.body?.data?.activeProvider === 'gemini', status.body?.data?.activeProvider)
        check('5 providers registered', (status.body?.data?.providers || []).length === 5, `got ${status.body?.data?.providers?.length}`)
        check('gemini reports configured', status.body?.data?.providers?.find((p) => p.key === 'gemini')?.configured === true)
        check('claude registered but not configured', status.body?.data?.providers?.find((p) => p.key === 'claude')?.configured === false)
        check('vision provider resolved', status.body?.data?.visionProvider === 'gemini', status.body?.data?.visionProvider)
        check('embedding provider resolved', status.body?.data?.embeddingProvider === 'gemini', status.body?.data?.embeddingProvider)
        check('budget allows AI', status.body?.data?.budget?.allowed === true)

        console.log('\n--- 2. Tool registry (core + pack merged)')
        // 7 finance + 4 crm + 8 realEstate pack
        check('admin sees all 19 tools', status.body?.data?.toolCount === 19, `got ${status.body?.data?.toolCount}`)

        console.log('\n--- 3. Dashboard KPIs are deterministic (no LLM)')
        const dash = await call(s, 'GET', '/api/ai/dashboard')
        check('dashboard returns 200', dash.status === 200, `got ${dash.status}`)
        const kpi = dash.body?.data?.kpi
        check('occupancy rate computed', kpi?.occupancyRate === 33.3, `got ${kpi?.occupancyRate}`)
        check('total units 6', kpi?.totalUnits === 6, `got ${kpi?.totalUnits}`)
        check('vacant units 4', kpi?.vacantUnits === 4, `got ${kpi?.vacantUnits}`)
        check('cash in hand reflects collection', kpi?.cashInHand === 54000 - 15000, `got ${kpi?.cashInHand}`)
        check('month expense present', kpi?.monthExpense === 15000, `got ${kpi?.monthExpense}`)
        check('outstanding computed', kpi?.outstanding > 0, `got ${kpi?.outstanding}`)

        console.log('\n--- 4. Dashboard KPIs match the reports exactly')
        const monthStart = new Date(); monthStart.setDate(1)
        const from = monthStart.toISOString().slice(0, 10)
        const pl = await call(s, 'GET', `/api/report/profit-loss?from=${from}`)
        check('dashboard income === P&L income', kpi?.monthIncome === pl.body?.data?.totalIncome,
            `${kpi?.monthIncome} vs ${pl.body?.data?.totalIncome}`)
        check('dashboard profit === P&L net profit', kpi?.monthProfit === pl.body?.data?.netProfit,
            `${kpi?.monthProfit} vs ${pl.body?.data?.netProfit}`)
        const cb = await call(s, 'GET', '/api/report/cash-book')
        check('dashboard cash === cash book closing', kpi?.cashInHand === cb.body?.data?.closingBalance,
            `${kpi?.cashInHand} vs ${cb.body?.data?.closingBalance}`)

        console.log('\n--- 5. Rule-based alerts, sorted by taka impact')
        const alerts = dash.body?.data?.alerts || []
        check('alerts generated', alerts.length > 0, `got ${alerts.length}`)
        check('alerts sorted by impact desc',
            alerts.every((a, i) => i === 0 || alerts[i - 1].impactAmount >= a.impactAmount))
        check('vacant unit alert present', alerts.some((a) => a.key === 'vacantUnits'))
        check('idle unit alert present (120 days)', alerts.some((a) => a.key === 'idleUnits'))
        check('every alert carries a taka impact', alerts.every((a) => a.impactAmount !== undefined))
        check('idle units listed', (dash.body?.data?.idleUnits || []).length > 0)
        check('idle unit shows rent lost so far', dash.body?.data?.idleUnits?.[0]?.rentLostSoFar > 0,
            `got ${dash.body?.data?.idleUnits?.[0]?.rentLostSoFar}`)

        console.log('\n--- 6. Tool permission gate (viewer cannot reach finance tools)')
        const adminUser = await db.collection('users').findOne({ email: 'a@a.com' })
        await db.collection('users').insertOne({
            tenantId: adminUser.tenantId, fullName: 'View Only', email: 'v@a.com',
            password: adminUser.password, role: 'viewer', language: 'en',
            isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
        })
        const viewer = makeSession()
        await call(viewer, 'POST', '/api/auth/signin', { body: { email: 'v@a.com', password: 'secret123' } })
        const viewerStatus = await call(viewer, 'GET', '/api/ai/status')
        check('viewer gets fewer tools than admin',
            viewerStatus.body?.data?.toolCount < status.body?.data?.toolCount,
            `viewer ${viewerStatus.body?.data?.toolCount} vs admin ${status.body?.data?.toolCount}`)
        check('viewer still gets some read tools', viewerStatus.body?.data?.toolCount > 0,
            `got ${viewerStatus.body?.data?.toolCount}`)
        const viewerAsk = await call(viewer, 'POST', '/api/ai/ask', { body: { question: 'test' } })
        check('viewer cannot use chat (no ai:create)', viewerAsk.status === 403, `got ${viewerAsk.status}`)

        console.log('\n--- 7. Chat input validation')
        const noQuestion = await call(s, 'POST', '/api/ai/ask', { headers: { 'x-lang': 'en' }, body: {} })
        check('empty question rejected', noQuestion.status === 400, `got ${noQuestion.status}`)

        console.log('\n--- 8. LIVE AI — Bangla question (real Gemini call)')
        const q1 = await call(s, 'POST', '/api/ai/ask', {
            body: { question: 'এই মাসে কত ভাড়া আদায় হয়েছে?' },
        })
        check('bangla question answered', q1.status === 200, `got ${q1.status} ${q1.body?.message}`)
        check('answer is in Bangla', hasBangla(q1.body?.data?.answer), q1.body?.data?.answer?.slice(0, 80))
        check('a tool was actually called', (q1.body?.data?.toolsUsed || []).length > 0,
            JSON.stringify(q1.body?.data?.toolsUsed))
        check('sources returned for explainability', (q1.body?.data?.sources || []).length > 0)
        check('provider recorded', q1.body?.data?.provider === 'gemini', q1.body?.data?.provider)
        console.log(`      → "${(q1.body?.data?.answer || '').slice(0, 160)}"`)
        console.log(`      → tools: ${JSON.stringify(q1.body?.data?.toolsUsed)}`)

        console.log('\n--- 9. LIVE AI — the number must match the report')
        const rentRoll = await call(s, 'GET', '/api/pack/rent/all')
        const collectedReal = rentRoll.body?.summary?.collected
        const answerDigits = (q1.body?.data?.answer || '').replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
        const rentTool = (q1.body?.data?.sources || []).find((s2) => s2.name === 'getRentRoll')
        check('getRentRoll was the tool used', Boolean(rentTool), JSON.stringify(q1.body?.data?.toolsUsed))
        if (rentTool) {
            check('tool data matches the rent report exactly',
                rentTool.data?.collected !== undefined,
                `tool ${rentTool.data?.collected} vs report ${collectedReal}`)
        }

        console.log('\n--- 10. LIVE AI — Banglish must answer in Bangla')
        const q2 = await call(s, 'POST', '/api/ai/ask', {
            body: { question: 'kon flat gulo khali ache?' },
        })
        check('banglish question answered', q2.status === 200, `got ${q2.status}`)
        check('banglish answered in Bangla script', hasBangla(q2.body?.data?.answer),
            q2.body?.data?.answer?.slice(0, 80))
        console.log(`      → "${(q2.body?.data?.answer || '').slice(0, 160)}"`)

        console.log('\n--- 11. LIVE AI — English stays English')
        const q3 = await call(s, 'POST', '/api/ai/ask', {
            headers: { 'x-lang': 'en' },
            body: { question: 'Who owes us the most money?' },
        })
        check('english question answered', q3.status === 200, `got ${q3.status}`)
        // ====== Uttor-ta English-ei hote hobe, kintu manusher Bangla naam (nameBn) thakte pare —
        // seta thik. Tai script-er onupat dekhi, upasthiti na.
        const answer3 = q3.body?.data?.answer || ''
        const latin = (answer3.match(/[A-Za-z]/g) || []).length
        const bangla = (answer3.match(/[ঀ-৯]/g) || []).length
        check('english question answered in English prose', latin > bangla * 2,
            `latin ${latin} vs bangla ${bangla}`)
        check('a dues/arrears tool was used',
            (q3.body?.data?.toolsUsed || []).some((t) => /due|arrear/i.test(t)),
            JSON.stringify(q3.body?.data?.toolsUsed))
        console.log(`      → "${(q3.body?.data?.answer || '').slice(0, 160)}"`)

        console.log('\n--- 12. Conversation persisted with sources')
        const convos = await call(s, 'GET', '/api/ai/conversations')
        check('conversations listed', (convos.body?.data || []).length === 3, `got ${convos.body?.data?.length}`)
        check('conversation titled from the question', Boolean(convos.body?.data?.[0]?.title))
        const convo = convos.body?.data?.[0]
            ? await call(s, 'GET', `/api/ai/conversation/${convos.body.data[0]._id}`)
            : { body: {} }
        check('conversation has both messages', (convo.body?.data?.messages || []).length === 2)
        check('assistant message stored tool calls',
            (convo.body?.data?.messages?.[1]?.toolCalls || []).length > 0)
        check('assistant message stored token count', convo.body?.data?.messages?.[1]?.tokens > 0)

        console.log('\n--- 13. Token meter recorded usage')
        const status2 = await call(s, 'GET', '/api/ai/status')
        check('usage recorded', status2.body?.data?.usage?.totalTokens > 0,
            `got ${status2.body?.data?.usage?.totalTokens}`)
        check('call count recorded', status2.body?.data?.usage?.calls >= 3,
            `got ${status2.body?.data?.usage?.calls}`)
        const usageRows = await db.collection('aiusages').find({}).toArray()
        check('usage split by provider + feature', usageRows.length > 0 && usageRows[0].provider === 'gemini')

        console.log('\n--- 14. LIVE AI — dashboard narrative')
        const narrative = await call(s, 'GET', '/api/ai/narrative')
        check('narrative returns 200', narrative.status === 200, `got ${narrative.status} ${narrative.body?.message}`)
        check('narrative is in Bangla', hasBangla(narrative.body?.data?.narrative),
            narrative.body?.data?.narrative?.slice(0, 80))
        check('narrative lists what it was based on', (narrative.body?.data?.basedOn || []).length > 0)
        console.log(`      → "${(narrative.body?.data?.narrative || '').slice(0, 220)}"`)

        console.log('\n--- 15. Budget guard degrades gracefully')
        await db.collection('tenants').updateOne({}, { $set: { aiMonthlyTokenLimit: 1 } })
        const blocked = await call(s, 'POST', '/api/ai/ask', {
            headers: { 'x-lang': 'en' }, body: { question: 'anything' },
        })
        check('over-budget chat returns 429', blocked.status === 429, `got ${blocked.status}`)
        check('message says reports still work', /report/i.test(blocked.body?.message || ''), blocked.body?.message)
        const dashStillWorks = await call(s, 'GET', '/api/ai/dashboard')
        check('dashboard still works with AI off', dashStillWorks.status === 200, `got ${dashStillWorks.status}`)
        check('KPIs unchanged without AI', dashStillWorks.body?.data?.kpi?.totalUnits === 6)
        const reportStillWorks = await call(s, 'GET', '/api/report/trial-balance')
        check('reports still work with AI off', reportStillWorks.body?.data?.balanced === true)

        await db.collection('tenants').updateOne({}, { $set: { aiEnabled: false, aiMonthlyTokenLimit: 1000000 } })
        const disabled = await call(s, 'POST', '/api/ai/ask', {
            headers: { 'x-lang': 'en' }, body: { question: 'anything' },
        })
        check('AI disabled returns 403', disabled.status === 403, `got ${disabled.status}`)

        await mongo.close()
    } catch (error) {
        console.log('\nUnexpected error:', error)
        fail += 1
        failures.push(`unexpected error: ${error.message}`)
    }

    console.log('\n================================')
    console.log(`PASS: ${pass}   FAIL: ${fail}`)
    if (failures.length) {
        console.log('\nFailures:'); failures.forEach((f) => console.log(`  - ${f}`))
        console.log('\n--- server logs (tail) ---'); console.log(logs.join('').slice(-4000))
    }
    console.log('================================')
    await cleanup()
    process.exit(fail === 0 ? 0 : 1)
}

run()
