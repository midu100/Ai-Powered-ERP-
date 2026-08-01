// ====== Client end-to-end: server + client chalu kore, browser die login kore,
// asol data seed kore, tarpor screenshot ney. UI sotti-i render hoy kina — seta
// build pass korle jana jay na, chokhe dekhte hoy.
// ⚠️ .cjs — erp-client package.json e "type": "module", tai .js hole ei file ta
// ES module hisebe chole ar require() kaj kore na.
//
// Path gulo __dirname theke — hardcode korle repo sorale bhangbe, ar Windows-e
// drive letter-er case na mille require() duita alada module instance banay.
const path = require('path')
const CLIENT = path.join(__dirname, '..')
const SERVER = path.join(CLIENT, '..', 'erp-server')
const OUT = path.join(__dirname, 'shots')

// ====== mongodb-memory-server / puppeteer / mongodb server-er dependency,
// client-e alada kore install kora hoy nai
const { MongoMemoryReplSet } = require(path.join(SERVER, 'node_modules', 'mongodb-memory-server'))
const { MongoClient } = require(path.join(SERVER, 'node_modules', 'mongodb'))
const puppeteer = require(path.join(SERVER, 'node_modules', 'puppeteer'))
const { spawn } = require('child_process')
const fs = require('fs')

const API_PORT = 8140
const WEB_PORT = 3040
const API = `http://localhost:${API_PORT}`
const WEB = `http://localhost:${WEB_PORT}`

const waitFor = async (url, attempts = 90) => {
    for (let i = 0; i < attempts; i += 1) {
        try {
            const res = await fetch(url)
            if (res.status < 500) return true
        } catch {}
        await new Promise((r) => setTimeout(r, 500))
    }
    return false
}

