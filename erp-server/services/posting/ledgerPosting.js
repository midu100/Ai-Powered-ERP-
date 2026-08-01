const ledgerSchema = require('../../models/ledgerSchema')
const partySchema = require('../../models/partySchema')
const { sessionOption } = require('../transaction')

// ====== Ledger e lekhar EKMATRO jaigha (Decision 5).
// Controller kokhono ledgerSchema.create() direct call korbe na — sob ekhan diye.
// Ei service-i party.dueBalance / advanceBalance thik rakhe, tai balance ar ledger
// kokhono out of sync hobe na.

// ====== Ekta ledger row post kore ar party balance update kore
const postEntry = async ({
    tenantId,
    partyId,
    date,
    refType,
    refId,
    refNo,
    particulars,
    particularsBn,
    debit = 0,
    credit = 0,
    propertyId,
    unitId,
    reversalOf,
    postedBy,
    source = 'manual',
    session = null,
}) => {
    if (debit < 0 || credit < 0) throw new Error('Ledger amounts cannot be negative')
    if (debit === 0 && credit === 0) throw new Error('Ledger entry needs a debit or a credit')
    if (debit > 0 && credit > 0) throw new Error('A ledger row is either a debit or a credit, not both')

    const option = sessionOption(session)

    const [entry] = await ledgerSchema.create(
        [
            {
                tenantId,
                partyId,
                date: date || new Date(),
                refType,
                refId,
                refNo,
                particulars,
                particularsBn,
                debit,
                credit,
                propertyId,
                unitId,
                reversalOf,
                postedBy,
                source,
            },
        ],
        option
    )

    // ====== dueBalance = mot debit - mot credit. Negative hole seta advance.
    await applyBalance({ tenantId, partyId, delta: debit - credit, session })

    return entry
}

// ====== Ekadhik row ek shathe (jemon ekta payment onek invoice e allocate hole)
const postEntries = async (entries, session = null) => {
    const posted = []
    for (const entry of entries) {
        posted.push(await postEntry({ ...entry, session }))
    }
    return posted
}

// ====== Balance recalculate na kore incremental update — 10 hajar row hole-o fast
const applyBalance = async ({ tenantId, partyId, delta, session = null }) => {
    if (!delta) return

    const party = await partySchema.findOne({ _id: partyId, tenantId }, null, sessionOption(session))
    if (!party) throw new Error('Party not found while posting ledger')

    // ====== Net position ek jaigha-y hishab kori, tarpor due/advance e vag kori.
    // Ekjon ke ek shathe due ar advance dutoi dekhano bhul — net-i sotti.
    const net = party.dueBalance - party.advanceBalance + delta

    party.dueBalance = net > 0 ? net : 0
    party.advanceBalance = net < 0 ? Math.abs(net) : 0

    await party.save(sessionOption(session))

    return party
}

// ====== Bhul entry mucha jabe na — ulto entry post kore thik kora hoy
const reverseEntry = async ({ tenantId, entryId, reason, postedBy, session = null }) => {
    const original = await ledgerSchema.findOne({ _id: entryId, tenantId })
    if (!original) throw new Error('Ledger entry not found')

    const already = await ledgerSchema.findOne({ tenantId, reversalOf: original._id })
    if (already) throw new Error('This entry has already been reversed')

    return postEntry({
        tenantId,
        partyId: original.partyId,
        date: new Date(),
        refType: 'reversal',
        refId: original.refId,
        refNo: original.refNo,
        particulars: `Reversal of ${original.particulars}${reason ? ` — ${reason}` : ''}`,
        particularsBn: original.particularsBn
            ? `বাতিল: ${original.particularsBn}${reason ? ` — ${reason}` : ''}`
            : undefined,
        // ====== Ulta kore post — debit chilo, ekhon credit
        debit: original.credit,
        credit: original.debit,
        propertyId: original.propertyId,
        unitId: original.unitId,
        // ====== create-er somoy-i set kori — pore update korte gele append-only guard block korbe
        reversalOf: original._id,
        postedBy,
        source: 'system',
        session,
    })
}

// ====== Party statement — running balance soho (PDF ar AI tool dutoi eta use korbe)
const getStatement = async ({ tenantId, partyId, from, to }) => {
    const query = { tenantId, partyId }
    if (from || to) {
        query.date = {}
        if (from) query.date.$gte = new Date(from)
        if (to) query.date.$lte = new Date(to)
    }

    // ====== Opening balance = ei period-er aage-r sob kichur net
    let opening = 0
    if (from) {
        const [before] = await ledgerSchema.aggregate([
            { $match: { tenantId, partyId, date: { $lt: new Date(from) } } },
            { $group: { _id: null, debit: { $sum: '$debit' }, credit: { $sum: '$credit' } } },
        ])
        opening = before ? before.debit - before.credit : 0
    }

    const rows = await ledgerSchema.find(query).sort({ date: 1, createdAt: 1 })

    let running = opening
    const entries = rows.map((row) => {
        running += row.debit - row.credit
        return { ...row.toObject(), runningBalance: running }
    })

    return {
        opening,
        closing: running,
        totalDebit: rows.reduce((sum, row) => sum + row.debit, 0),
        totalCredit: rows.reduce((sum, row) => sum + row.credit, 0),
        entries,
    }
}

// ====== Balance ledger-er sathe mile kina — Phase 3 er invariant test ei ta use korbe
const verifyBalance = async ({ tenantId, partyId }) => {
    const [totals] = await ledgerSchema.aggregate([
        { $match: { tenantId, partyId } },
        { $group: { _id: null, debit: { $sum: '$debit' }, credit: { $sum: '$credit' } } },
    ])

    const ledgerNet = totals ? totals.debit - totals.credit : 0
    const party = await partySchema.findOne({ _id: partyId, tenantId })
    const cachedNet = (party?.dueBalance || 0) - (party?.advanceBalance || 0)

    return { ledgerNet, cachedNet, matches: ledgerNet === cachedNet }
}

module.exports = { postEntry, postEntries, applyBalance, reverseEntry, getStatement, verifyBalance }
