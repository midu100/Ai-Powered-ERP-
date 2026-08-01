const jwt = require('jsonwebtoken')

// ====== Generate JWT Token
const generateToken = (id, tenantId) =>
    jwt.sign({ id, tenantId }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRE || '7d',
    })

// ====== 4-digit OTP
const generateOtp = () => Math.floor(1000 + Math.random() * 9000)

// ====== OTP 5 minute por expire
const otpExpiry = (minutes = 5) => new Date(Date.now() + minutes * 60 * 1000)

// ====== Cookie option — dev e lax, production e none+secure
const cookieOptions = (days = 7) => {
    const isSecure = process.env.NODE_ENV === 'production'
    return {
        httpOnly: true,
        secure: isSecure,
        sameSite: isSecure ? 'none' : 'lax',
        maxAge: days * 24 * 60 * 60 * 1000,
    }
}

// ====== 'Rahim Properties Ltd.' → 'rahim-properties-ltd'
// Bangla naam dile o kaj kore — Bangla character rekhe dey
const slugify = (text) =>
    String(text)
        .toLowerCase()
        .trim()
        .replace(/[^ঀ-৿a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')

// ====== Slug unique na hole -2, -3 … lagiye dey
const uniqueSlug = async (model, text) => {
    const base = slugify(text) || 'tenant'
    let slug = base
    let counter = 2

    while (await model.exists({ slug })) {
        slug = `${base}-${counter}`
        counter += 1
    }

    return slug
}

// ====== Bangla numeral → English ('২০' → '20'). NL entry pipeline (Phase 5) o eta use korbe.
const toEnglishDigits = (text) =>
    String(text).replace(/[০-৯]/g, (digit) =>
        String(digit.charCodeAt(0) - 0x09e6)
    )

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())

// ====== Response e kokhono password/otp jabe na
const publicUser = (user) => ({
    _id: user._id,
    tenantId: user.tenantId,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    avatar: user.avatar,
    role: user.role,
    language: user.language,
    isVerified: user.isVerified,
    isActive: user.isActive,
})

module.exports = {
    generateToken,
    generateOtp,
    otpExpiry,
    cookieOptions,
    slugify,
    uniqueSlug,
    toEnglishDigits,
    isValidEmail,
    publicUser,
}
