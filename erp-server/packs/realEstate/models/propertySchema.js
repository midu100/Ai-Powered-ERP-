const mongoose = require('mongoose')
const { PROPERTY_TYPES, PROPERTY_STATUS, FACILITIES } = require('../../../services/constants')

// ====== Property = ekta building / project. Er niche onek Unit (flat/shop).
// Per-property NOI (Phase 3) ar per-property maintenance cost anomaly (Phase 7) ei level e hishab hoy.

const propertySchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },

        code: { type: String, required: true },

        name: { type: String, required: true, trim: true },
        nameBn: { type: String, trim: true },

        type: { type: String, default: 'apartment', enum: PROPERTY_TYPES },
        status: { type: String, default: 'active', enum: PROPERTY_STATUS },

        // ====== Malik — party collection er `owner` type
        ownerId: { type: mongoose.Types.ObjectId, ref: 'party' },

        address: {
            line: { type: String, trim: true },
            area: { type: String, trim: true },
            city: { type: String, trim: true },
            district: { type: String, trim: true },
            postCode: { type: String, trim: true },
        },
        geo: {
            lat: { type: Number },
            lng: { type: Number },
        },

        floors: { type: Number, default: 0 },
        landSizeKatha: { type: Number, default: 0 },

        facilities: [{ type: String, enum: FACILITIES }],

        // ====== Default — unit banale ekhan theke prefill hoy
        defaultServiceCharge: { type: Number, default: 0 },

        images: [
            {
                _id: false,
                public_id: { type: String },
                url: { type: String },
            },
        ],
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

        notes: { type: String },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
)

propertySchema.index({ tenantId: 1, code: 1 }, { unique: true })
propertySchema.index({ tenantId: 1, name: 1 })
propertySchema.index({ tenantId: 1, status: 1, isActive: 1 })

module.exports = mongoose.model('property', propertySchema)
