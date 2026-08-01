const mongoose = require('mongoose')
const { PARTY_TYPES, LANGUAGES } = require('../services/constants')

// ====== Party = ek jaigha-y sob manush/protishthan.
// Ek-i manush bhaRatia-o hote pare abar malik-o — tai alada collection na kore `type` array.
// Real estate pack e: tenant (ভাড়াটিয়া), buyer (ক্রেতা), owner (মালিক), vendor, agent.

const partySchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },

        code: { type: String, required: true },

        // ====== Bilingual master data (Decision 7) — search dutoi field e hit kore
        name: { type: String, required: true, trim: true },
        nameBn: { type: String, trim: true },

        type: {
            type: [{ type: String, enum: PARTY_TYPES }],
            default: ['tenant'],
        },

        phone: { type: String, trim: true },
        altPhone: { type: String, trim: true },
        email: { type: String, trim: true, lowercase: true },
        address: { type: String, trim: true },

        nid: { type: String, trim: true },
        tin: { type: String, trim: true },

        photo: {
            public_id: { type: String },
            url: { type: String },
        },

        // ====== NID, deed, agreement scan — Phase 5 OCR ekhane rakhbe
        documents: [
            {
                _id: false,
                type: { type: String },
                name: { type: String },
                public_id: { type: String },
                url: { type: String },
                uploadedAt: { type: Date, default: Date.now },
            },
        ],

        // ====== Notification/PDF kon bhasha-y jabe (Decision 7)
        language: { type: String, default: 'bn', enum: LANGUAGES },

        // ====== Balance — ledger posting theke maintain hobe (Phase 2/3), hate edit hobe na
        dueBalance: { type: Number, default: 0 },
        advanceBalance: { type: Number, default: 0 },
        creditLimit: { type: Number, default: 0 },

        // ====== Phase 6 — rfmEngine ei field gulo bhorbe
        paymentBehaviourScore: { type: Number, default: null },
        segment: {
            type: String,
            default: null,
            enum: [null, 'vip', 'highValue', 'returning', 'atRisk', 'lost'],
        },

        notes: { type: String },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
)

partySchema.index({ tenantId: 1, code: 1 }, { unique: true })
partySchema.index({ tenantId: 1, name: 1 })
partySchema.index({ tenantId: 1, phone: 1 })
partySchema.index({ tenantId: 1, type: 1, isActive: 1 })

module.exports = mongoose.model('party', partySchema)
