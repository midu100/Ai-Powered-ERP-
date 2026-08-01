const mongoose = require('mongoose')

// ====== AI Action approval queue (Decision 4).
//
// AI ja-i korte chak — NL entry, OCR, agent-er draft PO, collections dunning —
// sob EKHANE draft hisebe ashe. User approve na korle kichu-i DB te jay na.
//
// Protita action-e thake: confidence, reasoning, ar sourceRefs (proman) —
// tai user bujhte pare AI keno eta bollo.

const ACTION_TYPES = [
    'lease',
    'payment',
    'expense',
    'booking',
    'maintenance',
    'party',
    'rentInvoice',
    'dunning',
    'renewal',
]

const ACTION_SOURCES = ['nlEntry', 'voice', 'ocr', 'agent', 'automation']
const ACTION_STATUS = ['pending', 'approved', 'rejected', 'executed', 'failed']

const aiActionSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        type: { type: String, required: true, enum: ACTION_TYPES },
        source: { type: String, required: true, enum: ACTION_SOURCES },
        status: { type: String, default: 'pending', enum: ACTION_STATUS, index: true },

        title: { type: String, required: true },
        titleBn: { type: String },
        // ====== AI keno eta suggest korlo — user ei ta pore siddhanto ney
        reasoning: { type: String },
        reasoningBn: { type: String },

        confidence: { type: Number, default: 0, min: 0, max: 1 },
        // ====== Kon field gulo AI nishchit na — UI ei gulo highlight korbe
        needsConfirmation: [{ type: String }],

        // ====== Draft data — user edit korte parbe approve korar age
        payload: { type: mongoose.Schema.Types.Mixed, default: {} },
        // ====== Naam theke khuje pawa asol id gulo
        resolved: { type: mongoose.Schema.Types.Mixed, default: {} },

        // ====== Proman — kon record dekhe AI bollo (explainability)
        sourceRefs: [
            {
                _id: false,
                label: { type: String },
                docType: { type: String },
                docId: { type: mongoose.Types.ObjectId },
            },
        ],

        // ====== Ki theke elo — bakko, voice transcript, ba chobi
        originalInput: { type: String },
        attachment: {
            public_id: { type: String },
            url: { type: String },
        },

        // ====== Approve howar por je document toiri holo
        executedDocType: { type: String },
        executedDocId: { type: mongoose.Types.ObjectId },
        executedAt: { type: Date },
        failureReason: { type: String },

        approvedBy: { type: mongoose.Types.ObjectId, ref: 'user' },
        approvedAt: { type: Date },
        rejectedBy: { type: mongoose.Types.ObjectId, ref: 'user' },
        rejectedAt: { type: Date },
        rejectReason: { type: String },

        createdByUserId: { type: mongoose.Types.ObjectId, ref: 'user' },
        // ====== Agent banale kon agent
        agentKey: { type: String },
        provider: { type: String },
        tokens: { type: Number, default: 0 },
    },
    { timestamps: true }
)

aiActionSchema.index({ tenantId: 1, code: 1 }, { unique: true })
aiActionSchema.index({ tenantId: 1, status: 1, createdAt: -1 })
aiActionSchema.index({ tenantId: 1, type: 1, status: 1 })

module.exports = mongoose.model('aiaction', aiActionSchema)
