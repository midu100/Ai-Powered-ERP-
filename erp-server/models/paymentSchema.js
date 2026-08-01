const mongoose = require('mongoose')
const { PAYMENT_METHODS, PAYMENT_STATUS } = require('../services/constants')

// ====== Payment (আদায়) — core model, sob pack e ek-i.
// Ekta payment ekadhik bill e vag hote pare (allocations[]). Beshi taka dile
// baki ta advance hoye party-r account e joma thake.

const paymentSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        partyId: { type: mongoose.Types.ObjectId, ref: 'party', required: true, index: true },
        date: { type: Date, required: true, default: Date.now },

        amount: { type: Number, required: true, min: 0 },

        method: { type: String, default: 'cash', enum: PAYMENT_METHODS },
        // bKash trxID / cheque number / bank slip no
        reference: { type: String, trim: true },
        bankName: { type: String, trim: true },

        // ====== Kon kon bill e ei taka boshlo
        allocations: [
            {
                _id: false,
                refType: { type: String, enum: ['rentInvoice', 'installment'] },
                refId: { type: mongoose.Types.ObjectId },
                refNo: { type: String },
                amount: { type: Number, min: 0 },
            },
        ],
        // ====== Kon bill e boshe nai — advance
        unallocatedAmount: { type: Number, default: 0, min: 0 },

        // ====== Report e per-property collection dekhate
        propertyId: { type: mongoose.Types.ObjectId, ref: 'property' },
        unitId: { type: mongoose.Types.ObjectId, ref: 'unit' },

        status: { type: String, default: 'posted', enum: PAYMENT_STATUS, index: true },
        cancelledAt: { type: Date },
        cancelReason: { type: String },

        receivedBy: { type: mongoose.Types.ObjectId, ref: 'user' },
        source: { type: String, default: 'manual', enum: ['manual', 'ai', 'automation', 'system'] },
        notes: { type: String },
    },
    { timestamps: true }
)

paymentSchema.index({ tenantId: 1, code: 1 }, { unique: true })
paymentSchema.index({ tenantId: 1, date: -1 })
paymentSchema.index({ tenantId: 1, partyId: 1, date: -1 })
paymentSchema.index({ tenantId: 1, method: 1, date: -1 })

module.exports = mongoose.model('payment', paymentSchema)
