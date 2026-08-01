const mongoose = require('mongoose')

// ====== AI Reminder (Feature #16).
// Cron protidin scan kore — ভাড়া due, চুক্তি শেষ, কিস্তি, বেতন, ভ্যাট deadline.
// Ek-i jinis-er jonno bar bar reminder jate na hoy, tai (tenant + key + dueDate) unique.

const REMINDER_TYPES = [
    'rentDue',
    'installmentDue',
    'leaseExpiring',
    'salaryDue',
    'vatDeadline',
    'maintenanceDue',
    'custom',
]

const reminderSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },

        type: { type: String, required: true, enum: REMINDER_TYPES },
        // ====== Ei nirdishto jinis-er chabi, jemon 'rentDue:<invoiceId>' — duplicate atkay
        key: { type: String, required: true },

        titleKey: { type: String, required: true },
        values: { type: mongoose.Schema.Types.Mixed, default: {} },

        dueDate: { type: Date, required: true, index: true },
        severity: { type: String, default: 'medium', enum: ['low', 'medium', 'high'] },
        // ====== severity string die sort kora jay na — MongoDB borno-onukrome sajay,
        // tate 'medium' > 'low' > 'high' hoye jay. Tai alada numeric rank.
        severityRank: { type: Number, default: 2, index: true },
        amount: { type: Number, default: 0 },

        // ====== Kake mone koriye deoya hobe
        partyId: { type: mongoose.Types.ObjectId, ref: 'party' },
        assignedToUserId: { type: mongoose.Types.ObjectId, ref: 'user' },

        refType: { type: String },
        refId: { type: mongoose.Types.ObjectId },

        status: { type: String, default: 'pending', enum: ['pending', 'done', 'snoozed', 'dismissed'], index: true },
        snoozedUntil: { type: Date },
        completedAt: { type: Date },
        completedBy: { type: mongoose.Types.ObjectId, ref: 'user' },

        // ====== Notification pathano hoyeche kina
        notifiedAt: { type: Date },
        channels: [{ type: String, enum: ['inApp', 'email', 'sms', 'whatsapp'] }],
    },
    { timestamps: true }
)

reminderSchema.index({ tenantId: 1, key: 1 }, { unique: true })
reminderSchema.index({ tenantId: 1, status: 1, severityRank: -1, dueDate: 1 })

const SEVERITY_RANK = { high: 3, medium: 2, low: 1 }

// ====== severity set korle rank nijei bosbe — duita out of sync howar sujog nai
reminderSchema.pre('validate', function () {
    this.severityRank = SEVERITY_RANK[this.severity] || 2
})

module.exports = mongoose.model('reminder', reminderSchema)
