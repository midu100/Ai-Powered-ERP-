const mongoose = require('mongoose')

// ====== In-app notification. Automation rule, agent, ar system event ekhane likhe.
// Socket die live jay, ar bell icon-e joma thake.

const notificationSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        // ====== Nirdishto keu na hole sob admin dekhbe
        userId: { type: mongoose.Types.ObjectId, ref: 'user' },

        type: { type: String, required: true },
        titleKey: { type: String, required: true },
        values: { type: mongoose.Schema.Types.Mixed, default: {} },

        severity: { type: String, default: 'medium', enum: ['low', 'medium', 'high'] },

        refType: { type: String },
        refId: { type: mongoose.Types.ObjectId },

        isRead: { type: Boolean, default: false },
        readAt: { type: Date },
    },
    { timestamps: true }
)

notificationSchema.index({ tenantId: 1, isRead: 1, createdAt: -1 })

module.exports = mongoose.model('notification', notificationSchema)
