const mongoose = require('mongoose')

// ====== Per-tenant AI token meter (Free-tier survival rule #6).
// Limit cross korle graceful degrade — deterministic uttor dey, LLM narration bad.

const aiUsageSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        // ====== '2026-08' — mash-wise meter
        month: { type: String, required: true },

        provider: { type: String },
        // chat | tools | vision | embed | narrative | entry
        feature: { type: String },

        calls: { type: Number, default: 0 },
        inputTokens: { type: Number, default: 0 },
        outputTokens: { type: Number, default: 0 },
        totalTokens: { type: Number, default: 0 },
        // ====== `errors` mongoose-e reserved pathname — tai errorCount
        errorCount: { type: Number, default: 0 },
    },
    { timestamps: true }
)

aiUsageSchema.index({ tenantId: 1, month: 1, provider: 1, feature: 1 }, { unique: true })

module.exports = mongoose.model('aiusage', aiUsageSchema)
