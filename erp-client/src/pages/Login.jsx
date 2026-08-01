import React, { useState } from 'react'
import { useNavigate, useLocation } from 'react-router'
import { useDispatch } from 'react-redux'
import toast from 'react-hot-toast'
import { HiOutlineEye, HiOutlineEyeSlash, HiOutlineLanguage } from 'react-icons/hi2'
import {
    useSignInMutation,
    useSignUpMutation,
    useVerifyOtpMutation,
    useResendOtpMutation,
    useLazyGetProfileQuery,
} from '../store/api/authApi'
import { setCredentials } from '../store/slices/authSlice'
import { setLang } from '../store/slices/uiSlice'
import SkylinePanel from '../components/common/SkylinePanel'
import { useT } from '../lib/useT'
import { useLanguage } from '../lib/useLanguage'

// ============= Login / signup =========
// Ekta page e tinta dhap: signin → signup → otp. Alada route kore lav nai,
// karon user ei tin ta-r majhe onek bar aage-piche jay.
//
// Form library nai — controlled useState ar guard clause. Ei app-e form
// gulo chhoto, tai schema library ana boja baRano.
//
// Design ta app-er baki jaigha theke icche kore alada: golakar input, golakar
// button, gorom cream background. Eta product noy, dorja — ekhane nirab thakar
// dorkar nai. Bhitore dhukle-i shanto chehara-ta fire ashe.
const Login = () => {
    const dispatch = useDispatch()
    const navigate = useNavigate()
    const location = useLocation()
    const { t } = useT()
    const { lang, changeLanguage } = useLanguage()

    const [step, setStep] = useState('signin')
    const [showPassword, setShowPassword] = useState(false)
    const [error, setError] = useState('')
    const [form, setForm] = useState({
        organizationName: '',
        fullName: '',
        email: '',
        password: '',
        otp: '',
    })

    const [signIn, { isLoading: signingIn }] = useSignInMutation()
    const [signUp, { isLoading: signingUp }] = useSignUpMutation()
    const [verifyOtp, { isLoading: verifying }] = useVerifyOtpMutation()
    const [resendOtp] = useResendOtpMutation()
    const [fetchProfile] = useLazyGetProfileQuery()

    const busy = signingIn || signingUp || verifying

    const change = (event) => {
        const { name, value } = event.target
        setForm((prev) => ({ ...prev, [name]: value }))
        setError('')
    }

    const go = (next) => {
        setStep(next)
        setError('')
    }

    // ====== Login-er por profile ene puro shell state bhori (nav, permission soho)
    const finishLogin = async () => {
        const profile = await fetchProfile().unwrap()
        dispatch(setCredentials(profile.data))
        if (profile.data?.user?.language) dispatch(setLang(profile.data.user.language))

        navigate(location.state?.from?.pathname || '/', { replace: true })
    }

    const handleSignIn = async (event) => {
        event.preventDefault()
        if (!form.email) return setError(t('auth.email'))
        if (!form.password) return setError(t('auth.password'))

        try {
            await signIn({ email: form.email, password: form.password }).unwrap()
            await finishLogin()
        } catch (err) {
            // ====== Server-er message already thik bhasha-y — ekhane abar anubad kori na
            setError(err?.data?.message || t('common.retry'))
        }
    }

    const handleSignUp = async (event) => {
        event.preventDefault()
        if (!form.organizationName) return setError(t('auth.orgName'))
        if (!form.fullName) return setError(t('auth.fullName'))
        if (!form.email) return setError(t('auth.email'))
        if (form.password.length < 6) return setError(t('auth.password'))

        try {
            const result = await signUp({ ...form, language: lang }).unwrap()
            toast.success(result.message)
            go('otp')
        } catch (err) {
            setError(err?.data?.message || t('common.retry'))
        }
    }

    const handleVerify = async (event) => {
        event.preventDefault()
        if (!form.otp) return setError(t('auth.otp'))

        try {
            await verifyOtp({ email: form.email, otp: Number(form.otp) }).unwrap()
            await finishLogin()
        } catch (err) {
            setError(err?.data?.message || t('common.retry'))
        }
    }

    const handleResend = async () => {
        try {
            const result = await resendOtp({ email: form.email }).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    // ====== Dan pasher panel step onujayi ulta kotha bole: signin dekhle
    // "notun account?" bole, signup dekhle "already account ache?"
    const aside =
        step === 'signup'
            ? {
                  title: t('auth.welcomeBack'),
                  body: t('auth.welcomeBackBody'),
                  cta: t('auth.signIn'),
                  onCta: () => go('signin'),
              }
            : {
                  title: t('auth.heyThere'),
                  body: t('auth.heyThereBody'),
                  cta: t('auth.signUp'),
                  onCta: () => go('signup'),
              }

    return (
        <div className="min-h-screen flex flex-col lg:flex-row">
            {/* ====== Bam dik — form */}
            <div className="auth-cream relative flex flex-1 flex-col lg:w-1/2">
                {/* ====== Bhasha toggle. Login-er AGEI lagbe — jini Bangla chara
                         porte paren na, tini "Sign In" dekhe atke jaben. */}
                <div className="flex items-center justify-between p-5">
                    <span
                        className="grid h-10 w-10 place-items-center rounded-[12px] text-[17px] font-extrabold text-ink"
                        style={{ backgroundColor: 'var(--color-lime)' }}
                    >
                        E
                    </span>

                    <div className="segment" role="group" aria-label="বাংলা / English">
                        <button
                            onClick={() => changeLanguage('bn')}
                            className={`segment-item !px-3 !py-1.5 inline-flex items-center gap-1.5
                                        ${lang === 'bn' ? 'segment-item-on' : ''}`}
                            aria-pressed={lang === 'bn'}
                        >
                            <HiOutlineLanguage className="text-[15px]" />
                            বাংলা
                        </button>
                        <button
                            onClick={() => changeLanguage('en')}
                            className={`segment-item !px-3 !py-1.5 ${lang === 'en' ? 'segment-item-on' : ''}`}
                            aria-pressed={lang === 'en'}
                        >
                            EN
                        </button>
                    </div>
                </div>

                <div className="flex flex-1 items-center justify-center px-6 pb-14">
                    <div className="w-full max-w-[400px] animate-rise">
                        <h1 className="text-center text-[38px] font-extrabold leading-none tracking-[-0.03em] text-ink">
                            {step === 'signin'
                                ? t('auth.signIn')
                                : step === 'signup'
                                  ? t('auth.signUp')
                                  : t('auth.verify')}
                        </h1>

                        <p className="mt-3 text-center text-[13.5px] text-ink-soft">
                            {step === 'otp' ? t('auth.otpSentTo', { email: form.email }) : t('auth.welcome')}
                        </p>

                        {error && (
                            <p className="mt-5 rounded-[14px] bg-alert-soft px-4 py-3 text-center text-[13px] font-medium text-alert">
                                {error}
                            </p>
                        )}

                        {step === 'signin' && (
                            <form onSubmit={handleSignIn} className="mt-7 space-y-3.5">
                                <input
                                    name="email"
                                    type="email"
                                    value={form.email}
                                    onChange={change}
                                    className="auth-input"
                                    placeholder={t('auth.email')}
                                    autoComplete="email"
                                />

                                <div className="relative">
                                    <input
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        value={form.password}
                                        onChange={change}
                                        className="auth-input pr-14"
                                        placeholder={t('auth.password')}
                                        autoComplete="current-password"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((show) => !show)}
                                        aria-label={t('auth.password')}
                                        className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-faint transition-colors hover:text-ink"
                                    >
                                        {showPassword ? (
                                            <HiOutlineEyeSlash className="text-[18px]" />
                                        ) : (
                                            <HiOutlineEye className="text-[18px]" />
                                        )}
                                    </button>
                                </div>

                                <div className="pt-2">
                                    <button type="submit" disabled={busy} className="auth-btn">
                                        {busy ? t('common.loading') : t('auth.signIn')}
                                    </button>
                                </div>

                                {/* ====== Chhoto screen e dan pasher panel dekha jay na,
                                         tai signup-e jaoar poth ekhane-o rakha */}
                                <p className="pt-3 text-center text-[13px] text-ink-soft lg:hidden">
                                    {t('auth.noAccount')}{' '}
                                    <button type="button" onClick={() => go('signup')} className="auth-link">
                                        {t('auth.signUp')}
                                    </button>
                                </p>
                            </form>
                        )}

                        {step === 'signup' && (
                            <form onSubmit={handleSignUp} className="mt-7 space-y-3.5">
                                <input
                                    name="organizationName"
                                    value={form.organizationName}
                                    onChange={change}
                                    className="auth-input"
                                    placeholder={t('auth.orgName')}
                                />
                                <input
                                    name="fullName"
                                    value={form.fullName}
                                    onChange={change}
                                    className="auth-input"
                                    placeholder={t('auth.fullName')}
                                />
                                <input
                                    name="email"
                                    type="email"
                                    value={form.email}
                                    onChange={change}
                                    className="auth-input"
                                    placeholder={t('auth.email')}
                                    autoComplete="email"
                                />
                                <input
                                    name="password"
                                    type="password"
                                    value={form.password}
                                    onChange={change}
                                    className="auth-input"
                                    placeholder={t('auth.password')}
                                    autoComplete="new-password"
                                />

                                <div className="pt-2">
                                    <button type="submit" disabled={busy} className="auth-btn">
                                        {busy ? t('common.loading') : t('auth.signUp')}
                                    </button>
                                </div>

                                <p className="pt-3 text-center text-[13px] text-ink-soft lg:hidden">
                                    {t('auth.haveAccount')}{' '}
                                    <button type="button" onClick={() => go('signin')} className="auth-link">
                                        {t('auth.signIn')}
                                    </button>
                                </p>
                            </form>
                        )}

                        {step === 'otp' && (
                            <form onSubmit={handleVerify} className="mt-7 space-y-3.5">
                                <input
                                    name="otp"
                                    value={form.otp}
                                    onChange={change}
                                    className="auth-input num text-center !text-[26px] !tracking-[0.4em]"
                                    placeholder="0000"
                                    maxLength={4}
                                    inputMode="numeric"
                                />

                                <div className="pt-2">
                                    <button type="submit" disabled={busy} className="auth-btn">
                                        {busy ? t('common.loading') : t('auth.verify')}
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleResend}
                                    className="w-full pt-2 text-center text-[13px] auth-link"
                                >
                                    {t('auth.resendOtp')}
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            </div>

            {/* ====== Dan dik — chhobi ar ulto dik-er poth.
                     Chhobi ta SVG (components/common/SkylinePanel): raat-er bhoban,
                     jala janala = bhaRa deoa unit, ondhokar = khali.
                     Skyline nicher band e, upore poriskar akash — sekhane-i lekha. */}
            <div
                className="relative flex min-h-[380px] flex-col overflow-hidden lg:min-h-screen lg:w-1/2"
                style={{
                    background:
                        'linear-gradient(170deg, #0f1115 0%, #171c24 45%, #232935 100%)',
                }}
            >
                <SkylinePanel />

                {/* ====== Lekha-ta uporer bhage — skyline-er upore, tai kono
                         overlay layer chara-i poRa jay */}
                <div className="relative flex flex-1 flex-col items-center justify-center px-8 pb-[42%] pt-14 text-center lg:pb-[38%]">
                    <h2 className="text-[38px] font-extrabold leading-[1.05] tracking-[-0.03em] text-white sm:text-[46px]">
                        {aside.title}
                    </h2>

                    <p className="mt-5 max-w-sm text-[14.5px] leading-relaxed text-white/75">
                        {aside.body}
                    </p>

                    <button onClick={aside.onCta} className="auth-btn-outline mt-9">
                        {aside.cta}
                    </button>
                </div>
            </div>
        </div>
    )
}

export default Login
