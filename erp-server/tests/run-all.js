// ====== Sob verification suite ekshathe chalay ar mot hishab dey.
//
//   npm run verify
//
// Protita suite nijei ekta in-memory MongoDB replica set tole ar asol server spawn kore,
// tarpor HTTP die chalay. Tai kono external DB lage na — shudhu prothom bar mongod binary
// download hobe (~780MB, cache hoy).
//
// verifyPhase4 / 5 / 89 ASOL Gemini API call kore, tai .env e GEMINI_API_KEY lagbe.
//
// ⚠️ Ei tinta suite ekshathe chalale free tier-er PER-MINUTE limit-e giye thoke.
// Tokhon Gemini 429 dey → cooldown, tarpor Groq-o 429 dey → cooldown, ar chain
// khali hoye 503 ashe. Fail gulo tokhon dekhte code bug-er moto lage, kintu na —
// alada kore chalale oi suite-i 100% pass kore. Tai AI-heavy suite-er AGE
// AI_COOLDOWN_MS opekkha kori. Taratari dekhte chaile: AI_COOLDOWN_MS=0 npm run verify

const { spawnSync } = require('child_process')
const path = require('path')

// ====== [file, label, live AI kina]
const SUITES = [
    ['verifyLanguage.js', 'Reply-language detection (bn / Banglish / en)'],
    ['verifyLedgerModel.js', 'Ledger model — append-only, reversal, balance sync'],
    ['verifyPhase0.js', 'Auth, RBAC, multi-tenant, i18n, pack loader'],
    ['verifyPhase1.js', 'Party, property, unit master data'],
    ['verifyPhase2.js', 'Lease, rent billing, payment allocation, ledger'],
    ['verifyPhase2b.js', 'Booking, installments, maintenance'],
    ['verifyPhase3.js', 'Chart of accounts, double-entry journal, reports'],
    ['verifyPhase4.js', 'AI provider adapter, tool registry, chat, dashboard  [live AI]', true],
    ['verifyPhase5.js', 'NL entry, voice, OCR, approval queue  [live AI]', true],
    ['verifyPhase6.js', 'Forecast, profit variance, RFM, cash flow, insights'],
    ['verifyPhase7.js', 'Fraud detection, expense anomaly, reminders'],
    ['verifyPhase89.js', 'Marketing, multi-agent, workflow automation  [live AI]', true],
    ['verifyPdf.js', 'Bangla PDF generation'],
]

const only = process.argv[2]
const COOLDOWN_MS = process.env.AI_COOLDOWN_MS ? Number(process.env.AI_COOLDOWN_MS) : 75000

// ====== spawnSync-er sathe chole emon block sleep
const sleep = (ms) => {
    if (ms <= 0) return
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

const run = () => {
    let totalPass = 0
    let totalFail = 0
    const results = []

    let ranLiveAi = false

    for (const [file, label, liveAi] of SUITES) {
        if (only && !file.includes(only)) continue

        // ====== Ager AI suite-er quota window ta shesh hote dei
        if (liveAi && ranLiveAi && COOLDOWN_MS > 0) {
            process.stdout.write(`${''.padEnd(24)} (AI cooldown ${COOLDOWN_MS / 1000}s)\n`)
            sleep(COOLDOWN_MS)
        }
        if (liveAi) ranLiveAi = true

        process.stdout.write(`${file.padEnd(24)} `)

        const result = spawnSync(process.execPath, [path.join(__dirname, file)], {
            encoding: 'utf8',
            cwd: path.join(__dirname, '..'),
        })

        const output = `${result.stdout || ''}${result.stderr || ''}`
        const match = output.match(/PASS: (\d+)\s+FAIL: (\d+)/)

        if (!match) {
            console.log('DID NOT REPORT — see output below')
            console.log(output.slice(-2000))
            results.push({ file, label, pass: 0, fail: 1, crashed: true })
            totalFail += 1
            continue
        }

        const passed = Number(match[1])
        const failed = Number(match[2])
        totalPass += passed
        totalFail += failed

        console.log(`PASS: ${String(passed).padStart(3)}   FAIL: ${failed}${failed ? '  ✗' : ''}`)

        if (failed) {
            // ====== Fail korle karon-ta dekhai, na hole khuje ber korte hobe
            const failures = output.split('\n').filter((line) => line.trim().startsWith('- '))
            failures.forEach((line) => console.log(`    ${line.trim()}`))
        }

        results.push({ file, label, pass: passed, fail: failed })
    }

    console.log('\n================================')
    console.log(`TOTAL   PASS: ${totalPass}   FAIL: ${totalFail}`)
    console.log('================================')

    process.exit(totalFail === 0 ? 0 : 1)
}

run()
