const mongoose = require('mongoose')

// ====== Tenant = ekta protishthan (multi-tenant SaaS er root)
// Protita business document ei tenantId die scoped — tenantMiddleware eta enforce kore.
const tenantSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        nameBn: { type: String, trim: true },
        slug: { type: String, required: true, unique: true, lowercase: true, trim: true },

        logo: {
            public_id: { type: String },
            url: { type: String },
        },

        email: { type: String, trim: true, lowercase: true },
        phone: { type: String, trim: true },
        address: { type: String, trim: true },

        // ====== Kon vertical pack ei tenant chalabe (Decision 6)
        activePack: {
            type: String,
            default: 'realEstate',
            enum: ['realEstate', 'distribution'],
        },

        // ====== Localization (Decision 7)
        language: { type: String, default: 'bn', enum: ['bn', 'en'] },
        currency: {
            code: { type: String, default: 'BDT' },
            symbol: { type: String, default: '৳' },
            // 'lakh' = ১,২৩,৪৫৬ (BD/IN style) | 'western' = 123,456
            grouping: { type: String, default: 'lakh', enum: ['lakh', 'western'] },
        },
        timezone: { type: String, default: 'Asia/Dhaka' },
        // Bangladesh er fiscal year July theke — tai default 7
        fiscalYearStartMonth: { type: Number, default: 7, min: 1, max: 12 },

        // ====== AI (Decision 1 + free-tier survival rule 6)
        aiEnabled: { type: Boolean, default: true },
        aiMonthlyTokenLimit: { type: Number, default: 1000000 },

        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
)

module.exports = mongoose.model('tenant', tenantSchema)
