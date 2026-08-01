import React, { useState } from 'react'
import {
    HiOutlineChartBar,
    HiOutlineArrowTrendingUp,
    HiOutlineArrowTrendingDown,
} from 'react-icons/hi2'
import {
    useGetProfitLossQuery,
    useGetBalanceSheetQuery,
    useGetCashBookQuery,
    useGetPropertyNoiQuery,
    useGetMonthlyTrendQuery,
} from '../store/api/reportApi'
import StatCard from '../components/common/StatCard'
import { PageHead, ErrorState, CardSkeleton, TableSkeleton, Meter, EmptyState } from '../components/common/Ui'
import { useT } from '../lib/useT'

const TABS = ['pl', 'balance', 'cash', 'noi', 'trend']

// ====== Ekta dike-r line gulo — P&L ar balance sheet duitai eki chehara
const LineList = ({ rows, total, totalLabel, tone, money, localName }) => {
    const biggest = Math.max(...(rows || []).map((row) => Math.abs(row.amount)), 1)

    return (
        <div className="card p-4 sm:p-5">
            <div className="space-y-3">
                {(rows || []).length === 0 && (
                    <p className="text-[13px] text-ink-faint py-2">—</p>
                )}
                {(rows || []).map((row) => (
                    <div key={row.accountId || row.code}>
                        <div className="flex items-center justify-between gap-3 mb-1">
                            <span className="text-[13px] text-ink truncate">
                                <span className="num text-[11px] text-ink-faint mr-2">{row.code}</span>
                                {localName(row)}
                            </span>
                            <span className="num text-[13px] font-semibold text-ink shrink-0">
                                {money(row.amount)}
                            </span>
                        </div>
                        <Meter value={(Math.abs(row.amount) / biggest) * 100} tone={tone} />
                    </div>
                ))}
            </div>

            <div className="flex items-center justify-between gap-3 mt-4 pt-3.5 border-t border-line">
                <span className="text-[13.5px] font-bold text-ink">{totalLabel}</span>
                <span className="num text-[16px] font-extrabold text-ink">{money(total)}</span>
            </div>
        </div>
    )
}

