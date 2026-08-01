// ====== Phase 0 end-to-end verification
// In-memory MongoDB replica set (transaction support soho) chaliye puro auth flow test kore.
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const { MongoClient } = require('mongodb')
const { spawn } = require('child_process')
const path = require('path')

const SERVER_DIR = require('path').join(__dirname, '..')
const PORT = 8123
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

let cookies = {}

const jar = () =>
    Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join('; ')

const call = async (method, url, { body, headers = {}, useCookie = true } = {}) => {
    const res = await fetch(`${BASE}${url}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(useCookie && Object.keys(cookies).length ? { Cookie: jar() } : {}),
            ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
    })

    const setCookie = res.headers.getSetCookie?.() || []
    setCookie.forEach((raw) => {
        const [pair] = raw.split(';')
        const idx = pair.indexOf('=')
        cookies[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim()
    })

    let json = null
    try {
        json = await res.json()
    } catch {
        json = null
    }

    return { status: res.status, body: json }
}

const waitForServer = async (attempts = 60) => {
    for (let i = 0; i < attempts; i += 1) {
        try {
            const res = await fetch(`${BASE}/`)
            if (res.ok) return true
        } catch {
            // still booting
        }
        await new Promise((r) => setTimeout(r, 500))
    }
    return false
}

const run = async () => {
    console.log('Starting in-memory MongoDB replica set (transaction support)...')
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    const uri = replSet.getUri('erp_test')
    console.log(`  URI: ${uri}\n`)

    const server = spawn('node', ['index.js'], {
        cwd: SERVER_DIR,
        env: {
            ...process.env,
            DB_STRING: uri,
            PORT: String(PORT),
            NODE_ENV: 'development',
            DEFAULT_LANGUAGE: 'bn',
            ACTIVE_PACK: 'realEstate',
            JWT_SECRET: 'verify_secret',
            SMTP_USER: '',
            SMTP_PASS: '',
        },
        shell: false,
    })

    const logs = []
    server.stdout.on('data', (d) => logs.push(d.toString()))
    server.stderr.on('data', (d) => logs.push(d.toString()))

    const cleanup = async () => {
        server.kill()
        await replSet.stop()
    }

    try {
        const up = await waitForServer()
        if (!up) {
            console.log('Server did not start. Logs:\n', logs.join(''))
            await cleanup()
            process.exit(1)
        }

        const mongo = await MongoClient.connect(uri)
        const db = mongo.db('erp_test')

        console.log('--- 1. Signup (tenant + roles + admin user in one transaction)')
        const signup = await call('POST', '/api/auth/signup', {
            headers: { 'x-lang': 'bn' },
            body: {
                organizationName: 'রহিম প্রপার্টিজ',
                fullName: 'Rahim Uddin',
                email: 'rahim@example.com',
                password: 'secret123',
                phone: '01711000000',
                language: 'bn',
            },
        })
        check('signup returns 201', signup.status === 201, `got ${signup.status}`)
        check(
            'signup message is Bangla',
            /[\u0980-\u09FF]/.test(signup.body?.message || ''),
            signup.body?.message
        )
        check('signup response has no password', !('password' in (signup.body?.data || {})))

        const tenantCount = await db.collection('tenants').countDocuments()
        const roleCount = await db.collection('roles').countDocuments()
        const userCount = await db.collection('users').countDocuments()
        check('1 tenant created', tenantCount === 1, `got ${tenantCount}`)
        check('5 system roles created', roleCount === 5, `got ${roleCount}`)
        check('1 user created', userCount === 1, `got ${userCount}`)

        const adminRole = await db.collection('roles').findOne({ key: 'admin' })
        check('admin role has 13 modules', adminRole?.permissions?.length === 13, `got ${adminRole?.permissions?.length}`)

        console.log('\n--- 2. Duplicate signup rejected')
        const dup = await call('POST', '/api/auth/signup', {
            headers: { 'x-lang': 'en' },
            body: {
                organizationName: 'Another Org',
                fullName: 'Someone',
                email: 'rahim@example.com',
                password: 'secret123',
            },
        })
        check('duplicate email returns 400', dup.status === 400, `got ${dup.status}`)
        check('duplicate message in English', dup.body?.message === 'An account with this email already exists', dup.body?.message)
        const tenantAfterDup = await db.collection('tenants').countDocuments()
        check('no orphan tenant created on failed signup', tenantAfterDup === 1, `got ${tenantAfterDup}`)

        console.log('\n--- 3. Validation guards')
        const noEmail = await call('POST', '/api/auth/signup', {
            headers: { 'x-lang': 'en' },
            body: { organizationName: 'X', fullName: 'Y', password: 'secret123' },
        })
        check('missing email returns 400', noEmail.status === 400, `got ${noEmail.status}`)
        const badEmail = await call('POST', '/api/auth/signup', {
            headers: { 'x-lang': 'en' },
            body: { organizationName: 'X', fullName: 'Y', email: 'not-an-email', password: 'secret123' },
        })
        check('invalid email returns 400', badEmail.status === 400, `got ${badEmail.status}`)
        const shortPass = await call('POST', '/api/auth/signup', {
            headers: { 'x-lang': 'en' },
            body: { organizationName: 'X', fullName: 'Y', email: 'new@example.com', password: '123' },
        })
        check('short password returns 400', shortPass.status === 400, `got ${shortPass.status}`)

        console.log('\n--- 4. Login blocked before verification')
        const earlyLogin = await call('POST', '/api/auth/signin', {
            headers: { 'x-lang': 'en' },
            body: { email: 'rahim@example.com', password: 'secret123' },
        })
        check('unverified login returns 403', earlyLogin.status === 403, `got ${earlyLogin.status}`)

        console.log('\n--- 5. OTP verification')
        const userDoc = await db.collection('users').findOne({ email: 'rahim@example.com' })
        check('otp stored on user', Boolean(userDoc?.otp), `otp=${userDoc?.otp}`)

        const wrongOtp = await call('POST', '/api/auth/verify-otp', {
            headers: { 'x-lang': 'en' },
            body: { email: 'rahim@example.com', otp: 1111 === userDoc.otp ? 2222 : 1111 },
        })
        check('wrong otp returns 400', wrongOtp.status === 400, `got ${wrongOtp.status}`)

        const verify = await call('POST', '/api/auth/verify-otp', {
            body: { email: 'rahim@example.com', otp: userDoc.otp },
        })
        check('verify returns 200', verify.status === 200, `got ${verify.status}`)
        check('token cookie set', Boolean(cookies.token), 'no token cookie')
        check('lang cookie set to bn', cookies.lang === 'bn', `got ${cookies.lang}`)

        const afterVerify = await db.collection('users').findOne({ email: 'rahim@example.com' })
        check('user isVerified', afterVerify?.isVerified === true)
        check('otp cleared after verify', !afterVerify?.otp, `otp=${afterVerify?.otp}`)

        console.log('\n--- 6. Profile (user + tenant + permissions + pack navigation)')
        const profile = await call('GET', '/api/auth/profile')
        check('profile returns 200', profile.status === 200, `got ${profile.status}`)
        check('profile has tenant', Boolean(profile.body?.data?.tenant?._id))
        check('profile has permissions', (profile.body?.data?.permissions || []).length === 13, `got ${profile.body?.data?.permissions?.length}`)
        check('profile has navigation (core + pack merged)', (profile.body?.data?.navigation || []).length > 10, `got ${profile.body?.data?.navigation?.length}`)
        check('navigation includes pack screens', (profile.body?.data?.navigation || []).some((n) => n.key === 'properties'))
        check('profile pack is realEstate', profile.body?.data?.pack === 'realEstate', profile.body?.data?.pack)
        check('profile message follows user language (bn)', /[\u0980-\u09FF]/.test(profile.body?.message || ''), profile.body?.message)

        console.log('\n--- 7. Pack route mounted under /api/pack')
        const packPing = await call('GET', '/api/pack/ping')
        check('pack ping returns 200', packPing.status === 200, `got ${packPing.status}`)

        console.log('\n--- 8. Auth guards')
        const savedCookies = { ...cookies }
        cookies = {}
        const noAuthProfile = await call('GET', '/api/auth/profile')
        check('profile without cookie returns 401', noAuthProfile.status === 401, `got ${noAuthProfile.status}`)
        check('401 message defaults to Bangla', /[\u0980-\u09FF]/.test(noAuthProfile.body?.message || ''), noAuthProfile.body?.message)
        const noAuthPack = await call('GET', '/api/pack/ping')
        check('pack route without cookie returns 401', noAuthPack.status === 401, `got ${noAuthPack.status}`)
        cookies = savedCookies

        console.log('\n--- 9. Sign in + Bearer fallback')
        cookies = {}
        const login = await call('POST', '/api/auth/signin', {
            headers: { 'x-lang': 'en' },
            body: { email: 'rahim@example.com', password: 'secret123' },
        })
        check('signin returns 200', login.status === 200, `got ${login.status}`)
        check('signin message in English (explicit header wins over user pref)', login.body?.message === 'Login successful', login.body?.message)
        const bearerToken = login.body?.data?.token
        cookies = {}
        const bearerProfile = await call('GET', '/api/auth/profile', {
            headers: { Authorization: `Bearer ${bearerToken}` },
        })
        check('Bearer token fallback works', bearerProfile.status === 200, `got ${bearerProfile.status}`)

        const wrongPass = await call('POST', '/api/auth/signin', {
            headers: { 'x-lang': 'en' },
            body: { email: 'rahim@example.com', password: 'wrongpass' },
        })
        check('wrong password returns 401', wrongPass.status === 401, `got ${wrongPass.status}`)

        console.log('\n--- 10. Language preference switch')
        cookies = {}
        await call('POST', '/api/auth/signin', { body: { email: 'rahim@example.com', password: 'secret123' } })
        const setEn = await call('PATCH', '/api/auth/language', { body: { language: 'en' } })
        check('language update returns 200', setEn.status === 200, `got ${setEn.status}`)
        check('response message switched to English immediately', setEn.body?.message === 'Language preference updated', setEn.body?.message)

        const profileEn = await call('GET', '/api/auth/profile')
        check('profile now follows saved English preference', profileEn.body?.message === 'Profile fetched successfully', profileEn.body?.message)

        const profileForcedBn = await call('GET', '/api/auth/profile', { headers: { 'x-lang': 'bn' } })
        check('explicit x-lang overrides saved preference', /[\u0980-\u09FF]/.test(profileForcedBn.body?.message || ''), profileForcedBn.body?.message)

        const badLang = await call('PATCH', '/api/auth/language', { body: { language: 'fr' } })
        check('unsupported language returns 400', badLang.status === 400, `got ${badLang.status}`)

        console.log('\n--- 11. Audit trail')
        const audits = await db.collection('auditlogs').find({}).toArray()
        check('audit logs written', audits.length > 0, `got ${audits.length}`)
        const loginAudit = audits.find((a) => a.action === 'login')
        check('login audited', Boolean(loginAudit))
        check('audit has tenantId', Boolean(loginAudit?.tenantId))
        const signupAudit = audits.find((a) => a.documentType === 'tenant')
        check('signup audited', Boolean(signupAudit))
        const leaked = audits.filter(
            (a) => JSON.stringify(a.changes || {}).includes('secret123')
        )
        check('password never stored in audit log', leaked.length === 0, `${leaked.length} leaks`)

        console.log('\n--- 12. Logout')
        const logout = await call('POST', '/api/auth/logout')
        check('logout returns 200', logout.status === 200, `got ${logout.status}`)

        console.log('\n--- 13. Meta endpoint (public shell info)')
        const meta = await call('GET', '/api/meta', { headers: { 'x-lang': 'en' }, useCookie: false })
        check('meta returns 200', meta.status === 200, `got ${meta.status}`)
        check('meta lists 5 documents', (meta.body?.data?.documents || []).length === 5)

        console.log('\n--- 14. Transaction support detected (replica set)')
        const noTxWarning = logs.join('').includes('transaction support nai')
        check('withTransaction used real transactions', !noTxWarning, 'fell back to no-session mode')

        console.log('\n--- 15. Pack loader logs once')
        const packLoadCount = (logs.join('').match(/Pack loaded: realEstate/g) || []).length
        check('pack loaded exactly once', packLoadCount === 1, `logged ${packLoadCount} times`)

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
        console.log('\n--- server logs ---')
        console.log(logs.join(''))
    }
    console.log('================================')

    await cleanup()
    process.exit(fail === 0 ? 0 : 1)
}

run()

