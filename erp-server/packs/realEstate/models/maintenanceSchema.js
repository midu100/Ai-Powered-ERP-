const mongoose = require('mongoose')
const {
    MAINTENANCE_STATUS,
    MAINTENANCE_PRIORITY,
    MAINTENANCE_CATEGORY,
} = require('../../../services/constants')

// ====== Maintenance ticket — লিফট নষ্ট, পানি নাই, বিদ্যুৎ সমস্যা.
// Per-property maintenance cost (Phase 6 profit analysis) ar ghost-vendor detection
// (Phase 7 fraud) dutoi ei collection theke chole.

const maintenanceSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        propertyId: { type: mongoose.Types.ObjectId, ref: 'property', required: true, index: true },
        // ====== Common area hole unit thakbe na
        unitId: { type: mongoose.Types.ObjectId, ref: 'unit' },
        // ====== Ke janalo — bhaRatia ba malik
        raisedByPartyId: { type: mongoose.Types.ObjectId, ref: 'party' },
        raisedByUserId: { type: mongoose.Types.ObjectId, ref: 'user' },

        title: { type: String, required: true, trim: true },
        titleBn: { type: String, trim: true },
        description: { type: String },

        category: { type: String, default: 'other', enum: MAINTENANCE_CATEGORY },
        priority: { type: String, default: 'medium', enum: MAINTENANCE_PRIORITY, index: true },
        status: { type: String, default: 'open', enum: MAINTENANCE_STATUS, index: true },

        // ====== Kake deoya holo — mistri/vendor party collection e
        vendorId: { type: mongoose.Types.ObjectId, ref: 'party' },
        assignedToUserId: { type: mongoose.Types.ObjectId, ref: 'user' },
        assignedAt: { type: Date },

        estimatedCost: { type: Number, default: 0, min: 0 },
        actualCost: { type: Number, default: 0, min: 0 },
        // ====== Kar khoroch — malik na bhaRatia
        costBearer: { type: String, default: 'owner', enum: ['owner', 'tenant', 'shared'] },
        tenantSharePercent: { type: Number, default: 0, min: 0, max: 100 },

        resolvedAt: { type: Date },
        closedAt: { type: Date },
        resolutionNote: { type: String },

        // ====== Age-por chobi — kaj hoyeche kina proman
        images: [
            {
                _id: false,
                stage: { type: String, enum: ['before', 'after'] },
                public_id: { type: String },
                url: { type: String },
                uploadedAt: { type: Date, default: Date.now },
            },
        ],

        notes: { type: String },
    },
    { timestamps: true }
)

maintenanceSchema.index({ tenantId: 1, code: 1 }, { unique: true })
maintenanceSchema.index({ tenantId: 1, status: 1, priority: -1, createdAt: -1 })
maintenanceSchema.index({ tenantId: 1, propertyId: 1, createdAt: -1 })
maintenanceSchema.index({ tenantId: 1, vendorId: 1 })

// ====== Koto ghonta lagolo — vendor performance (Phase 6) ei ta die mapa hoy
maintenanceSchema.virtual('resolutionHours').get(function () {
    if (!this.resolvedAt) return null
    return Number(((this.resolvedAt - this.createdAt) / (1000 * 60 * 60)).toFixed(1))
})

maintenanceSchema.set('toJSON', { virtuals: true })
maintenanceSchema.set('toObject', { virtuals: true })

module.exports = mongoose.model('maintenance', maintenanceSchema)
