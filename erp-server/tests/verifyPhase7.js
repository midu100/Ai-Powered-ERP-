// ====== Phase 7 verification — fraud detection (#18), expense intelligence (#9), reminders (#16)
// ⚠️ Hardcode kora jabe na — dekho verifyLedgerModel.js er notun (drive letter case = duita mongoose instance)
const ROOT = require('path').join(__dirname, '..')
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient, ObjectId } = require('mongodb')
const oid = (v) => new ObjectId(String(v))
const { spawn } = require('child_process')

const PORT = 8131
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
    const uri = replSet.getUri('erp_p7')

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
        const mongo = await MongoClient.connect(uri)
        const db = mongo.db('erp_p7')

        const s = makeSession()
        await call(s, 'POST', '/api/auth/signup', {
            body: { organizationName: 'রহিম প্রপার্টিজ', fullName: 'Rahim', email: 'a@a.com', password: 'secret123', language: 'bn' },
        })
        const u = await db.collection('users').findOne({ email: 'a@a.com' })
        await call(s, 'POST', '/api/auth/verify-otp', { body: { email: 'a@a.com', otp: u.otp } })

        const tenantParty = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম', type: ['tenant'], phone: '01711111111' },
        })
        const prop = await call(s, 'POST', '/api/pack/property/create', { body: { name: 'Rahim Tower', floors: 2 } })
        await call(s, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: prop.body.data._id, fromFloor: 1, toFloor: 2, unitsPerFloor: 2, rent: 25000 },
        })
        const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()
        await call(s, 'POST', '/api/pack/lease/create', {
            body: { unitId: units[0]._id, partyId: tenantParty.body.data._id, startDate: '2026-05-01', endDate: '2026-09-05', rent: 25000, serviceCharge: 2000 },
        })
        for (const month of ['2026-06', '2026-07', '2026-08']) {
            await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month } })
        }

        const salaryAcc = await db.collection('accounts').findOne({ systemKey: 'salaryExpense' })
        const utilAcc = await db.collection('accounts').findOne({ systemKey: 'utilityExpense' })

        console.log('\n--- 1. Duplicate expense is caught')
        // ====== EK-I bill duibar dhukiye dilam
        await call(s, 'POST', '/api/accounting/expense/create', {
            body: { title: 'Generator servicing', accountId: String(salaryAcc._id), amount: 18000, date: '2026-07-10' },
        })
        await call(s, 'POST', '/api/accounting/expense/create', {
            body: { title: 'Generator servicing', accountId: String(salaryAcc._id), amount: 18000, date: '2026-07-12' },
        })
        // ====== Ei gulo normal — flag howa uchit na
        for (const [date, amount] of [['2026-05-05', 12000], ['2026-06-05', 12500], ['2026-07-05', 11800], ['2026-08-05', 12200]]) {
            await call(s, 'POST', '/api/accounting/expense/create', {
                body: { title: 'Monthly cleaning', accountId: String(utilAcc._id), amount, date },
            })
        }

        const scan1 = await call(s, 'GET', '/api/reminder/anomalies')
        check('anomaly scan returns 200', scan1.status === 200, `got ${scan1.status}`)
        const flags1 = scan1.body?.data?.flags || []
        console.log(`      → ${flags1.map((f) => `${f.type}(${f.severity})`).join('  ')}`)
        const dupExpense = flags1.find((f) => f.type === 'duplicateExpense')
        check('duplicate expense flagged', Boolean(dupExpense), flags1.map((f) => f.type).join(','))
        check('duplicate flagged as high severity', dupExpense?.severity === 'high', dupExpense?.severity)
        check('duplicate names both documents', (dupExpense?.refs || []).length === 2)
        check('duplicate detail explains why', /same amount/i.test(dupExpense?.detail || ''), dupExpense?.detail)
        check('normal recurring expenses not flagged as duplicates',
            flags1.filter((f) => f.type === 'duplicateExpense').length === 1,
            `got ${flags1.filter((f) => f.type === 'duplicateExpense').length}`)

        console.log('\n--- 2. Outlier expense (z-score)')
        // ====== 5-ta sadharon + 1-ta osadharon
        for (const amount of [5000, 5200, 4800, 5100, 5300]) {
            await call(s, 'POST', '/api/accounting/expense/create', {
                body: { title: 'Office supplies', accountId: String(utilAcc._id), amount, date: '2026-08-01' },
            })
        }
        await call(s, 'POST', '/api/accounting/expense/create', {
            body: { title: 'Office supplies', accountId: String(utilAcc._id), amount: 95000, date: '2026-08-15' },
        })

        const scan2 = await call(s, 'GET', '/api/reminder/anomalies')
        const outlier = (scan2.body?.data?.flags || []).find((f) => f.type === 'outlierExpense')
        check('outlier expense flagged', Boolean(outlier),
            (scan2.body?.data?.flags || []).map((f) => f.type).join(','))
        check('outlier is the 95000 one', outlier?.amount === 95000, `got ${outlier?.amount}`)
        check('outlier detail shows what normal looks like', /median|typical/i.test(outlier?.detail || ''), outlier?.detail)
        check('normal office supplies not flagged as outliers',
            (scan2.body?.data?.flags || []).filter((f) => f.type === 'outlierExpense').length === 1,
            `got ${(scan2.body?.data?.flags || []).filter((f) => f.type === 'outlierExpense').length}`)

        console.log('\n--- 3. Duplicate payment via repeated reference')
        await call(s, 'POST', '/api/payment/collect', {
            body: { partyId: tenantParty.body.data._id, amount: 27000, method: 'bkash', reference: 'TRX-DUP-1', date: '2026-08-02', autoAllocate: false },
        })
        await call(s, 'POST', '/api/payment/collect', {
            body: { partyId: tenantParty.body.data._id, amount: 27000, method: 'bkash', reference: 'TRX-DUP-1', date: '2026-08-02', autoAllocate: false },
        })

        const scan3 = await call(s, 'GET', '/api/reminder/anomalies')
        const dupPay = (scan3.body?.data?.flags || []).find((f) => f.type === 'duplicatePayment')
        check('duplicate payment flagged', Boolean(dupPay))
        check('same-reference duplicate is high severity', dupPay?.severity === 'high', dupPay?.severity)
        check('detail names the shared reference', /TRX-DUP-1/.test(dupPay?.detail || ''), dupPay?.detail)

        console.log('\n--- 4. Vendor sharing a staff phone number')
        await call(s, 'POST', '/api/party/create', {
            body: { name: 'Quick Fix Services', type: ['vendor'], phone: '01799999999' },
        })
        await db.collection('users').updateOne({ email: 'a@a.com' }, { $set: { phone: '01799999999' } })

        const scan4 = await call(s, 'GET', '/api/reminder/anomalies')
        const overlap = (scan4.body?.data?.flags || []).find((f) => f.type === 'vendorEmployeeOverlap')
        check('vendor/staff phone overlap flagged', Boolean(overlap))
        check('overlap is high severity', overlap?.severity === 'high')
        check('overlap names both sides', /Quick Fix/.test(overlap?.detail || '') && /Rahim/.test(overlap?.detail || ''),
            overlap?.detail)

        console.log('\n--- 5. Benford check reports honestly on a small sample')
        const benford = scan4.body?.data?.benford
        check('benford reports not applicable on a small sample', benford?.applicable === false,
            JSON.stringify(benford))
        check('benford says how many entries it needs', /at least/i.test(benford?.note || ''), benford?.note)

        console.log('\n--- 6. Scan summary')
        check('flag count reported', scan4.body?.data?.flagCount > 0)
        check('high severity counted', scan4.body?.data?.highSeverity > 0)
        check('high severity flags sort first',
            (scan4.body?.data?.flags || [])[0]?.severity === 'high',
            (scan4.body?.data?.flags || [])[0]?.severity)

        console.log('\n--- 7. Reminder scanner')
        const refresh = await call(s, 'POST', '/api/reminder/refresh', { headers: { 'x-lang': 'en' } })
        check('refresh returns 200', refresh.status === 200, `got ${refresh.status}`)
        check('reminders generated', refresh.body?.data?.count > 0, `got ${refresh.body?.data?.count}`)

        const reminders = await call(s, 'GET', '/api/reminder/all')
        check('reminder list returns 200', reminders.status === 200, `got ${reminders.status}`)
        const rows = reminders.body?.data || []
        console.log(`      → ${rows.map((r) => r.type).join('  ')}`)
        check('rent reminders created', rows.some((r) => r.type === 'rentDue'))
        check('lease expiry reminder created', rows.some((r) => r.type === 'leaseExpiring'))
        check('VAT deadline reminder created', rows.some((r) => r.type === 'vatDeadline'))
        check('overdue count reported', reminders.body?.summary?.overdue !== undefined)
        check('reminders carry an amount', rows.filter((r) => r.type === 'rentDue').every((r) => r.amount > 0))
        check('high severity sorts first', rows[0]?.severity === 'high', rows[0]?.severity)

        console.log('\n--- 8. Reminder scan is idempotent')
        const before = await db.collection('reminders').countDocuments()
        await call(s, 'POST', '/api/reminder/refresh')
        const after = await db.collection('reminders').countDocuments()
        check('re-running does not duplicate reminders', before === after, `${before} → ${after}`)

        console.log('\n--- 9. Paying the bill closes its reminder')
        const rentReminder = rows.find((r) => r.type === 'rentDue')
        const invoiceId = rentReminder?.refId
        const invoice = await db.collection('rentinvoices').findOne({ _id: oid(invoiceId) })
        await call(s, 'POST', '/api/payment/collect', {
            body: {
                partyId: tenantParty.body.data._id,
                amount: invoice.dueAmount,
                method: 'cash',
                allocations: [{ refType: 'rentInvoice', refId: String(invoiceId), amount: invoice.dueAmount }],
            },
        })
        await call(s, 'POST', '/api/reminder/refresh')
        const closed = await db.collection('reminders').findOne({ _id: oid(rentReminder._id) })
        check('settled invoice closes its reminder', closed?.status === 'done', closed?.status)

        console.log('\n--- 10. Snooze and dismiss')
        const stillPending = await call(s, 'GET', '/api/reminder/all')
        const target = stillPending.body?.data?.[0]
        const snoozed = await call(s, 'PUT', `/api/reminder/update/${target._id}`, {
            headers: { 'x-lang': 'en' }, body: { status: 'snoozed', snoozeDays: 5 },
        })
        check('snooze works', snoozed.status === 200 && snoozed.body?.data?.status === 'snoozed')
        check('snoozedUntil set 5 days out', Boolean(snoozed.body?.data?.snoozedUntil))
        const afterSnooze = await call(s, 'GET', '/api/reminder/all')
        check('snoozed reminder leaves the pending list',
            !(afterSnooze.body?.data || []).some((r) => String(r._id) === String(target._id)))
        const badStatus = await call(s, 'PUT', `/api/reminder/update/${target._id}`, {
            headers: { 'x-lang': 'en' }, body: { status: 'nonsense' },
        })
        check('invalid status rejected', badStatus.status === 400, `got ${badStatus.status}`)

        console.log('\n--- 11. Permission gate on the fraud scan')
        const adminUser = await db.collection('users').findOne({ email: 'a@a.com' })
        await db.collection('users').insertOne({
            tenantId: adminUser.tenantId, fullName: 'Collector', email: 'c@a.com',
            password: adminUser.password, role: 'collector', language: 'en',
            isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
        })
        const collector = makeSession()
        await call(collector, 'POST', '/api/auth/signin', { body: { email: 'c@a.com', password: 'secret123' } })
        const noAccess = await call(collector, 'GET', '/api/reminder/anomalies')
        check('collector cannot run the fraud scan', noAccess.status === 403, `got ${noAccess.status}`)
        const canSeeReminders = await call(collector, 'GET', '/api/reminder/all')
        check('collector can still see reminders', canSeeReminders.status === 200, `got ${canSeeReminders.status}`)

        console.log('\n--- 12. All of this runs without AI')
        await db.collection('tenants').updateOne({}, { $set: { aiEnabled: false } })
        const noAiScan = await call(s, 'GET', '/api/reminder/anomalies')
        check('fraud scan works with AI off', noAiScan.status === 200, `got ${noAiScan.status}`)
        const noAiReminders = await call(s, 'POST', '/api/reminder/refresh')
        check('reminder scan works with AI off', noAiReminders.status === 200, `got ${noAiReminders.status}`)

        console.log('\n--- 13. Books still tie out')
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
        console.log('\n--- server logs (tail) ---'); console.log(logs.join('').slice(-3000))
    }
    console.log('================================')
    await cleanup()
    process.exit(fail === 0 ? 0 : 1)
}

run()


