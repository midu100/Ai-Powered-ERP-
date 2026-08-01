const mongoose = require('mongoose')

// ====== AI Workflow Automation (Bonus feature).
//
// User Bangla-y niyom likhe: "কারো ভাড়া ৭ দিন বাকি থাকলে reminder পাঠাও"
// LLM SHUDHU EKBAR chole — rule toiri korar somoy, niyom-ta JSON e badlate.
// Tarpor ruleEngine puro-i JS — runtime e kono AI khoroch nai, ar niyom sob somoy
// eki bhabe chole.

const ACTION_TYPES = [
    'createReminder',
    'notifyAdmin',
    'sendEmail',
    'sendWhatsApp',
    'createAiAction',
    'createCampaign',
]

const OPERATORS = ['>', '>=', '<', '<=', '==', '!=', 'contains']

const automationRuleSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },
        code: { type: String, required: true },

        // ====== User ja likhechilo — pore edit korte gele ei ta dekhabo
        nlText: { type: String, required: true },
        name: { type: String, required: true },

        trigger: {
            // eventBus-er event name, jemon 'rent:overdue'
            event: { type: String, required: true },
            conditions: [
                {
                    _id: false,
                    field: { type: String, required: true },
                    op: { type: String, enum: OPERATORS, required: true },
                    value: { type: mongoose.Schema.Types.Mixed },
                },
            ],
        },

        actions: [
            {
                _id: false,
                type: { type: String, enum: ACTION_TYPES, required: true },
                config: { type: mongoose.Schema.Types.Mixed, default: {} },
            },
        ],

        isActive: { type: Boolean, default: true },

        // ====== Koto bar cholechhe — user bujhbe niyom-ta kaj korche kina
        runCount: { type: Number, default: 0 },
        lastRunAt: { type: Date },
        lastError: { type: String },

        // ====== Ek-i ghotona-y bar bar jate na chole
        cooldownMinutes: { type: Number, default: 60 },

        createdByUserId: { type: mongoose.Types.ObjectId, ref: 'user' },
    },
    { timestamps: true }
)

automationRuleSchema.index({ tenantId: 1, code: 1 }, { unique: true })
automationRuleSchema.index({ tenantId: 1, 'trigger.event': 1, isActive: 1 })

module.exports = mongoose.model('automationrule', automationRuleSchema)
