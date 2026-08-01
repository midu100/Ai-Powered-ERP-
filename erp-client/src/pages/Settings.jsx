import React from 'react'
import { useSelector } from 'react-redux'
import {
    HiOutlineCpuChip,
    HiOutlineCheckCircle,
    HiOutlineXCircle,
    HiOutlineLanguage,
    HiOutlineBuildingOffice2,
} from 'react-icons/hi2'
import { useGetAiStatusQuery } from '../store/api/aiApi'
import { selectCurrentUser, selectTenant } from '../store/slices/authSlice'
import { PageHead, ErrorState, CardSkeleton, Meter } from '../components/common/Ui'
import { useT } from '../lib/useT'
import { useLanguage } from '../lib/useLanguage'

const CAPABILITIES = ['supportsTools', 'supportsVision', 'supportsEmbedding']

// ============= Settings =========
// Ekhane sudhu ja user sotti-i bodlate ba dekhte pare. AI provider-er key
// `.env` e — UI theke bodlano jay na, tai ekhane sudhu "ke configured, ke noy"
// dekhai. Key na thakle kon feature bondho thakbe, seta bojha joruri.
const Settings = () => {
    const { t, num, pct } = useT()
    const { lang, changeLanguage } = useLanguage()

    const user = useSelector(selectCurrentUser)
    const tenant = useSelector(selectTenant)

    const { data, isLoading, error, refetch } = useGetAiStatusQuery()

    const status = data?.data
    const budget = status?.budget
    const usedPercent = budget?.limit ? (budget.used / budget.limit) * 100 : 0

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('nav.settings')} />

            <div className="grid lg:grid-cols-2 gap-4">
                {/* ====== Protishthan */}
                <div className="card p-4 sm:p-5">
                    <h2 className="h-section flex items-center gap-2 mb-4">
                        <HiOutlineBuildingOffice2 className="text-[17px] text-ink-faint" />
                        {t('settings.organization')}
                    </h2>

                    <dl className="space-y-2.5 text-[13.5px]">
                        <div className="flex justify-between gap-3">
                            <dt className="text-ink-soft">{t('common.name')}</dt>
                            <dd className="font-semibold text-ink">{tenant?.name || '—'}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                            <dt className="text-ink-soft">{t('settings.pack')}</dt>
                            <dd className="font-semibold text-ink">{tenant?.activePack || '—'}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                            <dt className="text-ink-soft">{t('settings.you')}</dt>
                            <dd className="font-semibold text-ink">
                                {user?.fullName}
                                <span className="ml-1.5 font-normal capitalize text-ink-faint">
                                    {user?.role}
                                </span>
                            </dd>
                        </div>
                        <div className="flex justify-between gap-3">
                            <dt className="text-ink-soft">{t('common.email')}</dt>
                            <dd className="num text-ink">{user?.email}</dd>
                        </div>
                    </dl>
                </div>

                {/* ====== Bhasha */}
                <div className="card p-4 sm:p-5">
                    <h2 className="h-section flex items-center gap-2 mb-4">
                        <HiOutlineLanguage className="text-[17px] text-ink-faint" />
                        {t('settings.language')}
                    </h2>

                    <div className="segment">
                        <button
                            onClick={() => changeLanguage('bn')}
                            className={`segment-item ${lang === 'bn' ? 'segment-item-on' : ''}`}
                        >
                            বাংলা
                        </button>
                        <button
                            onClick={() => changeLanguage('en')}
                            className={`segment-item ${lang === 'en' ? 'segment-item-on' : ''}`}
                        >
                            English
                        </button>
                    </div>

                    <p className="mt-3 text-[12.5px] text-ink-soft leading-relaxed">
                        {t('settings.languageHint')}
                    </p>
                </div>

                {/* ====== AI budget */}
                <div className="card p-4 sm:p-5">
                    <h2 className="h-section mb-4">{t('settings.aiBudget')}</h2>

                    {isLoading ? (
                        <CardSkeleton rows={2} />
                    ) : (
                        <>
                            <div className="flex items-end justify-between gap-3 mb-2.5">
                                <span className="num text-[24px] font-extrabold text-ink">
                                    {num(budget?.used || 0)}
                                </span>
                                <span className="num text-[13px] text-ink-faint">
                                    / {num(budget?.limit || 0)} {t('settings.tokens')}
                                </span>
                            </div>

                            <Meter value={usedPercent} tone={usedPercent > 85 ? 'alert' : undefined} />

                            <p className="mt-3 text-[12.5px] text-ink-soft leading-relaxed">
                                {budget?.allowed
                                    ? t('settings.budgetOk', { pct: pct(usedPercent) })
                                    : t('settings.budgetExceeded')}
                            </p>

                            {status?.usage && (
                                <p className="mt-2 text-[12px] text-ink-faint">
                                    {t('settings.thisMonth', {
                                        calls: num(status.usage.calls || 0),
                                        month: status.usage.month,
                                    })}
                                </p>
                            )}
                        </>
                    )}
                </div>

                {/* ====== Provider */}
                <div className="card p-4 sm:p-5">
                    <h2 className="h-section flex items-center gap-2 mb-4">
                        <HiOutlineCpuChip className="text-[17px] text-ink-faint" />
                        {t('settings.aiProviders')}
                    </h2>

                    {isLoading ? (
                        <CardSkeleton rows={4} />
                    ) : (
                        <div className="space-y-2">
                            {(status?.providers || []).map((provider) => (
                                <div
                                    key={provider.key}
                                    className="flex items-center gap-3 rounded-[10px] bg-sunken px-3 py-2.5"
                                >
                                    {provider.configured ? (
                                        <HiOutlineCheckCircle className="text-[17px] text-money shrink-0" />
                                    ) : (
                                        <HiOutlineXCircle className="text-[17px] text-ink-faint shrink-0" />
                                    )}

                                    <span className="text-[13.5px] font-semibold capitalize text-ink">
                                        {provider.key}
                                    </span>

                                    {provider.active && (
                                        <span className="badge badge-accent">{t('settings.active')}</span>
                                    )}

                                    <span className="flex-1" />

                                    {/* ====== Kon provider ki parey. Quota shesh hole
                                             fallback kothay jabe seta ei theke bojha jay. */}
                                    <span className="flex gap-1.5">
                                        {CAPABILITIES.filter((cap) => provider[cap]).map((cap) => (
                                            <span key={cap} className="badge badge-mute">
                                                {t(`settings.cap.${cap}`)}
                                            </span>
                                        ))}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}

                    <p className="mt-3 text-[12.5px] text-ink-faint leading-relaxed">
                        {t('settings.providerHint', { count: num(status?.toolCount || 0) })}
                    </p>
                </div>
            </div>
        </>
    )
}

export default Settings
