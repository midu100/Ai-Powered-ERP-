const mongoose = require('mongoose')

// ====== Immutable audit trail. ERP-te "ke, kokhon, ki poriborton korlo" — eta bad deoya jabe na.
// AI kono action nile (Decision 4) `source: 'ai'` hoy, tokhon aiActionId-o thake.

const auditLogSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', index: true },

        userId: { type: mongoose.Types.ObjectId, ref: 'user' },
        userName: { type: String },
        userRole: { type: String },

        // create | update | delete | login | logout | post | approve | reject | export
        action: { type: String, required: true },
        module: { type: String },

        documentType: { type: String },
        documentId: { type: mongoose.Types.ObjectId },

        // ====== Ki palto — chhoto diff rakhi, puro doc na
        changes: { type: mongoose.Schema.Types.Mixed },

        // manual | ai | automation | system
        source: { type: String, default: 'manual', enum: ['manual', 'ai', 'automation', 'system'] },
        aiActionId: { type: mongoose.Types.ObjectId, ref: 'aiaction' },

        method: { type: String },
        path: { type: String },
        statusCode: { type: Number },
        ip: { type: String },
        userAgent: { type: String },
    },
    { timestamps: true }
)

// ====== Audit list sob somoy tenant + time die dekha hoy
auditLogSchema.index({ tenantId: 1, createdAt: -1 })
auditLogSchema.index({ tenantId: 1, documentType: 1, documentId: 1 })

module.exports = mongoose.model('auditlog', auditLogSchema)
