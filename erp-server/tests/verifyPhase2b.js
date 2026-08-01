// ====== Phase 2e/2f verification — booking, installment, maintenance
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient, ObjectId } = require('mongodb')
const { spawn } = require('child_process')

const oid = (v) => new ObjectId(String(v))
const SERVER_DIR = require('path').join(__dirname, '..')
const PORT = 8126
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
    const uri = replSet.getUri('erp_p2b')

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
        const db = mongo.db('erp_p2b')

        const s = makeSession()
        await call(s, 'POST', '/api/auth/signup', {
            body: { organizationName: 'রহিম ডেভেলপার্স', fullName: 'Rahim', email: 'a@a.com', password: 'secret123', language: 'bn' },
        })
        const u = await db.collection('users').findOne({ email: 'a@a.com' })
        await call(s, 'POST', '/api/auth/verify-otp', { body: { email: 'a@a.com', otp: u.otp } })

        const buyer = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Kamal Hossain', nameBn: 'কামাল হোসেন', type: ['buyer'], phone: '01712345678', language: 'bn' },
        })
        const buyerId = buyer.body.data._id
        const agent = await call(s, 'POST', '/api/party/create', {
            body: { name: 'City Brokers', type: ['agent'], phone: '01798765432' },
        })
        const vendor = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Alam Electric', nameBn: 'আলম ইলেকট্রিক', type: ['vendor'], phone: '01755555555' },
        })

        const prop = await call(s, 'POST', '/api/pack/property/create', {
            body: { name: 'Rahim Heights', nameBn: 'রহিম হাইটস', floors: 2, defaultServiceCharge: 1500 },
        })
        const propId = prop.body.data._id
        await call(s, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: propId, fromFloor: 1, toFloor: 2, unitsPerFloor: 2, salePrice: 6000000, sizeSqft: 1400 },
        })
        const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()
        const unitA = units[0]

        console.log('\n--- 1. Booking creation + installment schedule')
        const booking = await call(s, 'POST', '/api/pack/booking/create', {
            body: {
                unitId: unitA._id, partyId: buyerId,
                bookingDate: '2026-01-01',
                salePrice: 6000000, discount: 200000,
                downPayment: 1000000, downPaymentMethod: 'bank', downPaymentReference: 'DD-9911',
                installmentCount: 24, installmentFrequency: 'monthly', installmentStartDate: '2026-02-01',
                agentId: agent.body.data._id, commissionPercent: 2,
            },
        })
        check('booking returns 201', booking.status === 201, `got ${booking.status}`)
        const bookingId = booking.body?.data?.booking?._id
        check('booking code generated', booking.body?.data?.booking?.code?.startsWith('BOOK-'), booking.body?.data?.booking?.code)
        check('netPayable = 6000000 - 200000', booking.body?.data?.booking?.netPayable === 5800000, `got ${booking.body?.data?.booking?.netPayable}`)
        check('commission = 2% of netPayable', booking.body?.data?.booking?.commissionAmount === 116000, `got ${booking.body?.data?.booking?.commissionAmount}`)
        check('24 installments created', booking.body?.data?.installments?.length === 24, `got ${booking.body?.data?.installments?.length}`)
        check('down payment recorded', Boolean(booking.body?.data?.payment))
        check('booking message is Bangla', /[\u0980-\u09FF]/.test(booking.body?.message || ''), booking.body?.message)

        console.log('\n--- 2. Schedule maths (no rounding leak)')
        const insts = await db.collection('installments').find({}).sort({ installmentNo: 1 }).toArray()
        const financed = 5800000 - 1000000
        const sum = insts.reduce((t, i) => t + i.amount, 0)
        check(`installment amounts sum to ${financed}`, sum === financed, `got ${sum}`)
        check('first 23 are equal', new Set(insts.slice(0, 23).map((i) => i.amount)).size === 1, `${insts[0].amount}`)
        check('last installment absorbs the remainder', insts[23].amount === financed - insts[0].amount * 23, `got ${insts[23].amount}`)
        check('installment codes sequential', insts[0].code === 'INST-2026-0001' && insts[23].code === 'INST-2026-0024',
            `${insts[0].code}..${insts[23].code}`)
        check('due dates are monthly from Feb', new Date(insts[0].dueDate).getMonth() === 1 && new Date(insts[1].dueDate).getMonth() === 2)
        check('all installments start unpaid', insts.every((i) => i.status === 'unpaid'))
        check('installment totals equal amounts initially', insts.every((i) => i.totalAmount === i.amount && i.dueAmount === i.amount))

        console.log('\n--- 3. Unit + ledger after booking')
        const unitAfter = await db.collection('units').findOne({ _id: unitA._id })
        check('unit status is booked', unitAfter.status === 'booked', unitAfter.status)
        check('unit buyer linked', String(unitAfter.currentPartyId) === String(buyerId))
        const party1 = await db.collection('parties').findOne({ _id: oid(buyerId) })
        check('dueBalance = netPayable - downPayment', party1.dueBalance === 4800000, `got ${party1.dueBalance}`)
        check('buyer type auto-added', party1.type.includes('buyer'))
        const integrity1 = await call(s, 'GET', '/api/ledger/integrity')
        check('ledger integrity healthy after booking', integrity1.body?.data?.healthy === true,
            JSON.stringify(integrity1.body?.data?.mismatches))

        console.log('\n--- 4. Booked unit cannot be booked or leased again')
        const dupBooking = await call(s, 'POST', '/api/pack/booking/create', {
            headers: { 'x-lang': 'en' },
            body: { unitId: unitA._id, partyId: buyerId, salePrice: 5000000, installmentCount: 12 },
        })
        check('second booking rejected', dupBooking.status === 400, `got ${dupBooking.status}`)
        check('message names the unit', (dupBooking.body?.message || '').includes('1-A'), dupBooking.body?.message)
        const leaseOnBooked = await call(s, 'POST', '/api/pack/lease/create', {
            headers: { 'x-lang': 'en' },
            body: { unitId: unitA._id, partyId: buyerId, startDate: '2026-03-01', endDate: '2027-02-28', rent: 30000 },
        })
        check('lease on booked unit rejected', leaseOnBooked.status === 400, `got ${leaseOnBooked.status}`)

        console.log('\n--- 5. Booking validation guards')
        const unitB = units[1]
        const bigDiscount = await call(s, 'POST', '/api/pack/booking/create', {
            headers: { 'x-lang': 'en' },
            body: { unitId: unitB._id, partyId: buyerId, salePrice: 1000000, discount: 1000000, installmentCount: 5 },
        })
        check('discount >= price rejected', bigDiscount.status === 400, `got ${bigDiscount.status}`)
        const bigDown = await call(s, 'POST', '/api/pack/booking/create', {
            headers: { 'x-lang': 'en' },
            body: { unitId: unitB._id, partyId: buyerId, salePrice: 1000000, downPayment: 2000000 },
        })
        check('downPayment > payable rejected', bigDown.status === 400, `got ${bigDown.status}`)
        const noCount = await call(s, 'POST', '/api/pack/booking/create', {
            headers: { 'x-lang': 'en' },
            body: { unitId: unitB._id, partyId: buyerId, salePrice: 1000000, downPayment: 100000 },
        })
        check('financed booking without installment count rejected', noCount.status === 400, `got ${noCount.status}`)
        const tooMany = await call(s, 'POST', '/api/pack/booking/create', {
            headers: { 'x-lang': 'en' },
            body: { unitId: unitB._id, partyId: buyerId, salePrice: 1000000, installmentCount: 500 },
        })
        check('over 240 installments rejected', tooMany.status === 400, `got ${tooMany.status}`)

        console.log('\n--- 6. Payment auto-allocates across installments')
        const instAmount = insts[0].amount
        const pay = await call(s, 'POST', '/api/payment/collect', {
            headers: { 'x-lang': 'en' },
            body: { partyId: buyerId, amount: instAmount * 2 + 5000, method: 'bkash', reference: 'TRX-1' },
        })
        check('payment returns 201', pay.status === 201, `got ${pay.status}`)
        check('settled 3 installments (2 full + 1 partial)', pay.body?.data?.settled?.length === 3,
            `got ${pay.body?.data?.settled?.length}`)
        check('first installment fully paid', pay.body?.data?.settled?.[0]?.status === 'paid')
        check('third installment partial', pay.body?.data?.settled?.[2]?.status === 'partial',
            pay.body?.data?.settled?.[2]?.status)
        check('no advance left over', pay.body?.data?.advance === 0, `got ${pay.body?.data?.advance}`)
        check('allocation order is installment no 1,2,3',
            pay.body?.data?.settled?.map((x) => x.code).join(',') === 'INST-2026-0001,INST-2026-0002,INST-2026-0003',
            pay.body?.data?.settled?.map((x) => x.code).join(','))

        console.log('\n--- 7. Late fee + waiver adjust the ledger')
        const before = await db.collection('parties').findOne({ _id: oid(buyerId) })
        const lateFee = await call(s, 'PUT', `/api/pack/installment/charges/${insts[4]._id}`, {
            headers: { 'x-lang': 'en' }, body: { lateFee: 5000 },
        })
        check('late fee applied', lateFee.status === 200, `got ${lateFee.status}`)
        check('late fee posted +5000 to ledger', lateFee.body?.data?.adjustment === 5000, `got ${lateFee.body?.data?.adjustment}`)
        const waiver = await call(s, 'PUT', `/api/pack/installment/charges/${insts[5]._id}`, {
            headers: { 'x-lang': 'en' }, body: { discount: 10000 },
        })
        check('waiver posted -10000 to ledger', waiver.body?.data?.adjustment === -10000, `got ${waiver.body?.data?.adjustment}`)
        const after = await db.collection('parties').findOne({ _id: oid(buyerId) })
        check('net position moved by -5000',
            (after.dueBalance - after.advanceBalance) - (before.dueBalance - before.advanceBalance) === -5000,
            `${before.dueBalance} → ${after.dueBalance}`)
        const belowPaid = await call(s, 'PUT', `/api/pack/installment/charges/${insts[0]._id}`, {
            headers: { 'x-lang': 'en' }, body: { discount: 999999999 },
        })
        check('cannot discount below what was already paid', belowPaid.status === 400, `got ${belowPaid.status}`)

        console.log('\n--- 8. Installment arrears + aging')
        await db.collection('installments').updateMany(
            { installmentNo: { $in: [3, 4] } },
            { $set: { dueDate: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000) } }
        )
        const arrears = await call(s, 'GET', '/api/pack/installment/arrears')
        check('arrears returns 200', arrears.status === 200, `got ${arrears.status}`)
        check('one buyer in arrears', (arrears.body?.data || []).length === 1, `got ${arrears.body?.data?.length}`)
        check('aging bucket 90+', arrears.body?.data?.[0]?.bucket === '90+', arrears.body?.data?.[0]?.bucket)
        check('arrears party populated', Boolean(arrears.body?.data?.[0]?.party?.name))
        const dueSoon = await call(s, 'GET', '/api/pack/installment/all?dueInDays=400')
        check('dueInDays filter works', (dueSoon.body?.data || []).length > 0, `got ${dueSoon.body?.data?.length}`)
        check('installment list has summary', dueSoon.body?.summary?.outstanding > 0)

        console.log('\n--- 9. Booking detail progress')
        const detail = await call(s, 'GET', `/api/pack/booking/${bookingId}`)
        check('booking detail returns 200', detail.status === 200, `got ${detail.status}`)
        check('detail lists 24 installments', (detail.body?.data?.installments || []).length === 24)
        check('progress counts down payment', detail.body?.data?.summary?.progressPercent > 17,
            `got ${detail.body?.data?.summary?.progressPercent}`)
        check('overdue amount reported', detail.body?.data?.summary?.overdue > 0, `got ${detail.body?.data?.summary?.overdue}`)

        console.log('\n--- 10. Handover blocked while money is outstanding')
        const earlyHandover = await call(s, 'POST', `/api/pack/booking/handover/${bookingId}`, { headers: { 'x-lang': 'en' } })
        check('handover blocked with outstanding', earlyHandover.status === 400, `got ${earlyHandover.status}`)
        const forced = await call(s, 'POST', `/api/pack/booking/handover/${bookingId}`, {
            headers: { 'x-lang': 'en' }, body: { force: true },
        })
        check('force handover allowed', forced.status === 200, `got ${forced.status}`)
        check('outstanding reported back', forced.body?.data?.outstanding > 0, `got ${forced.body?.data?.outstanding}`)
        const unitSold = await db.collection('units').findOne({ _id: unitA._id })
        check('unit marked sold', unitSold.status === 'sold', unitSold.status)
        const handoverAgain = await call(s, 'POST', `/api/pack/booking/handover/${bookingId}`, { headers: { 'x-lang': 'en' } })
        check('double handover rejected', handoverAgain.status === 400, `got ${handoverAgain.status}`)
        const cancelHandedOver = await call(s, 'POST', `/api/pack/booking/cancel/${bookingId}`, { headers: { 'x-lang': 'en' } })
        check('handed-over booking cannot be cancelled', cancelHandedOver.status === 400, `got ${cancelHandedOver.status}`)

        console.log('\n--- 11. Booking cancel frees the unit and reverses the ledger')
        const b2 = await call(s, 'POST', '/api/pack/booking/create', {
            body: { unitId: unitB._id, partyId: buyerId, salePrice: 3000000, downPayment: 500000, installmentCount: 10 },
        })
        const b2Id = b2.body.data.booking._id
        const beforeCancel = await db.collection('parties').findOne({ _id: oid(buyerId) })
        const cancelB2 = await call(s, 'POST', `/api/pack/booking/cancel/${b2Id}`, {
            headers: { 'x-lang': 'en' }, body: { reason: 'buyer backed out' },
        })
        check('cancel returns 200', cancelB2.status === 200, `got ${cancelB2.status}`)
        check('refundable amount reported', cancelB2.body?.data?.refundable === 500000, `got ${cancelB2.body?.data?.refundable}`)
        const unitBAfter = await db.collection('units').findOne({ _id: unitB._id })
        check('unit vacant again', unitBAfter.status === 'vacant', unitBAfter.status)
        check('vacantSince set', Boolean(unitBAfter.vacantSince))
        const b2Insts = await db.collection('installments').find({ bookingId: oid(b2Id) }).toArray()
        check('all its installments cancelled', b2Insts.every((i) => i.status === 'cancelled'))
        check('their due zeroed', b2Insts.every((i) => i.dueAmount === 0))
        const afterCancel = await db.collection('parties').findOne({ _id: oid(buyerId) })
        check('receivable reversed by the unpaid 2500000',
            (beforeCancel.dueBalance - beforeCancel.advanceBalance) - (afterCancel.dueBalance - afterCancel.advanceBalance) === 2500000,
            `${beforeCancel.dueBalance} → ${afterCancel.dueBalance}`)
        const integrity2 = await call(s, 'GET', '/api/ledger/integrity')
        check('ledger integrity healthy after cancel', integrity2.body?.data?.healthy === true,
            JSON.stringify(integrity2.body?.data?.mismatches))

        console.log('\n--- 12. Maintenance ticket lifecycle')
        const ticket = await call(s, 'POST', '/api/pack/maintenance/create', {
            body: {
                propertyId: propId, unitId: String(unitA._id),
                title: 'Lift not working', titleBn: 'লিফট চলছে না',
                category: 'lift', priority: 'urgent', estimatedCost: 15000,
            },
        })
        check('ticket returns 201', ticket.status === 201, `got ${ticket.status}`)
        const ticketId = ticket.body?.data?._id
        check('ticket code generated', ticket.body?.data?.code?.startsWith('MNT-'), ticket.body?.data?.code)
        check('ticket starts open', ticket.body?.data?.status === 'open', ticket.body?.data?.status)

        const wrongUnit = await call(s, 'POST', '/api/pack/maintenance/create', {
            headers: { 'x-lang': 'en' },
            body: { propertyId: propId, unitId: String(unitA._id), title: 'x' },
        })
        check('same-property unit accepted', wrongUnit.status === 201, `got ${wrongUnit.status}`)

        const prop2 = await call(s, 'POST', '/api/pack/property/create', { body: { name: 'Other Building' } })
        const crossUnit = await call(s, 'POST', '/api/pack/maintenance/create', {
            headers: { 'x-lang': 'en' },
            body: { propertyId: prop2.body.data._id, unitId: String(unitA._id), title: 'x' },
        })
        check('unit from another property rejected', crossUnit.status === 400, `got ${crossUnit.status}`)

        console.log('\n--- 13. Ticket status transitions are enforced')
        const skipToClosed = await call(s, 'PUT', `/api/pack/maintenance/update/${ticketId}`, {
            headers: { 'x-lang': 'en' }, body: { status: 'closed' },
        })
        check('open → closed rejected', skipToClosed.status === 400, `got ${skipToClosed.status}`)
        check('message names both states', (skipToClosed.body?.message || '').includes('open'), skipToClosed.body?.message)

        const assign = await call(s, 'PUT', `/api/pack/maintenance/update/${ticketId}`, {
            body: { status: 'assigned', vendorId: vendor.body.data._id },
        })
        check('open → assigned allowed', assign.status === 200, `got ${assign.status}`)
        check('vendor attached', Boolean(assign.body?.data?.vendorId))
        check('assignedAt stamped', Boolean(assign.body?.data?.assignedAt))

        await call(s, 'PUT', `/api/pack/maintenance/update/${ticketId}`, { body: { status: 'inProgress' } })
        const resolveNoCost = await call(s, 'PUT', `/api/pack/maintenance/update/${ticketId}`, {
            headers: { 'x-lang': 'en' }, body: { status: 'resolved', actualCost: 0, estimatedCost: 0 },
        })
        check('resolve without cost rejected', resolveNoCost.status === 400, `got ${resolveNoCost.status}`)

        const resolved = await call(s, 'PUT', `/api/pack/maintenance/update/${ticketId}`, {
            body: { status: 'resolved', actualCost: 18000, resolutionNote: 'motor replaced' },
        })
        check('resolve with cost allowed', resolved.status === 200, `got ${resolved.status}`)
        check('resolvedAt stamped', Boolean(resolved.body?.data?.resolvedAt))
        check('resolutionHours computed', resolved.body?.data?.resolutionHours !== null)

        const closed = await call(s, 'PUT', `/api/pack/maintenance/update/${ticketId}`, { body: { status: 'closed' } })
        check('resolved → closed allowed', closed.status === 200, `got ${closed.status}`)
        const reopen = await call(s, 'PUT', `/api/pack/maintenance/update/${ticketId}`, {
            headers: { 'x-lang': 'en' }, body: { status: 'open' },
        })
        check('closed ticket cannot be reopened', reopen.status === 400, `got ${reopen.status}`)

        console.log('\n--- 14. Maintenance cost summary')
        const summary = await call(s, 'GET', '/api/pack/maintenance/summary')
        check('summary returns 200', summary.status === 200, `got ${summary.status}`)
        check('by-property breakdown present', (summary.body?.data?.byProperty || []).length > 0)
        check('property name resolved', Boolean(summary.body?.data?.byProperty?.[0]?.property?.name))
        check('actual cost totalled', summary.body?.data?.total?.actualCost === 18000, `got ${summary.body?.data?.total?.actualCost}`)
        check('by-category breakdown present', (summary.body?.data?.byCategory || []).length > 0)
        check('by-vendor breakdown resolves vendor', Boolean(summary.body?.data?.byVendor?.[0]?.vendor?.name))
        const openList = await call(s, 'GET', '/api/pack/maintenance/all?open=true')
        check('open filter excludes closed ticket', (openList.body?.data || []).every((t) => t.status !== 'closed'))

        console.log('\n--- 15. Navigation picked up the new pack screens')
        const profile = await call(s, 'GET', '/api/auth/profile')
        const navKeys = (profile.body?.data?.navigation || []).map((n) => n.key)
        check('nav has bookings + installments + maintenance',
            navKeys.includes('bookings') && navKeys.includes('installments') && navKeys.includes('maintenance'),
            navKeys.join(','))
        const meta = await call(s, 'GET', '/api/meta')
        check('meta lists booking + installment events',
            (meta.body?.data?.events || []).includes('booking:created') &&
            (meta.body?.data?.events || []).includes('installment:due'))

        console.log('\n--- 16. Final ledger integrity')
        const finalIntegrity = await call(s, 'GET', '/api/ledger/integrity')
        check('all balances match their ledgers', finalIntegrity.body?.data?.healthy === true,
            JSON.stringify(finalIntegrity.body?.data?.mismatches))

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
