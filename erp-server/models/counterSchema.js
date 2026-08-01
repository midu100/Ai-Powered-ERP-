const mongoose = require('mongoose')

// ====== Document number counter. Tenant + prefix + year onujayi ekta kore sequence.
// findOneAndUpdate($inc) atomic — duijon ek shathe document banale-o number duplicate hobe na.

const counterSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true },
        // 'PROP' | 'UNIT' | 'PTY' | 'LEASE' | 'RENT' | 'JV' …
        prefix: { type: String, required: true },
        // Bochor-wise reset korte chaile bochor, na hole 0
        year: { type: Number, default: 0 },
        seq: { type: Number, default: 0 },
    },
    { timestamps: true }
)

counterSchema.index({ tenantId: 1, prefix: 1, year: 1 }, { unique: true })

module.exports = mongoose.model('counter', counterSchema)
