const mongoose = require('mongoose')

// ====== AI Marketing Assistant (Feature #13).
// Ek clicke Facebook ad copy / WhatsApp / SMS / Email / listing description.
// Generate kora ar pathano alada — draft toiri hoy, tarpor user pathay.

const CHANNELS = ['facebook', 'whatsapp', 'sms', 'email', 'listing']

const campaignSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        name: { type: String, required: true },
        // vacantUnit | retention | winBack | rentReminder | newProject
        purpose: { type: String, required: true },

        channel: { type: String, required: true, enum: CHANNELS },
        language: { type: String, default: 'bn', enum: ['bn', 'en'] },
        tone: { type: String, default: 'friendly' },

        // ====== Ki niye lekha — unit / segment
        subjectRefs: [
            {
                _id: false,
                docType: { type: String },
                docId: { type: mongoose.Types.ObjectId },
                label: { type: String },
            },
        ],

        // ====== Kake pathano hobe
        audience: [
            {
                _id: false,
                partyId: { type: mongoose.Types.ObjectId, ref: 'party' },
                name: { type: String },
                phone: { type: String },
                language: { type: String },
            },
        ],

        content: { type: String, required: true },
        // ====== SMS 160 character, tai alada kore rakhi
        characterCount: { type: Number, default: 0 },

        status: { type: String, default: 'draft', enum: ['draft', 'approved', 'sent', 'discarded'] },
        sentAt: { type: Date },
        sentCount: { type: Number, default: 0 },

        createdByUserId: { type: mongoose.Types.ObjectId, ref: 'user' },
        provider: { type: String },
        tokens: { type: Number, default: 0 },
    },
    { timestamps: true }
)

campaignSchema.index({ tenantId: 1, code: 1 }, { unique: true })
campaignSchema.index({ tenantId: 1, status: 1, createdAt: -1 })

module.exports = mongoose.model('campaign', campaignSchema)
