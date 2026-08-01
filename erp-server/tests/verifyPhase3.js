// ====== Phase 3 verification — chart of accounts, double-entry journal, reports
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient, ObjectId } = require('mongodb')
const { spawn } = require('child_process')

const oid = (v) => new ObjectId(String(v))
const SERVER_DIR = require('path').join(__dirname, '..')
const PORT = 8127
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
    const uri = replSet.getUri('erp_p3')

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
        const db = mongo.db('erp_p3')

        const s = makeSession()
        await call(s, 'POST', '/api/auth/signup', {
            body: { organizationName: 'রহিম প্রপার্টিজ', fullName: 'Rahim', email: 'a@a.com', password: 'secret123', language: 'bn' },
        })
        const u = await db.collection('users').findOne({ email: 'a@a.com' })
        await call(s, 'POST', '/api/auth/verify-otp', { body: { email: 'a@a.com', otp: u.otp } })

        console.log('\n--- 1. Chart of accounts seeded at signup')
        const accountCount = await db.collection('accounts').countDocuments()
        check('default accounts created', accountCount === 42, `got ${accountCount}`)

        // ====== journalPosting je systemKey gulo khoje, sob-i thakte hobe — na hole posting fail korbe
        const REQUIRED_KEYS = ['cash', 'bank', 'mobileBanking', 'accountsReceivable', 'accountsPayable',
            'tenantAdvance', 'securityDeposit', 'buyerAdvance', 'rentIncome', 'serviceChargeIncome',
            'utilityIncome', 'salesIncome', 'lateFeeIncome', 'otherIncome', 'maintenanceExpense',
            'securityExpense', 'salaryExpense', 'retainedEarnings']
        const seededKeys = new Set((await db.collection('accounts').find({ systemKey: { $ne: null } }).toArray())
            .map((a) => a.systemKey))
        const missing = REQUIRED_KEYS.filter((k) => !seededKeys.has(k))
        check('every systemKey used by journalPosting exists', missing.length === 0, `missing: ${missing.join(', ')}`)
        const coa = await call(s, 'GET', '/api/accounting/account/all')
        check('CoA returns a tree', Array.isArray(coa.body?.data) && coa.body.data[0]?.children?.length > 0)
        check('5 root accounts', (coa.body?.data || []).length === 5, `got ${coa.body?.data?.length}`)
        const flat = await call(s, 'GET', '/api/accounting/account/all?flat=true')
        check('flat=true returns a flat list', !flat.body?.data?.[0]?.children)
        const cashAcc = await db.collection('accounts').findOne({ systemKey: 'cash' })
        check('system keys present', Boolean(cashAcc), 'cash account missing')
        check('parent links resolved', Boolean(cashAcc.parentId))
        check('accounts have Bangla names', Boolean(cashAcc.nameBn))

        console.log('\n--- 2. Account guards')
        const sysDeactivate = await call(s, 'PUT', `/api/accounting/account/update/${cashAcc._id}`, {
            headers: { 'x-lang': 'en' }, body: { isActive: false },
        })
        check('system account cannot be deactivated', sysDeactivate.status === 400, `got ${sysDeactivate.status}`)
        const changeType = await call(s, 'PUT', `/api/accounting/account/update/${cashAcc._id}`, {
            headers: { 'x-lang': 'en' }, body: { type: 'income' },
        })
        check('account type cannot be changed', changeType.status === 400, `got ${changeType.status}`)
        const rename = await call(s, 'PUT', `/api/accounting/account/update/${cashAcc._id}`, {
            body: { name: 'Petty Cash', nameBn: 'খুচরা নগদ' },
        })
        check('system account can still be renamed', rename.status === 200, `got ${rename.status}`)
        const sysDelete = await call(s, 'DELETE', `/api/accounting/account/delete/${cashAcc._id}`, { headers: { 'x-lang': 'en' } })
        check('system account cannot be deleted', sysDelete.status === 400, `got ${sysDelete.status}`)

        const expGroup = await db.collection('accounts').findOne({ code: '5000' })
        const custom = await call(s, 'POST', '/api/accounting/account/create', {
            body: { code: '5110', name: 'Lift AMC', nameBn: 'লিফট এএমসি', type: 'expense', parentId: String(expGroup._id) },
        })
        check('custom account created', custom.status === 201, `got ${custom.status}`)
        const wrongType = await call(s, 'POST', '/api/accounting/account/create', {
            headers: { 'x-lang': 'en' },
            body: { code: '5120', name: 'Bad', type: 'income', parentId: String(expGroup._id) },
        })
        check('child type must match parent', wrongType.status === 400, `got ${wrongType.status}`)

        console.log('\n--- 3. Full business cycle → journal')
        const tenantParty = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম', type: ['tenant'], phone: '01711111111' },
        })
        const partyId = tenantParty.body.data._id
        const prop = await call(s, 'POST', '/api/pack/property/create', {
            body: { name: 'Rahim Tower', floors: 2, defaultServiceCharge: 2000 },
        })
        const propId = prop.body.data._id
        await call(s, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: propId, fromFloor: 1, toFloor: 2, unitsPerFloor: 2, rent: 25000, salePrice: 5000000 },
        })
        const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()

        const lease = await call(s, 'POST', '/api/pack/lease/create', {
            body: {
                unitId: units[0]._id, partyId, startDate: '2026-01-01', endDate: '2026-12-31',
                rent: 25000, serviceCharge: 2000,
                advanceAmount: 50000, securityDeposit: 20000, collectAdvance: true, advanceMethod: 'bank',
            },
        })
        check('lease created', lease.status === 201, `got ${lease.status}`)

        const advJournal = await db.collection('journalentries').findOne({ refType: 'payment' })
        check('advance journal posted', Boolean(advJournal))
        check('advance journal is balanced', advJournal.totalDebit === advJournal.totalCredit,
            `${advJournal?.totalDebit} vs ${advJournal?.totalCredit}`)
        const advCodes = advJournal.lines.map((l) => l.accountCode).sort()
        check('advance hits bank + tenantAdvance + securityDeposit', advJournal.lines.length === 3, `${advCodes}`)
        const depositLine = advJournal.lines.find((l) => l.accountCode === '2130')
        check('security deposit booked as a liability, not income', depositLine?.credit === 20000, `got ${depositLine?.credit}`)

        await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month: '2026-01' } })
        await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month: '2026-02' } })
        const rentJournals = await db.collection('journalentries').find({ refType: 'rentInvoice' }).toArray()
        check('2 rent journals posted', rentJournals.length === 2, `got ${rentJournals.length}`)
        check('rent journals balanced', rentJournals.every((j) => j.totalDebit === j.totalCredit))
        const rentLines = rentJournals[0].lines
        check('rent journal splits rent + service income', rentLines.length === 3, `${rentLines.length} lines`)
        check('receivable debited', rentLines.find((l) => l.accountCode === '1140')?.debit === 27000)
        check('rent income credited 25000', rentLines.find((l) => l.accountCode === '4010')?.credit === 25000)
        check('service income credited 2000', rentLines.find((l) => l.accountCode === '4020')?.credit === 2000)
        check('journal lines carry property dimension', rentLines.every((l) => l.propertyId))

        await call(s, 'POST', '/api/payment/collect', {
            body: { partyId, amount: 30000, method: 'bkash', reference: 'TRX-77' },
        })
        const payJournals = await db.collection('journalentries').find({ refType: 'payment' }).toArray()
        check('payment journal posted', payJournals.length === 2, `got ${payJournals.length}`)
        const collectJ = payJournals[1]
        check('mobile banking debited', collectJ.lines.find((l) => l.accountCode === '1130')?.debit === 30000)
        check('receivable credited', collectJ.lines.find((l) => l.accountCode === '1140')?.credit > 0)

        console.log('\n--- 4. Expense posting')
        const salaryAcc = await db.collection('accounts').findOne({ systemKey: 'salaryExpense' })
        const expense = await call(s, 'POST', '/api/accounting/expense/create', {
            body: {
                title: 'Guard salary January', titleBn: 'দারোয়ানের বেতন জানুয়ারি',
                accountId: String(salaryAcc._id), amount: 12000, propertyId: propId,
                date: '2026-01-31', method: 'cash',
            },
        })
        check('expense created', expense.status === 201, `got ${expense.status}`)
        const expJournal = await db.collection('journalentries').findOne({ refType: 'expense' })
        check('expense journal balanced', expJournal.totalDebit === expJournal.totalCredit)
        check('salary expense debited', expJournal.lines.find((l) => l.accountCode === '5030')?.debit === 12000)
        check('cash credited', expJournal.lines.find((l) => l.accountCode === '1110')?.credit === 12000)

        const incomeAcc = await db.collection('accounts').findOne({ systemKey: 'rentIncome' })
        const wrongAcc = await call(s, 'POST', '/api/accounting/expense/create', {
            headers: { 'x-lang': 'en' },
            body: { title: 'x', accountId: String(incomeAcc._id), amount: 100 },
        })
        check('expense on an income account rejected', wrongAcc.status === 400, `got ${wrongAcc.status}`)
        const groupAcc = await db.collection('accounts').findOne({ code: '5000' })
        const groupExp = await call(s, 'POST', '/api/accounting/expense/create', {
            headers: { 'x-lang': 'en' },
            body: { title: 'x', accountId: String(groupAcc._id), amount: 100 },
        })
        check('expense on a group account rejected', groupExp.status === 400, `got ${groupExp.status}`)

        const unpaidExp = await call(s, 'POST', '/api/accounting/expense/create', {
            body: { title: 'Lift repair bill', accountId: String(salaryAcc._id), amount: 8000, isPaid: false },
        })
        const payableJ = await db.collection('journalentries').find({ refType: 'expense' }).toArray()
        check('unpaid expense credits Accounts Payable',
            payableJ[1].lines.find((l) => l.accountCode === '2110')?.credit === 8000,
            JSON.stringify(payableJ[1].lines.map((l) => l.accountCode)))

        console.log('\n--- 5. Booking journal')
        const buyer = await call(s, 'POST', '/api/party/create', { body: { name: 'Kamal', type: ['buyer'], phone: '01799999999' } })
        const booking = await call(s, 'POST', '/api/pack/booking/create', {
            body: {
                unitId: units[1]._id, partyId: buyer.body.data._id,
                salePrice: 5000000, downPayment: 1000000, installmentCount: 10,
                downPaymentMethod: 'bank', bookingDate: '2026-02-01',
            },
        })
        check('booking created', booking.status === 201, `got ${booking.status}`)
        const bookJ = await db.collection('journalentries').findOne({ refType: 'booking' })
        check('booking journal balanced', bookJ.totalDebit === bookJ.totalCredit)
        check('sales income credited 5000000', bookJ.lines.find((l) => l.accountCode === '4040')?.credit === 5000000)
        const downJ = await db.collection('journalentries').find({ refType: 'payment' }).toArray()
        const lastDown = downJ[downJ.length - 1]
        check('down payment credits receivable (not advance)',
            lastDown.lines.find((l) => l.accountCode === '1140')?.credit === 1000000,
            JSON.stringify(lastDown.lines.map((l) => `${l.accountCode}:${l.debit}/${l.credit}`)))

        console.log('\n--- 6. Every journal entry is balanced')
        const allJournals = await db.collection('journalentries').find({}).toArray()
        const unbalanced = allJournals.filter((j) => Math.abs(j.totalDebit - j.totalCredit) > 0.01)
        check(`all ${allJournals.length} journal entries balanced`, unbalanced.length === 0,
            JSON.stringify(unbalanced.map((j) => j.code)))
        check('every entry has at least 2 lines', allJournals.every((j) => j.lines.length >= 2))
        check('no line has both debit and credit',
            allJournals.every((j) => j.lines.every((l) => !(l.debit > 0 && l.credit > 0))))

        console.log('\n--- 7. Unbalanced manual entry is rejected')
        const bankAcc = await db.collection('accounts').findOne({ systemKey: 'bank' })
        const badJv = await call(s, 'POST', '/api/accounting/journal/create', {
            headers: { 'x-lang': 'en' },
            body: {
                narration: 'Bad entry',
                lines: [
                    { accountId: String(cashAcc._id), debit: 1000 },
                    { accountId: String(bankAcc._id), credit: 900 },
                ],
            },
        })
        check('unbalanced manual entry rejected', badJv.status === 400, `got ${badJv.status}`)
        check('rejection message shows both totals', (badJv.body?.message || '').includes('1000'), badJv.body?.message)
        const oneLine = await call(s, 'POST', '/api/accounting/journal/create', {
            headers: { 'x-lang': 'en' },
            body: { narration: 'x', lines: [{ accountId: String(cashAcc._id), debit: 100 }] },
        })
        check('single-line entry rejected', oneLine.status === 400, `got ${oneLine.status}`)
        const goodJv = await call(s, 'POST', '/api/accounting/journal/create', {
            body: {
                narration: 'Cash moved to bank', narrationBn: 'নগদ থেকে ব্যাংকে',
                lines: [
                    { accountId: String(bankAcc._id), debit: 5000 },
                    { accountId: String(cashAcc._id), credit: 5000 },
                ],
            },
        })
        check('balanced manual entry accepted', goodJv.status === 201, `got ${goodJv.status}`)

        console.log('\n--- 8. Trial balance')
        const tb = await call(s, 'GET', '/api/report/trial-balance')
        check('trial balance returns 200', tb.status === 200, `got ${tb.status}`)
        check('TRIAL BALANCE IS BALANCED', tb.body?.data?.balanced === true,
            `debit ${tb.body?.data?.totalDebit} vs credit ${tb.body?.data?.totalCredit}`)
        check('difference is zero', tb.body?.data?.difference === 0, `got ${tb.body?.data?.difference}`)
        check('trial balance lists accounts', (tb.body?.data?.rows || []).length > 3)

        console.log('\n--- 9. Profit & Loss')
        const pl = await call(s, 'GET', '/api/report/profit-loss')
        check('P&L returns 200', pl.status === 200, `got ${pl.status}`)
        check('rent income appears', pl.body?.data?.income?.some((r) => r.code === '4010'))
        check('sales income appears', pl.body?.data?.income?.some((r) => r.code === '4040'))
        check('salary expense appears', pl.body?.data?.expense?.some((r) => r.code === '5030'))
        check('advance is NOT income', !pl.body?.data?.income?.some((r) => r.code === '2120'))
        check('net profit = income - expense',
            pl.body?.data?.netProfit === pl.body?.data?.totalIncome - pl.body?.data?.totalExpense)
        check('margin computed', pl.body?.data?.margin !== undefined)

        console.log('\n--- 10. Balance Sheet — the accounting identity')
        const bs = await call(s, 'GET', '/api/report/balance-sheet')
        check('balance sheet returns 200', bs.status === 200, `got ${bs.status}`)
        check('ASSETS = LIABILITIES + EQUITY', bs.body?.data?.balanced === true,
            `assets ${bs.body?.data?.totalAssets} vs L+E ${bs.body?.data?.totalLiabilities + bs.body?.data?.totalEquity}`)
        check('difference is zero', bs.body?.data?.difference === 0, `got ${bs.body?.data?.difference}`)
        check('security deposit sits under liabilities',
            bs.body?.data?.liabilities?.some((r) => r.code === '2130'))
        check('current earnings folded into equity',
            bs.body?.data?.equity?.some((r) => r.isComputed))

        console.log('\n--- 11. P&L net profit ties to the balance sheet')
        const earnings = bs.body?.data?.equity?.find((r) => r.isComputed)?.amount
        check('balance sheet earnings === P&L net profit', earnings === pl.body?.data?.netProfit,
            `${earnings} vs ${pl.body?.data?.netProfit}`)

        console.log('\n--- 12. Cash book')
        const cb = await call(s, 'GET', '/api/report/cash-book')
        check('cash book returns 200', cb.status === 200, `got ${cb.status}`)
        check('cash book has rows', (cb.body?.data?.rows || []).length > 0)
        check('running balance present', cb.body?.data?.rows?.every((r) => r.balance !== undefined))
        check('closing balance = inflow - outflow',
            cb.body?.data?.closingBalance === cb.body?.data?.totalInflow - cb.body?.data?.totalOutflow,
            `${cb.body?.data?.closingBalance}`)

        console.log('\n--- 13. Per-property NOI')
        const noi = await call(s, 'GET', '/api/report/property-noi')
        check('NOI returns 200', noi.status === 200, `got ${noi.status}`)
        check('property resolved by name', Boolean(noi.body?.data?.[0]?.property?.name), JSON.stringify(noi.body?.data?.[0]))
        check('NOI = income - expense', noi.body?.data?.[0]?.noi === noi.body?.data?.[0]?.income - noi.body?.data?.[0]?.expense)
        check('salary expense counted against the property', noi.body?.data?.[0]?.expense >= 12000,
            `got ${noi.body?.data?.[0]?.expense}`)

        console.log('\n--- 14. Monthly trend (Phase 6 forecast input)')
        const trend = await call(s, 'GET', '/api/report/monthly-trend?months=12')
        check('trend returns 200', trend.status === 200, `got ${trend.status}`)
        check('trend has month buckets', (trend.body?.data || []).length > 0, `got ${trend.body?.data?.length}`)
        check('each bucket has income/expense/netProfit',
            trend.body?.data?.every((r) => r.income !== undefined && r.expense !== undefined && r.netProfit !== undefined))

        console.log('\n--- 15. Cancelling a payment reverses the journal too')
        const payments = await db.collection('payments').find({ method: 'bkash' }).toArray()
        const beforeTb = await call(s, 'GET', '/api/report/trial-balance')
        const cancelPay = await call(s, 'POST', `/api/payment/cancel/${payments[0]._id}`, {
            headers: { 'x-lang': 'en' }, body: { reason: 'wrong entry' },
        })
        check('payment cancelled', cancelPay.status === 200, `got ${cancelPay.status}`)
        const reversals = await db.collection('journalentries').find({ reversalOf: { $ne: null } }).toArray()
        check('a reversal journal was posted', reversals.length === 1, `got ${reversals.length}`)
        check('original journal marked cancelled',
            (await db.collection('journalentries').findOne({ _id: reversals[0].reversalOf }))?.status === 'cancelled')
        const afterTb = await call(s, 'GET', '/api/report/trial-balance')
        check('trial balance still balanced after reversal', afterTb.body?.data?.balanced === true,
            `diff ${afterTb.body?.data?.difference}`)
        const afterBs = await call(s, 'GET', '/api/report/balance-sheet')
        check('balance sheet still balanced after reversal', afterBs.body?.data?.balanced === true,
            `diff ${afterBs.body?.data?.difference}`)

        console.log('\n--- 16. Party ledger still ties out')
        const integrity = await call(s, 'GET', '/api/ledger/integrity')
        check('all party balances match their ledgers', integrity.body?.data?.healthy === true,
            JSON.stringify(integrity.body?.data?.mismatches))

        console.log('\n--- 17. Expense listing + category rollup')
        const expList = await call(s, 'GET', '/api/accounting/expense/all')
        check('expense list returns 200', expList.status === 200, `got ${expList.status}`)
        check('category rollup present', (expList.body?.summary?.byCategory || []).length > 0)
        check('category resolves account name', Boolean(expList.body?.summary?.byCategory?.[0]?.account?.name))
        check('total = 12000 + 8000', expList.body?.summary?.totalAmount === 20000, `got ${expList.body?.summary?.totalAmount}`)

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