// ============= Report =========
// Panch-ta report ek page-e tab kore. Alada alada page kore rakhle ek report
// theke arek report-e jete nav e ghurte hoto — accountant era ei gulo pashapashi
// mila-y dekhe.
const Reports = () => {
    const { t, money, num, pct, date, localName, localText, month } = useT()

    const [tab, setTab] = useState('pl')

    const { data: pl, isLoading: plLoading, error, refetch } = useGetProfitLossQuery()
    const { data: bs, isLoading: bsLoading } = useGetBalanceSheetQuery(undefined, {
        skip: tab !== 'balance',
    })
    const { data: cash, isLoading: cashLoading } = useGetCashBookQuery(undefined, { skip: tab !== 'cash' })
    const { data: noi, isLoading: noiLoading } = useGetPropertyNoiQuery(undefined, { skip: tab !== 'noi' })
    const { data: trend, isLoading: trendLoading } = useGetMonthlyTrendQuery(undefined, {
        skip: tab !== 'trend',
    })

    if (error) return <ErrorState error={error} onRetry={refetch} />

    // ====== Trend chart — library ana-r moto kichu na, protita mash ekta bar.
    // Recharts dhukale bundle 100kb+ barto ekta chart-er jonno.
    const trendRows = trend?.data || []
    const trendPeak = Math.max(...trendRows.map((row) => Math.max(row.income, row.expense)), 1)

    return (
        <>
            <PageHead title={t('nav.reports')} />

            <div className="segment mb-4 flex-wrap">
                {TABS.map((value) => (
                    <button
                        key={value}
                        onClick={() => setTab(value)}
                        className={`segment-item ${tab === value ? 'segment-item-on' : ''}`}
                    >
                        {t(`report.${value}`)}
                    </button>
                ))}
            </div>

            {/* ====== Profit & Loss */}
            {tab === 'pl' &&
                (plLoading ? (
                    <CardSkeleton rows={6} />
                ) : (
                    <>
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
                            <StatCard label={t('report.income')} amount={pl?.data?.totalIncome} prefix="৳" tone="money" />
                            <StatCard label={t('report.expense')} amount={pl?.data?.totalExpense} prefix="৳" tone="alert" />
                            <StatCard
                                label={t('report.netProfit')}
                                amount={pl?.data?.netProfit}
                                prefix="৳"
                                tone={pl?.data?.netProfit >= 0 ? 'money' : 'alert'}
                            />
                            <StatCard label={t('report.margin')} value={pct(pl?.data?.margin)} />
                        </div>

                        <div className="grid lg:grid-cols-2 gap-4">
                            <div>
                                <h2 className="h-section mb-3">{t('report.income')}</h2>
                                <LineList
                                    rows={pl?.data?.income}
                                    total={pl?.data?.totalIncome}
                                    totalLabel={t('report.totalIncome')}
                                    tone="money"
                                    money={money}
                                    localName={localName}
                                />
                            </div>
                            <div>
                                <h2 className="h-section mb-3">{t('report.expense')}</h2>
                                <LineList
                                    rows={pl?.data?.expense}
                                    total={pl?.data?.totalExpense}
                                    totalLabel={t('report.totalExpense')}
                                    tone="alert"
                                    money={money}
                                    localName={localName}
                                />
                            </div>
                        </div>
                    </>
                ))}

            {/* ====== Balance sheet */}
            {tab === 'balance' &&
                (bsLoading ? (
                    <CardSkeleton rows={6} />
                ) : (
                    <>
                        {/* ====== Balanced kina — eta-i prothome chokhe porar kotha */}
                        <div
                            className={`card px-4 py-3.5 mb-4 flex items-center justify-between gap-3 ${
                                bs?.data?.balanced ? '' : 'ring-1 ring-alert'
                            }`}
                        >
                            <span className="text-[13.5px] font-semibold text-ink">
                                {t('report.assetsEqual')}
                            </span>
                            <span
                                className={`num text-[14px] font-extrabold ${
                                    bs?.data?.balanced ? 'text-money' : 'text-alert'
                                }`}
                            >
                                {bs?.data?.balanced
                                    ? t('common.yes')
                                    : `${t('accounting.difference')} ${money(bs?.data?.difference)}`}
                            </span>
                        </div>

                        <div className="grid lg:grid-cols-3 gap-4">
                            <div>
                                <h2 className="h-section mb-3">{t('report.assets')}</h2>
                                <LineList
                                    rows={bs?.data?.assets}
                                    total={bs?.data?.totalAssets}
                                    totalLabel={t('report.totalAssets')}
                                    money={money}
                                    localName={localName}
                                />
                            </div>
                            <div>
                                <h2 className="h-section mb-3">{t('report.liabilities')}</h2>
                                <LineList
                                    rows={bs?.data?.liabilities}
                                    total={bs?.data?.totalLiabilities}
                                    totalLabel={t('report.totalLiabilities')}
                                    tone="alert"
                                    money={money}
                                    localName={localName}
                                />
                            </div>
                            <div>
                                <h2 className="h-section mb-3">{t('report.equity')}</h2>
                                <LineList
                                    rows={bs?.data?.equity}
                                    total={bs?.data?.totalEquity}
                                    totalLabel={t('report.totalEquity')}
                                    tone="money"
                                    money={money}
                                    localName={localName}
                                />
                            </div>
                        </div>
                    </>
                ))}

            {/* ====== Cash book */}
            {tab === 'cash' &&
                (cashLoading ? (
                    <TableSkeleton cols={5} />
                ) : (
                    <>
                        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-5">
                            <StatCard label={t('report.inflow')} amount={cash?.data?.totalInflow} prefix="৳" tone="money" />
                            <StatCard label={t('report.outflow')} amount={cash?.data?.totalOutflow} prefix="৳" tone="alert" />
                            <StatCard label={t('report.closing')} amount={cash?.data?.closingBalance} prefix="৳" />
                        </div>

                        {(cash?.data?.accounts || []).length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-4">
                                {cash.data.accounts.map((account) => (
                                    <span key={account.code} className="badge badge-mute">
                                        {account.name}
                                        <span className="num ml-1.5 font-bold">{money(account.balance)}</span>
                                    </span>
                                ))}
                            </div>
                        )}

                        <div className="card overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr>
                                        <th className="th">{t('common.date')}</th>
                                        <th className="th">{t('common.description')}</th>
                                        <th className="th text-right">{t('report.inflow')}</th>
                                        <th className="th text-right">{t('report.outflow')}</th>
                                        <th className="th text-right">{t('report.balance')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(cash?.data?.rows || []).slice(0, 100).map((row, index) => (
                                        <tr key={index} className="tr-hover">
                                            <td className="td text-ink-soft whitespace-nowrap">{date(row.date)}</td>
                                            <td className="td">
                                                {localText(row, 'narration')}
                                                <span className="block num text-[11.5px] text-ink-faint">
                                                    {row.refNo || row.code}
                                                </span>
                                            </td>
                                            <td className="td num text-right text-money">
                                                {row.inflow > 0 ? money(row.inflow) : ''}
                                            </td>
                                            <td className="td num text-right text-alert">
                                                {row.outflow > 0 ? money(row.outflow) : ''}
                                            </td>
                                            <td className="td num text-right font-semibold">
                                                {money(row.balance)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* ====== 100-er beshi row hole sposhto kore boli — chup kore
                                 kete dile user bhabbe eituku-i sob */}
                        {(cash?.data?.rows || []).length > 100 && (
                            <p className="mt-3 text-[12.5px] text-ink-faint">
                                {t('report.truncated', { shown: num(100), total: num(cash.data.rows.length) })}
                            </p>
                        )}
                    </>
                ))}

            {/* ====== Per-property NOI */}
            {tab === 'noi' &&
                (noiLoading ? (
                    <TableSkeleton cols={5} />
                ) : (noi?.data || []).length === 0 ? (
                    <EmptyState icon={HiOutlineChartBar} title={t('common.noData')} />
                ) : (
                    <>
                        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-5">
                            <StatCard label={t('report.income')} amount={noi?.summary?.totalIncome} prefix="৳" tone="money" />
                            <StatCard label={t('report.expense')} amount={noi?.summary?.totalExpense} prefix="৳" tone="alert" />
                            <StatCard label={t('report.noiTotal')} amount={noi?.summary?.totalNOI} prefix="৳" />
                        </div>

                        <div className="card overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr>
                                        <th className="th">{t('nav.properties')}</th>
                                        <th className="th text-right">{t('report.income')}</th>
                                        <th className="th text-right">{t('report.expense')}</th>
                                        <th className="th text-right">{t('report.noiTotal')}</th>
                                        <th className="th text-right">{t('report.margin')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {noi.data.map((row) => (
                                        <tr key={row.propertyId} className="tr-hover">
                                            <td className="td font-semibold">{localName(row.property)}</td>
                                            <td className="td num text-right text-money">{money(row.income)}</td>
                                            <td className="td num text-right text-alert">{money(row.expense)}</td>
                                            <td className="td num text-right font-bold">{money(row.noi)}</td>
                                            <td className="td num text-right">{pct(row.margin)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                ))}

            {/* ====== Monthly trend */}
            {tab === 'trend' &&
                (trendLoading ? (
                    <CardSkeleton rows={6} />
                ) : trendRows.length === 0 ? (
                    <EmptyState icon={HiOutlineChartBar} title={t('common.noData')} />
                ) : (
                    <div className="card p-4 sm:p-5">
                        <div className="flex items-center gap-4 mb-4 text-[12.5px]">
                            <span className="flex items-center gap-1.5 text-money font-semibold">
                                <HiOutlineArrowTrendingUp className="text-[15px]" />
                                {t('report.income')}
                            </span>
                            <span className="flex items-center gap-1.5 text-alert font-semibold">
                                <HiOutlineArrowTrendingDown className="text-[15px]" />
                                {t('report.expense')}
                            </span>
                        </div>

                        <div className="space-y-3.5">
                            {trendRows.map((row) => (
                                <div key={row.month}>
                                    <div className="flex items-center justify-between gap-3 mb-1.5">
                                        <span className="text-[12.5px] font-semibold text-ink">
                                            {month(row.month)}
                                        </span>
                                        <span
                                            className={`num text-[12.5px] font-bold ${
                                                row.netProfit >= 0 ? 'text-money' : 'text-alert'
                                            }`}
                                        >
                                            {money(row.netProfit)}
                                        </span>
                                    </div>
                                    {/* ====== Duita bar eki scale-e, na hole choto mash-er
                                             bar boro mash-er soman dekhaye bhul dharona dito */}
                                    <div className="space-y-1">
                                        <Meter value={(row.income / trendPeak) * 100} tone="money" />
                                        <Meter value={(row.expense / trendPeak) * 100} tone="alert" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
        </>
    )
}

export default Reports
