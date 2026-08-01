const mongoose = require('mongoose')
const { LEDGER_REF_TYPES } = require('../services/constants')

// ====== Party ledger — APPEND ONLY (Decision 5).
// Protita taka-poysar ghotona ekhane ekta row. Kono row kokhono edit/delete hoy na —
// bhul hole ulto row (reversal) post kora hoy. `party.dueBalance` ei ledger theke roll-up.
//
// debit  = party amader taka dibe (invoice, demand)
// credit = party taka dilo (payment, discount, waiver)

const ledgerSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        partyId: { type: mongoose.Types.ObjectId, ref: 'party', required: true, index: true },

        date: { type: Date, required: true, default: Date.now },

        refType: { type: String, required: true, enum: LEDGER_REF_TYPES },
        refId: { type: mongoose.Types.ObjectId },
        refNo: { type: String },

        // ====== Bilingual (Decision 7) — statement PDF party-r nijer bhasha-y hobe
        particulars: { type: String, required: true },
        particularsBn: { type: String },

        debit: { type: Number, default: 0, min: 0 },
        credit: { type: Number, default: 0, min: 0 },

        // ====== Per-property NOI (Phase 3) er jonno
        propertyId: { type: mongoose.Types.ObjectId, ref: 'property' },
        unitId: { type: mongoose.Types.ObjectId, ref: 'unit' },

        // ====== Reversal hole kon row ta ulte deoya holo
        reversalOf: { type: mongoose.Types.ObjectId, ref: 'ledger' },

        postedBy: { type: mongoose.Types.ObjectId, ref: 'user' },
        source: { type: String, default: 'manual', enum: ['manual', 'ai', 'automation', 'system'] },
    },
    { timestamps: true }
)

// ====== Statement sob somoy party + date order e dekha hoy
ledgerSchema.index({ tenantId: 1, partyId: 1, date: 1, createdAt: 1 })
ledgerSchema.index({ tenantId: 1, refType: 1, refId: 1 })
ledgerSchema.index({ tenantId: 1, propertyId: 1, date: 1 })

// ====== Edit/delete bondho — ERP-e history nosto kora jabe na
const blockMutation = function (next) {
    next(new Error('Ledger rows are append-only. Post a reversal entry instead.'))
}

ledgerSchema.pre('findOneAndUpdate', blockMutation)
ledgerSchema.pre('updateOne', blockMutation)
ledgerSchema.pre('updateMany', blockMutation)
ledgerSchema.pre('findOneAndDelete', blockMutation)
ledgerSchema.pre('deleteOne', blockMutation)
ledgerSchema.pre('deleteMany', blockMutation)

module.exports = mongoose.model('ledger', ledgerSchema)
