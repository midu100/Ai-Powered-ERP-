const mongoose = require('mongoose')
const { LEASE_STATUS } = require('../../../services/constants')

// ====== Lease = ভাড়ার চুক্তি. Ek unit + ek party + ek somoy-kal.
// Ei document theke protita mash rent invoice auto generate hoy (rentInvoiceService).
// Vacancy prediction (Phase 6) endDate theke, collections agent (Phase 9) arrears theke chole.

const leaseSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        propertyId: { type: mongoose.Types.ObjectId, ref: 'property', required: true, index: true },
        unitId: { type: mongoose.Types.ObjectId, ref: 'unit', required: true, index: true },
        partyId: { type: mongoose.Types.ObjectId, ref: 'party', required: true, index: true },

        startDate: { type: Date, required: true },
        endDate: { type: Date, required: true },

        rent: { type: Number, required: true, min: 0 },
        serviceCharge: { type: Number, default: 0, min: 0 },

        // ====== অগ্রিম / জামানত — lease shesh e ferot ba adjust hoy
        advanceMonths: { type: Number, default: 0 },
        advanceAmount: { type: Number, default: 0, min: 0 },
        securityDeposit: { type: Number, default: 0, min: 0 },

        // ====== Mash-er kon tarikhe invoice toiri hobe, ar kon tarikhe due
        billingDay: { type: Number, default: 1, min: 1, max: 28 },
        dueDay: { type: Number, default: 10, min: 1, max: 28 },

        // ====== Bochor por bhaRa barano — auto-renewal (Phase 6) ei ta suggest korbe
        escalation: {
            percent: { type: Number, default: 0 },
            afterMonths: { type: Number, default: 12 },
        },

        status: { type: String, default: 'active', enum: LEASE_STATUS, index: true },

        terminatedAt: { type: Date },
        terminationReason: { type: String },

        // ====== Renewal chain — purono lease ar notun lease jora lagano thake
        renewedFromId: { type: mongoose.Types.ObjectId, ref: 'lease' },
        renewedToId: { type: mongoose.Types.ObjectId, ref: 'lease' },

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
    },
    { timestamps: true }
)

leaseSchema.index({ tenantId: 1, code: 1 }, { unique: true })
leaseSchema.index({ tenantId: 1, status: 1, endDate: 1 })
leaseSchema.index({ tenantId: 1, unitId: 1, status: 1 })

// ====== Mot mashik chargeable
leaseSchema.virtual('monthlyTotal').get(function () {
    return this.rent + this.serviceCharge
})

leaseSchema.set('toJSON', { virtuals: true })
leaseSchema.set('toObject', { virtuals: true })

module.exports = mongoose.model('lease', leaseSchema)
