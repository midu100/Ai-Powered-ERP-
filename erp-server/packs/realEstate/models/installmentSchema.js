const mongoose = require('mongoose')
const { INVOICE_STATUS } = require('../../../services/constants')

// ====== Kisti — booking-er payment schedule-er ekta row.
// Ei model billing contract-er ongsho (packs/realEstate/index.js dekho), tai
// paidAmount / dueAmount / status / recalculate() thakte HOBE — core paymentController
// ei gulo-i dhore taka allocate kore.

const installmentSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        bookingId: { type: mongoose.Types.ObjectId, ref: 'booking', required: true, index: true },
        propertyId: { type: mongoose.Types.ObjectId, ref: 'property', required: true },
        unitId: { type: mongoose.Types.ObjectId, ref: 'unit', required: true },
        partyId: { type: mongoose.Types.ObjectId, ref: 'party', required: true, index: true },

        // ====== 1 theke installmentCount porjonto
        installmentNo: { type: Number, required: true, min: 1 },
        dueDate: { type: Date, required: true },

        amount: { type: Number, default: 0, min: 0 },
        // ====== Deri hole jorimana — hate boshano hoy
        lateFee: { type: Number, default: 0, min: 0 },
        // ====== Maf kora taka (waiver) — approve permission lage
        discount: { type: Number, default: 0, min: 0 },

        totalAmount: { type: Number, default: 0, min: 0 },
        paidAmount: { type: Number, default: 0, min: 0 },
        dueAmount: { type: Number, default: 0, min: 0 },

        status: { type: String, default: 'unpaid', enum: INVOICE_STATUS, index: true },

        cancelledAt: { type: Date },
        cancelReason: { type: String },
        notes: { type: String },
    },
    { timestamps: true }
)

installmentSchema.index({ tenantId: 1, code: 1 }, { unique: true })
// ====== Ek booking-e ek number-er kisti ekbar-i
installmentSchema.index({ tenantId: 1, bookingId: 1, installmentNo: 1 }, { unique: true })
installmentSchema.index({ tenantId: 1, status: 1, dueDate: 1 })
installmentSchema.index({ tenantId: 1, partyId: 1, status: 1 })

// ====== Billing contract — rentInvoice-er moto eki niyom
installmentSchema.methods.recalculate = function () {
    this.totalAmount = Math.max(0, this.amount + this.lateFee - this.discount)
    this.dueAmount = Math.max(0, this.totalAmount - this.paidAmount)

    if (this.status !== 'cancelled') {
        if (this.paidAmount <= 0) this.status = 'unpaid'
        else if (this.dueAmount > 0) this.status = 'partial'
        else this.status = 'paid'
    }

    return this
}

module.exports = mongoose.model('installment', installmentSchema)
