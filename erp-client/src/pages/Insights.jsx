import React, { useState } from 'react'
import toast from 'react-hot-toast'
import {
    HiOutlineLightBulb,
    HiOutlineArrowPath,
    HiOutlineSparkles,
    HiOutlineChevronDown,
    HiOutlineCheckCircle,
} from 'react-icons/hi2'
import {
    useGetInsightsQuery,
    useRefreshInsightsMutation,
    useLazyExplainInsightQuery,
    useUpdateInsightStatusMutation,
} from '../store/api/aiApi'
import { PageHead, EmptyState, ErrorState, CardSkeleton, SeverityDot } from '../components/common/Ui'
import { useT } from '../lib/useT'

// ============= Advisor feed =========
// Protita finding-er sathe TAKA-r ongko ache ar server ei ta die-i sort kore
// diyeche — tai sob cheye dami somossa upore. Number gulo deterministic engine
// theke; AI sudhu chaile byakkha likhe (button chapte hobe, tai token opochoy nai).
const Insights = () => {
    const { t, money, num, values } = useT()

    const [openId, setOpenId] = useState(null)
    const [explanations, setExplanations] = useState({})

    const { data, isLoading, error, refetch } = useGetInsightsQuery({ limit: 50 })
    const [refresh, { isLoading: refreshing }] = useRefreshInsightsMutation()
    const [explain, { isFetching: explaining }] = useLazyExplainInsightQuery()
    const [updateStatus] = useUpdateInsightStatusMutation()

    const insights = data?.data || []

    const handleRefresh = async () => {
        try {
            const result = await refresh().unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    const handleExplain = async (insight) => {
        if (openId === insight._id) return setOpenId(null)
        setOpenId(insight._id)

        if (explanations[insight._id]) return

        try {
            const result = await explain(insight._id).unwrap()
            const text = result.data?.insight?.explanationBn || result.data?.insight?.explanation
            setExplanations((prev) => ({ ...prev, [insight._id]: text }))
        } catch (err) {
            // ====== AI bondho thakleo finding-ta thik ache — sudhu byakkha nai
            setExplanations((prev) => ({
                ...prev,
                [insight._id]: err?.data?.message || t('common.retry'),
            }))
        }
    }

    const dismiss = async (insight) => {
        try {
            await updateStatus({ id: insight._id, status: 'dismissed' }).unwrap()
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    // ====== Server i18n key + values dey; number gulo lang onujayi format hoy
    const renderTitle = (insight) => t(insight.titleKey, values(insight.values))

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead
                title={t('insight.title')}
                hint={
                    data?.summary?.totalImpact
                        ? `${t('insight.impact')} ${money(data.summary.totalImpact)}`
                        : undefined
                }
            >
                <button onClick={handleRefresh} disabled={refreshing} className="btn btn-ghost btn-sm">
                    <HiOutlineArrowPath className={`text-[16px] ${refreshing ? 'animate-spin' : ''}`} />
                    {t('insight.refresh')}
                </button>
            </PageHead>

            {isLoading ? (
                <div className="space-y-3">
                    {[0, 1, 2].map((i) => (
                        <CardSkeleton key={i} rows={2} />
                    ))}
                </div>
            ) : insights.length === 0 ? (
                <EmptyState
                    icon={HiOutlineCheckCircle}
                    title={t('insight.empty')}
                    action={
                        <button onClick={handleRefresh} className="btn btn-ghost btn-sm">
                            {t('insight.refresh')}
                        </button>
                    }
                />
            ) : (
                <div className="space-y-3">
                    {insights.map((insight) => (
                        <div key={insight._id} className="card p-4 sm:p-5 animate-rise">
                            <div className="flex items-start gap-3">
                                <span className="mt-2">
                                    <SeverityDot severity={insight.severity} />
                                </span>

                                <div className="flex-1 min-w-0">
                                    <p className="text-[14px] font-semibold leading-relaxed text-ink">
                                        {renderTitle(insight)}
                                    </p>

                                    {/* ====== Proman — user nijei jachai korte pare */}
                                    {insight.evidence?.length > 0 && (
                                        <div className="mt-3 rounded-[10px] bg-sunken px-3.5 py-2.5">
                                            <p className="text-[10.5px] font-bold uppercase tracking-wide text-ink-faint">
                                                {t('insight.evidence')}
                                            </p>
                                            <div className="mt-1.5 space-y-1">
                                                {insight.evidence.slice(0, 4).map((row, index) => (
                                                    <div
                                                        key={index}
                                                        className="flex items-baseline justify-between gap-3"
                                                    >
                                                        <span className="text-[12.5px] text-ink">
                                                            {row.label}
                                                            {row.detail && (
                                                                <span className="ml-1.5 text-[11.5px] text-ink-faint">
                                                                    {row.detail}
                                                                </span>
                                                            )}
                                                        </span>
                                                        {row.amount > 0 && (
                                                            <span className="num shrink-0 text-[12.5px] font-semibold text-ink-soft">
                                                                {money(row.amount)}
                                                            </span>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* ====== Ki korte hobe */}
                                    {insight.suggestedActions?.length > 0 && (
                                        <div className="mt-3 flex flex-wrap gap-1.5">
                                            {insight.suggestedActions.map((action) => (
                                                <span key={action.key} className="badge badge-accent">
                                                    {t(action.labelKey, action.values || {})}
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    {/* ====== AI byakkha — chapte hobe, tai kono token opochoy nai */}
                                    <div className="mt-3 flex items-center gap-3">
                                        <button
                                            onClick={() => handleExplain(insight)}
                                            className="inline-flex items-center gap-1.5 text-[12px] font-bold text-accent-deep hover:underline"
                                        >
                                            <HiOutlineSparkles className="text-[14px]" />
                                            {t('insight.explain')}
                                            <HiOutlineChevronDown
                                                className={`text-[13px] transition-transform ${
                                                    openId === insight._id ? 'rotate-180' : ''
                                                }`}
                                            />
                                        </button>

                                        <button
                                            onClick={() => dismiss(insight)}
                                            className="text-[12px] font-semibold text-ink-faint hover:text-ink"
                                        >
                                            {t('common.close')}
                                        </button>
                                    </div>

                                    {openId === insight._id && (
                                        <div className="card-ai mt-2.5 p-3.5">
                                            {explaining && !explanations[insight._id] ? (
                                                <p className="text-[13px] text-ink-faint animate-pulse-soft">
                                                    {t('ai.thinking')}
                                                </p>
                                            ) : (
                                                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink">
                                                    {explanations[insight._id]}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* ====== Taka-r ongko — ei ta-i sorting-er chabi, tai sob cheye chokhe pora */}
                                <div className="shrink-0 text-right">
                                    <p className="num text-[17px] font-extrabold leading-none text-alert">
                                        {money(insight.impactAmount, { compact: true })}
                                    </p>
                                    <p className="mt-1 text-[10.5px] font-bold uppercase tracking-wide text-ink-faint">
                                        {t('insight.impact')}
                                    </p>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </>
    )
}

export default Insights
