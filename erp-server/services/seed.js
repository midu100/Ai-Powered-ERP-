// ====== Demo data seed.
//
//   Terminal 1:  npm start
//   Terminal 2:  npm run seed
//
// ⚠️ Ei script ta ASOL API die kaj kore, model e sorasori lekhe na. Karon rent
// generation, payment allocation ar double-entry posting sob controller-e —
// ekhane hate likhle logic duplicate hoto ar dhire dhire asol code theke shore
// jeto, ar seed kora boi kokhono milto na. HTTP die korle ja seed hoy tar
// protita taka oi ek-i tested path diye-i jay.
//
// Ekta chhoto ongsho (unit koto din khali, purono expense-er tarikh) sorasori
// mongo die bosano hoy — karon oi field gulo API te ichhe kore edit kora jay na.
require('dotenv').config()

const { MongoClient } = require('mongodb')

const BASE = process.env.SEED_BASE_URL || `http://localhost:${process.env.PORT || 8000}`

const ADMIN = {
    organizationName: 'রহিম প্রপার্টিজ',
    fullName: 'Rahim Uddin',
    email: 'admin@erp.com',
    password: 'admin1234',
    phone: '01710000000',
    language: 'bn',
}

// ====== Kotota purono data banabo. 12 mash na hole forecast/RFM/anomaly engine
// gulor kichu-i dhorar thake na — tara pattern khoje, ek mash e pattern hoy na.
const MONTHS_OF_HISTORY = 12

