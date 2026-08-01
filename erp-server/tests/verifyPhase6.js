// ====== Phase 6 verification — forecast, profit variance, RFM, cash flow, insight feed.
// Engine gulor math alada kore test kori (LLM chara), tarpor HTTP endpoint.
// ⚠️ Hardcode kora jabe na — dekho verifyLedgerModel.js er notun (drive letter case = duita mongoose instance)
const ROOT = require('path').join(__dirname, '..')
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient, ObjectId } = require('mongodb')
const { spawn } = require('child_process')

const oid = (v) => new ObjectId(String(v))
const PORT = 8130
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
    console.log('--- 0. Forecast engine maths (pure, no DB)')
    const fe = require(`${ROOT}\\services\\analytics\\forecastEngine`)

    check('mean works', fe.mean([10, 20, 30]) === 20)
    check('stdDev of identical values is 0', fe.stdDev([5, 5, 5]) === 0)
    check('movingAverage takes the last N', fe.movingAverage([1, 2, 3, 100, 200, 300], 3) === 200)

    const trend = fe.linearTrend([10, 20, 30, 40])
    check('linearTrend finds slope 10', Math.abs(trend.slope - 10) < 0.001, `got ${trend.slope}`)

    const rising = fe.forecast([100, 110, 120, 130, 140, 150], 3)
    check('rising series forecasts upward', rising.points[0] > 150, `got ${rising.points[0]}`)
    check('uses holtLinear without 2 years of data', rising.method === 'holtLinear', rising.method)
    check('forecast never goes negative', fe.forecast([100, 50, 10, 1], 5).points.every((p) => p >= 0))

    const tiny = fe.forecast([100], 3)
    check('single point falls back to average', tiny.method === 'average', tiny.method)
    check('low confidence flagged on thin history', tiny.confidence <= 0.3, `got ${tiny.confidence}`)
    check('empty series handled', fe.forecast([], 3).method === 'none')

    // ====== 2 bochor mashik data, sposhto seasonality
    const seasonal = []
    for (let year = 0; year < 3; year += 1) {
        for (let m = 0; m < 12; m += 1) {
            seasonal.push(1000 + m * 50 + (m === 6 ? 800 : 0))
        }
    }
    const hw = fe.forecast(seasonal, 12)
    check('long seasonal history uses holtWinters', hw.method === 'holtWinters', hw.method)
    check('holtWinters reproduces the July spike',
        hw.points[6] > hw.points[5] + 400, `${hw.points[5]} → ${hw.points[6]}`)

    const band = fe.forecastWithBand([100, 120, 110, 130, 125, 140], 3)
    check('confidence band produced', band.band.length === 3)
    check('band widens further out', band.band[2].high - band.band[2].low >= band.band[0].high - band.band[0].low)
    check('band low never negative', band.band.every((b) => b.low >= 0))

    const bt = fe.backtest([100, 110, 120, 130, 140, 150, 160, 170, 180], 3)
    check('backtest returns a MAPE', bt && bt.mape !== null, JSON.stringify(bt))
    check('backtest compares against naive', bt && bt.naiveMape !== null)
    check('trend model beats naive on a trending series', bt?.beatsNaive === true,
        `model ${bt?.mape}% vs naive ${bt?.naiveMape}%`)

    check('growthRate computes percent change', fe.growthRate([100, 125]) === 25, `got ${fe.growthRate([100, 125])}`)

    console.log('\n--- 0b. RFM quintile scorer')
    const rfm = require(`${ROOT}\\services\\analytics\\rfmEngine`)
    const scorer = rfm.scoreQuintiles([10, 20, 30, 40, 50, 60, 70, 80, 90, 100])
    check('lowest value scores 1', scorer(10) === 1, `got ${scorer(10)}`)
    check('highest value scores 5', scorer(100) === 5, `got ${scorer(100)}`)
    const flat = rfm.scoreQuintiles([5, 5, 5, 5])
    check('identical values all score 3', flat(5) === 3, `got ${flat(5)}`)
    check('behaviourScore is 100 when always on time',
        rfm.behaviourScore({ onTime: 10, late: 0, averageDelayDays: 0 }) === 100)
    check('behaviourScore drops with lateness',
        rfm.behaviourScore({ onTime: 5, late: 5, averageDelayDays: 15 }) < 50,
        `got ${rfm.behaviourScore({ onTime: 5, late: 5, averageDelayDays: 15 })}`)
    check('behaviourScore null with no history', rfm.behaviourScore({ onTime: 0, late: 0 }) === null)

    console.log('\nStarting in-memory replica set...')
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    const uri = replSet.getUri('erp_p6')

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
        const db = mongo.db('erp_p6')

        const s = makeSession()
        await call(s, 'POST', '/api/auth/signup', {
            body: { organizationName: 'রহিম প্রপার্টিজ', fullName: 'Rahim', email: 'a@a.com', password: 'secret123', language: 'bn' },
        })
        const u = await db.collection('users').findOne({ email: 'a@a.com' })
        await call(s, 'POST', '/api/auth/verify-otp', { body: { email: 'a@a.com', otp: u.otp } })

        // ====== Seed: 2 tenant, 8 unit, lease, 4 mash bill, kichu adaay, kichu bokeya
        const karim = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Abdul Karim', nameBn: 'আব্দুল করিম', type: ['tenant'], phone: '01711111111' },
        })
        const jamal = await call(s, 'POST', '/api/party/create', {
            body: { name: 'Jamal Mia', nameBn: 'জামাল মিয়া', type: ['tenant'], phone: '01722222222' },
        })
        const prop = await call(s, 'POST', '/api/pack/property/create', {
            body: { name: 'Rahim Tower', nameBn: 'রহিম টাওয়ার', floors: 4, defaultServiceCharge: 2000 },
        })
        const propId = prop.body.data._id
        await call(s, 'POST', '/api/pack/unit/bulk-create', {
            body: { propertyId: propId, fromFloor: 1, toFloor: 4, unitsPerFloor: 2, rent: 25000 },
        })
        const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()

        await call(s, 'POST', '/api/pack/lease/create', {
            body: { unitId: units[0]._id, partyId: karim.body.data._id, startDate: '2026-03-01', endDate: '2027-02-28', rent: 25000, serviceCharge: 2000 },
        })
        // ====== Jamal-er lease shiggiri shesh — vacancy risk-er jonno
        await call(s, 'POST', '/api/pack/lease/create', {
            body: { unitId: units[1]._id, partyId: jamal.body.data._id, startDate: '2026-03-01', endDate: '2026-09-15', rent: 30000, serviceCharge: 2000 },
        })
        for (const month of ['2026-04', '2026-05', '2026-06', '2026-07']) {
            await call(s, 'POST', '/api/pack/rent/generate-monthly', { body: { month } })
        }
        // ====== Karim niyomito dey, Jamal dey na
        await call(s, 'POST', '/api/payment/collect', {
            body: { partyId: karim.body.data._id, amount: 81000, method: 'bkash', date: '2026-06-05' },
        })
        // ====== Duita unit onek din khali
        await db.collection('units').updateMany(
            { _id: { $in: [units[4]._id, units[5]._id] } },
            { $set: { vacantSince: new Date(Date.now() - 150 * 24 * 60 * 60 * 1000) } }
        )
        // ====== Khoroch — shesh mash e spike
        const salaryAcc = await db.collection('accounts').findOne({ systemKey: 'salaryExpense' })
        for (const [date, amount] of [['2026-04-28', 12000], ['2026-05-28', 12000], ['2026-06-28', 12500], ['2026-07-28', 45000]]) {
            await call(s, 'POST', '/api/accounting/expense/create', {
                body: { title: 'Staff salary', accountId: String(salaryAcc._id), amount, date, propertyId: propId },
            })
        }

        console.log('\n--- 1. Idle unit engine')
        const opportunities = await call(s, 'GET', '/api/ai/analysis/opportunities')
        check('opportunities returns 200', opportunities.status === 200, `got ${opportunities.status}`)
        const idle = opportunities.body?.data?.idleUnits
        check('2 idle units found', idle?.count === 2, `got ${idle?.count}`)
        check('rent lost computed from days vacant', idle?.totalRentLost > 200000, `got ${idle?.totalRentLost}`)
        check('monthly loss rate = sum of rents', idle?.monthlyLossRate === 50000, `got ${idle?.monthlyLossRate}`)
        check('each unit shows days vacant', idle?.units?.every((unit) => unit.daysVacant >= 150))

        console.log('\n--- 2. Vacancy forecast with renewal probability')
        const forecastRes = await call(s, 'GET', '/api/ai/analysis/forecast')
        check('forecast returns 200', forecastRes.status === 200, `got ${forecastRes.status}`)
        const vacancy = forecastRes.body?.data?.vacancy
        check('lease ending soon detected', vacancy?.count >= 1, `got ${vacancy?.count}`)
        check('renewal probability between 0 and 1',
            vacancy?.leases?.every((l) => l.renewalProbability > 0 && l.renewalProbability < 1))
        check('rent at risk computed', vacancy?.totalRentAtRisk > 0, `got ${vacancy?.totalRentAtRisk}`)
        check('collection history present', (forecastRes.body?.data?.collection?.history || []).length === 4,
            `got ${forecastRes.body?.data?.collection?.history?.length}`)
        check('collection forecast produced', (forecastRes.body?.data?.collection?.forecast?.points || []).length === 3)

        console.log('\n--- 3. Profit variance — "লাভ কম কেন?"')
        const profit = await call(s, 'GET', '/api/ai/analysis/profit?month=2026-07')
        check('profit analysis returns 200', profit.status === 200, `got ${profit.status}`)
        const analysis = profit.body?.data
        check('compares July against June', analysis?.previousMonth === '2026-06', analysis?.previousMonth)
        check('verdict computed', ['declined', 'improved', 'flat'].includes(analysis?.verdict), analysis?.verdict)
        check('drivers listed', (analysis?.drivers || []).length > 0)
        check('driver impacts sum to the profit change',
            Math.abs(analysis.drivers.reduce((sum, d) => sum + d.profitImpact, 0) - analysis.profitChange) < 1,
            `sum ${analysis.drivers.reduce((sum, d) => sum + d.profitImpact, 0)} vs change ${analysis.profitChange}`)
        check('salary spike shows as a hurting driver',
            analysis.hurting?.some((d) => d.code === '5030'), JSON.stringify(analysis.hurting?.map((d) => d.code)))
        check('share of decline computed', analysis.hurting?.every((d) => d.shareOfDecline !== undefined))
        check('shares add to about 100', Math.abs(analysis.hurting.reduce((s2, d) => s2 + d.shareOfDecline, 0) - 100) < 1,
            `got ${analysis.hurting.reduce((s2, d) => s2 + d.shareOfDecline, 0)}`)

        console.log('\n--- 4. Cash flow projection')
        const cashflow = await call(s, 'GET', '/api/ai/analysis/cashflow')
        check('cashflow returns 200', cashflow.status === 200, `got ${cashflow.status}`)
        const cf = cashflow.body?.data
        check('3 horizons projected', (cf?.projections || []).length === 3, `got ${cf?.projections?.length}`)
        check('horizons are 15/30/90', cf?.projections?.map((p) => p.days).join(',') === '15,30,90')
        check('collection rate derived from history', cf?.collectionRate > 0 && cf?.collectionRate <= 100,
            `got ${cf?.collectionRate}`)
        check('expected inflow is discounted by collection rate',
            cf.projections[2].expectedInflow <= cf.projections[2].grossReceivableDue,
            `${cf.projections[2].expectedInflow} vs ${cf.projections[2].grossReceivableDue}`)
        check('closing = opening + in - out',
            cf.projections[0].projectedClosing === cf.projections[0].opening + cf.projections[0].expectedInflow - cf.projections[0].expectedOutflow)
        check('runway computed', cf?.runwayDays !== null)

        console.log('\n--- 5. Tenant segmentation (RFM)')
        const segments = await call(s, 'GET', '/api/ai/analysis/segments')
        check('segments returns 200', segments.status === 200, `got ${segments.status}`)
        check('both tenants segmented', (segments.body?.data?.segments || []).length === 2,
            `got ${segments.body?.data?.segments?.length}`)
        check('every tenant has an RFM score', segments.body?.data?.segments?.every((row) => row.rfmScore?.length === 3))
        const jamalSeg = segments.body?.data?.segments?.find((row) => row.name === 'Jamal Mia')
        check('non-paying tenant has no payment count', jamalSeg?.paymentCount === 0, `got ${jamalSeg?.paymentCount}`)
        check('non-paying tenant carries a due', jamalSeg?.dueBalance > 0, `got ${jamalSeg?.dueBalance}`)
        check('segment persisted on the party doc',
            Boolean((await db.collection('parties').findOne({ name: 'Jamal Mia' }))?.segment))
        check('behaviour score persisted',
            (await db.collection('parties').findOne({ name: 'Jamal Mia' }))?.paymentBehaviourScore !== undefined)

        console.log('\n--- 6. Insight feed — detectors + taka sorting')
        const refreshed = await call(s, 'POST', '/api/ai/insight/refresh', { headers: { 'x-lang': 'en' } })
        check('refresh returns 200', refreshed.status === 200, `got ${refreshed.status}`)
        check('insights generated', refreshed.body?.data?.count > 0, `got ${refreshed.body?.data?.count}`)
        const insights = refreshed.body?.data?.insights || []
        console.log(`      → ${insights.map((i) => `${i.type}:৳${i.impactAmount}`).join('  ')}`)
        check('sorted by taka impact descending',
            insights.every((row, i) => i === 0 || insights[i - 1].impactAmount >= row.impactAmount))
        check('idle unit detected', insights.some((row) => row.type === 'idleUnit'))
        check('rent arrears detected', insights.some((row) => row.type === 'rentArrears'))
        check('expense spike detected', insights.some((row) => row.type === 'expenseSpike'),
            insights.map((i) => i.type).join(','))
        check('every insight carries evidence', insights.every((row) => (row.evidence || []).length > 0))
        check('every insight suggests actions', insights.every((row) => (row.suggestedActions || []).length > 0))
        check('every insight has a taka impact', insights.every((row) => row.impactAmount > 0))
        check('evidence links to real documents',
            insights.find((r) => r.type === 'idleUnit')?.evidence?.every((e) => e.docId))

        console.log('\n--- 7. Refresh is idempotent (one per type per day)')
        const before = await db.collection('aiinsights').countDocuments()
        await call(s, 'POST', '/api/ai/insight/refresh')
        const after = await db.collection('aiinsights').countDocuments()
        check('re-running does not duplicate', before === after, `${before} → ${after}`)

        console.log('\n--- 8. Insight feed endpoint + status flow')
        const feed = await call(s, 'GET', '/api/ai/insight/all')
        check('feed returns 200', feed.status === 200, `got ${feed.status}`)
        check('total impact summarised', feed.body?.summary?.totalImpact > 0)
        const first = feed.body?.data?.[0]
        const ack = await call(s, 'PUT', `/api/ai/insight/status/${first._id}`, {
            headers: { 'x-lang': 'en' }, body: { status: 'acknowledged' },
        })
        check('acknowledge works', ack.status === 200 && ack.body?.data?.status === 'acknowledged')
        const dismissed = await call(s, 'PUT', `/api/ai/insight/status/${first._id}`, {
            headers: { 'x-lang': 'en' }, body: { status: 'dismissed', reason: 'already handled' },
        })
        check('dismiss works', dismissed.body?.data?.status === 'dismissed')
        const afterDismiss = await call(s, 'GET', '/api/ai/insight/all')
        check('dismissed insight leaves the default feed',
            !(afterDismiss.body?.data || []).some((row) => String(row._id) === String(first._id)))
        const badStatus = await call(s, 'PUT', `/api/ai/insight/status/${first._id}`, {
            headers: { 'x-lang': 'en' }, body: { status: 'nonsense' },
        })
        check('invalid status rejected', badStatus.status === 400, `got ${badStatus.status}`)

        console.log('\n--- 9. Everything here works with AI switched off')
        await db.collection('tenants').updateOne({}, { $set: { aiEnabled: false } })
        const noAiInsights = await call(s, 'POST', '/api/ai/insight/refresh')
        check('insight generation works without AI', noAiInsights.status === 200, `got ${noAiInsights.status}`)
        const noAiProfit = await call(s, 'GET', '/api/ai/analysis/profit')
        check('profit analysis works without AI', noAiProfit.status === 200, `got ${noAiProfit.status}`)
        const noAiCash = await call(s, 'GET', '/api/ai/analysis/cashflow')
        check('cash flow works without AI', noAiCash.status === 200, `got ${noAiCash.status}`)
        const explainBlocked = await call(s, 'GET', `/api/ai/insight/explain/${first._id}`, { headers: { 'x-lang': 'en' } })
        check('only the LLM explanation is unavailable', explainBlocked.status === 503 || explainBlocked.status === 429,
            `got ${explainBlocked.status}`)

        console.log('\n--- 10. Books still tie out')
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
