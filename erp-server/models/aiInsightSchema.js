const mongoose = require('mongoose')

// ====== AI Advisor feed (Feature #11 + #19).
//
// Protita insight ekta OBSERVATION + tar TAKA-r hishab + PROMAN + KI KORTE HOBE.
// impactAmount die sajano hoy — tai owner sob cheye dami somossa-ta age dekhe.
//
// Number gulo sob deterministic engine theke ashe. `explanation` field-ta shudhu
// LLM likhe, ar seta optional — AI bondho thakleo feed-ta kaj kore.

const INSIGHT_TYPES = [
    'idleUnit',
    'rentArrears',
    'lowCollection',
    'vacancyRisk',
    'renewalOpportunity',
    'profitDecline',
    'expenseSpike',
    'cashShortfall',
    'maintenanceBurden',
    'lostCustomer',
    'atRiskCustomer',
    'belowMarketRent',
]

const aiInsightSchema = new mongoose.Schema(
    {
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },

        type: { type: String, required: true, enum: INSIGHT_TYPES },
        severity: { type: String, default: 'medium', enum: ['low', 'medium', 'high'] },

        // ====== i18n key + values — tai bn/en dutoi-te ek-i insight dekhano jay
        titleKey: { type: String, required: true },
        values: { type: mongoose.Schema.Types.Mixed, default: {} },

        // ====== Ei somossa-r taka-r ongko. Ei ta die-i sorting hoy.
        impactAmount: { type: Number, default: 0 },

        // ====== Proman — user click kore nijei jachai korte parbe
        evidence: [
            {
                _id: false,
                label: { type: String },
                docType: { type: String },
                docId: { type: mongoose.Types.ObjectId },
                amount: { type: Number },
                detail: { type: String },
            },
        ],

        // ====== Ki korte hobe — protita action UI-te button hoye jete pare
        suggestedActions: [
            {
                _id: false,
                key: { type: String },
                labelKey: { type: String },
                values: { type: mongoose.Schema.Types.Mixed },
                // 'createAction' hole approve queue-te draft jabe
                actionType: { type: String },
            },
        ],

        // ====== LLM-er lekha byakkha (optional)
        explanation: { type: String },
        explanationBn: { type: String },

        status: { type: String, default: 'open', enum: ['open', 'acknowledged', 'resolved', 'dismissed'] },
        acknowledgedBy: { type: mongoose.Types.ObjectId, ref: 'user' },
        resolvedAt: { type: Date },
        dismissedReason: { type: String },

        // ====== Kon din-er hishab — protidin regenerate hoy
        generatedFor: { type: String, required: true },
        propertyId: { type: mongoose.Types.ObjectId, ref: 'property' },
    },
    { timestamps: true }
)

aiInsightSchema.index({ tenantId: 1, generatedFor: 1, type: 1 }, { unique: true })
aiInsightSchema.index({ tenantId: 1, status: 1, impactAmount: -1 })

module.exports = mongoose.model('aiinsight', aiInsightSchema)
