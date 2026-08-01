const mongoose = require('mongoose')
const { PAYMENT_METHODS } = require('../services/constants')

// ====== Khoroch — ভাড়া, বেতন, বিদ্যুৎ, মার্কেটিং.
// Phase 6-er "লাভ কম কেন?" ar Phase 7-er expense anomaly dutoi ei collection theke chole,
// tai category (accountId) ar propertyId thaka joruri.

const expenseSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        date: { type: Date, required: true, default: Date.now },

        title: { type: String, required: true, trim: true },
        titleBn: { type: String, trim: true },
        description: { type: String },

        // ====== Kon khoroch-er khata — chart of accounts-er expense account
        accountId: { type: mongoose.Types.ObjectId, ref: 'account', required: true, index: true },

        amount: { type: Number, required: true, min: 0 },

        // ====== Kake deoya holo (vendor / kormochari)
        partyId: { type: mongoose.Types.ObjectId, ref: 'party' },
        // ====== Kon building-er khoroch — per-property NOI er jonno
        propertyId: { type: mongoose.Types.ObjectId, ref: 'property', index: true },
        unitId: { type: mongoose.Types.ObjectId, ref: 'unit' },

        isPaid: { type: Boolean, default: true },
        method: { type: String, default: 'cash', enum: PAYMENT_METHODS },
        reference: { type: String, trim: true },

        // ====== Bill/voucher-er chobi — Phase 5 OCR ekhane lekhbe
        attachments: [
            {
                _id: false,
                name: { type: String },
                public_id: { type: String },
                url: { type: String },
                uploadedAt: { type: Date, default: Date.now },
            },
        ],

        status: { type: String, default: 'posted', enum: ['posted', 'cancelled'] },
        cancelledAt: { type: Date },
        cancelReason: { type: String },

        createdByUserId: { type: mongoose.Types.ObjectId, ref: 'user' },
        source: { type: String, default: 'manual', enum: ['manual', 'ai', 'automation', 'system'] },
        notes: { type: String },
    },
    { timestamps: true }
)

expenseSchema.index({ tenantId: 1, code: 1 }, { unique: true })
expenseSchema.index({ tenantId: 1, date: -1 })
expenseSchema.index({ tenantId: 1, accountId: 1, date: -1 })
expenseSchema.index({ tenantId: 1, propertyId: 1, date: -1 })

module.exports = mongoose.model('expense', expenseSchema)
