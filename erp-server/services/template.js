// ====== Email HTML template — bilingual (Decision 7)
// Protita template ekta object return kore: { subject, html }

const shell = (lang, title, body) => `
<div style="font-family: ${
    lang === 'bn'
        ? "'Noto Sans Bengali', 'Hind Siliguri', Arial, sans-serif"
        : "'Inter', Arial, sans-serif"
}; background:#f4f6f8; padding:32px 16px;">
  <div style="max-width:520px; margin:0 auto; background:#ffffff; border-radius:16px; overflow:hidden; border:1px solid #e5e9ef;">
    <div style="background:#0f172a; padding:20px 28px;">
      <h2 style="margin:0; color:#ffffff; font-size:18px; font-weight:600;">${title}</h2>
    </div>
    <div style="padding:28px;">
      ${body}
    </div>
    <div style="padding:16px 28px; background:#f8fafc; border-top:1px solid #e5e9ef;">
      <p style="margin:0; font-size:12px; color:#94a3b8;">
        ${
            lang === 'bn'
                ? 'এই ইমেইলটি আপনি না চাইলে অগ্রাহ্য করুন।'
                : 'If you did not request this email, please ignore it.'
        }
      </p>
    </div>
  </div>
</div>
`

const otpBox = (otp) => `
  <div style="margin:24px 0; text-align:center;">
    <span style="display:inline-block; letter-spacing:10px; font-size:32px; font-weight:700; color:#0f172a; background:#f1f5f9; padding:14px 24px; border-radius:12px;">
      ${otp}
    </span>
  </div>
`

// ====== Email verification OTP
const verifyOtpTemplate = ({ lang = 'bn', fullName, otp, minutes = 5 }) => {
    if (lang === 'bn') {
        return {
            subject: `${otp} — আপনার যাচাইকরণ কোড`,
            html: shell(
                'bn',
                'ইমেইল যাচাই করুন',
                `
                <p style="margin:0 0 8px; font-size:15px; color:#0f172a;">প্রিয় ${fullName || 'ব্যবহারকারী'},</p>
                <p style="margin:0; font-size:14px; color:#475569; line-height:1.7;">
                  আপনার অ্যাকাউন্ট যাচাই করতে নিচের কোডটি ব্যবহার করুন।
                </p>
                ${otpBox(otp)}
                <p style="margin:0; font-size:13px; color:#64748b;">
                  কোডটি <strong>${minutes} মিনিট</strong> পর্যন্ত কার্যকর থাকবে।
                </p>
                `
            ),
        }
    }

    return {
        subject: `${otp} — Your verification code`,
        html: shell(
            'en',
            'Verify your email',
            `
            <p style="margin:0 0 8px; font-size:15px; color:#0f172a;">Hi ${fullName || 'there'},</p>
            <p style="margin:0; font-size:14px; color:#475569; line-height:1.7;">
              Use the code below to verify your account.
            </p>
            ${otpBox(otp)}
            <p style="margin:0; font-size:13px; color:#64748b;">
              This code is valid for <strong>${minutes} minutes</strong>.
            </p>
            `
        ),
    }
}

// ====== Welcome (verify howar por)
const welcomeTemplate = ({ lang = 'bn', fullName, tenantName }) => {
    if (lang === 'bn') {
        return {
            subject: `${tenantName} — স্বাগতম`,
            html: shell(
                'bn',
                'স্বাগতম',
                `
                <p style="margin:0 0 8px; font-size:15px; color:#0f172a;">প্রিয় ${fullName || 'ব্যবহারকারী'},</p>
                <p style="margin:0; font-size:14px; color:#475569; line-height:1.7;">
                  <strong>${tenantName}</strong> এর জন্য আপনার অ্যাকাউন্ট প্রস্তুত।
                  এখন থেকে আপনি বাংলায় লিখে বা বলে সরাসরি হিসাব রাখতে পারবেন।
                </p>
                `
            ),
        }
    }

    return {
        subject: `Welcome to ${tenantName}`,
        html: shell(
            'en',
            'Welcome',
            `
            <p style="margin:0 0 8px; font-size:15px; color:#0f172a;">Hi ${fullName || 'there'},</p>
            <p style="margin:0; font-size:14px; color:#475569; line-height:1.7;">
              Your account for <strong>${tenantName}</strong> is ready.
              You can now record transactions just by typing or speaking.
            </p>
            `
        ),
    }
}

module.exports = { verifyOtpTemplate, welcomeTemplate }
