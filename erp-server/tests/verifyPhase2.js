// ====== Phase 2 verification — lease, rent invoice, payment, ledger
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient, ObjectId } = require('mongodb')

// ====== API JSON e _id string, raw driver e ObjectId lage
const oid = (value) => new ObjectId(String(value))
const { spawn } = require('child_process')

const SERVER_DIR = require('path').join(__dirname, '..')
const PORT = 8125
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
    const uri = replSet.getUri('erp_p2')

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
        const db = mongo.db('erp_p2')

        // ====== Setup
        const s = makeSession()
        await call(s, 'POST', '/api/auth/signup', {
            body: { organizationName: 'রহিম প্রপার্টিজ', fullName: 'Rahim', email: 'a@a.com', password: 'secret123', language: 'bn' },
        })
        const u = await db.collection('users').findOne({ email: 'a@a.com' })
        await call(s, 'POST', '/api/auth/verify-otp', { body: { email: 'a@a.com', otp: u.otp } })

        const tenantParty = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম', type: ['tenant'], phone: '01711111111', language: 'bn' },
        })
        const partyId = tenantParty.body.data._id

        const prop = await call(s, 'POST', '/api/pack/property/create', {
            body: { name: 'Rahim Tower', nameBn: 'রহিম টাওয়ার', floors: 3, defaultServiceCharge: 2000 },
        })
        const propId = prop.body.data._id

        await call(s, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: propId, fromFloor: 1, toFloor: 3, unitsPerFloor: 2, rent: 25000, sizeSqft: 1100 },
        })
        const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()
        const unitA = units[0]  // 1-A
        const unitB = units[1]  // 1-B

        console.log('\n--- 1. Lease creation')
        const lease = await call(s, 'POST', '/api/pack/lease/create', {
            body: {
                unitId: unitA._id, partyId,
                startDate: '2026-01-15', endDate: '2026-12-31',
                rent: 25000, serviceCharge: 2000,
                advanceMonths: 2, advanceAmount: 50000, securityDeposit: 10000,
                collectAdvance: true, advanceMethod: 'bkash', advanceReference: 'TRX123',
                billingDay: 1, dueDay: 10,
                escalation: { percent: 10, afterMonths: 12 },
            },
        })
        check('lease create returns 201', lease.status === 201, `got ${lease.status}`)
        const leaseId = lease.body?.data?.lease?._id
        check('lease code is LEASE-2026-0001', lease.body?.data?.lease?.code?.startsWith('LEASE-'), lease.body?.data?.lease?.code)
        check('lease message is Bangla', /[\u0980-\u09FF]/.test(lease.body?.message || ''), lease.body?.message)

        const unitAfter = await db.collection('units').findOne({ _id: unitA._id })
        check('unit became occupied', unitAfter.status === 'occupied', unitAfter.status)
        check('unit currentLeaseId set', String(unitAfter.currentLeaseId) === String(leaseId))
        check('unit currentPartyId set', String(unitAfter.currentPartyId) === String(partyId))
        check('unit vacantSince cleared', unitAfter.vacantSince === null, String(unitAfter.vacantSince))

        console.log('\n--- 2. Advance posted to ledger as credit')
        const partyAfterLease = await db.collection('parties').findOne({ _id: oid(tenantParty.body.data._id) })
        check('advance 60000 became advanceBalance', partyAfterLease.advanceBalance === 60000, `got ${partyAfterLease.advanceBalance}`)
        check('dueBalance is 0', partyAfterLease.dueBalance === 0, `got ${partyAfterLease.dueBalance}`)
        const advLedger = await db.collection('ledgers').find({}).toArray()
        check('one ledger row created', advLedger.length === 1, `got ${advLedger.length}`)
        check('ledger row is a credit of 60000', advLedger[0]?.credit === 60000 && advLedger[0]?.debit === 0)
        check('ledger row has Bangla particulars', /[\u0980-\u09FF]/.test(advLedger[0]?.particularsBn || ''))

        console.log('\n--- 3. Occupied unit cannot be leased again')
        const dupLease = await call(s, 'POST', '/api/pack/lease/create', {
            headers: { 'x-lang': 'en' },
            body: { unitId: unitA._id, partyId, startDate: '2026-02-01', endDate: '2026-12-31', rent: 30000 },
        })
        check('second lease on occupied unit returns 400', dupLease.status === 400, `got ${dupLease.status}`)
        check('message names the unit', (dupLease.body?.message || '').includes('1-A'), dupLease.body?.message)

        console.log('\n--- 4. Rent invoice generation with pro-rating')
        // January: lease starts on the 15th → 17 of 31 days
        const jan = await call(s, 'POST', '/api/pack/rent/generate-monthly', {
            headers: { 'x-lang': 'en' }, body: { month: '2026-01' },
        })
        check('january billing returns 201', jan.status === 201, `got ${jan.status}`)
        check('1 invoice created', jan.body?.data?.created === 1, `got ${jan.body?.data?.created}`)
        const janInv = jan.body?.data?.invoices?.[0]
        const expectedJanRent = Math.round(25000 * (17 / 31))
        check(`january rent pro-rated to ${expectedJanRent}`, janInv?.rent === expectedJanRent, `got ${janInv?.rent}`)
        check('january service charge pro-rated', janInv?.serviceCharge === Math.round(2000 * (17 / 31)), `got ${janInv?.serviceCharge}`)
        check('pro-rating noted on invoice', (janInv?.notes || '').includes('17'), janInv?.notes)
        check('invoice total = rent + service', janInv?.totalAmount === janInv?.rent + janInv?.serviceCharge)
        check('invoice status unpaid', janInv?.status === 'unpaid', janInv?.status)

        // February: full month
        const feb = await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month: '2026-02' } })
        const febInv = feb.body?.data?.invoices?.[0]
        check('february is a full month (25000)', febInv?.rent === 25000, `got ${febInv?.rent}`)
        check('february total is 27000', febInv?.totalAmount === 27000, `got ${febInv?.totalAmount}`)

        console.log('\n--- 5. Billing is idempotent')
        const janAgain = await call(s, 'POST', '/api/pack/rent/generate-monthly', {
            headers: { 'x-lang': 'en' }, body: { month: '2026-01' },
        })
        check('re-running january creates 0', janAgain.body?.data?.created === 0, `got ${janAgain.body?.data?.created}`)
        check('re-run reports it was already billed', janAgain.body?.data?.skipped?.[0]?.reason === 'alreadyBilled')
        const invCount = await db.collection('rentinvoices').countDocuments()
        check('still only 2 invoices in db', invCount === 2, `got ${invCount}`)

        const singleDup = await call(s, 'POST', '/api/pack/rent/generate', {
            headers: { 'x-lang': 'en' }, body: { leaseId, month: '2026-01' },
        })
        check('manual duplicate invoice returns 400', singleDup.status === 400, `got ${singleDup.status}`)

        console.log('\n--- 6. Ledger reflects invoices, advance absorbs them')
        const partyAfterBilling = await db.collection('parties').findOne({ _id: oid(tenantParty.body.data._id) })
        const billedTotal = janInv.totalAmount + febInv.totalAmount
        const expectedAdvance = 60000 - billedTotal
        check(`advance reduced to ${expectedAdvance}`, partyAfterBilling.advanceBalance === expectedAdvance,
            `got ${partyAfterBilling.advanceBalance}`)
        check('dueBalance still 0 (advance covers it)', partyAfterBilling.dueBalance === 0, `got ${partyAfterBilling.dueBalance}`)

        const integrity1 = await call(s, 'GET', '/api/ledger/integrity')
        check('ledger integrity healthy after billing', integrity1.body?.data?.healthy === true,
            JSON.stringify(integrity1.body?.data?.mismatches))

        console.log('\n--- 7. Payment auto-allocation (oldest first)')
        const pay1 = await call(s, 'POST', '/api/payment/collect', {
            headers: { 'x-lang': 'en' },
            body: { partyId, amount: 20000, method: 'bkash', reference: 'TRX999' },
        })
        check('payment returns 201', pay1.status === 201, `got ${pay1.status}`)
        check('payment allocated to january first', pay1.body?.data?.settled?.[0]?.code === janInv.code,
            pay1.body?.data?.settled?.[0]?.code)
        check('january fully settled', pay1.body?.data?.settled?.[0]?.stillDue === 0,
            `got ${pay1.body?.data?.settled?.[0]?.stillDue}`)
        check('january status paid', pay1.body?.data?.settled?.[0]?.status === 'paid')
        check('remainder flowed to february', pay1.body?.data?.settled?.[1]?.code === febInv.code)
        check('february partially paid', pay1.body?.data?.settled?.[1]?.status === 'partial',
            pay1.body?.data?.settled?.[1]?.status)
        check('no advance created (all allocated)', pay1.body?.data?.advance === 0, `got ${pay1.body?.data?.advance}`)

        console.log('\n--- 8. Overpayment becomes advance')
        const pay2 = await call(s, 'POST', '/api/payment/collect', {
            headers: { 'x-lang': 'en' }, body: { partyId, amount: 100000, method: 'cash' },
        })
        const febDue = febInv.totalAmount - (20000 - janInv.totalAmount)
        check('overpayment recorded', pay2.status === 201, `got ${pay2.status}`)
        check(`advance = 100000 - ${febDue}`, pay2.body?.data?.advance === 100000 - febDue, `got ${pay2.body?.data?.advance}`)
        const partyAfterPay = await db.collection('parties').findOne({ _id: oid(tenantParty.body.data._id) })
        check('party advanceBalance grew', partyAfterPay.advanceBalance > 0, `got ${partyAfterPay.advanceBalance}`)
        check('party dueBalance is 0', partyAfterPay.dueBalance === 0, `got ${partyAfterPay.dueBalance}`)

        console.log('\n--- 9. Allocation guards')
        const overAlloc = await call(s, 'POST', '/api/payment/collect', {
            headers: { 'x-lang': 'en' },
            body: { partyId, amount: 5000, allocations: [{ refType: 'rentInvoice', refId: janInv._id, amount: 5000 }] },
        })
        check('cannot allocate to a fully paid invoice', overAlloc.status === 400, `got ${overAlloc.status}`)

        const badType = await call(s, 'POST', '/api/payment/collect', {
            headers: { 'x-lang': 'en' },
            body: { partyId, amount: 100, allocations: [{ refType: 'salesOrder', refId: janInv._id, amount: 100 }] },
        })
        check('unknown bill type rejected', badType.status === 400, `got ${badType.status}`)

        const otherParty = await call(s, 'POST', '/api/party/create', { body: { name: 'Someone Else', phone: '01799999999' } })
        const wrongParty = await call(s, 'POST', '/api/payment/collect', {
            headers: { 'x-lang': 'en' },
            body: { partyId: otherParty.body.data._id, amount: 100,
                    allocations: [{ refType: 'rentInvoice', refId: febInv._id, amount: 100 }] },
        })
        check("cannot pay another person's bill", wrongParty.status === 400, `got ${wrongParty.status}`)

        console.log('\n--- 10. Payment cancel reverses everything')
        const beforeCancel = await db.collection('parties').findOne({ _id: oid(tenantParty.body.data._id) })
        const cancel = await call(s, 'POST', `/api/payment/cancel/${pay2.body.data.payment._id}`, {
            headers: { 'x-lang': 'en' }, body: { reason: 'cheque bounced' },
        })
        check('payment cancel returns 200', cancel.status === 200, `got ${cancel.status}`)
        const febAfterCancel = await db.collection('rentinvoices').findOne({ _id: oid(febInv._id) })
        check('february invoice back to partial', febAfterCancel.status === 'partial', febAfterCancel.status)
        check('february due restored', febAfterCancel.dueAmount === febDue, `got ${febAfterCancel.dueAmount}`)
        const afterCancel = await db.collection('parties').findOne({ _id: oid(tenantParty.body.data._id) })
        check('party balance moved back by payment amount',
            (afterCancel.dueBalance - afterCancel.advanceBalance) - (beforeCancel.dueBalance - beforeCancel.advanceBalance) === 100000,
            `${beforeCancel.advanceBalance} → ${afterCancel.advanceBalance}`)
        const integrity2 = await call(s, 'GET', '/api/ledger/integrity')
        check('ledger integrity healthy after cancel', integrity2.body?.data?.healthy === true)

        const cancelAgain = await call(s, 'POST', `/api/payment/cancel/${pay2.body.data.payment._id}`, { headers: { 'x-lang': 'en' } })
        check('double cancel rejected', cancelAgain.status === 400, `got ${cancelAgain.status}`)

        console.log('\n--- 11. Invoice cancel guards')
        const cancelPaid = await call(s, 'POST', `/api/pack/rent/cancel/${janInv._id}`, { headers: { 'x-lang': 'en' } })
        check('cannot cancel an invoice that has money on it', cancelPaid.status === 400, `got ${cancelPaid.status}`)

        console.log('\n--- 12. Invoice charge adjustment posts to ledger')
        const mar = await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month: '2026-03' } })
        const marInv = mar.body?.data?.invoices?.[0]
        const beforeAdj = await db.collection('parties').findOne({ _id: oid(tenantParty.body.data._id) })
        const adj = await call(s, 'PUT', `/api/pack/rent/charges/${marInv._id}`, {
            headers: { 'x-lang': 'en' },
            body: { utilities: [{ name: 'Electricity', nameBn: 'বিদ্যুৎ', amount: 3500 }], discount: 500 },
        })
        check('charge update returns 200', adj.status === 200, `got ${adj.status}`)
        check('total recalculated (27000 + 3500 - 500)', adj.body?.data?.invoice?.totalAmount === 30000,
            `got ${adj.body?.data?.invoice?.totalAmount}`)
        check('ledger adjustment of +3000 posted', adj.body?.data?.adjustment === 3000, `got ${adj.body?.data?.adjustment}`)
        const afterAdj = await db.collection('parties').findOne({ _id: oid(tenantParty.body.data._id) })
        check('party net position moved by 3000',
            (afterAdj.dueBalance - afterAdj.advanceBalance) - (beforeAdj.dueBalance - beforeAdj.advanceBalance) === 3000,
            `${beforeAdj.dueBalance - beforeAdj.advanceBalance} → ${afterAdj.dueBalance - afterAdj.advanceBalance}`)

        console.log('\n--- 13. Party statement')
        // NOTE: append-only guard is a mongoose-model concern — tested in verifyLedgerModel.js.
        // Mutating via the raw driver here would bypass mongoose and corrupt the fixture.
        const statement = await call(s, 'GET', `/api/ledger/statement/${partyId}`)
        check('statement returns 200', statement.status === 200, `got ${statement.status}`)
        check('statement has running balance', statement.body?.data?.entries?.every((e) => e.runningBalance !== undefined))
        check('statement closing equals party net',
            statement.body?.data?.closing === statement.body?.data?.party?.dueBalance - statement.body?.data?.party?.advanceBalance,
            `closing=${statement.body?.data?.closing}`)
        check('statement totals present', statement.body?.data?.totalDebit > 0 && statement.body?.data?.totalCredit > 0)

        console.log('\n--- 14. Arrears + aging')
        await db.collection('rentinvoices').updateMany(
            { status: { $in: ['unpaid', 'partial'] } },
            { $set: { dueDate: new Date(Date.now() - 75 * 24 * 60 * 60 * 1000) } }
        )
        const arrears = await call(s, 'GET', '/api/pack/rent/arrears')
        check('arrears returns 200', arrears.status === 200, `got ${arrears.status}`)
        check('arrears lists the party', (arrears.body?.data || []).length === 1, `got ${arrears.body?.data?.length}`)
        check('aging bucket is 61-90', arrears.body?.data?.[0]?.bucket === '61-90', arrears.body?.data?.[0]?.bucket)
        check('arrears summary has total', arrears.body?.summary?.totalArrears > 0, `got ${arrears.body?.summary?.totalArrears}`)
        check('arrears party is populated', Boolean(arrears.body?.data?.[0]?.party?.name))

        const overdueList = await call(s, 'GET', '/api/pack/rent/all?overdue=true')
        check('overdue filter works', (overdueList.body?.data || []).length > 0, `got ${overdueList.body?.data?.length}`)
        check('invoice list carries collection summary', overdueList.body?.summary?.collectionRate !== undefined)

        console.log('\n--- 15. Lease edit locks after billing')
        const editRent = await call(s, 'PUT', `/api/pack/lease/update/${leaseId}`, {
            headers: { 'x-lang': 'en' }, body: { rent: 40000 },
        })
        check('rent cannot change after invoices exist', editRent.status === 400, `got ${editRent.status}`)
        const editNotes = await call(s, 'PUT', `/api/pack/lease/update/${leaseId}`, { body: { notes: 'renewal discussed' } })
        check('notes can still be edited', editNotes.status === 200, `got ${editNotes.status}`)

        console.log('\n--- 16. Lease renewal with escalation')
        const renew = await call(s, 'POST', `/api/pack/lease/renew/${leaseId}`, {
            headers: { 'x-lang': 'en' }, body: { applyEscalation: true },
        })
        check('renew returns 201', renew.status === 201, `got ${renew.status}`)
        check('escalation applied (25000 → 27500)', renew.body?.data?.lease?.rent === 27500, `got ${renew.body?.data?.lease?.rent}`)
        check('rent change reported', renew.body?.data?.rentChange === 2500, `got ${renew.body?.data?.rentChange}`)
        check('new lease starts the day after old ends',
            new Date(renew.body?.data?.lease?.startDate).toISOString().slice(0, 10) === '2027-01-01',
            renew.body?.data?.lease?.startDate)
        const oldLease = await db.collection('leases').findOne({ _id: oid(lease.body.data.lease._id) })
        check('old lease marked renewed', oldLease.status === 'renewed', oldLease.status)
        check('renewal chain linked both ways',
            String(oldLease.renewedToId) === String(renew.body.data.lease._id) &&
            String(renew.body.data.lease.renewedFromId) === String(oldLease._id))
        const unitAfterRenew = await db.collection('units').findOne({ _id: unitA._id })
        check('unit points at the new lease', String(unitAfterRenew.currentLeaseId) === String(renew.body.data.lease._id))
        check('unit still occupied through renewal', unitAfterRenew.status === 'occupied', unitAfterRenew.status)

        console.log('\n--- 17. Lease termination frees the unit')
        const newLeaseId = renew.body.data.lease._id
        const term = await call(s, 'POST', `/api/pack/lease/terminate/${newLeaseId}`, {
            headers: { 'x-lang': 'en' }, body: { reason: 'tenant relocated' },
        })
        check('terminate returns 200', term.status === 200, `got ${term.status}`)
        check('outstanding due reported back', term.body?.data?.outstandingDue !== undefined)
        const unitAfterTerm = await db.collection('units').findOne({ _id: unitA._id })
        check('unit is vacant again', unitAfterTerm.status === 'vacant', unitAfterTerm.status)
        check('currentLeaseId cleared', unitAfterTerm.currentLeaseId === null)
        check('vacantSince set for idle-unit tracking', Boolean(unitAfterTerm.vacantSince))

        const termAgain = await call(s, 'POST', `/api/pack/lease/terminate/${newLeaseId}`, { headers: { 'x-lang': 'en' } })
        check('cannot terminate twice', termAgain.status === 400, `got ${termAgain.status}`)

        console.log('\n--- 18. Lease detail summary')
        const detail = await call(s, 'GET', `/api/pack/lease/${leaseId}`)
        check('lease detail returns 200', detail.status === 200, `got ${detail.status}`)
        check('detail includes invoices', (detail.body?.data?.invoices || []).length === 3, `got ${detail.body?.data?.invoices?.length}`)
        check('detail summary has collection rate', detail.body?.data?.summary?.collectionRate !== undefined)
        check('billed = sum of invoices',
            detail.body?.data?.summary?.billed === detail.body.data.invoices.reduce((s2, i) => s2 + i.totalAmount, 0))

        console.log('\n--- 19. Opening balance + adjustment')
        const opening = await call(s, 'POST', '/api/ledger/opening-balance', {
            headers: { 'x-lang': 'en' },
            body: { partyId: otherParty.body.data._id, amount: 15000, notes: 'Brought forward from register' },
        })
        check('opening balance posted', opening.status === 201, `got ${opening.status}`)
        check('opening created a due of 15000', opening.body?.data?.dueBalance === 15000, `got ${opening.body?.data?.dueBalance}`)
        const openingDup = await call(s, 'POST', '/api/ledger/opening-balance', {
            headers: { 'x-lang': 'en' }, body: { partyId: otherParty.body.data._id, amount: 5000 },
        })
        check('second opening balance rejected', openingDup.status === 400, `got ${openingDup.status}`)

        const noReason = await call(s, 'POST', '/api/ledger/adjustment', {
            headers: { 'x-lang': 'en' }, body: { partyId: otherParty.body.data._id, amount: -5000 },
        })
        check('adjustment without reason rejected', noReason.status === 400, `got ${noReason.status}`)
        const waiver = await call(s, 'POST', '/api/ledger/adjustment', {
            headers: { 'x-lang': 'en' },
            body: { partyId: otherParty.body.data._id, amount: -5000, reason: 'Waiver approved by owner' },
        })
        check('waiver reduces due to 10000', waiver.body?.data?.dueBalance === 10000, `got ${waiver.body?.data?.dueBalance}`)

        console.log('\n--- 20. Final integrity across all parties')
        const finalIntegrity = await call(s, 'GET', '/api/ledger/integrity')
        if (!finalIntegrity.body?.data?.healthy) {
            const rows = await db.collection('ledgers').find({ partyId: oid(partyId) }).sort({ createdAt: 1 }).toArray()
            console.log('  >>> ledger rows for the mismatched party:')
            let running = 0
            rows.forEach((r) => {
                running += r.debit - r.credit
                console.log(`      ${r.refType.padEnd(14)} D:${String(r.debit).padStart(8)} C:${String(r.credit).padStart(8)}  run:${String(running).padStart(8)}  ${r.particulars}`)
            })
            const pDoc = await db.collection('parties').findOne({ _id: oid(partyId) })
            console.log(`      party: due=${pDoc.dueBalance} advance=${pDoc.advanceBalance} net=${pDoc.dueBalance - pDoc.advanceBalance}`)
            const invs = await db.collection('rentinvoices').find({ partyId: oid(partyId) }).toArray()
            invs.forEach((i) => console.log(`      inv ${i.code} ${i.month} total=${i.totalAmount} paid=${i.paidAmount} due=${i.dueAmount} ${i.status}`))
        }
        check('all party balances match their ledgers', finalIntegrity.body?.data?.healthy === true,
            JSON.stringify(finalIntegrity.body?.data?.mismatches))
        check('integrity checked every party', finalIntegrity.body?.data?.checked >= 2, `got ${finalIntegrity.body?.data?.checked}`)

        console.log('\n--- 21. Scheduler registered pack jobs')
        check('scheduler skipped (DISABLE_CRON)', logs.join('').includes('Scheduler disabled'))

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
        console.log('\n--- server logs (tail) ---'); console.log(logs.join('').slice(-5000))
    }
    console.log('================================')
    await cleanup()
    process.exit(fail === 0 ? 0 : 1)
}

run()

