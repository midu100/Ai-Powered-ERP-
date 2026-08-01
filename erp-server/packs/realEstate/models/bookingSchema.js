const mongoose = require('mongoose')
const { BOOKING_STATUS, INSTALLMENT_FREQUENCY } = require('../../../services/constants')

// ====== Booking = ফ্ল্যাট বিক্রির চুক্তি. Er niche kisti (installment) schedule thake.
//
// Accounting:
//   booking-er somoy puro netPayable ekbar-e ledger debit hoy (crta amader ei taka dibe),
//   downPayment credit hoy, ar baki ta installment schedule hisebe vag hoy.
//   Tai party.dueBalance = ekhono koto taka pawa baki — ei ta-i sotti.

const bookingSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        propertyId: { type: mongoose.Types.ObjectId, ref: 'property', required: true, index: true },
        unitId: { type: mongoose.Types.ObjectId, ref: 'unit', required: true, index: true },
        partyId: { type: mongoose.Types.ObjectId, ref: 'party', required: true, index: true },

        bookingDate: { type: Date, required: true, default: Date.now },

        salePrice: { type: Number, required: true, min: 0 },
        discount: { type: Number, default: 0, min: 0 },
        netPayable: { type: Number, default: 0, min: 0 },
        downPayment: { type: Number, default: 0, min: 0 },

        // ====== Kisti schedule-er shortho
        installmentCount: { type: Number, default: 0, min: 0 },
        installmentFrequency: { type: String, default: 'monthly', enum: INSTALLMENT_FREQUENCY },
        installmentStartDate: { type: Date },

        // ====== Dalal / broker commission
        agentId: { type: mongoose.Types.ObjectId, ref: 'party' },
        commissionPercent: { type: Number, default: 0 },
        commissionAmount: { type: Number, default: 0 },

        status: { type: String, default: 'booked', enum: BOOKING_STATUS, index: true },

        handoverDate: { type: Date },
        cancelledAt: { type: Date },
        cancelReason: { type: String },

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

bookingSchema.index({ tenantId: 1, code: 1 }, { unique: true })
bookingSchema.index({ tenantId: 1, status: 1, bookingDate: -1 })
bookingSchema.index({ tenantId: 1, unitId: 1, status: 1 })

module.exports = mongoose.model('booking', bookingSchema)
