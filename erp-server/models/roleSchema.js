const mongoose = require('mongoose')
const { MODULES, ACTIONS } = require('../services/permissions')

// ====== Role = permission matrix.
// user.role ekta string key rakhi (tai roleCheck('admin') midu-style-ei kaj kore),
// ar sei eki key ei collection-er `key` field-er sathe mele — tokhon permissionCheck
// die module/action level fine-grained check kora jay.

const roleSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },

        key: { type: String, required: true, lowercase: true, trim: true },
        name: { type: String, required: true, trim: true },
        nameBn: { type: String, trim: true },

        // ====== System role delete/rename kora jabe na
        isSystem: { type: Boolean, default: false },

        permissions: [
            {
                _id: false,
                module: { type: String, enum: MODULES, required: true },
                actions: [{ type: String, enum: ACTIONS }],
            },
        ],

        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
)

// ====== Ek tenant-e ek key ekbar-i
roleSchema.index({ tenantId: 1, key: 1 }, { unique: true })

// ====== has('accounting', 'post') → true/false
roleSchema.methods.has = function (module, action) {
    const entry = this.permissions.find((item) => item.module === module)
    if (!entry) return false
    return entry.actions.includes(action)
}

module.exports = mongoose.model('role', roleSchema)
