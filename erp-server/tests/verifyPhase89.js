// ====== Phase 8 + 9 verification — marketing (#13), multi-agent (#21), automation (bonus)
// ⚠️ Hardcode kora jabe na — dekho verifyLedgerModel.js er notun (drive letter case = duita mongoose instance)
const ROOT = require('path').join(__dirname, '..')
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient, ObjectId } = require('mongodb')
const { spawn } = require('child_process')

const oid = (v) => new ObjectId(String(v))
const PORT = 8132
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

const hasBangla = (t) => /[ঀ-৯]/.test(t || '')

const run = async () => {
    console.log('--- 0. Rule engine logic (pure, no DB)')
    const engine = require(`${ROOT}\\services\\automation\\ruleEngine`)

    check('compare >=', engine.compare(10, '>=', 7) === true)
    check('compare < is false when equal', engine.compare(7, '<', 7) === false)
    check('compare == coerces to string', engine.compare(5, '==', '5') === true)
    check('compare contains is case-insensitive', engine.compare('Rahim Uddin', 'contains', 'rahim') === true)
    check('compare on missing value is false', engine.compare(undefined, '>', 1) === false)
    check('unknown operator is false', engine.compare(5, '~~', 5) === false)

    check('readField reads a flat field', engine.readField({ daysOverdue: 9 }, 'daysOverdue') === 9)
    check('readField reads a nested field', engine.readField({ party: { name: 'Karim' } }, 'party.name') === 'Karim')
    check('readField on a missing path is undefined',
        engine.readField({ a: 1 }, 'b.c.d') === undefined)

    check('fill substitutes placeholders',
        engine.fill('{name} owes {amount}', { name: 'Karim', amount: 5000 }) === 'Karim owes 5000')
    check('fill leaves unknown placeholders alone',
        engine.fill('{nope}', { a: 1 }) === '{nope}')

    const rule = { trigger: { conditions: [{ field: 'daysOverdue', op: '>=', value: 7 }] } }
    check('matches passes when the condition holds', engine.matches(rule, { daysOverdue: 9 }) === true)
    check('matches fails when it does not', engine.matches(rule, { daysOverdue: 3 }) === false)
    const twoConditions = {
        trigger: { conditions: [
            { field: 'daysOverdue', op: '>=', value: 7 },
            { field: 'dueAmount', op: '>', value: 10000 },
        ] },
    }
    check('all conditions must hold (AND)',
        engine.matches(twoConditions, { daysOverdue: 9, dueAmount: 5000 }) === false)
    check('AND passes when both hold',
        engine.matches(twoConditions, { daysOverdue: 9, dueAmount: 20000 }) === true)
    check('a rule with no conditions always matches', engine.matches({ trigger: {} }, {}) === true)

    console.log('\n--- 0b. Agent router (keyword based, no LLM)')
    const agents = require(`${ROOT}\\services\\agents`)
    check('6 agents registered', agents.AGENTS.length === 6, `got ${agents.AGENTS.length}`)
    check('bangla "লাভ" routes to finance',
        agents.route('এই মাসে লাভ কত?').agents.some((a) => a.key === 'finance'))
    check('bangla "খালি" routes to leasing',
        agents.route('কোন ফ্ল্যাট খালি আছে?').agents.some((a) => a.key === 'leasing'))
    check('bangla "বকেয়া" routes to collections',
        agents.route('কার বকেয়া আছে?').agents.some((a) => a.key === 'collections'))
    check('banglish "khoroch" routes to finance',
        agents.route('ei mase khoroch koto').agents.some((a) => a.key === 'finance'))
    check('english "maintenance" routes to maintenance',
        agents.route('what did maintenance cost').agents.some((a) => a.key === 'maintenance'))
    // ====== 'কে' jate 'কেমন' er bhitore na mile — chhoto shobdo puro shobdo hisebe milbe
    check('short keyword needs a whole-word match',
        agents.keywordMatches('কেমন', agents.tokenize('অবস্থা কেমন'), 'কে') === false)
    check('short keyword still matches as its own word',
        agents.keywordMatches('কে বেশি দিয়েছে', agents.tokenize('কে বেশি দিয়েছে'), 'কে') === true)

    const broad = agents.route('ব্যবসার অবস্থা কেমন?')
    check('a broad question fans out', broad.mode === 'broad', broad.mode)
    check('broad mode picks 3 agents', broad.agents.length === 3, `got ${broad.agents.length}`)
    const targeted = agents.route('কার বকেয়া আছে?')
    check('a targeted question does not fan out to everything', targeted.agents.length < 6,
        `got ${targeted.agents.length}`)

    console.log('\nStarting in-memory replica set...')
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    const uri = replSet.getUri('erp_p89')

    const server = spawn('node', ['index.js'], {
        cwd: ROOT,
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
        check('rule engine started at boot', logs.join('').includes('rule engine listening'))

        const mongo = await MongoClient.connect(uri)
        const db = mongo.db('erp_p89')

        const s = makeSession()
        await call(s, 'POST', '/api/auth/signup', {
            body: { organizationName: 'রহিম প্রপার্টিজ', fullName: 'Rahim', email: 'a@a.com', password: 'secret123', language: 'bn' },
        })
        const u = await db.collection('users').findOne({ email: 'a@a.com' })
        await call(s, 'POST', '/api/auth/verify-otp', { body: { email: 'a@a.com', otp: u.otp } })

        const karim = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম', type: ['tenant'], phone: '01711111111' },
        })
        const prop = await call(s, 'POST', '/api/pack/property/create', {
            body: { name: 'Rahim Tower', nameBn: 'রহিম টাওয়ার', floors: 3 },
        })
        await call(s, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: prop.body.data._id, fromFloor: 1, toFloor: 3, unitsPerFloor: 2, rent: 25000, sizeSqft: 1200, bedrooms: 3, bathrooms: 2 },
        })
        const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()
        await call(s, 'POST', '/api/pack/lease/create', {
            body: { unitId: units[0]._id, partyId: karim.body.data._id, startDate: '2026-05-01', endDate: '2027-04-30', rent: 25000, serviceCharge: 2000 },
        })
        for (const month of ['2026-06', '2026-07']) {
            await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month } })
        }

        console.log('\n--- 1. Automation: save a rule by hand (no AI needed)')
        const created = await call(s, 'POST', '/api/automation/rule/create', {
            headers: { 'x-lang': 'en' },
            body: {
                nlText: 'ভাড়া ৭ দিন বকেয়া হলে রিমাইন্ডার দাও',
                name: 'Rent overdue reminder',
                trigger: { event: 'rent:overdue', conditions: [{ field: 'daysOverdue', op: '>=', value: 7 }] },
                actions: [
                    { type: 'createReminder', config: { text: '{partyName} owes ৳{dueAmount} — {daysOverdue} days overdue', severity: 'high' } },
                    { type: 'notifyAdmin', config: { text: '{partyName} is {daysOverdue} days late' } },
                ],
            },
        })
        check('rule created', created.status === 201, `got ${created.status} ${created.body?.message}`)
        const ruleId = created.body?.data?._id
        check('rule code generated', created.body?.data?.code?.startsWith('AUTO-'))
        check('rule is active by default', created.body?.data?.isActive === true)

        const badEvent = await call(s, 'POST', '/api/automation/rule/create', {
            headers: { 'x-lang': 'en' },
            body: { name: 'x', trigger: { event: 'nonsense:event' }, actions: [{ type: 'notifyAdmin' }] },
        })
        check('unknown event rejected', badEvent.status === 400, `got ${badEvent.status}`)
        const noAction = await call(s, 'POST', '/api/automation/rule/create', {
            headers: { 'x-lang': 'en' },
            body: { name: 'x', trigger: { event: 'rent:overdue' }, actions: [] },
        })
        check('rule without an action rejected', noAction.status === 400, `got ${noAction.status}`)

        console.log('\n--- 2. Test run respects the conditions')
        const notMet = await call(s, 'POST', `/api/automation/rule/test/${ruleId}`, {
            headers: { 'x-lang': 'en' },
            body: { payload: { daysOverdue: 3, dueAmount: 27000, partyName: 'Karim' } },
        })
        check('3 days does not fire the 7-day rule', notMet.body?.data?.fired === false)

        const fired = await call(s, 'POST', `/api/automation/rule/test/${ruleId}`, {
            headers: { 'x-lang': 'en' },
            body: { payload: { daysOverdue: 12, dueAmount: 27000, partyName: 'Karim', partyId: String(karim.body.data._id) } },
        })
        check('12 days fires the rule', fired.body?.data?.fired === true, JSON.stringify(fired.body?.data))
        check('both actions ran', (fired.body?.data?.results || []).length === 2,
            JSON.stringify(fired.body?.data?.results))
        check('all actions succeeded', (fired.body?.data?.results || []).every((r) => r.ok),
            JSON.stringify(fired.body?.data?.results))

        const autoReminder = await db.collection('reminders').findOne({ key: { $regex: '^automation:' } })
        check('automation created a real reminder', Boolean(autoReminder))
        check('placeholders were filled with real values',
            /Karim owes ৳27000 — 12 days overdue/.test(autoReminder?.values?.text || ''),
            autoReminder?.values?.text)
        check('severity from config applied', autoReminder?.severity === 'high', autoReminder?.severity)
        const notification = await db.collection('notifications').findOne({ type: 'automation' })
        check('admin notification created', Boolean(notification))

        console.log('\n--- 3. Rule fires from a REAL business event')
        // ====== rent:overdue event flagOverdue theke ashe
        await db.collection('rentinvoices').updateMany({}, { $set: { dueDate: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000) } })
        const beforeCount = await db.collection('reminders').countDocuments({ key: { $regex: '^automation:' } })
        await call(s, 'POST', '/api/pack/rent/scan-overdue')
        // ====== eventBus async, ektu somoy dei
        await new Promise((r) => setTimeout(r, 1500))
        const afterCount = await db.collection('reminders').countDocuments({ key: { $regex: '^automation:' } })
        check('real overdue event triggered the rule', afterCount > beforeCount, `${beforeCount} → ${afterCount}`)
        const ruleAfter = await db.collection('automationrules').findOne({ _id: oid(ruleId) })
        check('run count incremented', ruleAfter?.runCount > 0, `got ${ruleAfter?.runCount}`)
        check('lastRunAt stamped', Boolean(ruleAfter?.lastRunAt))

        console.log('\n--- 4. Cooldown stops the same event firing repeatedly')
        const countBefore = await db.collection('automationrules').findOne({ _id: oid(ruleId) })
        await call(s, 'POST', '/api/pack/rent/scan-overdue')
        await new Promise((r) => setTimeout(r, 1500))
        const countAfter = await db.collection('automationrules').findOne({ _id: oid(ruleId) })
        check('cooldown prevented a second run', countAfter.runCount === countBefore.runCount,
            `${countBefore.runCount} → ${countAfter.runCount}`)

        console.log('\n--- 5. Inactive rules do not run')
        await call(s, 'PUT', `/api/automation/rule/update/${ruleId}`, { body: { isActive: false } })
        const inactiveTest = await call(s, 'POST', `/api/automation/rule/test/${ruleId}`, {
            headers: { 'x-lang': 'en' },
            body: { payload: { daysOverdue: 30, dueAmount: 1000, partyName: 'X' } },
        })
        // ====== test endpoint icche kore isActive dekhe na (test korte gele chalate hobe)
        check('test endpoint still works on an inactive rule', inactiveTest.status === 200)
        const rulesList = await call(s, 'GET', '/api/automation/rule/all')
        check('rule list returns 200', rulesList.status === 200)
        check('available events listed for the UI', (rulesList.body?.availableEvents || []).length > 5,
            `got ${rulesList.body?.availableEvents?.length}`)
        check('each event lists its fields',
            rulesList.body?.availableEvents?.every((e) => Array.isArray(e.fields) && e.fields.length))

        console.log('\n--- 6. Rule delete')
        const deleted = await call(s, 'DELETE', `/api/automation/rule/delete/${ruleId}`, { headers: { 'x-lang': 'en' } })
        check('rule deleted', deleted.status === 200, `got ${deleted.status}`)
        check('rule gone from db', (await db.collection('automationrules').countDocuments()) === 0)

        console.log('\n--- 7. Agent registry endpoint')
        const agentList = await call(s, 'GET', '/api/ai/agents')
        check('agents listed', (agentList.body?.data || []).length === 6, `got ${agentList.body?.data?.length}`)
        check('each agent declares its tools', agentList.body?.data?.every((a) => a.toolCount > 0))

        console.log('\n--- 8. LIVE multi-agent — broad question fans out')
        const broadAsk = await call(s, 'POST', '/api/ai/ask-agents', {
            body: { question: 'এই মাসে ব্যবসার অবস্থা কেমন?' },
        })
        check('multi-agent returns 200', broadAsk.status === 200, `got ${broadAsk.status} ${broadAsk.body?.message}`)
        check('answer produced', Boolean(broadAsk.body?.data?.answer), broadAsk.body?.message)
        check('mode is broad', broadAsk.body?.data?.mode === 'broad', broadAsk.body?.data?.mode)
        check('3 agents reported', (broadAsk.body?.data?.agents || []).length === 3,
            `got ${broadAsk.body?.data?.agents?.length}`)
        check('executive summary was used', broadAsk.body?.data?.executiveUsed === true)
        check('answer is in Bangla', hasBangla(broadAsk.body?.data?.answer))
        check('agents used real tools',
            broadAsk.body?.data?.agents?.some((a) => (a.toolsUsed || []).length > 0),
            JSON.stringify(broadAsk.body?.data?.agents?.map((a) => a.toolsUsed)))
        console.log(`      → ${(broadAsk.body?.data?.answer || '').slice(0, 200)}`)
        console.log(`      → agents: ${broadAsk.body?.data?.agents?.map((a) => `${a.agent}[${(a.toolsUsed || []).join('|')}]`).join('  ')}`)

        console.log('\n--- 9. LIVE multi-agent — targeted question stays narrow')
        const narrowAsk = await call(s, 'POST', '/api/ai/ask-agents', {
            body: { question: 'কার ভাড়া বকেয়া আছে?' },
        })
        check('targeted question answered', narrowAsk.status === 200 && Boolean(narrowAsk.body?.data?.answer),
            narrowAsk.body?.message)
        check('mode is targeted', narrowAsk.body?.data?.mode === 'targeted', narrowAsk.body?.data?.mode)
        check('fewer agents ran than the broad case',
            (narrowAsk.body?.data?.agents || []).length < 3,
            `got ${narrowAsk.body?.data?.agents?.length}`)
        check('single agent skips the executive call',
            narrowAsk.body?.data?.agents?.length === 1 ? narrowAsk.body?.data?.executiveUsed === false : true)
        console.log(`      → ${(narrowAsk.body?.data?.answer || '').slice(0, 180)}`)

        console.log('\n--- 10. LIVE marketing — vacant unit listing')
        const listing = await call(s, 'POST', '/api/marketing/generate', {
            body: { purpose: 'vacantUnit', channel: 'listing', language: 'bn', tone: 'professional' },
        })
        check('listing generated', listing.status === 201, `got ${listing.status} ${listing.body?.message}`)
        check('content produced', (listing.body?.data?.campaign?.content || '').length > 30)
        check('content is in Bangla', hasBangla(listing.body?.data?.campaign?.content))
        check('subject refs link to real units', (listing.body?.data?.campaign?.subjectRefs || []).length > 0)
        check('campaign starts as a draft', listing.body?.data?.campaign?.status === 'draft')
        console.log(`      → ${(listing.body?.data?.campaign?.content || '').slice(0, 200)}`)

        console.log('\n--- 11. LIVE marketing — SMS length guard')
        const sms = await call(s, 'POST', '/api/marketing/generate', {
            headers: { 'x-lang': 'en' },
            body: { purpose: 'rentReminder', channel: 'sms', language: 'en' },
        })
        check('sms campaign generated', sms.status === 201, `got ${sms.status} ${sms.body?.message}`)
        check('character count recorded', sms.body?.data?.campaign?.characterCount > 0)
        check('audience resolved from real dues', sms.body?.data?.audienceCount > 0,
            `got ${sms.body?.data?.audienceCount}`)
        console.log(`      → ${sms.body?.data?.campaign?.characterCount} chars: "${(sms.body?.data?.campaign?.content || '').slice(0, 120)}"`)

        console.log('\n--- 12. Campaign approve → send payload')
        const campaignId = sms.body?.data?.campaign?._id
        const sendBeforeApprove = await call(s, 'GET', `/api/marketing/send-payload/${campaignId}`, { headers: { 'x-lang': 'en' } })
        check('cannot get send payload while still a draft', sendBeforeApprove.status === 400,
            `got ${sendBeforeApprove.status}`)
        await call(s, 'PUT', `/api/marketing/update/${campaignId}`, { body: { status: 'approved' } })
        const payload = await call(s, 'GET', `/api/marketing/send-payload/${campaignId}`)
        check('send payload returns 200', payload.status === 200, `got ${payload.status}`)
        check('recipients resolved', payload.body?.data?.recipientCount > 0)
        check('each recipient has personalised text', payload.body?.data?.recipients?.every((r) => r.text))

        const whatsapp = await call(s, 'POST', '/api/marketing/generate', {
            body: { purpose: 'rentReminder', channel: 'whatsapp', language: 'bn' },
        })
        await call(s, 'PUT', `/api/marketing/update/${whatsapp.body.data.campaign._id}`, { body: { status: 'approved' } })
        const waPayload = await call(s, 'GET', `/api/marketing/send-payload/${whatsapp.body.data.campaign._id}`)
        check('whatsapp deep links built', waPayload.body?.data?.recipients?.every((r) => r.whatsappUrl?.startsWith('https://wa.me/88')),
            waPayload.body?.data?.recipients?.[0]?.whatsappUrl?.slice(0, 40))

        console.log('\n--- 13. LIVE automation — Bangla sentence to a rule')
        const parsed = await call(s, 'POST', '/api/automation/rule/parse', {
            body: { text: 'কোনো চুক্তি ৩০ দিনের মধ্যে শেষ হলে আমাকে জানাও' },
        })
        check('rule parse returns 200', parsed.status === 200, `got ${parsed.status} ${parsed.body?.message}`)
        check('sentence understood', parsed.body?.data?.understood === true, JSON.stringify(parsed.body?.data))
        console.log(`      → ${JSON.stringify(parsed.body?.data?.draft)}`)
        check('picked the lease:expiring event',
            parsed.body?.data?.draft?.trigger?.event === 'lease:expiring',
            parsed.body?.data?.draft?.trigger?.event)
        check('condition uses a real field of that event',
            (parsed.body?.data?.draft?.trigger?.conditions || []).every((c) =>
                parsed.body.data.availableFields.includes(c.field)))
        check('at least one action proposed', (parsed.body?.data?.draft?.actions || []).length > 0)

        const savedFromNl = await call(s, 'POST', '/api/automation/rule/create', {
            headers: { 'x-lang': 'en' }, body: parsed.body.data.draft,
        })
        check('parsed rule can be saved as-is', savedFromNl.status === 201, `got ${savedFromNl.status}`)

        console.log('\n--- 14. Permission gates')
        const adminUser = await db.collection('users').findOne({ email: 'a@a.com' })
        await db.collection('users').insertOne({
            tenantId: adminUser.tenantId, fullName: 'Viewer', email: 'v@a.com',
            password: adminUser.password, role: 'viewer', language: 'en',
            isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
        })
        const viewer = makeSession()
        await call(viewer, 'POST', '/api/auth/signin', { body: { email: 'v@a.com', password: 'secret123' } })
        check('viewer cannot create automation rules',
            (await call(viewer, 'POST', '/api/automation/rule/create', { body: {} })).status === 403)
        check('viewer cannot generate marketing copy',
            (await call(viewer, 'POST', '/api/marketing/generate', { body: {} })).status === 403)

        console.log('\n--- 15. Books still tie out')
        const tb = await call(s, 'GET', '/api/report/trial-balance')
        check('trial balance balanced', tb.body?.data?.balanced === true, `diff ${tb.body?.data?.difference}`)
        const integrity = await call(s, 'GET', '/api/ledger/integrity')
        check('party ledgers match', integrity.body?.data?.healthy === true)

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
        console.log('\n--- server logs (tail) ---'); console.log(logs.join('').slice(-3500))
    }
    console.log('================================')
    await cleanup()
    process.exit(fail === 0 ? 0 : 1)
}

run()
