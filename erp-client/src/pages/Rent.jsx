import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { HiOutlineBanknotes, HiOutlineBolt } from 'react-icons/hi2'
import {
    useGetRentInvoicesQuery,
    useGetArrearsQuery,
    useGenerateMonthlyRentMutation,
} from '../store/api/packApi'
import StatCard from '../components/common/StatCard'
import {
    PageHead,
    EmptyState,
    ErrorState,
    TableSkeleton,
    StatusPill,
    Pagination,
} from '../components/common/Ui'
import PaymentForm from '../components/forms/PaymentForm'
import { useT } from '../lib/useT'

// ============= Rent invoice + arrears =========
// Duita tab: sob bill, ar sudhu bokeya. Bokeya-r tab-ta age dekhano hoy na —
// karon sadharon din e "ei mash-er bill" dekha-i beshi dorkar.
const Rent = () => {
    const { t, money, num, pct, month, localName } = useT()

    const [tab, setTab] = useState('invoices')
    const [page, setPage] = useState(1)
    const [payFor, setPayFor] = useState(null)

    const { data, isLoading, error: loadError, refetch } = useGetRentInvoicesQuery({ page, limit: 20 })
    const { data: arrears, isLoading: arrearsLoading } = useGetArrearsQuery(undefined, {
        skip: tab !== 'arrears',
    })
    const [generate, { isLoading: generating }] = useGenerateMonthlyRentMutation()

    const invoices = data?.data || []
    const summary = data?.summary

    const handleGenerate = async () => {
        try {
            const result = await generate({}).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }


    if (loadError) return <ErrorState error={loadError} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('rent.title')}>
                <button onClick={handleGenerate} disabled={generating} className="btn btn-lime btn-sm">
                    <HiOutlineBolt className="text-[16px]" />
                    {t('rent.generate')}
                </button>
            </PageHead>

            {summary && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
                    <StatCard label={t('rent.billed')} amount={summary.billed} prefix="৳" />
                    <StatCard label={t('rent.collected')} amount={summary.collected} prefix="৳" tone="money" />
                    <StatCard
                        label={t('rent.due')}
                        amount={summary.outstanding}
                        prefix="৳"
                        tone={summary.outstanding > 0 ? 'alert' : undefined}
                    />
                    <StatCard label={t('dash.collectionRate')} value={pct(summary.collectionRate)} />
                </div>
            )}

            <div className="segment mb-4">
                <button
                    onClick={() => setTab('invoices')}
                    className={`segment-item ${tab === 'invoices' ? 'segment-item-on' : ''}`}
                >
                    {t('rent.title')}
                </button>
                <button
                    onClick={() => setTab('arrears')}
                    className={`segment-item ${tab === 'arrears' ? 'segment-item-on' : ''}`}
                >
                    {t('rent.due')}
                </button>
            </div>

            {tab === 'invoices' ? (
                isLoading ? (
                    <TableSkeleton cols={6} />
                ) : invoices.length === 0 ? (
                    <EmptyState
                        icon={HiOutlineBanknotes}
                        title={t('common.noData')}
                        action={
                            <button onClick={handleGenerate} className="btn btn-lime btn-sm">
                                {t('rent.generate')}
                            </button>
                        }
                    />
                ) : (
                    <>
                        <div className="card overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr>
                                        <th className="th">{t('rent.month')}</th>
                                        <th className="th">{t('lease.tenant')}</th>
                                        <th className="th">{t('unit.no')}</th>
                                        <th className="th text-right">{t('common.amount')}</th>
                                        <th className="th text-right">{t('rent.due')}</th>
                                        <th className="th">{t('common.status')}</th>
                                        <th className="th"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {invoices.map((invoice) => (
                                        <tr key={invoice._id} className="tr-hover">
                                            <td className="td font-semibold">{month(invoice.month)}</td>
                                            <td className="td">{localName(invoice.partyId)}</td>
                                            <td className="td text-ink-soft">{invoice.unitId?.unitNo}</td>
                                            <td className="td num text-right">{money(invoice.totalAmount)}</td>
                                            <td className="td num text-right font-semibold">
                                                {invoice.dueAmount > 0 ? (
                                                    <span className="text-alert">{money(invoice.dueAmount)}</span>
                                                ) : (
                                                    <span className="text-ink-faint">—</span>
                                                )}
                                            </td>
                                            <td className="td">
                                                <StatusPill status={invoice.status} />
                                            </td>
                                            <td className="td text-right">
                                                {invoice.dueAmount > 0 && (
                                                    <button
                                                        onClick={() => setPayFor(invoice)}
                                                        className="btn btn-money btn-sm"
                                                    >
                                                        {t('nav.payments')}
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <Pagination
                            page={data?.pagination?.page || 1}
                            totalPages={data?.pagination?.totalPages || 1}
                            onChange={setPage}
                        />
                    </>
                )
            ) : arrearsLoading ? (
                <TableSkeleton cols={4} />
            ) : (arrears?.data || []).length === 0 ? (
                <EmptyState icon={HiOutlineBanknotes} title={t('common.noData')} />
            ) : (
                <>
                    {arrears?.summary && (
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                            {Object.entries(arrears.summary.aging || {}).map(([bucket, amount]) => (
                                <div key={bucket} className="card p-3.5">
                                    <p className="text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
                                        {bucket} d
                                    </p>
                                    <p className="num mt-1.5 text-[19px] font-extrabold text-ink">
                                        {money(amount, { compact: true })}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="card overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr>
                                    <th className="th">{t('common.name')}</th>
                                    <th className="th">{t('common.phone')}</th>
                                    <th className="th text-right">{t('rent.due')}</th>
                                    <th className="th">{t('common.date')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {arrears.data.map((row, index) => (
                                    <tr key={index} className="tr-hover">
                                        <td className="td font-semibold">{localName(row.party)}</td>
                                        <td className="td num text-ink-soft">{row.party?.phone}</td>
                                        <td className="td num text-right font-bold text-alert">
                                            {money(row.totalDue)}
                                        </td>
                                        <td className="td">
                                            <span className="badge badge-alert">
                                                {num(row.daysOverdue)} d · {row.bucket}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            <PaymentForm
                open={Boolean(payFor)}
                onClose={() => setPayFor(null)}
                target={
                    payFor && {
                        partyId: payFor.partyId?._id || payFor.partyId,
                        refType: 'rentInvoice',
                        refId: payFor._id,
                        dueAmount: payFor.dueAmount,
                        caption: `${localName(payFor.partyId)} · ${payFor.unitId?.unitNo} · ${month(payFor.month)}`,
                    }
                }
            />
        </>
    )
}

export default Rent
