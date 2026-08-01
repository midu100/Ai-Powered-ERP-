const mongoose = require('mongoose')

// ====== AI chat history. Cache-o ekhane (Free-tier survival rule #4) —
// ek-i din e ek-i prosno korle abar LLM call kori na.

const aiConversationSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        userId: { type: mongoose.Types.ObjectId, ref: 'user', required: true, index: true },

        title: { type: String },
        language: { type: String, default: 'bn', enum: ['bn', 'en'] },

        messages: [
            {
                _id: false,
                role: { type: String, enum: ['user', 'assistant'], required: true },
                content: { type: String, required: true },
                // ====== Kon tool chalano holo — client 'AI ki dekhe bollo' dekhate pare
                toolCalls: [
                    {
                        _id: false,
                        name: { type: String },
                        args: { type: mongoose.Schema.Types.Mixed },
                    },
                ],
                // ====== Source data — user chaile jachai korte parbe (explainability)
                toolResults: { type: mongoose.Schema.Types.Mixed },
                provider: { type: String },
                tokens: { type: Number, default: 0 },
                at: { type: Date, default: Date.now },
            },
        ],

        lastMessageAt: { type: Date, default: Date.now },
    },
    { timestamps: true }
)

aiConversationSchema.index({ tenantId: 1, userId: 1, lastMessageAt: -1 })

module.exports = mongoose.model('aiconversation', aiConversationSchema)
