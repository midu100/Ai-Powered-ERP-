const nodemailer = require('nodemailer')
const { verifyOtpTemplate, welcomeTemplate } = require('./template')

let transporter = null

// ====== SMTP configure na thakle dev e OTP console e print hobe —
// tai email setup chara-o puro auth flow test kora jabe.
const isConfigured = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS)

const getTransporter = () => {
    if (transporter) return transporter

    transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
        },
    })

    return transporter
}

const sendMail = async ({ to, subject, html }) => {
    try {
        if (!isConfigured()) {
            console.log(`[email skipped — SMTP not configured] to: ${to} | subject: ${subject}`)
            return false
        }

        await getTransporter().sendMail({
            from: `"ERP" <${process.env.SMTP_USER}>`,
            to,
            subject,
            html,
        })

        return true
    } catch (error) {
        console.log(error)
        return false
    }
}

// ====== Verification OTP
const sendOtpMail = async ({ to, lang, fullName, otp, minutes }) => {
    const { subject, html } = verifyOtpTemplate({ lang, fullName, otp, minutes })
    const sent = await sendMail({ to, subject, html })

    if (!sent && process.env.NODE_ENV !== 'production') {
        console.log(`[dev OTP] ${to} → ${otp}`)
    }

    return sent
}

// ====== Welcome
const sendWelcomeMail = async ({ to, lang, fullName, tenantName }) => {
    const { subject, html } = welcomeTemplate({ lang, fullName, tenantName })
    return sendMail({ to, subject, html })
}

module.exports = { sendMail, sendOtpMail, sendWelcomeMail, isConfigured }
