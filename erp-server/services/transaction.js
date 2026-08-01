const mongoose = require('mongoose')

// ====== Multi-document write er jonno transaction wrapper.
// Phase 3-e double-entry posting e eta obosshoi lagbe (debit+credit ekshathe, na hole kichu na).
// Standalone mongod e transaction support nai — sekhetre fallback hisebe session chara chalai,
// jate dev machine e kaj bondho na thake. Production e replica set / Atlas use korte hobe.

let supportsTransaction = null

const detectSupport = () => {
    // ReplicaSetNoPrimary / standalone hole mongoose er topology 'ReplicaSetWithPrimary' hobe na
    const type = mongoose.connection?.client?.topology?.description?.type
    return type === 'ReplicaSetWithPrimary' || type === 'Sharded'
}

// ====== withTransaction(async (session) => { ... })
//
// ⚠️ KHUB GURUTTOPURNO NIYOM:
// session.withTransaction() transient error (WriteConflict ityadi) hole callback-ta
// ABAR chalay. Tai callback-er bhitore je document gulo BODLABE, ta callback-er
// BHITOREI (session soho) load korte hobe.
//
// Baire load kore bhitore save korle: prothom chestay mongoose doc-ta "clean" hoye jay,
// tarpor transaction abort hoy, ar retry-te save() ke mongoose no-op mone kore —
// DB-te purono value-i theke jay, kono error chara. Ei bug chupchap data nosto kore.
const withTransaction = async (work) => {
    if (supportsTransaction === null) {
        supportsTransaction = detectSupport()
        if (!supportsTransaction) {
            console.log(
                'Warning: MongoDB transaction support nai (standalone). Accounting posting-er ' +
                    'age replica set / Atlas e switch koro.'
            )
        }
    }

    if (!supportsTransaction) {
        return work(null)
    }

    const session = await mongoose.startSession()

    try {
        let result
        await session.withTransaction(async () => {
            result = await work(session)
        })
        return result
    } finally {
        await session.endSession()
    }
}

// ====== session thakle { session } option, na thakle {} — query e spread kore deoya jay
const sessionOption = (session) => (session ? { session } : {})

module.exports = { withTransaction, sessionOption }
