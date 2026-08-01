const mongoose = require('mongoose')

// ====== Double-entry journal (Decision 5).
// Debit total ar credit total na milte parle save-i hobe na — ei ekta niyom-i
// puro accounting-er sotyota dhore rakhe.

const journalEntrySchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        date: { type: Date, required: true, default: Date.now },

        // ====== Kon business document theke ei entry
        refType: { type: String },
        refId: { type: mongoose.Types.ObjectId },
        refNo: { type: String },

        narration: { type: String, required: true },
        narrationBn: { type: String },

        lines: [
            {
                _id: false,
                accountId: { type: mongoose.Types.ObjectId, ref: 'account', required: true },
                accountCode: { type: String },
                accountName: { type: String },
                debit: { type: Number, default: 0, min: 0 },
                credit: { type: Number, default: 0, min: 0 },
                // ====== Dimension — per-party / per-property report er jonno
                partyId: { type: mongoose.Types.ObjectId, ref: 'party' },
                propertyId: { type: mongoose.Types.ObjectId, ref: 'property' },
                unitId: { type: mongoose.Types.ObjectId, ref: 'unit' },
                note: { type: String },
            },
        ],

        totalDebit: { type: Number, default: 0 },
        totalCredit: { type: Number, default: 0 },

        status: { type: String, default: 'posted', enum: ['posted', 'cancelled'] },
        cancelledAt: { type: Date },
        cancelReason: { type: String },
        reversalOf: { type: mongoose.Types.ObjectId, ref: 'journalentry' },

        postedBy: { type: mongoose.Types.ObjectId, ref: 'user' },
        source: { type: String, default: 'manual', enum: ['manual', 'ai', 'automation', 'system'] },
    },
    { timestamps: true }
)

journalEntrySchema.index({ tenantId: 1, code: 1 }, { unique: true })
journalEntrySchema.index({ tenantId: 1, date: 1 })
journalEntrySchema.index({ tenantId: 1, refType: 1, refId: 1 })
journalEntrySchema.index({ tenantId: 1, 'lines.accountId': 1, date: 1 })

// ====== Sob line theke total hishab kore
journalEntrySchema.methods.recalculate = function () {
    this.totalDebit = this.lines.reduce((sum, line) => sum + (line.debit || 0), 0)
    this.totalCredit = this.lines.reduce((sum, line) => sum + (line.credit || 0), 0)
    return this
}

// ====== Ei guard-ta ERP-er sob cheye guruttopurno niyom.
// NOTE: Mongoose 9-e document middleware promise-based — `next` callback ashe na, throw korte hoy.
journalEntrySchema.pre('validate', function () {
    this.recalculate()

    if (!this.lines || this.lines.length < 2)
        throw new Error('A journal entry needs at least two lines')

    const mixed = this.lines.find((line) => line.debit > 0 && line.credit > 0)
    if (mixed) throw new Error('A journal line is either a debit or a credit, not both')

    const empty = this.lines.find((line) => !line.debit && !line.credit)
    if (empty) throw new Error('A journal line needs a debit or a credit')

    if (this.totalDebit <= 0) throw new Error('A journal entry cannot be for zero')

    // ====== Paisa-r vognangsho e float error jate na dhore, tai 0.01 tolerance
    if (Math.abs(this.totalDebit - this.totalCredit) > 0.01)
        throw new Error(
            `Journal entry is unbalanced: debit ${this.totalDebit} vs credit ${this.totalCredit}`
        )
})

module.exports = mongoose.model('journalentry', journalEntrySchema)
