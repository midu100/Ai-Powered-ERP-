// ====== Phase 5 verification — NL entry (#2), Voice (#15), OCR (#3), approval queue (Decision 4)
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient, ObjectId } = require('mongodb')
const { spawn } = require('child_process')

const oid = (v) => new ObjectId(String(v))
const SERVER_DIR = require('path').join(__dirname, '..')
const PORT = 8129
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

const run = async () => {
    console.log('Starting in-memory replica set...')
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    const uri = replSet.getUri('erp_p5')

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
        const db = mongo.db('erp_p5')

        const s = makeSession()
        await call(s, 'POST', '/api/auth/signup', {
            body: { organizationName: 'রহিম প্রপার্টিজ', fullName: 'Rahim', email: 'a@a.com', password: 'secret123', language: 'bn' },
        })
        const u = await db.collection('users').findOne({ email: 'a@a.com' })
        await call(s, 'POST', '/api/auth/verify-otp', { body: { email: 'a@a.com', otp: u.otp } })

        const karim = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Rahim Uddin', nameBn: 'রহিম উদ্দিন', type: ['tenant'], phone: '01711111111' },
        })
        const prop = await call(s, 'POST', '/api/pack/property/create', {
            body: { name: 'Rahim Tower', nameBn: 'রহিম টাওয়ার', floors: 2, defaultServiceCharge: 2000 },
        })
        await call(s, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: prop.body.data._id, fromFloor: 1, toFloor: 2, unitsPerFloor: 4, rent: 25000 },
        })
        const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()

        console.log('\n--- 1. Bangla sentence → lease draft')
        const nl1 = await call(s, 'POST', '/api/ai/entry/text', {
            body: { text: '১-বি ফ্ল্যাট রহিম উদ্দিনকে ৩৫০০০ টাকা মাসিক ভাড়ায় দিলাম, ২ মাসের অ্যাডভান্স ৭০০০০ টাকা, ১ সেপ্টেম্বর ২০২৬ থেকে ৩১ আগস্ট ২০২৭ পর্যন্ত' },
        })
        check('NL entry returns 201', nl1.status === 201, `got ${nl1.status} ${nl1.body?.message}`)
        check('understood the sentence', nl1.body?.data?.understood === true)
        const action1 = nl1.body?.data?.action
        check('intent is lease', action1?.type === 'lease', action1?.type)
        check('action code generated', action1?.code?.startsWith('AI-'), action1?.code)
        check('status is pending (nothing written yet)', action1?.status === 'pending', action1?.status)
        console.log(`      → payload: ${JSON.stringify(action1?.payload)}`)
        console.log(`      → resolved: ${JSON.stringify(action1?.resolved)}`)
        check('rent extracted as 35000', Number(action1?.payload?.rent) === 35000, `got ${action1?.payload?.rent}`)
        check('advance extracted as 70000', Number(action1?.payload?.advanceAmount) === 70000, `got ${action1?.payload?.advanceAmount}`)
        check('unit 1-B resolved to a real unit', Boolean(action1?.resolved?.unitId), JSON.stringify(action1?.resolved))
        check('tenant resolved to a real party', Boolean(action1?.resolved?.partyId))
        check('Bangla title generated', /[ঀ-৯]/.test(action1?.titleBn || ''), action1?.titleBn)

        console.log('\n--- 2. NOTHING was written to the real tables yet (Decision 4)')
        check('no lease created yet', (await db.collection('leases').countDocuments()) === 0)
        check('unit still vacant', (await db.collection('units').findOne({ _id: units[1]._id }))?.status === 'vacant')
        check('no ledger row yet', (await db.collection('ledgers').countDocuments()) === 0)

        console.log('\n--- 3. Approve → real lease + unit + ledger + journal, all at once')
        const approve1 = await call(s, 'POST', `/api/ai/action/approve/${action1._id}`, {
            headers: { 'x-lang': 'en' }, body: { force: true },
        })
        check('approve returns 200', approve1.status === 200, `got ${approve1.status} ${approve1.body?.message}`)
        check('document type is lease', approve1.body?.data?.document?.type === 'lease')
        check('lease row created', (await db.collection('leases').countDocuments()) === 1)
        const leasedUnit = await db.collection('units').findOne({ _id: oid(action1.resolved.unitId) })
        check('unit became occupied', leasedUnit?.status === 'occupied', leasedUnit?.status)
        check('unit linked to the tenant', String(leasedUnit?.currentPartyId) === String(action1.resolved.partyId))
        const ledgerRows = await db.collection('ledgers').find({}).toArray()
        check('advance posted to the ledger', ledgerRows.length === 1 && ledgerRows[0].credit === 70000,
            `${ledgerRows.length} rows, credit ${ledgerRows[0]?.credit}`)
        const journals = await db.collection('journalentries').find({}).toArray()
        check('double-entry journal posted', journals.length === 1)
        check('journal is balanced', journals[0]?.totalDebit === journals[0]?.totalCredit)
        const party = await db.collection('parties').findOne({ _id: oid(action1.resolved.partyId) })
        check('party advance balance updated', party?.advanceBalance === 70000, `got ${party?.advanceBalance}`)

        console.log('\n--- 4. Action marked executed and linked to the document')
        const done = await call(s, 'GET', `/api/ai/action/${action1._id}`)
        check('status is executed', done.body?.data?.status === 'executed', done.body?.data?.status)
        check('executed doc id stored', Boolean(done.body?.data?.executedDocId))
        check('approver recorded', Boolean(done.body?.data?.approvedBy))
        const reApprove = await call(s, 'POST', `/api/ai/action/approve/${action1._id}`, { headers: { 'x-lang': 'en' } })
        check('cannot approve twice', reApprove.status === 400, `got ${reApprove.status}`)

        console.log('\n--- 5. Audit trail marks it as AI-sourced')
        const audits = await db.collection('auditlogs').find({ source: 'ai' }).toArray()
        check('AI actions audited with source=ai', audits.length > 0, `got ${audits.length}`)

        console.log('\n--- 6. Banglish payment sentence')
        const nl2 = await call(s, 'POST', '/api/ai/entry/text', {
            body: { text: 'rahim uddin ajke 20000 taka bkash e dilo' },
        })
        check('banglish understood', nl2.status === 201 && nl2.body?.data?.understood, `got ${nl2.status}`)
        const action2 = nl2.body?.data?.action
        console.log(`      → payload: ${JSON.stringify(action2?.payload)}`)
        check('intent is payment', action2?.type === 'payment', action2?.type)
        check('amount 20000 extracted', Number(action2?.payload?.amount) === 20000, `got ${action2?.payload?.amount}`)
        check('method bkash extracted', action2?.payload?.method === 'bkash', action2?.payload?.method)
        check('party resolved from banglish name', Boolean(action2?.resolved?.partyId))

        const approve2 = await call(s, 'POST', `/api/ai/action/approve/${action2._id}`, {
            headers: { 'x-lang': 'en' }, body: { force: true },
        })
        check('payment approved', approve2.status === 200, `got ${approve2.status} ${approve2.body?.message}`)
        check('payment row created', (await db.collection('payments').countDocuments()) === 2,
            `got ${await db.collection('payments').countDocuments()}`)

        console.log('\n--- 7. Bangla expense with lakh/hazar words')
        const nl3 = await call(s, 'POST', '/api/ai/entry/text', {
            body: { text: 'দারোয়ানের বেতন বাবদ ১৫ হাজার টাকা নগদে দিলাম' },
        })
        const action3 = nl3.body?.data?.action
        console.log(`      → payload: ${JSON.stringify(action3?.payload)}`)
        check('intent is expense', action3?.type === 'expense', action3?.type)
        check('"১৫ হাজার" expanded to 15000', Number(action3?.payload?.amount) === 15000, `got ${action3?.payload?.amount}`)
        check('expense account auto-resolved', Boolean(action3?.resolved?.accountId), JSON.stringify(action3?.resolved))
        const acc = await db.collection('accounts').findOne({ _id: oid(action3.resolved.accountId) })
        check('resolved to the salary head', acc?.systemKey === 'salaryExpense', acc?.systemKey)

        const approve3 = await call(s, 'POST', `/api/ai/action/approve/${action3._id}`, {
            headers: { 'x-lang': 'en' }, body: { force: true },
        })
        check('expense approved', approve3.status === 200, `got ${approve3.status} ${approve3.body?.message}`)
        const expenses = await db.collection('expenses').find({}).toArray()
        check('expense row created with 15000', expenses.length === 1 && expenses[0].amount === 15000,
            `${expenses.length} rows, ${expenses[0]?.amount}`)

        console.log('\n--- 8. Voice input takes the same path')
        const voice = await call(s, 'POST', '/api/ai/entry/text', {
            body: { text: 'অফিস ভাড়া বাবদ ৫০০০ টাকা খরচ হয়েছে', source: 'voice' },
        })
        check('voice transcript understood', voice.status === 201, `got ${voice.status}`)
        check('source recorded as voice', voice.body?.data?.action?.source === 'voice', voice.body?.data?.action?.source)

        console.log('\n--- 9. Nonsense input is rejected, not guessed')
        const nonsense = await call(s, 'POST', '/api/ai/entry/text', {
            headers: { 'x-lang': 'en' }, body: { text: 'the weather is nice today' },
        })
        check('nonsense returns understood=false', nonsense.body?.data?.understood === false,
            JSON.stringify(nonsense.body?.data))
        check('no draft created for nonsense',
            (await db.collection('aiactions').countDocuments()) === 4,
            `got ${await db.collection('aiactions').countDocuments()}`)
        const empty = await call(s, 'POST', '/api/ai/entry/text', { headers: { 'x-lang': 'en' }, body: {} })
        check('empty text rejected', empty.status === 400, `got ${empty.status}`)

        console.log('\n--- 10. Unresolved reference blocks approval')
        const nl4 = await call(s, 'POST', '/api/ai/entry/text', {
            body: { text: '৯-জেড ফ্ল্যাট অচেনা লোককে ৫০০০০ টাকা ভাড়ায় দিলাম' },
        })
        const action4 = nl4.body?.data?.action
        check('unresolved fields reported', (nl4.body?.data?.unresolved || []).length > 0,
            JSON.stringify(nl4.body?.data?.unresolved))
        check('readyToApprove is false', nl4.body?.data?.readyToApprove === false)
        const blocked = await call(s, 'POST', `/api/ai/action/approve/${action4._id}`, { headers: { 'x-lang': 'en' } })
        check('approve blocked while unresolved', blocked.status === 400, `got ${blocked.status}`)
        check('message names the missing fields', /confirm/i.test(blocked.body?.message || ''), blocked.body?.message)

        console.log('\n--- 11. User can fix the draft, then approve')
        const fixed = await call(s, 'PUT', `/api/ai/action/update/${action4._id}`, {
            headers: { 'x-lang': 'en' },
            body: { resolved: { unitId: String(units[2]._id), partyId: String(karim.body.data._id) } },
        })
        check('draft updated', fixed.status === 200, `got ${fixed.status}`)
        check('resolved ids stored', Boolean(fixed.body?.data?.action?.resolved?.unitId))

        console.log('\n--- 12. Reject path')
        const rejected = await call(s, 'POST', `/api/ai/action/reject/${action4._id}`, {
            headers: { 'x-lang': 'en' }, body: { reason: 'wrong flat' },
        })
        check('reject returns 200', rejected.status === 200, `got ${rejected.status}`)
        check('status is rejected', rejected.body?.data?.status === 'rejected')
        const approveRejected = await call(s, 'POST', `/api/ai/action/approve/${action4._id}`, { headers: { 'x-lang': 'en' } })
        check('rejected action cannot be approved', approveRejected.status === 400, `got ${approveRejected.status}`)

        console.log('\n--- 13. Approval inbox')
        const inbox = await call(s, 'GET', '/api/ai/action/all')
        check('inbox returns 200', inbox.status === 200, `got ${inbox.status}`)
        check('all actions listed', (inbox.body?.data || []).length === 5, `got ${inbox.body?.data?.length}`)
        check('pending count reported', inbox.body?.summary?.pendingCount !== undefined)
        const executed = await call(s, 'GET', '/api/ai/action/all?status=executed')
        check('filter by status works', (executed.body?.data || []).length === 3, `got ${executed.body?.data?.length}`)

        console.log('\n--- 14. Permission gate on approve')
        const adminUser = await db.collection('users').findOne({ email: 'a@a.com' })
        await db.collection('users').insertOne({
            tenantId: adminUser.tenantId, fullName: 'Collector', email: 'c@a.com',
            password: adminUser.password, role: 'collector', language: 'en',
            isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
        })
        const collector = makeSession()
        await call(collector, 'POST', '/api/auth/signin', { body: { email: 'c@a.com', password: 'secret123' } })
        const collectorApprove = await call(collector, 'POST', `/api/ai/action/approve/${action1._id}`)
        check('collector cannot approve AI actions', collectorApprove.status === 403, `got ${collectorApprove.status}`)

        console.log('\n--- 15. Everything still ties out after AI-created documents')
        const integrity = await call(s, 'GET', '/api/ledger/integrity')
        check('party ledgers match', integrity.body?.data?.healthy === true,
            JSON.stringify(integrity.body?.data?.mismatches))
        const tb = await call(s, 'GET', '/api/report/trial-balance')
        check('trial balance balanced', tb.body?.data?.balanced === true, `diff ${tb.body?.data?.difference}`)
        const bs = await call(s, 'GET', '/api/report/balance-sheet')
        check('balance sheet balanced', bs.body?.data?.balanced === true, `diff ${bs.body?.data?.difference}`)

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
