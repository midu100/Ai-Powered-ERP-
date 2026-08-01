const partySchema = require('../models/partySchema')
const { getStatement, verifyBalance, postEntry } = require('../services/posting/ledgerPosting')

// ====== Party statement — ledger row + running balance.
// PDF (Phase 3), AI tool getPartyStatement (Phase 4), ar collections agent (Phase 9) sob-i eta use korbe.
const getPartyStatement = async (req, res) => {
    try {
        const party = await partySchema.findOne({ _id: req.params.partyId, tenantId: req.tenantId })
        if (!party) return res.status(404).send({ success: false, message: req.t('party.notFound') })

        const statement = await getStatement({
            tenantId: req.tenantId,
            partyId: party._id,
            from: req.query.from,
            to: req.query.to,
        })

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                party: {
                    _id: party._id,
                    code: party.code,
                    name: party.name,
                    nameBn: party.nameBn,
                    phone: party.phone,
                    language: party.language,
                    dueBalance: party.dueBalance,
                    advanceBalance: party.advanceBalance,
                },
                ...statement,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Opening balance — purono khata theke ERP e ashar somoy lage
const postOpeningBalance = async (req, res) => {
    try {
        const { partyId, amount, date, notes } = req.body

        const value = Number(amount)
        if (!partyId)
            return res.status(400).send({ success: false, message: req.t('payment.partyRequired') })
        if (!value || value === 0)
            return res.status(400).send({ success: false, message: req.t('ledger.amountRequired') })

        const party = await partySchema.findOne({ _id: partyId, tenantId: req.tenantId })
        if (!party) return res.status(404).send({ success: false, message: req.t('party.notFound') })

        const already = await getStatement({ tenantId: req.tenantId, partyId })
        if (already.entries.some((entry) => entry.refType === 'openingBalance'))
            return res
                .status(400)
                .send({ success: false, message: req.t('ledger.openingExists') })

        // ====== Positive = party amader dibe (debit), negative = amra tader dibo (credit)
        const entry = await postEntry({
            tenantId: req.tenantId,
            partyId,
            date: date ? new Date(date) : new Date(),
            refType: 'openingBalance',
            particulars: notes || 'Opening balance',
            particularsBn: notes || 'প্রারম্ভিক জের',
            debit: value > 0 ? value : 0,
            credit: value < 0 ? Math.abs(value) : 0,
            postedBy: req.user._id,
        })

        const fresh = await partySchema.findById(partyId)

        req.audit = { module: 'accounting', documentType: 'ledger', documentId: entry._id }

        return res.status(201).send({
            success: true,
            message: req.t('ledger.openingPosted'),
            data: { entry, dueBalance: fresh.dueBalance, advanceBalance: fresh.advanceBalance },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Manual adjustment — waiver, discount, penalty. Reason bad deoya jabe na.
const postAdjustment = async (req, res) => {
    try {
        const { partyId, amount, date, reason, reasonBn } = req.body

        const value = Number(amount)
        if (!partyId)
            return res.status(400).send({ success: false, message: req.t('payment.partyRequired') })
        if (!value || value === 0)
            return res.status(400).send({ success: false, message: req.t('ledger.amountRequired') })
        if (!reason)
            return res.status(400).send({ success: false, message: req.t('ledger.reasonRequired') })

        const party = await partySchema.findOne({ _id: partyId, tenantId: req.tenantId })
        if (!party) return res.status(404).send({ success: false, message: req.t('party.notFound') })

        const entry = await postEntry({
            tenantId: req.tenantId,
            partyId,
            date: date ? new Date(date) : new Date(),
            refType: 'adjustment',
            particulars: reason,
            particularsBn: reasonBn || reason,
            debit: value > 0 ? value : 0,
            credit: value < 0 ? Math.abs(value) : 0,
            postedBy: req.user._id,
        })

        const fresh = await partySchema.findById(partyId)

        req.audit = { module: 'accounting', documentType: 'ledger', documentId: entry._id }

        return res.status(201).send({
            success: true,
            message: req.t('ledger.adjustmentPosted'),
            data: { entry, dueBalance: fresh.dueBalance, advanceBalance: fresh.advanceBalance },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Integrity check — party-r cached balance ledger-er sathe mile kina.
// Phase 3-er accounting invariant test ei endpoint-i chalabe.
const checkIntegrity = async (req, res) => {
    try {
        const parties = await partySchema.find({ tenantId: req.tenantId }).select('_id name code')

        const mismatches = []
        for (const party of parties) {
            const result = await verifyBalance({ tenantId: req.tenantId, partyId: party._id })
            if (!result.matches) {
                mismatches.push({
                    party: { _id: party._id, code: party.code, name: party.name },
                    ...result,
                })
            }
        }

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                checked: parties.length,
                mismatchCount: mismatches.length,
                healthy: mismatches.length === 0,
                mismatches,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { getPartyStatement, postOpeningBalance, postAdjustment, checkIntegrity }
