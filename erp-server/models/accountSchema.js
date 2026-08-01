const mongoose = require('mongoose')
const { ACCOUNT_TYPES } = require('../services/chartOfAccounts')

// ====== Chart of Accounts. Tree — group account-e sorasori transaction hoy na,
// shudhu leaf account-e journal line poRe.

const accountSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },

        code: { type: String, required: true, trim: true },
        name: { type: String, required: true, trim: true },
        nameBn: { type: String, trim: true },

        type: { type: String, required: true, enum: ACCOUNT_TYPES },
        parentId: { type: mongoose.Types.ObjectId, ref: 'account', default: null },

        // ====== Group = sudhu heading, ekhane posting kora jabe na
        isGroup: { type: Boolean, default: false },
        // ====== System account delete kora jabe na — journalPosting ei gulo khoje
        isSystem: { type: Boolean, default: false },
        // ====== 'cash', 'rentIncome' … posting mapping-er chabi
        systemKey: { type: String, default: null },

        openingBalance: { type: Number, default: 0 },
        // ====== journal posting theke maintain hoy, hate edit hoy na
        currentBalance: { type: Number, default: 0 },

        description: { type: String },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
)

accountSchema.index({ tenantId: 1, code: 1 }, { unique: true })
accountSchema.index({ tenantId: 1, systemKey: 1 })
accountSchema.index({ tenantId: 1, type: 1, isActive: 1 })
accountSchema.index({ tenantId: 1, parentId: 1 })

module.exports = mongoose.model('account', accountSchema)
