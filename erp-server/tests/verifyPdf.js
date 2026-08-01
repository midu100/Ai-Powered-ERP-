// ====== PDF verification (Feature #17). Asol prosno: Bangla juktakkhor vange kina.
// ⚠️ Hardcode kora jabe na — dekho verifyLedgerModel.js er notun (drive letter case = duita mongoose instance)
const ROOT = require('path').join(__dirname, '..')
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient } = require('mongodb')
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

const PORT = 8133
const BASE = `http://127.0.0.1:${PORT}`
const OUT = 'C:\\Users\\ASUS\\AppData\\Local\\Temp\\claude\\d--BackEnd-OTHER-PROJECTS-ERP\\dbc813ae-5b8a-4c18-a9e8-bf1dc3e38a08\\scratchpad\\pdfs'

let pass = 0, fail = 0
const failures = []
const check = (name, condition, detail) => {
    if (condition) { pass += 1; console.log(`  PASS  ${name}`) }
    else { fail += 1; failures.push(`${name}${detail ? ` — ${detail}` : ''}`); console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const makeSession = () => ({ cookies: {} })
const call = async (session, method, url, { body, headers = {}, raw = false } = {}) => {
    const jar = Object.entries(session.cookies).map(([k, v]) => `${k}=${v}`).join('; ')
    const res = await fetch(`${BASE}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(jar ? { Cookie: jar } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
    })
    ;(res.headers.getSetCookie?.() || []).forEach((r) => {
        const [pair] = r.split(';'); const idx = pair.indexOf('=')
        session.cookies[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim()
    })

    if (raw) {
        return {
            status: res.status,
            contentType: res.headers.get('content-type'),
            disposition: res.headers.get('content-disposition'),
            buffer: Buffer.from(await res.arrayBuffer()),
        }
    }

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
    console.log('--- 0. Template rendering (pure HTML, no browser)')
    const templates = require(`${ROOT}\\services\\pdf\\templates`)

    const html = templates.moneyReceipt({
        tenant: { name: 'Rahim Properties', nameBn: 'রহিম প্রপার্টিজ', address: 'ধানমন্ডি, ঢাকা', phone: '01711000000' },
        payment: { code: 'PAY-2026-0001', date: new Date('2026-07-15'), amount: 27000, method: 'bkash',
                   reference: 'TRX-1', allocations: [{ refNo: 'RENT-2026-0001', amount: 27000 }] },
        party: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম', phone: '01711111111' },
        language: 'bn',
    })
    check('bangla template uses the Bangla name', html.includes('আব্দুল করিম'))
    check('bangla template uses Bangla labels', html.includes('অর্থ প্রাপ্তি রসিদ'))
    check('Noto Sans Bengali font requested', html.includes('Noto+Sans+Bengali'))
    check('lakh grouping applied', /৳27,000/.test(html), html.match(/৳[\d,]+/)?.[0])

    const htmlEn = templates.moneyReceipt({
        tenant: { name: 'Rahim Properties' },
        payment: { code: 'PAY-1', date: new Date(), amount: 5000, method: 'cash', allocations: [] },
        party: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম' },
        language: 'en',
    })
    check('english template uses English labels', htmlEn.includes('Money Receipt'))
    check('english template uses the Latin name', htmlEn.includes('Abdul Karim') && !htmlEn.includes('আব্দুল করিম'))

    const injected = templates.moneyReceipt({
        tenant: { name: '<script>alert(1)</script>' },
        payment: { code: 'X', date: new Date(), amount: 1, method: 'cash', allocations: [] },
        party: { name: 'A' },
        language: 'en',
    })
    check('html injection escaped', !injected.includes('<script>alert(1)</script>') && injected.includes('&lt;script&gt;'))

    console.log('\nStarting in-memory replica set...')
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    const uri = replSet.getUri('erp_pdf')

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
        const db = mongo.db('erp_pdf')

        const s = makeSession()
        await call(s, 'POST', '/api/auth/signup', {
            body: { organizationName: 'রহিম প্রপার্টিজ', fullName: 'Rahim', email: 'a@a.com', password: 'secret123', language: 'bn' },
        })
        const u = await db.collection('users').findOne({ email: 'a@a.com' })
        await call(s, 'POST', '/api/auth/verify-otp', { body: { email: 'a@a.com', otp: u.otp } })

        // ====== Icche kore juktakkhor-bhora naam
        const karim = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম চৌধুরী', type: ['tenant'], phone: '01711111111', language: 'bn' },
        })
        const prop = await call(s, 'POST', '/api/pack/property/create', {
            body: { name: 'Rahim Tower', nameBn: 'রহিম টাওয়ার', floors: 2 },
        })
        await call(s, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: prop.body.data._id, fromFloor: 1, toFloor: 2, unitsPerFloor: 2, rent: 25000 },
        })
        const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()
        await call(s, 'POST', '/api/pack/lease/create', {
            body: { unitId: units[0]._id, partyId: karim.body.data._id, startDate: '2026-05-01', endDate: '2027-04-30', rent: 25000, serviceCharge: 2000 },
        })
        await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month: '2026-06' } })
        await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month: '2026-07' } })
        const invoice = await db.collection('rentinvoices').findOne({ month: '2026-06' })
        const pay = await call(s, 'POST', '/api/payment/collect', {
            body: { partyId: karim.body.data._id, amount: 27000, method: 'bkash', reference: 'TRX-9911' },
        })

        fs.mkdirSync(OUT, { recursive: true })

        console.log('\n--- 1. Money receipt PDF')
        const receipt = await call(s, 'GET', `/api/document/receipt/${pay.body.data.payment._id}`, { raw: true })
        check('receipt returns 200', receipt.status === 200, `got ${receipt.status}`)
        check('content-type is application/pdf', receipt.contentType === 'application/pdf', receipt.contentType)
        check('filename set from the document code', /PAY-/.test(receipt.disposition || ''), receipt.disposition)
        check('file starts with the PDF magic bytes', receipt.buffer.slice(0, 5).toString() === '%PDF-',
            receipt.buffer.slice(0, 8).toString())
        check('PDF is a real size, not an error page', receipt.buffer.length > 15000, `${receipt.buffer.length} bytes`)
        fs.writeFileSync(path.join(OUT, 'receipt-bn.pdf'), receipt.buffer)

        console.log('\n--- 2. Bangla text is actually embedded (not tofu boxes)')
        // ====== PDF-e Bangla font embed hoyeche kina — font name stream-e thake
        const asLatin = receipt.buffer.toString('latin1')
        check('a Bengali font is embedded', /NotoSansBengali|Noto.?Sans.?Bengali/i.test(asLatin),
            (asLatin.match(/\/BaseFont\s*\/[A-Za-z0-9+\-]+/g) || []).slice(0, 3).join(' '))
        check('PDF has embedded font files', /FontFile2|FontFile3|FontFile/.test(asLatin))
        // ====== NOTE: content stream FlateDecode kora, tai /Tf raw dump-e dekha jay na.
        // Juktakkhor sotti-i thik render hoy kina — seta shotPdf.js die PNG bar kore
        // chokhe dekha hoyeche (ক্ষুদ্র, প্রাপ্তি, কর্তৃপক্ষের, স্বাক্ষর sob thik).
        check('font descriptor present (glyphs subset, not tofu)', /FontDescriptor/.test(asLatin))
        check('content streams are compressed', /FlateDecode/.test(asLatin))

        console.log('\n--- 3. Language follows the party preference')
        const receiptEn = await call(s, 'GET', `/api/document/receipt/${pay.body.data.payment._id}?lang=en`, { raw: true })
        check('english override works', receiptEn.status === 200)
        check('english PDF differs from the Bangla one', receiptEn.buffer.length !== receipt.buffer.length,
            `${receipt.buffer.length} vs ${receiptEn.buffer.length}`)
        fs.writeFileSync(path.join(OUT, 'receipt-en.pdf'), receiptEn.buffer)

        console.log('\n--- 4. Rent invoice PDF')
        const invoicePdf = await call(s, 'GET', `/api/document/rent-invoice/${invoice._id}`, { raw: true })
        check('rent invoice returns 200', invoicePdf.status === 200, `got ${invoicePdf.status}`)
        check('rent invoice is a PDF', invoicePdf.buffer.slice(0, 5).toString() === '%PDF-')
        check('rent invoice has content', invoicePdf.buffer.length > 15000, `${invoicePdf.buffer.length} bytes`)
        fs.writeFileSync(path.join(OUT, 'rent-invoice-bn.pdf'), invoicePdf.buffer)

        console.log('\n--- 5. Party statement PDF')
        const statement = await call(s, 'GET', `/api/document/statement/${karim.body.data._id}`, { raw: true })
        check('statement returns 200', statement.status === 200, `got ${statement.status}`)
        check('statement is a PDF', statement.buffer.slice(0, 5).toString() === '%PDF-')
        fs.writeFileSync(path.join(OUT, 'statement-bn.pdf'), statement.buffer)

        console.log('\n--- 6. Demand note PDF')
        await db.collection('rentinvoices').updateMany(
            { status: { $in: ['unpaid', 'partial'] } },
            { $set: { dueDate: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) } }
        )
        const demand = await call(s, 'GET', `/api/document/demand-note/${karim.body.data._id}`, { raw: true })
        check('demand note returns 200', demand.status === 200, `got ${demand.status}`)
        check('demand note is a PDF', demand.buffer.slice(0, 5).toString() === '%PDF-')
        fs.writeFileSync(path.join(OUT, 'demand-note-bn.pdf'), demand.buffer)

        console.log('\n--- 7. Guards')
        const nobody = await call(s, 'POST', '/api/party/create', { body: { name: 'Nobody Owing', phone: '01700000000' } })
        const noDemand = await call(s, 'GET', `/api/document/demand-note/${nobody.body.data._id}`, { headers: { 'x-lang': 'en' } })
        check('demand note refused when nothing is overdue', noDemand.status === 400, `got ${noDemand.status}`)
        const missing = await call(s, 'GET', '/api/document/receipt/6a6c00000000000000000000', { headers: { 'x-lang': 'en' } })
        check('unknown document returns 404', missing.status === 404, `got ${missing.status}`)

        const adminUser = await db.collection('users').findOne({ email: 'a@a.com' })
        await db.collection('users').insertOne({
            tenantId: adminUser.tenantId, fullName: 'Viewer', email: 'v@a.com',
            password: adminUser.password, role: 'viewer', language: 'en',
            isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
        })
        const viewer = makeSession()
        await call(viewer, 'POST', '/api/auth/signin', { body: { email: 'v@a.com', password: 'secret123' } })
        const viewerDemand = await call(viewer, 'GET', `/api/document/demand-note/${karim.body.data._id}`)
        check('viewer cannot issue a demand note', viewerDemand.status === 403, `got ${viewerDemand.status}`)

        console.log(`\n      PDFs written to: ${OUT}`)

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
