const mongoose = require('mongoose')
const { UNIT_TYPES, UNIT_STATUS, FACING } = require('../../../services/constants')

// ====== Unit = ekta flat / shop / office. ERP-er sob cheye guruttopurno operational object.
// Occupancy % (Phase 4), vacancy prediction (Phase 6), idle-unit ৳ loss (Phase 6) — sob ekhan theke.

const unitSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        propertyId: { type: mongoose.Types.ObjectId, ref: 'property', required: true, index: true },

        code: { type: String, required: true },
        // '4-B', 'Shop-12' — manush ei ta die chene
        unitNo: { type: String, required: true, trim: true },

        name: { type: String, trim: true },
        nameBn: { type: String, trim: true },

        type: { type: String, default: 'flat', enum: UNIT_TYPES },
        status: { type: String, default: 'vacant', enum: UNIT_STATUS, index: true },

        floor: { type: Number, default: 0 },
        sizeSqft: { type: Number, default: 0 },
        bedrooms: { type: Number, default: 0 },
        bathrooms: { type: Number, default: 0 },
        balconies: { type: Number, default: 0 },
        facing: { type: String, enum: FACING },

        // ====== Rental side
        rent: { type: Number, default: 0 },
        serviceCharge: { type: Number, default: 0 },
        // Koto mash er advance neoya hoy
        advanceMonths: { type: Number, default: 0 },

        // ====== Sales side
        salePrice: { type: Number, default: 0 },
        pricePerSqft: { type: Number, default: 0 },

        // ====== Denormalized — occupancy dashboard e protibar lease join korte hobe na (Phase 2 e bhorbe)
        currentLeaseId: { type: mongoose.Types.ObjectId, ref: 'lease', default: null },
        currentPartyId: { type: mongoose.Types.ObjectId, ref: 'party', default: null },

        // ====== Kobe theke khali — idle unit detection (Phase 6) ei field chara kaj korbe na
        vacantSince: { type: Date, default: Date.now },

        images: [
            {
                _id: false,
                public_id: { type: String },
                url: { type: String },
            },
        ],
        features: [{ type: String }],

        notes: { type: String },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
)

unitSchema.index({ tenantId: 1, code: 1 }, { unique: true })
// ====== Ek property te ek unitNo ekbar-i
unitSchema.index({ tenantId: 1, propertyId: 1, unitNo: 1 }, { unique: true })
unitSchema.index({ tenantId: 1, status: 1, isActive: 1 })
unitSchema.index({ tenantId: 1, propertyId: 1, status: 1 })

// ====== status palte gele vacantSince thik rakhi — Phase 6 er hishab ei tar upor
unitSchema.pre('save', async function () {
    const unit = this
    if (!unit.isModified('status')) return

    if (unit.status === 'vacant') {
        // Aage khali chilo na, ekhon khali holo → ekhon theke gona shuru
        if (!unit.vacantSince) unit.vacantSince = new Date()
    } else {
        unit.vacantSince = null
    }
})

module.exports = mongoose.model('unit', unitSchema)
