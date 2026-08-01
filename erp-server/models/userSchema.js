const mongoose = require('mongoose')
const bcrypt = require('bcrypt')
const { ROLE_KEYS } = require('../services/permissions')

const userSchema = new mongoose.Schema(
    {
        // ====== Prothom user (signUp) tenant toiri korar somoy set hoy
        tenantId: { type: mongoose.Types.ObjectId, ref: 'tenant', required: true, index: true },

        avatar: {
            public_id: { type: String },
            url: { type: String },
        },

        fullName: { type: String, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true, trim: true },
        password: { type: String, required: true },
        phone: { type: String, trim: true },

        // ====== roleSchema.key er sathe mele — roleCheck('admin') ei string-tai dekhe
        role: { type: String, default: 'viewer', enum: ROLE_KEYS },

        // ====== Decision 7 — ei user-er nijer bhasha, AI uttor o ei bhasha-y dibe
        language: { type: String, default: 'bn', enum: ['bn', 'en'] },

        isVerified: { type: Boolean, default: false },
        isActive: { type: Boolean, default: true },

        otp: { type: Number, default: null },
        otpExpire: { type: Date },

        lastLoginAt: { type: Date },
    },
    { timestamps: true }
)

// ====== Hash password before save
userSchema.pre('save', async function () {
    const user = this
    if (!user.isModified('password')) return
    try {
        user.password = await bcrypt.hash(user.password, 10)
    } catch (err) {
        console.log(err)
    }
})

// ====== Compare password
userSchema.methods.comparePassword = async function (candidatePassword) {
    return bcrypt.compare(candidatePassword, this.password)
}

module.exports = mongoose.model('user', userSchema)
