// ====== Phase 1 verification — party + property + unit master data
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient } = require('mongodb')
const { spawn } = require('child_process')

const SERVER_DIR = require('path').join(__dirname, '..')
const PORT = 8124
const BASE = `http://127.0.0.1:${PORT}`

let pass = 0
let fail = 0
const failures = []

const check = (name, condition, detail) => {
    if (condition) {
        pass += 1
        console.log(`  PASS  ${name}`)
    } else {
        fail += 1
        failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
        console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
    }
}

// ====== Multiple session rakhte hobe (admin, viewer, onno tenant) — tai jar alada
const makeSession = () => ({ cookies: {} })

const call = async (session, method, url, { body, headers = {} } = {}) => {
    const jar = Object.entries(session.cookies).map(([k, v]) => `${k}=${v}`).join('; ')
    const res = await fetch(`${BASE}${url}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(jar ? { Cookie: jar } : {}),
            ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
    })

    ;(res.headers.getSetCookie?.() || []).forEach((raw) => {
        const [pair] = raw.split(';')
        const idx = pair.indexOf('=')
        session.cookies[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim()
    })

    let json = null
    try { json = await res.json() } catch { json = null }
    return { status: res.status, body: json }
}

const waitForServer = async (attempts = 60) => {
    for (let i = 0; i < attempts; i += 1) {
        try { if ((await fetch(`${BASE}/`)).ok) return true } catch {}
        await new Promise((r) => setTimeout(r, 500))
    }
    return false
}

// ====== signup + otp verify → logged-in session
const onboard = async (db, { org, email, name }) => {
    const session = makeSession()
    await call(session, 'POST', '/api/auth/signup', {
        body: { organizationName: org, fullName: name, email, password: 'secret123', language: 'bn' },
    })
    const user = await db.collection('users').findOne({ email })
    await call(session, 'POST', '/api/auth/verify-otp', { body: { email, otp: user.otp } })
    return session
}

const run = async () => {
    console.log('Starting in-memory replica set...')
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    const uri = replSet.getUri('erp_p1')

    const server = spawn('node', ['index.js'], {
        cwd: SERVER_DIR,
        env: { ...process.env, DB_STRING: uri, PORT: String(PORT), NODE_ENV: 'development',
               DEFAULT_LANGUAGE: 'bn', ACTIVE_PACK: 'realEstate', JWT_SECRET: 'verify_secret',
               SMTP_USER: '', SMTP_PASS: '' },
    })
    const logs = []
    server.stdout.on('data', (d) => logs.push(d.toString()))
    server.stderr.on('data', (d) => logs.push(d.toString()))

    const cleanup = async () => { server.kill(); await replSet.stop() }

    try {
        if (!await waitForServer()) {
            console.log('Server did not start:\n', logs.join(''))
            await cleanup(); process.exit(1)
        }

        const mongo = await MongoClient.connect(uri)
        const db = mongo.db('erp_p1')

        const admin = await onboard(db, { org: 'রহিম প্রপার্টিজ', email: 'admin@a.com', name: 'Rahim' })
        const other = await onboard(db, { org: 'Karim Estates', email: 'admin@b.com', name: 'Karim' })

        console.log('\n--- 1. Navigation (core + pack, permission-filtered)')
        const profile = await call(admin, 'GET', '/api/auth/profile')
        const nav = profile.body?.data?.navigation || []
        const navKeys = nav.map((n) => n.key)
        check('nav has dashboard first', navKeys[0] === 'dashboard', navKeys[0])
        check('nav has pack items (properties/units)', navKeys.includes('properties') && navKeys.includes('units'))
        check('nav has core items (parties/accounting)', navKeys.includes('parties') && navKeys.includes('accounting'))
        check('every nav item carries a module', nav.every((n) => Boolean(n.module)))

        console.log('\n--- 2. Party create + validation')
        const p1 = await call(admin, 'POST', '/api/party/create', {
            body: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম', type: ['tenant'], phone: '01711111111', language: 'bn' },
        })
        check('party create returns 201', p1.status === 201, `got ${p1.status}`)
        check('party code is PTY-0001', p1.body?.data?.code === 'PTY-0001', p1.body?.data?.code)
        check('party message is Bangla', /[\u0980-\u09FF]/.test(p1.body?.message || ''), p1.body?.message)

        const noName = await call(admin, 'POST', '/api/party/create', { headers: { 'x-lang': 'en' }, body: { phone: '019' } })
        check('party without name returns 400', noName.status === 400, `got ${noName.status}`)

        const badType = await call(admin, 'POST', '/api/party/create', {
            headers: { 'x-lang': 'en' }, body: { name: 'X', type: ['landlord'] },
        })
        check('invalid party type returns 400', badType.status === 400, `got ${badType.status}`)
        check('invalid type message names the bad value', (badType.body?.message || '').includes('landlord'), badType.body?.message)

        const dupPhone = await call(admin, 'POST', '/api/party/create', {
            headers: { 'x-lang': 'en' }, body: { name: 'Someone Else', phone: '01711111111' },
        })
        check('duplicate phone returns 400', dupPhone.status === 400, `got ${dupPhone.status}`)
        check('duplicate phone message names existing party', (dupPhone.body?.message || '').includes('Abdul Karim'), dupPhone.body?.message)

        const owner = await call(admin, 'POST', '/api/party/create', {
            body: { name: 'Jamal Uddin', nameBn: 'জামাল উদ্দিন', type: ['owner'], phone: '01722222222' },
        })
        check('owner party created with PTY-0002', owner.body?.data?.code === 'PTY-0002', owner.body?.data?.code)

        console.log('\n--- 3. Party search (Bangla + English + phone)')
        const searchBn = await call(admin, 'GET', '/api/party/all?search=' + encodeURIComponent('করিম'))
        check('Bangla search finds the party', (searchBn.body?.data || []).length === 1, `got ${searchBn.body?.data?.length}`)
        const searchEn = await call(admin, 'GET', '/api/party/all?search=Abdul')
        check('English search finds the same party', (searchEn.body?.data || []).length === 1, `got ${searchEn.body?.data?.length}`)
        const searchPhone = await call(admin, 'GET', '/api/party/all?search=017222')
        check('phone search works', (searchPhone.body?.data || []).length === 1, `got ${searchPhone.body?.data?.length}`)
        const filterOwner = await call(admin, 'GET', '/api/party/all?type=owner')
        check('filter by type=owner returns 1', (filterOwner.body?.data || []).length === 1, `got ${filterOwner.body?.data?.length}`)
        check('list has pagination meta', Boolean(searchBn.body?.pagination?.totalPages !== undefined))

        console.log('\n--- 4. Property create + owner validation')
        const notOwner = await call(admin, 'POST', '/api/pack/property/create', {
            headers: { 'x-lang': 'en' },
            body: { name: 'Test Tower', ownerId: p1.body.data._id },
        })
        check('non-owner party rejected as owner', notOwner.status === 400, `got ${notOwner.status}`)

        const prop = await call(admin, 'POST', '/api/pack/property/create', {
            body: {
                name: 'Rahim Tower', nameBn: 'রহিম টাওয়ার', type: 'apartment',
                ownerId: owner.body.data._id, floors: 5,
                address: { area: 'ধানমন্ডি', city: 'ঢাকা' },
                facilities: ['lift', 'generator', 'parking'],
                defaultServiceCharge: 2000,
            },
        })
        check('property create returns 201', prop.status === 201, `got ${prop.status}`)
        check('property code is PROP-0001', prop.body?.data?.code === 'PROP-0001', prop.body?.data?.code)
        const propId = prop.body?.data?._id

        console.log('\n--- 5. Unit bulk create (5 floors x 4 units)')
        const bulk = await call(admin, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: propId, fromFloor: 1, toFloor: 5, unitsPerFloor: 4, naming: 'letter',
                    type: 'flat', sizeSqft: 1200, rent: 25000, bedrooms: 3, bathrooms: 2 },
        })
        check('bulk create returns 201', bulk.status === 201, `got ${bulk.status}`)
        check('20 units created', bulk.body?.data?.created === 20, `got ${bulk.body?.data?.created}`)
        check('bulk message is Bangla with count', /২০|20/.test(bulk.body?.message || ''), bulk.body?.message)

        const unitDocs = await db.collection('units').find({}).sort({ code: 1 }).toArray()
        check('unit codes sequential from UNIT-0001', unitDocs[0]?.code === 'UNIT-0001' && unitDocs[19]?.code === 'UNIT-0020',
            `${unitDocs[0]?.code}..${unitDocs[19]?.code}`)
        check('unit numbers follow floor-letter pattern', unitDocs.some((u) => u.unitNo === '1-A') && unitDocs.some((u) => u.unitNo === '5-D'))
        check('units inherit property default service charge', unitDocs.every((u) => u.serviceCharge === 2000))
        check('all units start vacant with vacantSince set', unitDocs.every((u) => u.status === 'vacant' && u.vacantSince))

        console.log('\n--- 6. Bulk create is idempotent (skips existing)')
        const bulkAgain = await call(admin, 'POST', '/api/pack/unit/bulk-create', {
            headers: { 'x-lang': 'en' },
            body: { propertyId: propId, fromFloor: 1, toFloor: 6, unitsPerFloor: 4, naming: 'letter', rent: 25000 },
        })
        check('second bulk creates only the new floor', bulkAgain.body?.data?.created === 4, `got ${bulkAgain.body?.data?.created}`)
        check('second bulk reports 20 skipped', (bulkAgain.body?.data?.skipped || []).length === 20, `got ${bulkAgain.body?.data?.skipped?.length}`)

        const allExist = await call(admin, 'POST', '/api/pack/unit/bulk-create', {
            headers: { 'x-lang': 'en' },
            body: { propertyId: propId, fromFloor: 1, toFloor: 2, unitsPerFloor: 4 },
        })
        check('bulk with nothing new returns 400', allExist.status === 400, `got ${allExist.status}`)

        const tooMany = await call(admin, 'POST', '/api/pack/unit/bulk-create', {
            headers: { 'x-lang': 'en' },
            body: { propertyId: propId, fromFloor: 1, toFloor: 200, unitsPerFloor: 10 },
        })
        check('bulk over 500 units returns 400', tooMany.status === 400, `got ${tooMany.status}`)

        console.log('\n--- 7. Duplicate unitNo rejected')
        const dupUnit = await call(admin, 'POST', '/api/pack/unit/create', {
            headers: { 'x-lang': 'en' }, body: { propertyId: propId, unitNo: '1-A' },
        })
        check('duplicate unitNo returns 400', dupUnit.status === 400, `got ${dupUnit.status}`)
        check('duplicate message names the unit', (dupUnit.body?.message || '').includes('1-A'), dupUnit.body?.message)

        console.log('\n--- 8. Property list carries unit stats (no N+1)')
        const propList = await call(admin, 'GET', '/api/pack/property/all')
        const stats = propList.body?.data?.[0]?.units
        check('property list includes unit stats', Boolean(stats), JSON.stringify(stats))
        check('total units = 24', stats?.total === 24, `got ${stats?.total}`)
        check('vacant = 24', stats?.vacant === 24, `got ${stats?.vacant}`)
        check('occupancyRate = 0', stats?.occupancyRate === 0, `got ${stats?.occupancyRate}`)
        check('owner populated on property', Boolean(propList.body?.data?.[0]?.ownerId?.name))

        console.log('\n--- 9. Unit filters and sorting')
        const byRent = await call(admin, 'GET', '/api/pack/unit/all?minRent=20000&maxRent=30000&limit=100')
        check('rent range filter returns 24', (byRent.body?.data || []).length === 24, `got ${byRent.body?.data?.length}`)
        const byStatus = await call(admin, 'GET', '/api/pack/unit/all?status=occupied')
        check('status=occupied returns 0', (byStatus.body?.data || []).length === 0, `got ${byStatus.body?.data?.length}`)
        const byProperty = await call(admin, 'GET', `/api/pack/unit/all?propertyId=${propId}&limit=100`)
        check('filter by propertyId returns 24', (byProperty.body?.data || []).length === 24, `got ${byProperty.body?.data?.length}`)
        const vacantOld = await call(admin, 'GET', '/api/pack/unit/all?vacantDays=90')
        check('vacantDays=90 returns 0 (all just created)', (vacantOld.body?.data || []).length === 0, `got ${vacantOld.body?.data?.length}`)
        check('unit list populates property', Boolean(byProperty.body?.data?.[0]?.propertyId?.name))

        console.log('\n--- 10. vacantSince maintained on status change')
        const oneUnit = unitDocs[0]
        await db.collection('units').updateOne({ _id: oneUnit._id }, { $set: { status: 'occupied', vacantSince: null } })
        const vacantAfter = await call(admin, 'GET', '/api/pack/unit/all?status=vacant&limit=100')
        check('occupied unit drops out of vacant list', (vacantAfter.body?.data || []).length === 23, `got ${vacantAfter.body?.data?.length}`)
        const propStats2 = await call(admin, 'GET', `/api/pack/property/${propId}`)
        check('occupancy rate recomputed', propStats2.body?.data?.units?.occupancyRate > 0, `got ${propStats2.body?.data?.units?.occupancyRate}`)

        console.log('\n--- 11. Delete guards')
        const delOccupied = await call(admin, 'DELETE', `/api/pack/unit/delete/${oneUnit._id}`, { headers: { 'x-lang': 'en' } })
        check('cannot delete occupied unit', delOccupied.status === 400, `got ${delOccupied.status}`)
        const delProp = await call(admin, 'DELETE', `/api/pack/property/delete/${propId}`, { headers: { 'x-lang': 'en' } })
        check('cannot delete property with occupied units', delProp.status === 400, `got ${delProp.status}`)
        check('message includes occupied count', (delProp.body?.message || '').includes('1'), delProp.body?.message)

        await db.collection('parties').updateOne({ code: 'PTY-0001' }, { $set: { dueBalance: 5000 } })
        const delParty = await call(admin, 'DELETE', `/api/party/delete/${p1.body.data._id}`, { headers: { 'x-lang': 'en' } })
        check('cannot delete party with due', delParty.status === 400, `got ${delParty.status}`)

        console.log('\n--- 12. Protected fields cannot be set from the client')
        const tamper = await call(admin, 'PUT', `/api/party/update/${owner.body.data._id}`, {
            body: { name: 'Jamal Uddin', dueBalance: 999999, code: 'HACKED' },
        })
        check('update returns 200', tamper.status === 200, `got ${tamper.status}`)
        check('dueBalance ignored on update', tamper.body?.data?.dueBalance === 0, `got ${tamper.body?.data?.dueBalance}`)
        check('code ignored on update', tamper.body?.data?.code === 'PTY-0002', `got ${tamper.body?.data?.code}`)

        const tamperUnit = await call(admin, 'PUT', `/api/pack/unit/update/${unitDocs[1]._id}`, {
            body: { rent: 30000, status: 'occupied', currentPartyId: p1.body.data._id },
        })
        check('unit rent updated', tamperUnit.body?.data?.rent === 30000, `got ${tamperUnit.body?.data?.rent}`)
        check('unit status cannot be set directly (lease-only)', tamperUnit.body?.data?.status === 'vacant', `got ${tamperUnit.body?.data?.status}`)
        check('currentPartyId cannot be set directly', !tamperUnit.body?.data?.currentPartyId, `got ${tamperUnit.body?.data?.currentPartyId}`)

        console.log('\n--- 13. Cross-tenant isolation')
        const otherSeesProps = await call(other, 'GET', '/api/pack/property/all')
        check('other tenant sees 0 properties', (otherSeesProps.body?.data || []).length === 0, `got ${otherSeesProps.body?.data?.length}`)
        const otherSeesParties = await call(other, 'GET', '/api/party/all')
        check('other tenant sees 0 parties', (otherSeesParties.body?.data || []).length === 0, `got ${otherSeesParties.body?.data?.length}`)
        const otherReadsProp = await call(other, 'GET', `/api/pack/property/${propId}`)
        check('other tenant cannot read property by id', otherReadsProp.status === 404, `got ${otherReadsProp.status}`)
        const otherUpdates = await call(other, 'PUT', `/api/pack/unit/update/${unitDocs[2]._id}`, { body: { rent: 1 } })
        check('other tenant cannot update unit by id', otherUpdates.status === 404, `got ${otherUpdates.status}`)

        console.log('\n--- 14. Per-tenant counters restart')
        const otherParty = await call(other, 'POST', '/api/party/create', { body: { name: 'Other Tenant Party' } })
        check('second tenant party code restarts at PTY-0001', otherParty.body?.data?.code === 'PTY-0001', otherParty.body?.data?.code)

        console.log('\n--- 15. Permission gate (viewer cannot write)')
        const adminUser = await db.collection('users').findOne({ email: 'admin@a.com' })
        await db.collection('users').insertOne({
            tenantId: adminUser.tenantId, fullName: 'View Only', email: 'viewer@a.com',
            // bcrypt hash of 'secret123'
            password: adminUser.password, role: 'viewer', language: 'en',
            isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
        })
        const viewer = makeSession()
        const viewerLogin = await call(viewer, 'POST', '/api/auth/signin', {
            body: { email: 'viewer@a.com', password: 'secret123' },
        })
        check('viewer can log in', viewerLogin.status === 200, `got ${viewerLogin.status}`)
        const viewerRead = await call(viewer, 'GET', '/api/pack/property/all')
        check('viewer can read properties', viewerRead.status === 200, `got ${viewerRead.status}`)
        const viewerWrite = await call(viewer, 'POST', '/api/party/create', { body: { name: 'Nope' } })
        check('viewer cannot create party (403)', viewerWrite.status === 403, `got ${viewerWrite.status}`)
        const viewerDelete = await call(viewer, 'DELETE', `/api/pack/unit/delete/${unitDocs[3]._id}`)
        check('viewer cannot delete unit (403)', viewerDelete.status === 403, `got ${viewerDelete.status}`)
        const viewerProfile = await call(viewer, 'GET', '/api/auth/profile')
        const viewerNav = (viewerProfile.body?.data?.navigation || []).map((n) => n.key)
        check('viewer nav hides modules without view permission', !viewerNav.includes('expense') && !viewerNav.includes('settings'), viewerNav.join(','))
        check('viewer nav still shows dashboard + properties', viewerNav.includes('dashboard') && viewerNav.includes('properties'), viewerNav.join(','))

        console.log('\n--- 16. Audit trail on Phase 1 writes')
        const audits = await db.collection('auditlogs').find({ module: { $in: ['party', 'pack'] } }).toArray()
        check('party/pack writes audited', audits.length > 0, `got ${audits.length}`)
        const bulkAudit = audits.find((a) => a.changes?.created === 20)
        check('bulk create audit records created + skipped', Boolean(bulkAudit))
        check('no failed request audited', audits.every((a) => a.statusCode < 400))

        await mongo.close()
    } catch (error) {
        console.log('\nUnexpected error:', error)
        fail += 1
        failures.push(`unexpected error: ${error.message}`)
    }

    console.log('\n================================')
    console.log(`PASS: ${pass}   FAIL: ${fail}`)
    if (failures.length) {
        console.log('\nFailures:')
        failures.forEach((f) => console.log(`  - ${f}`))
        console.log('\n--- server logs (tail) ---')
        console.log(logs.join('').slice(-4000))
    }
    console.log('================================')

    await cleanup()
    process.exit(fail === 0 ? 0 : 1)
}

run()