const jar = {}
const api = async (method, path, body) => {
    const cookie = Object.entries(jar)
        .map(([k, v]) => `${k}=${v}`)
        .join('; ')

    // ====== Network fail hole undici sudhu "fetch failed" bole — kon call-e holo
    // seta na jenno debug kora jay na, tai kaaron soho abar throw kori
    let res
    try {
        res = await fetch(`${BASE}/api${path}`, {
            method,
            headers: {
                'Content-Type': 'application/json',
                'x-lang': 'bn',
                ...(cookie ? { Cookie: cookie } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
        })
    } catch (error) {
        throw new Error(`${method} ${path} → ${error.message} (${error.cause?.message || 'no cause'})`)
    }

    ;(res.headers.getSetCookie?.() || []).forEach((raw) => {
        const [pair] = raw.split(';')
        const index = pair.indexOf('=')
        jar[pair.slice(0, index).trim()] = pair.slice(index + 1).trim()
    })

    let json = null
    try {
        json = await res.json()
    } catch {
        // body nai (204 ityadi)
    }

    if (res.status >= 400)
        throw new Error(`${method} ${path} → ${res.status} ${json?.message || ''}`)

    return json
}

const monthKey = (monthsAgo) => {
    const now = new Date()
    const value = new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1)
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`
}

const daysAgoDate = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000)

const step = (message) => console.log(`  ${message}`)

const run = async () => {
    console.log(`\nSeeding ${BASE}\n`)

    // ====== Server chalu ache kina — na thakle error ta bujhe ota kothin
    try {
        await fetch(`${BASE}/`)
    } catch {
        console.log(`Server ta ${BASE} e pacchi na.`)
        console.log('Onno terminal e `npm start` chaliye tarpor abar chesta koro.\n')
        process.exit(1)
    }

    const mongo = await MongoClient.connect(process.env.DB_STRING)
    const db = mongo.db()

    // ====== 1. Tenant + admin
    const exists = await db.collection('users').findOne({ email: ADMIN.email })
    // ====== npm run seed -- --reset   ba   SEED_RESET=1 npm run seed
    // (npm ekhane `--` er porer flag ta kokhono kokhono gile fele, tai duita rasta)
    const reset = process.argv.includes('--reset') || process.env.SEED_RESET === '1'

    if (exists && !reset) {
        console.log(`${ADMIN.email} agei ache — seed abar cholbe na.`)
        console.log('Notun kore banate:  npm run seed -- --reset\n')
        await mongo.close()
        process.exit(0)
    }

    if (exists) {
        // ====== Ei tenant-er SOB kichu muchi. tenantId die filter kora hoy, tai
        // eki database e onno tenant thakle tader kichu hobe na.
        const tenantId = exists.tenantId
        const collections = await db.listCollections().toArray()
        let removed = 0
        for (const { name } of collections) {
            const result = await db.collection(name).deleteMany({ tenantId })
            removed += result.deletedCount
        }
        await db.collection('tenants').deleteOne({ _id: tenantId })
        step(`purono demo tenant mucha holo (${removed} document)`)
    }

    await api('POST', '/auth/signup', ADMIN)
    // ====== OTP mail-e jay, kintu seed-e mail box kholar mane nai — DB theke niye ni
    const user = await db.collection('users').findOne({ email: ADMIN.email })
    await api('POST', '/auth/verify-otp', { email: ADMIN.email, otp: user.otp })
    step('tenant + verified admin')

    // ====== 2. Party
    const tenants = []
    const people = [
        ['Abdul Karim', 'আব্দুল করিম', '01711111111'],
        ['Jamal Mia', 'জামাল মিয়া', '01722222222'],
        ['Shirin Akter', 'শিরিন আক্তার', '01733333333'],
        ['Rafiq Hasan', 'রফিক হাসান', '01744444444'],
        ['Nasima Begum', 'নাসিমা বেগম', '01755555555'],
        ['Sohel Rana', 'সোহেল রানা', '01766666666'],
    ]
    for (const [name, nameBn, phone] of people) {
        const created = await api('POST', '/party/create', {
            name,
            nameBn,
            type: ['tenant'],
            phone,
            language: 'bn',
        })
        tenants.push(created.data)
    }

    const vendor = await api('POST', '/party/create', {
        name: 'Dhaka Electric Works',
        nameBn: 'ঢাকা ইলেকট্রিক ওয়ার্কস',
        type: ['vendor'],
        phone: '01799999999',
    })
    const buyer = await api('POST', '/party/create', {
        name: 'Kamrul Islam',
        nameBn: 'কামরুল ইসলাম',
        type: ['buyer'],
        phone: '01788888888',
    })
    step(`${people.length} tenant + 1 vendor + 1 buyer`)

    // ====== 3. Property + unit
    const tower = await api('POST', '/pack/property/create', {
        name: 'Rahim Tower',
        nameBn: 'রহিম টাওয়ার',
        floors: 4,
        defaultServiceCharge: 2000,
        address: { area: 'ধানমন্ডি', city: 'ঢাকা' },
    })
    const plaza = await api('POST', '/pack/property/create', {
        name: 'Karim Plaza',
        nameBn: 'করিম প্লাজা',
        floors: 3,
        defaultServiceCharge: 1500,
        address: { area: 'উত্তরা', city: 'ঢাকা' },
    })

    await api('POST', '/pack/unit/bulk-create', {
        propertyId: tower.data._id,
        fromFloor: 1,
        toFloor: 4,
        unitsPerFloor: 2,
        rent: 25000,
        sizeSqft: 1200,
        bedrooms: 3,
        bathrooms: 2,
    })
    await api('POST', '/pack/unit/bulk-create', {
        propertyId: plaza.data._id,
        fromFloor: 1,
        toFloor: 3,
        unitsPerFloor: 2,
        rent: 18000,
        sizeSqft: 900,
        bedrooms: 2,
        bathrooms: 2,
    })

    const units = await db.collection('units').find({}).sort({ code: 1 }).toArray()
    step(`2 property, ${units.length} unit`)

    // ====== 4. Lease — kichu purono, tai history toiri hoy
    const leaseStart = monthKey(MONTHS_OF_HISTORY)
    const leases = [
        { unit: units[0], party: tenants[0], rent: 25000 },
        { unit: units[1], party: tenants[1], rent: 26000 },
        { unit: units[2], party: tenants[2], rent: 25000 },
        { unit: units[8], party: tenants[3], rent: 18000 },
        { unit: units[9], party: tenants[4], rent: 18500 },
    ]
    for (const lease of leases) {
        await api('POST', '/pack/lease/create', {
            unitId: String(lease.unit._id),
            partyId: lease.party._id,
            startDate: `${leaseStart}-01`,
            endDate: `${monthKey(-6)}-28`,
            rent: lease.rent,
            serviceCharge: 2000,
            advanceAmount: lease.rent * 2,
            securityDeposit: 20000,
            collectAdvance: true,
            advanceMethod: 'bank',
        })
    }

    // ====== Ekta chukti sesh hoye ashche — lease-expiry alert ar renewal engine-er jonno
    await api('POST', '/pack/lease/create', {
        unitId: String(units[3]._id),
        partyId: tenants[5]._id,
        startDate: `${monthKey(11)}-01`,
        endDate: `${monthKey(0)}-28`,
        rent: 24000,
        serviceCharge: 2000,
    })
    step(`${leases.length + 1} lease`)

    // ====== 5. Mash-e mash-e bill + adaay.
    // Sob mash sob tenant thik moto dey na — na hole RFM ar payment-behaviour
    // score-er alada kore bolar kichu-i thakto na.
    let invoiceCount = 0
    let paymentCount = 0

    for (let back = MONTHS_OF_HISTORY; back >= 0; back -= 1) {
        const month = monthKey(back)
        const generated = await api('POST', '/pack/rent/generate-monthly', { month })
        invoiceCount += generated.data?.created || 0

        // ====== Ei mash-er ta adaay kori na — tai chalu bokeya thake
        if (back === 0) continue

        for (let index = 0; index < tenants.length; index += 1) {
            const party = tenants[index]

            // ====== tenants[1] (জামাল মিয়া) shesh 3 mash dey nai — arrears case
            if (index === 1 && back <= 3) continue
            // ====== tenants[4] (নাসিমা বেগম) prai deri kore, mase ek-bar miss kore
            if (index === 4 && back % 4 === 0) continue

            const due = await api('GET', `/party/${party._id}`)
            const outstanding = due.data?.dueBalance || 0
            if (outstanding <= 0) continue

            await api('POST', '/payment/collect', {
                partyId: party._id,
                amount: outstanding,
                method: index % 2 === 0 ? 'bkash' : 'bank',
                reference: `TRX-${month}-${index}`,
            })
            paymentCount += 1
        }
    }
    step(`${invoiceCount} rent invoice, ${paymentCount} collection`)

    // ====== 6. Booking + kisti (sales side)
    const booking = await api('POST', '/pack/booking/create', {
        unitId: String(units[10]._id),
        partyId: buyer.data._id,
        salePrice: 4500000,
        downPayment: 500000,
        installmentCount: 24,
        downPaymentMethod: 'bank',
    })
    step('1 booking + 24 kisti')

    // ====== 7. Maintenance
    await api('POST', '/pack/maintenance/create', {
        unitId: String(units[0]._id),
        propertyId: tower.data._id,
        title: 'Lift motor repair',
        titleBn: 'লিফটের মোটর মেরামত',
        category: 'electrical',
        priority: 'high',
    })
    await api('POST', '/pack/maintenance/create', {
        propertyId: tower.data._id,
        title: 'Water pump servicing',
        titleBn: 'পানির পাম্প সার্ভিসিং',
        category: 'plumbing',
        priority: 'medium',
    })
    step('2 maintenance ticket')

    // ====== 8. Khoroch — sathe duita ICCHE KORE bosano somossa,
    // jate fraud/anomaly engine-er dhorar moto kichu thake
    const accounts = await db.collection('accounts').find({ tenantId: user.tenantId }).toArray()
    // ====== Na pele sposhto kore boli. String(undefined) pathale controller 500 dey
    // ar "সার্ভারে সমস্যা হয়েছে" chhaRa kichu-i jana jay na.
    const accountBy = (key) => {
        const account = accounts.find((a) => a.systemKey === key)
        if (!account) throw new Error(`chart of accounts e "${key}" nai — services/chartOfAccounts.js dekho`)
        return String(account._id)
    }

    for (let back = MONTHS_OF_HISTORY; back >= 0; back -= 1) {
        await api('POST', '/accounting/expense/create', {
            title: 'Guard salary',
            titleBn: 'দারোয়ানের বেতন',
            accountId: accountBy('salaryExpense'),
            amount: 18000,
            propertyId: tower.data._id,
        })
        await api('POST', '/accounting/expense/create', {
            title: 'Electricity bill',
            titleBn: 'বিদ্যুৎ বিল',
            accountId: accountBy('utilityExpense'),
            amount: 6000 + back * 120,
            propertyId: tower.data._id,
        })
    }

    // ====== Outlier — baki mash-er tulonay ostabhabik boro
    await api('POST', '/accounting/expense/create', {
        title: 'Emergency repair',
        titleBn: 'জরুরি মেরামত',
        accountId: accountBy('maintenanceExpense'),
        amount: 95000,
        propertyId: tower.data._id,
        partyId: vendor.data._id,
    })
    // ====== Duplicate — eki din, eki taka, eki vendor
    for (const _ of [1, 2]) {
        await api('POST', '/accounting/expense/create', {
            title: 'Cleaning service',
            titleBn: 'পরিচ্ছন্নতা সেবা',
            accountId: accountBy('maintenanceExpense'),
            amount: 12500,
            propertyId: plaza.data._id,
            partyId: vendor.data._id,
            reference: 'INV-CLN-8842',
        })
    }
    step('expense history + 1 outlier + 1 duplicate')

    // ====== 9. Ja API die bosano jay na — sorasori mongo die
    await db.collection('units').updateMany(
        { _id: { $in: [units[4]._id, units[5]._id] } },
        { $set: { vacantSince: daysAgoDate(140) } }
    )
    await db.collection('units').updateMany(
        { _id: { $in: [units[6]._id, units[7]._id] } },
        { $set: { vacantSince: daysAgoDate(35) } }
    )
    step('2 unit 140 din khali, 2 unit 35 din')

    // ====== Expense-er tarikh chhoRiye di, na hole sob aajker date e bose
    // thakbe ar monthly trend/forecast-er kono maane thakbe na
    const expenses = await db
        .collection('expenses')
        .find({ tenantId: user.tenantId })
        .sort({ createdAt: 1 })
        .toArray()
    let cursor = 0
    for (let back = MONTHS_OF_HISTORY; back >= 0 && cursor < expenses.length; back -= 1) {
        for (let i = 0; i < 2 && cursor < expenses.length; i += 1) {
            const when = new Date()
            when.setMonth(when.getMonth() - back, 5)
            await db
                .collection('expenses')
                .updateOne({ _id: expenses[cursor]._id }, { $set: { date: when } })
            cursor += 1
        }
    }
    step('expense tarikh 12 mash e chhoRano')

    // ====== 10. AI engine gulo ek-bar chaliye di, tai login korei feed bhora thake
    await api('POST', '/reminder/refresh')
    try {
        await api('POST', '/ai/insight/refresh')
        step('insight + reminder toiri')
    } catch (error) {
        // ====== Insight-er kichu ongshe LLM lage. Quota shesh thakle seta
        // seed fail korar karon na — screen e "refresh" button ache.
        step(`reminder toiri (insight baad: ${error.message.slice(0, 60)})`)
    }

    await mongo.close()

    console.log('\n────────────────────────────────')
    console.log('  Login')
    console.log(`  Email     ${ADMIN.email}`)
    console.log(`  Password  ${ADMIN.password}`)
    console.log('────────────────────────────────')
    console.log(`  Client    ${process.env.CLIENT_URL || 'http://localhost:3000'}\n`)
    process.exit(0)
}

run().catch((error) => {
    console.log('\nSeed failed:', error.message)
    process.exit(1)
})
