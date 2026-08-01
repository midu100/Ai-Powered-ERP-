const mongoose = require('mongoose')
const { INVOICE_STATUS } = require('../../../services/constants')

// ====== Mashik ভাড়ার বিল. Cron protita mash e auto banay (rentInvoiceService).
// `month` field ('2026-07') + unique index-i duplicate generation atkay — cron duibar
// challe-o ek mash e duita bill hobe na.

const rentInvoiceSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        leaseId: { type: mongoose.Types.ObjectId, ref: 'lease', required: true, index: true },
        propertyId: { type: mongoose.Types.ObjectId, ref: 'property', required: true, index: true },
        unitId: { type: mongoose.Types.ObjectId, ref: 'unit', required: true },
        partyId: { type: mongoose.Types.ObjectId, ref: 'party', required: true, index: true },

        // ====== 'YYYY-MM' — ei ta-i duplicate guard er chabi
        month: { type: String, required: true },
        periodFrom: { type: Date, required: true },
        periodTo: { type: Date, required: true },
        dueDate: { type: Date, required: true },

        rent: { type: Number, default: 0, min: 0 },
        serviceCharge: { type: Number, default: 0, min: 0 },

        // ====== বিদ্যুৎ, গ্যাস, পানি — mash e mash e palte
        utilities: [
            {
                _id: false,
                name: { type: String },
                nameBn: { type: String },
                amount: { type: Number, default: 0 },
            },
        ],
        otherCharges: [
            {
                _id: false,
                name: { type: String },
                nameBn: { type: String },
                amount: { type: Number, default: 0 },
            },
        ],
        discount: { type: Number, default: 0, min: 0 },

        totalAmount: { type: Number, default: 0, min: 0 },
        paidAmount: { type: Number, default: 0, min: 0 },
        dueAmount: { type: Number, default: 0, min: 0 },

        status: { type: String, default: 'unpaid', enum: INVOICE_STATUS, index: true },

        generatedBy: { type: String, default: 'auto', enum: ['auto', 'manual'] },
        cancelledAt: { type: Date },
        cancelReason: { type: String },

        notes: { type: String },
    },
    { timestamps: true }
)

rentInvoiceSchema.index({ tenantId: 1, code: 1 }, { unique: true })
// ====== Ek lease-er ek mashe ek bill-i — cron re-run safe
rentInvoiceSchema.index({ tenantId: 1, leaseId: 1, month: 1 }, { unique: true })
rentInvoiceSchema.index({ tenantId: 1, status: 1, dueDate: 1 })
rentInvoiceSchema.index({ tenantId: 1, partyId: 1, status: 1 })

// ====== Total sob somoy line item theke hishab hoy — hate boshano jabe na
rentInvoiceSchema.methods.recalculate = function () {
    const utilities = (this.utilities || []).reduce((sum, item) => sum + (item.amount || 0), 0)
    const others = (this.otherCharges || []).reduce((sum, item) => sum + (item.amount || 0), 0)

    this.totalAmount = Math.max(
        0,
        this.rent + this.serviceCharge + utilities + others - this.discount
    )
    this.dueAmount = Math.max(0, this.totalAmount - this.paidAmount)

    if (this.status !== 'cancelled') {
        if (this.paidAmount <= 0) this.status = 'unpaid'
        else if (this.dueAmount > 0) this.status = 'partial'
        else this.status = 'paid'
    }

    return this
}

module.exports = mongoose.model('rentinvoice', rentInvoiceSchema)
