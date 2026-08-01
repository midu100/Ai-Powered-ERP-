const tenantSchema = require('../models/tenantSchema')
const userSchema = require('../models/userSchema')
const roleSchema = require('../models/roleSchema')
const { SYSTEM_ROLES } = require('../services/permissions')
const { seedChartOfAccounts } = require('../services/posting/journalPosting')
const { sendOtpMail, sendWelcomeMail } = require('../services/emailServices')
const { withTransaction, sessionOption } = require('../services/transaction')
const { getActivePack } = require('../packs')
const { visibleNavigation } = require('../services/navigation')
const {
    generateToken,
    generateOtp,
    otpExpiry,
    cookieOptions,
    uniqueSlug,
    isValidEmail,
    publicUser,
} = require('../services/helpers')

const OTP_MINUTES = 5

// ====== Sign Up — ekta protishthan (tenant) + system role gulo + prothom admin user, ek shathe
const signUp = async (req, res) => {
    try {
        const { organizationName, fullName, email, password, phone, language, activePack } = req.body

        if (!organizationName)
            return res.status(400).send({ success: false, message: req.t('tenant.nameRequired') })
        if (!fullName)
            return res.status(400).send({ success: false, message: req.t('auth.fullNameRequired') })
        if (!email)
            return res.status(400).send({ success: false, message: req.t('auth.emailRequired') })
        if (!isValidEmail(email))
            return res.status(400).send({ success: false, message: req.t('auth.emailInvalid') })
        if (!password)
            return res.status(400).send({ success: false, message: req.t('auth.passwordRequired') })
        if (password.length < 6)
            return res.status(400).send({ success: false, message: req.t('auth.passwordTooShort') })

        const isExist = await userSchema.findOne({ email: String(email).toLowerCase() })
        if (isExist)
            return res.status(400).send({ success: false, message: req.t('auth.userExists') })

        const slug = await uniqueSlug(tenantSchema, organizationName)
        const otp = generateOtp()
        const userLanguage = ['bn', 'en'].includes(language) ? language : req.lang

        const created = await withTransaction(async (session) => {
            const option = sessionOption(session)

            const [tenant] = await tenantSchema.create(
                [
                    {
                        name: organizationName,
                        slug,
                        email: String(email).toLowerCase(),
                        phone,
                        language: userLanguage,
                        activePack: activePack || getActivePack().key,
                    },
                ],
                option
            )

            // ====== Mongoose 9: session + ekadhik doc create korte `ordered: true` lage
            await roleSchema.create(
                SYSTEM_ROLES.map((role) => ({ ...role, tenantId: tenant._id })),
                { ...option, ordered: true }
            )

            // ====== Default chart of accounts — ei chara kono journal post-i hobe na
            await seedChartOfAccounts({ tenantId: tenant._id, session })

            // ====== create([...]) use korchi karon pre('save') hook (password hash) tokhon-i chole
            const [user] = await userSchema.create(
                [
                    {
                        tenantId: tenant._id,
                        fullName,
                        email: String(email).toLowerCase(),
                        password,
                        phone,
                        role: 'admin',
                        language: userLanguage,
                        otp,
                        otpExpire: otpExpiry(OTP_MINUTES),
                    },
                ],
                option
            )

            return { tenant, user }
        })

        await sendOtpMail({
            to: created.user.email,
            lang: userLanguage,
            fullName: created.user.fullName,
            otp,
            minutes: OTP_MINUTES,
        })

        req.audit = { module: 'user', action: 'create', documentType: 'tenant', documentId: created.tenant._id }

        return res.status(201).send({
            success: true,
            message: req.t('auth.registered'),
            data: {
                ...publicUser(created.user),
                tenant: { _id: created.tenant._id, name: created.tenant.name, slug: created.tenant.slug },
            },
        })
    } catch (error) {
        console.log(error)
        // ====== Duplicate key — findOne check ar insert er majhkhane arek jon dhuke porle
        if (error.code === 11000)
            return res.status(400).send({ success: false, message: req.t('auth.userExists') })
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Verify OTP — verify hoye gele sathe sathe login kore dei
const verifyOtp = async (req, res) => {
    try {
        const { email, otp } = req.body

        if (!email)
            return res.status(400).send({ success: false, message: req.t('auth.emailRequired') })
        if (!otp)
            return res.status(400).send({ success: false, message: req.t('auth.otpRequired') })

        const user = await userSchema.findOne({ email: String(email).toLowerCase() })
        if (!user)
            return res.status(404).send({ success: false, message: req.t('authz.userNotFound') })
        if (user.isVerified)
            return res.status(400).send({ success: false, message: req.t('auth.alreadyVerified') })
        if (Number(user.otp) !== Number(otp))
            return res.status(400).send({ success: false, message: req.t('auth.otpInvalid') })
        if (!user.otpExpire || user.otpExpire < new Date())
            return res.status(400).send({ success: false, message: req.t('auth.otpExpired') })

        user.isVerified = true
        user.otp = undefined
        user.otpExpire = undefined
        user.lastLoginAt = new Date()
        await user.save()

        const tenant = await tenantSchema.findById(user.tenantId)
        const token = generateToken(user._id, user.tenantId)

        res.cookie('token', token, cookieOptions())
        res.cookie('lang', user.language, { ...cookieOptions(), httpOnly: false })

        await sendWelcomeMail({
            to: user.email,
            lang: user.language,
            fullName: user.fullName,
            tenantName: tenant?.name,
        })

        req.audit = { module: 'user', action: 'update', documentType: 'user', documentId: user._id, tenantId: user.tenantId }

        return res.status(200).send({
            success: true,
            message: req.t('auth.verified'),
            data: { ...publicUser(user), token },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Resend OTP
const resendOtp = async (req, res) => {
    try {
        const { email } = req.body

        if (!email)
            return res.status(400).send({ success: false, message: req.t('auth.emailRequired') })

        const user = await userSchema.findOne({ email: String(email).toLowerCase() })
        if (!user)
            return res.status(404).send({ success: false, message: req.t('authz.userNotFound') })
        if (user.isVerified)
            return res.status(400).send({ success: false, message: req.t('auth.alreadyVerified') })

        const otp = generateOtp()
        user.otp = otp
        user.otpExpire = otpExpiry(OTP_MINUTES)
        await user.save()

        await sendOtpMail({
            to: user.email,
            lang: user.language,
            fullName: user.fullName,
            otp,
            minutes: OTP_MINUTES,
        })

        return res.status(200).send({ success: true, message: req.t('auth.otpSent'), data: null })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Sign In
const signIn = async (req, res) => {
    try {
        const { email, password } = req.body

        if (!email || !password)
            return res
                .status(400)
                .send({ success: false, message: req.t('auth.emailAndPasswordRequired') })

        const user = await userSchema.findOne({ email: String(email).toLowerCase() })
        if (!user || !(await user.comparePassword(password)))
            return res
                .status(401)
                .send({ success: false, message: req.t('auth.invalidCredentials') })

        if (!user.isActive)
            return res.status(403).send({ success: false, message: req.t('auth.accountDisabled') })
        if (!user.isVerified)
            return res.status(403).send({ success: false, message: req.t('auth.notVerified') })

        user.lastLoginAt = new Date()
        await user.save()

        const token = generateToken(user._id, user.tenantId)

        res.cookie('token', token, cookieOptions())
        res.cookie('lang', user.language, { ...cookieOptions(), httpOnly: false })

        req.audit = { module: 'user', action: 'login', documentType: 'user', documentId: user._id, tenantId: user.tenantId }

        return res.status(200).send({
            success: true,
            message: req.t('auth.loginSuccess'),
            data: { ...publicUser(user), token },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Profile — user + tenant + permission + pack navigation ek shathe
// Client ei ek call diye puro shell (sidebar, permission gate, locale) render korte pare
const profile = async (req, res) => {
    try {
        const role = await roleSchema.findOne({
            tenantId: req.tenantId,
            key: req.user.role,
        })

        return res.status(200).send({
            success: true,
            message: req.t('auth.profileFetched'),
            data: {
                user: publicUser(req.user),
                tenant: {
                    _id: req.tenant._id,
                    name: req.tenant.name,
                    nameBn: req.tenant.nameBn,
                    slug: req.tenant.slug,
                    logo: req.tenant.logo,
                    activePack: req.tenant.activePack,
                    language: req.tenant.language,
                    currency: req.tenant.currency,
                    timezone: req.tenant.timezone,
                    fiscalYearStartMonth: req.tenant.fiscalYearStartMonth,
                    aiEnabled: req.tenant.aiEnabled,
                },
                permissions: role?.permissions || [],
                // ====== Ei user-er permission onujayi chaka sidebar
                navigation: visibleNavigation(role?.permissions || []),
                pack: getActivePack().key,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Logout
const logout = async (req, res) => {
    try {
        res.clearCookie('token', { ...cookieOptions(), maxAge: undefined })
        return res
            .status(200)
            .send({ success: true, message: req.t('auth.logoutSuccess'), data: null })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Language preference update (Decision 7)
const updateLanguage = async (req, res) => {
    try {
        const { language } = req.body

        if (!['bn', 'en'].includes(language))
            return res
                .status(400)
                .send({ success: false, message: req.t('common.invalidLanguage') })

        req.user.language = language
        await req.user.save()

        res.cookie('lang', language, { ...cookieOptions(), httpOnly: false })

        // ====== Response message-tao notun bhasha-y jak
        req.lang = language

        return res.status(200).send({
            success: true,
            message: req.t('auth.languageUpdated'),
            data: { language },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { signUp, verifyOtp, resendOtp, signIn, profile, logout, updateLanguage }