const run = async () => {
    console.log('Starting in-memory replica set…')
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    const uri = replSet.getUri('erp_ui')

    const server = spawn('node', ['index.js'], {
        cwd: SERVER,
        env: { ...process.env, DB_STRING: uri, PORT: String(API_PORT), NODE_ENV: 'development',
               DEFAULT_LANGUAGE: 'bn', ACTIVE_PACK: 'realEstate', JWT_SECRET: 'ui_secret',
               CLIENT_URL: WEB, SMTP_USER: '', SMTP_PASS: '', DISABLE_CRON: 'true' },
    })
    const serverLogs = []
    server.stdout.on('data', (d) => serverLogs.push(d.toString()))
    server.stderr.on('data', (d) => serverLogs.push(d.toString()))

    const client = spawn('npm', ['run', 'dev', '--', '--port', String(WEB_PORT), '--strictPort', '--force'], {
        cwd: CLIENT,
        shell: true,
        env: { ...process.env, VITE_API_BASE_URL: API },
    })
    const clientLogs = []
    client.stdout.on('data', (d) => clientLogs.push(d.toString()))
    client.stderr.on('data', (d) => clientLogs.push(d.toString()))

    const cleanup = async () => {
        server.kill()
        try { process.kill(client.pid) } catch {}
        // ====== npm run dev shell wrapper — child vite process-o marte hobe
        try { spawn('taskkill', ['/pid', String(client.pid), '/T', '/F'], { shell: true }) } catch {}
        await replSet.stop()
    }

    try {
        if (!(await waitFor(`${API}/`))) throw new Error(`server did not start:\n${serverLogs.join('')}`)
        console.log('  server up')
        if (!(await waitFor(WEB))) throw new Error(`client did not start:\n${clientLogs.join('')}`)
        console.log('  client up')

        // ====== Data seed — server-er nijer seed script chalai, ei test-e
        // alada kore seed likhi na. Duita jaigha-y duita seed thakle ekta te
        // booking thake arek tay thake na, ar screenshot bhul chhobi dekhay.
        await new Promise((resolve, reject) => {
            const seed = spawn('node', ['services/seed.js', '--reset'], {
                cwd: SERVER,
                env: { ...process.env, DB_STRING: uri, SEED_BASE_URL: API },
            })
            const out = []
            seed.stdout.on('data', (d) => out.push(d.toString()))
            seed.stderr.on('data', (d) => out.push(d.toString()))
            seed.on('close', (code) =>
                code === 0 ? resolve() : reject(new Error(`seed failed:\n${out.join('')}`))
            )
        })
        console.log('  data seeded')

        const jar = {}
        const api = async (method, path, body) => {
            const res = await fetch(`${API}/api${path}`, {
                method,
                headers: {
                    'Content-Type': 'application/json',
                    ...(Object.keys(jar).length
                        ? { Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }
                        : {}),
                },
                body: body ? JSON.stringify(body) : undefined,
            })
            ;(res.headers.getSetCookie?.() || []).forEach((raw) => {
                const [pair] = raw.split(';')
                const idx = pair.indexOf('=')
                jar[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim()
            })
            return res.json()
        }

        const mongo = await MongoClient.connect(uri)
        const db = mongo.db('erp_ui')

        // ====== Approval inbox khali thakle oi page-er screenshot theke kichu
        // jana jay na — ekta NL entry draft banai
        await api('POST', '/auth/signin', { email: 'admin@erp.com', password: 'admin1234' })
        await api('POST', '/ai/entry/text', {
            text: '৩-এ ফ্ল্যাট জামাল মিয়াকে ২৮০০০ টাকা মাসিক ভাড়ায় দিলাম, ১ মাসের অ্যাডভান্স',
        }).catch(() => {})

        // ====== Browser
        fs.mkdirSync(OUT, { recursive: true })
        const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] })
        const page = await browser.newPage()
        await page.setViewport({ width: 1440, height: 950, deviceScaleFactor: 1 })

        const consoleErrors = []
        page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text())
        })
        page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`))

        // ====== App theke kon kon API call jachhe — click-er AGE bosate hobe
        page.on('request', (req) => {
            if (req.url().includes('/api/auth/')) console.log(`  → ${req.method()} ${req.url()}`)
        })
        page.on('response', (res) => {
            if (res.url().includes('/api/auth/')) console.log(`  ← ${res.status()} ${res.url()}`)
        })

        // ====== Lekha dekhe button khoja. Test-ta bn ar en dutoi bhasha-y chalate
        // pare, tai duita labelal-i cheshta kori.
        const clickText = async (...labels) => {
            const clicked = await page.evaluate((options) => {
                const buttons = [...document.querySelectorAll('button')]
                const hit = buttons.find((b) => options.some((label) => b.textContent.trim() === label))
                if (hit) hit.click()
                return Boolean(hit)
            }, labels)
            if (!clicked) console.log(`  ! button not found: ${labels.join(' / ')}`)
            await new Promise((r) => setTimeout(r, 1200))
        }

        const shoot = async (name, waitFor) => {
            if (waitFor) {
                try {
                    await page.waitForSelector(waitFor, { timeout: 12000 })
                } catch {
                    console.log(`  ! ${name}: selector "${waitFor}" not found`)
                }
            }
            await new Promise((r) => setTimeout(r, 1400))
            await page.screenshot({ path: path.join(OUT, `${name}.png`) })
            console.log(`  shot: ${name}`)
        }

        await page.goto(WEB, { waitUntil: 'networkidle0' })
        await shoot('01-login', 'input[type=email]')

        // ====== Login page-er onno duita chehara: English, ar signup (dan pasher
        // panel tokhon ulta kotha bole). Egulo alada kore na dekhle bhanga thakleo
        // jana jabe na — login-e bug mane keu dhukte-i parbe na.
        await clickText('EN', 'EN')
        await shoot('01b-login-english')
        await clickText('Create account', 'নতুন অ্যাকাউন্ট')
        await shoot('01c-signup')
        await clickText('Sign in', 'লগইন')
        await clickText('বাংলা', 'বাংলা')

        await page.type('input[type=email]', 'admin@erp.com')
        await page.type('input[type=password]', 'admin1234')
        await page.click('button[type=submit]')
        await page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {})

        // ====== Cookie sotti-i boshlo kina, ar profile call-e ki hocche
        const jarNow = await page.cookies(API)
        console.log('  cookies:', jarNow.map((c) => `${c.name} sameSite=${c.sameSite} domain=${c.domain}`).join(' | ') || '(none)')
        const probe = await page.evaluate(async (api) => {
            const res = await fetch(`${api}/api/auth/profile`, { credentials: 'include' })
            return { status: res.status, body: (await res.json())?.message }
        }, API)
        console.log('  profile probe:', JSON.stringify(probe))

        await shoot('02-dashboard', 'main')

        // ====== Protita nav destination. Ekta-o baad dile oi page-ta bhanga
        // obosthay chup kore boshe thakbe — build ba console error dekhabe na.
        const PAGES = [
            ['03-properties', '/properties'],
            ['04-units', '/units'],
            ['05-leases', '/leases'],
            ['06-rent', '/rent'],
            ['07-bookings', '/bookings'],
            ['08-installments', '/installments'],
            ['09-maintenance', '/maintenance'],
            ['10-parties', '/parties'],
            ['11-payments', '/payments'],
            ['12-expense', '/expense'],
            ['13-accounting', '/accounting'],
            ['14-reports', '/reports'],
            ['15-insights', '/ai/insights'],
            ['16-approvals', '/ai/actions'],
            ['17-reminders', '/reminders'],
            ['18-automation', '/automation'],
            ['19-marketing', '/marketing'],
            ['20-settings', '/settings'],
        ]

        for (const [name, route] of PAGES) {
            await page.goto(`${WEB}${route}`, { waitUntil: 'networkidle0' })
            await shoot(name, 'main')
        }

        // ====== Modal gulo. Ei form gulo alada component e (components/forms/) —
        // page render hoye gele-o form ta bhanga thakte pare, tai kholе dekhi.
        const MODALS = [
            ['27-form-property', '/properties', 'নতুন ভবন', 'New building'],
            ['28-form-lease', '/leases', 'নতুন চুক্তি', 'New lease'],
            ['29-form-booking', '/bookings', 'নতুন বুকিং', 'New booking'],
            ['30-form-ticket', '/maintenance', 'নতুন কাজ', 'New ticket'],
            ['31-form-party', '/parties', 'নতুন ব্যক্তি / প্রতিষ্ঠান', 'New person / company'],
            ['32-form-expense', '/expense', 'নতুন খরচ', 'New expense'],
            ['33-form-payment', '/payments', 'টাকা নিন', 'Collect'],
        ]

        for (const [name, route, bnLabel, enLabel] of MODALS) {
            await page.goto(`${WEB}${route}`, { waitUntil: 'networkidle0' })
            await clickText(bnLabel, enLabel)
            await shoot(name)

            // ====== Modal-er bhitorer field gulo gone dekhi.
            // Screenshot ei ta dhorte pare NA: bondho <select> shudhu selected
            // option dekhay, tai dropdown khali kina chhobi theke bojha jay na.
            // Ekta khali dropdown mane oi form die kichu-i toiri kora jabe na.
            const shape = await page.evaluate(() => {
                const modal = document.querySelector('.shadow-pop')
                if (!modal) return null
                return {
                    inputs: modal.querySelectorAll('input, textarea').length,
                    // ====== disabled select baad — jemon ticket-er unit list
                    // bhoban na bachle ana-i hoy na, seta khali thaka-i thik
                    selects: [...modal.querySelectorAll('select')]
                        .filter((s) => !s.disabled)
                        .map((s) => s.options.length - 1),
                    buttons: modal.querySelectorAll('button').length,
                }
            })

            if (!shape) console.log(`  ! ${name}: modal khuje pai nai`)
            else {
                const empty = shape.selects.filter((count) => count === 0).length
                console.log(
                    `       fields: ${shape.inputs} input, selects [${shape.selects.join(', ')}]` +
                        (empty ? `  ← ${empty} DROPDOWN KHALI` : '')
                )
            }

            // ====== Modal khola thakle porer page-e scroll lock roye jay
            await page.keyboard.press('Escape')
        }

        // ====== Tab-wala page gulo-r bhitorer tab-o dekhi — default tab thik
        // thakleo onno tab bhanga thakte pare
        await page.goto(`${WEB}/accounting`, { waitUntil: 'networkidle0' })
        await clickText('জার্নাল', 'Journal')
        await shoot('21-journal')
        await clickText('রেওয়ামিল', 'Trial balance')
        await shoot('22-trial-balance')

        await page.goto(`${WEB}/reports`, { waitUntil: 'networkidle0' })
        await clickText('স্থিতিপত্র', 'Balance sheet')
        await shoot('23-balance-sheet')
        await clickText('মাসিক ধারা', 'Monthly trend')
        await shoot('24-monthly-trend')

        // ====== Bhasha toggle — English mode-e-o sob thik ache to?
        await page.goto(WEB, { waitUntil: 'networkidle0' })
        await clickText('EN', 'EN')
        await shoot('25-dashboard-english')

        // ====== AI panel
        await page.evaluate(() => {
            const b = [...document.querySelectorAll('header button')].find(
                (x) => x.textContent.includes('AI') || x.textContent.includes('এআই')
            )
            if (b) b.click()
        })
        await shoot('26-ai-panel')

        console.log(`\nconsole errors: ${consoleErrors.length}`)
        consoleErrors.slice(0, 10).forEach((e) => console.log(`   ${e.slice(0, 160)}`))

        await browser.close()
        await mongo.close()
        console.log(`\nScreenshots: ${OUT}`)
    } catch (error) {
        console.log('\nFAILED:', error.message)
        console.log('\n--- client logs ---\n', clientLogs.join('').slice(-2500))
    }

    await cleanup()
    process.exit(0)
}

run()





