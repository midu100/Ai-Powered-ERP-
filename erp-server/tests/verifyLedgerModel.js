// ====== Ledger model-level guards (append-only + posting rules).
// HTTP test die eta kora jay na — mongoose middleware layer-e test korte hoy.
// ⚠️ ROOT hardcode kora jabe na. Windows-e path-ta 'd:\...' likhle ar Node nijer
// bare require('mongoose') resolve kore 'D:\...' die (cwd-r case onujayi) — tokhon
// Node duita ALADA module cache entry banay, mane duita alada mongoose instance.
// Model gulo tokhon onno connection-e bandha pore: mongoose.connect() sofol dekhay
// (readyState 1) othocho protita write buffer hoye 10s por timeout kore.
// __dirname sob somoy entry-r sathe eki case dey, tai ei somossa hoy na.
const ROOT = require('path').join(__dirname, '..')
process.chdir(ROOT)
const { MongoMemoryReplSet } = require('mongodb-memory-server')
const mongoose = require('mongoose')

let pass = 0, fail = 0
const failures = []
const check = (name, condition, detail) => {
    if (condition) { pass += 1; console.log(`  PASS  ${name}`) }
    else { fail += 1; failures.push(`${name}${detail ? ` — ${detail}` : ''}`); console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const rejects = async (fn) => {
    try { await fn(); return false } catch { return true }
}

const run = async () => {
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    await mongoose.connect(replSet.getUri('ledgermodel'))

    const tenantSchema = require(`${ROOT}\\models\\tenantSchema`)
    const partySchema = require(`${ROOT}\\models\\partySchema`)
    const ledgerSchema = require(`${ROOT}\\models\\ledgerSchema`)
    const { postEntry, reverseEntry, getStatement, verifyBalance } = require(`${ROOT}\\services\\posting\\ledgerPosting`)
    const { withTransaction } = require(`${ROOT}\\services\\transaction`)

    const tenant = await tenantSchema.create({ name: 'T', slug: 't' })
    const party = await partySchema.create({ tenantId: tenant._id, code: 'PTY-1', name: 'Test Party' })
    const ctx = { tenantId: tenant._id, partyId: party._id }

    console.log('\n--- 1. postEntry stores exactly what it is given')
    await postEntry({ ...ctx, refType: 'payment', particulars: 'no session credit', credit: 5000 })
    await withTransaction((session) =>
        postEntry({ ...ctx, refType: 'payment', particulars: 'session credit', credit: 6000, session })
    )
    await withTransaction((session) =>
        postEntry({ ...ctx, refType: 'rentInvoice', particulars: 'session debit', debit: 7000, session })
    )
    const rows = await ledgerSchema.find({}).sort({ createdAt: 1 }).lean()
    check('3 rows written', rows.length === 3, `got ${rows.length}`)
    check('credit-only row has debit 0', rows[0].debit === 0 && rows[0].credit === 5000)
    check('credit-only row inside a transaction has debit 0', rows[1].debit === 0 && rows[1].credit === 6000)
    check('debit-only row has credit 0', rows[2].debit === 7000 && rows[2].credit === 0)
    check('all amounts stored as numbers', rows.every((r) => typeof r.debit === 'number' && typeof r.credit === 'number'))

    console.log('\n--- 2. Posting rules rejected')
    check('both debit and credit rejected',
        await rejects(() => postEntry({ ...ctx, refType: 'adjustment', particulars: 'x', debit: 10, credit: 10 })))
    check('zero amount rejected',
        await rejects(() => postEntry({ ...ctx, refType: 'adjustment', particulars: 'x' })))
    check('negative amount rejected',
        await rejects(() => postEntry({ ...ctx, refType: 'adjustment', particulars: 'x', debit: -10 })))
    check('unknown refType rejected',
        await rejects(() => postEntry({ ...ctx, refType: 'nonsense', particulars: 'x', debit: 10 })))
    check('missing particulars rejected',
        await rejects(() => postEntry({ ...ctx, refType: 'adjustment', debit: 10 })))
    const afterRejects = await ledgerSchema.countDocuments()
    check('no partial rows left behind by rejections', afterRejects === 3, `got ${afterRejects}`)

    console.log('\n--- 3. Ledger rows are append-only through the model')
    check('updateOne blocked', await rejects(() => ledgerSchema.updateOne({}, { $set: { debit: 1 } })))
    check('updateMany blocked', await rejects(() => ledgerSchema.updateMany({}, { $set: { debit: 1 } })))
    check('findOneAndUpdate blocked', await rejects(() => ledgerSchema.findOneAndUpdate({}, { $set: { debit: 1 } })))
    check('deleteOne blocked', await rejects(() => ledgerSchema.deleteOne({})))
    check('deleteMany blocked', await rejects(() => ledgerSchema.deleteMany({})))
    check('findOneAndDelete blocked', await rejects(() => ledgerSchema.findOneAndDelete({})))
    const untouched = await ledgerSchema.find({}).sort({ createdAt: 1 }).lean()
    check('rows unchanged after blocked mutations',
        untouched.length === 3 && untouched[0].debit === 0 && untouched[2].debit === 7000)

    console.log('\n--- 4. Balance stays in sync with the ledger')
    const balance1 = await verifyBalance(ctx)
    check('cached balance matches ledger', balance1.matches, JSON.stringify(balance1))
    check('net is -4000 (11000 credit - 7000 debit)', balance1.ledgerNet === -4000, `got ${balance1.ledgerNet}`)
    const p1 = await partySchema.findById(party._id).lean()
    check('net shown as advance, not due', p1.advanceBalance === 4000 && p1.dueBalance === 0,
        `due=${p1.dueBalance} adv=${p1.advanceBalance}`)

    console.log('\n--- 5. Reversal instead of edit')
    const target = untouched[2]
    const reversal = await reverseEntry({ tenantId: tenant._id, entryId: target._id, reason: 'wrong amount' })
    check('reversal flips debit to credit', reversal.credit === 7000 && reversal.debit === 0,
        `d=${reversal.debit} c=${reversal.credit}`)
    check('reversal links back to the original', String(reversal.reversalOf) === String(target._id))
    check('reversal particulars mention the original', (reversal.particulars || '').includes('Reversal'))
    check('double reversal rejected',
        await rejects(() => reverseEntry({ tenantId: tenant._id, entryId: target._id })))
    const balance2 = await verifyBalance(ctx)
    check('balance still in sync after reversal', balance2.matches, JSON.stringify(balance2))
    check('reversal cancelled the 7000 debit', balance2.ledgerNet === -11000, `got ${balance2.ledgerNet}`)

    console.log('\n--- 6. Statement running balance')
    const statement = await getStatement(ctx)
    check('statement returns all 4 rows', statement.entries.length === 4, `got ${statement.entries.length}`)
    check('running balance ends at closing', statement.entries.at(-1).runningBalance === statement.closing)
    check('closing equals ledger net', statement.closing === balance2.ledgerNet,
        `${statement.closing} vs ${balance2.ledgerNet}`)
    check('totals add up', statement.totalDebit - statement.totalCredit === statement.closing,
        `${statement.totalDebit} - ${statement.totalCredit}`)

    console.log('\n--- 7. Transaction rollback leaves no ledger row')
    const before = await ledgerSchema.countDocuments()
    const rolledBack = await rejects(() =>
        withTransaction(async (session) => {
            await postEntry({ ...ctx, refType: 'adjustment', particulars: 'will roll back', debit: 999, session })
            throw new Error('boom')
        })
    )
    check('failing transaction threw', rolledBack)
    const after = await ledgerSchema.countDocuments()
    check('no row survived the rollback', after === before, `${before} → ${after}`)
    const balance3 = await verifyBalance(ctx)
    check('balance untouched by rollback', balance3.matches && balance3.ledgerNet === -11000,
        JSON.stringify(balance3))

    console.log('\n================================')
    console.log(`PASS: ${pass}   FAIL: ${fail}`)
    if (failures.length) { console.log('\nFailures:'); failures.forEach((f) => console.log(`  - ${f}`)) }
    console.log('================================')

    await mongoose.disconnect()
    await replSet.stop()
    process.exit(fail === 0 ? 0 : 1)
}

run().catch((e) => { console.log('ERROR', e); process.exit(1) })
