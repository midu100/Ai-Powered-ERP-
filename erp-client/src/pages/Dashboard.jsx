import React from 'react'
import { Link } from 'react-router'
import {
    HiOutlineSparkles,
    HiOutlineArrowRight,
    HiOutlineCheckCircle,
    HiOutlineHome,
} from 'react-icons/hi2'
import { useGetDashboardQuery, useGetNarrativeQuery } from '../store/api/dashboardApi'
import StatCard from '../components/common/StatCard'
import { PageHead, EmptyState, ErrorState, Skeleton, SeverityDot, Meter, StatusPill } from '../components/common/Ui'
import { useT } from '../lib/useT'

// ============= Executive dashboard =========
// KPI gulo deterministic ar sathe sathe ashe. AI narrative ALADA call —
// tai AI slow ba bondho thakleo ei page ta khali dekhay na.
const Dashboard = () => {
    const { t, money, pct, num, relative, localName, localText, values } = useT()

    const { data, isLoading, error, refetch } = useGetDashboardQuery()
    // ====== Narrative fail korle chup thaki — page-er baki ta thik ache
    const { data: narrative, isFetching: narrativeLoading, isError: narrativeError } =
        useGetNarrativeQuery()

    const kpi = data?.data?.kpi
    const alerts = data?.data?.alerts || []

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('dash.title')} hint={t('common.thisMonth')} />

            {/* ====== AI briefing. Uporer block ta AI-r, tai accent kinara —
                     kintu KPI card gulor shanto bhab noshto kore na. */}
            {!narrativeError && (
                <div className="card-ai p-4 sm:p-5 mb-5 animate-rise">
                    <span className="ai-mark">
                        <HiOutlineSparkles className="text-[15px]" />
                        {t('dash.briefing')}
                    </span>

                    {narrativeLoading ? (
                        <div className="mt-3 space-y-2">
                            <Skeleton className="h-4 w-full" />
                            <Skeleton className="h-4 w-11/12" />
                            <Skeleton className="h-4 w-2/3" />
                        </div>
                    ) : (
                        <p className="mt-2.5 text-[14px] leading-relaxed text-ink">
                            {narrative?.data?.narrative}
                        </p>
                    )}
                </div>
            )}

            {/* ====== KPI */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <StatCard
                    label={t('dash.todayCollection')}
                    amount={kpi?.todayCollection}
                    prefix="৳"
                    loading={isLoading}
                />
                <StatCard
                    label={t('dash.monthCollected')}
                    amount={kpi?.monthCollected}
                    prefix="৳"
                    loading={isLoading}
                />
                <StatCard
                    label={t('dash.outstanding')}
                    amount={kpi?.outstanding}
                    prefix="৳"
                    tone={kpi?.outstanding > 0 ? 'alert' : undefined}
                    loading={isLoading}
                />
                <StatCard
                    label={t('dash.cashInHand')}
                    amount={kpi?.cashInHand}
                    prefix="৳"
                    tone={kpi?.cashInHand < 0 ? 'alert' : 'money'}
                    loading={isLoading}
                />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-3 sm:mt-4">
                <StatCard
                    label={t('dash.occupancy')}
                    value={kpi ? pct(kpi.occupancyRate) : '—'}
                    loading={isLoading}
                    sub={kpi ? `${num(kpi.totalUnits - kpi.vacantUnits)} / ${num(kpi.totalUnits)}` : undefined}
                />
                <StatCard
                    label={t('dash.vacantUnits')}
                    amount={kpi?.vacantUnits}
                    tone={kpi?.vacantUnits > 0 ? 'alert' : undefined}
                    loading={isLoading}
                />
                <StatCard
                    label={t('dash.monthProfit')}
                    amount={kpi?.monthProfit}
                    prefix="৳"
                    tone={kpi?.monthProfit >= 0 ? 'money' : 'alert'}
                    loading={isLoading}
                />
                {/* ====== Ei tile-ta rent-roll-er songa: ei mash-e JA bill hoyeche
                         tar koto ongsho shodh holo. Uporer "এই মাসে আদায়" alada jinis —
                         oita ei mash-e HATE asha taka, jekono mash-er bill-er bipurite. */}
                <StatCard
                    label={t('dash.billCollectionRate')}
                    value={kpi ? pct(kpi.billCollectionRate) : '—'}
                    loading={isLoading}
                    sub={kpi ? `${t('dash.monthBilled')} ${money(kpi.monthBilled)}` : undefined}
                />
            </div>

            {/* ====== Alert — taka-r impact die sajano (server e sort kora) */}
            <div className="mt-6 grid lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                    <h2 className="h-section mb-3">{t('dash.alerts')}</h2>

                    {isLoading ? (
                        <div className="space-y-2.5">
                            {[0, 1, 2].map((i) => (
                                <div key={i} className="card-pad">
                                    <Skeleton className="h-4 w-3/4" />
                                </div>
                            ))}
                        </div>
                    ) : alerts.length === 0 ? (
                        <EmptyState icon={HiOutlineCheckCircle} title={t('dash.noAlerts')} />
                    ) : (
                        <div className="space-y-2.5">
                            {alerts.map((alert) => (
                                <div
                                    key={alert.key}
                                    className="card px-4 py-3.5 flex items-start gap-3 animate-rise"
                                >
                                    <span className="mt-1.5">
                                        <SeverityDot severity={alert.severity} />
                                    </span>

                                    <p className="flex-1 text-[13.5px] leading-relaxed text-ink">
                                        {/* ====== Number gulo lang onujayi format kore boshai,
                                                 tai Bangla mode e ৳১,২৩,৪৫৬ dekhay */}
                                        {t(alert.titleKey, values(alert.values))}
                                    </p>

                                    {alert.impactAmount > 0 && (
                                        <span className="num shrink-0 text-[13px] font-bold text-alert">
                                            {money(alert.impactAmount, { compact: true })}
                                        </span>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* ====== Bokeya */}
                <div>
                    <div className="flex items-center justify-between mb-3">
                        <h2 className="h-section">{t('dash.topArrears')}</h2>
                        <Link to="/rent" className="text-[12px] font-bold text-accent-deep hover:underline">
                            {t('common.viewAll')}
                        </Link>
                    </div>

                    <div className="card divide-y divide-line/70">
                        {(data?.data?.topArrears || []).length === 0 ? (
                            <p className="px-4 py-8 text-center text-[13px] text-ink-faint">
                                {t('common.noData')}
                            </p>
                        ) : (
                            data.data.topArrears.map((row, index) => (
                                <div key={index} className="px-4 py-3 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        {/* ====== localName() — `nameBn || name` hardcode korle
                                                 English mode e-o Bangla naam-i uthe bosto */}
                                        <p className="truncate text-[13.5px] font-semibold text-ink">
                                            {localName(row)}
                                        </p>
                                        <p className="text-[11.5px] text-ink-faint">
                                            {t('dash.unpaidMonths', { count: num(row.unpaidMonths) })}
                                            {' · '}
                                            {t('dash.overdueDays', { days: num(row.daysOverdue) })}
                                        </p>
                                    </div>
                                    <span className="num shrink-0 text-[13px] font-bold text-alert">
                                        {money(row.due)}
                                    </span>
                                </div>
                            ))
                        )}
                    </div>

                    {/* ====== Onek din khali unit */}
                    {(data?.data?.idleUnits || []).length > 0 && (
                        <>
                            <h2 className="h-section mt-6 mb-3">{t('dash.idleUnits')}</h2>
                            <div className="card divide-y divide-line/70">
                                {data.data.idleUnits.map((unit, index) => (
                                    <div key={index} className="px-4 py-3">
                                        <div className="flex items-center justify-between gap-3">
                                            <p className="text-[13.5px] font-semibold text-ink">
                                                {unit.unitNo}
                                                <span className="ml-1.5 text-[11.5px] font-normal text-ink-faint">
                                                    {unit.property}
                                                </span>
                                            </p>
                                            <span className="num text-[12.5px] font-bold text-warn">
                                                −{money(unit.rentLostSoFar, { compact: true })}
                                            </span>
                                        </div>
                                        <p className="mt-1 text-[11.5px] text-ink-faint">
                                            {t('unit.vacantFor', { days: num(unit.daysVacant) })}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* ====== Shesh hote jaoa chukti */}
            {(data?.data?.expiringLeases || []).length > 0 && (
                <div className="mt-6">
                    <h2 className="h-section mb-3">{t('dash.expiringLeases')}</h2>
                    <div className="card overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr>
                                    <th className="th">{t('unit.no')}</th>
                                    <th className="th">{t('lease.tenant')}</th>
                                    <th className="th text-right">{t('unit.rent')}</th>
                                    <th className="th text-right">{t('common.date')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.data.expiringLeases.map((lease, index) => (
                                    <tr key={index} className="tr-hover">
                                        <td className="td font-semibold">{lease.unitNo}</td>
                                        <td className="td">{localText(lease, 'tenant')}</td>
                                        <td className="td num text-right">{money(lease.rent)}</td>
                                        <td className="td text-right text-warn font-semibold">
                                            {t('lease.endsIn', { days: num(lease.daysLeft) })}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </>
    )
}

export default Dashboard
