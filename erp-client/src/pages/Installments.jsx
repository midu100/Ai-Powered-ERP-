import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { HiOutlineCalendarDays } from 'react-icons/hi2'
import { useGetInstallmentsQuery, useGetInstallmentArrearsQuery } from '../store/api/packApi'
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

// ============= Kisti (installment) =========
// Booking-er kisti schedule. Duita tab: puro schedule, ar sudhu bokeya.
// Rent-er sathe kaathamo ek — icche kore, karon duita-i "protita mash-e
// eto taka ashar kotha" ar user duita page e alada niyom shikhbe keno.
const Installments = () => {
    const { t, money, num, date, localName, relative } = useT()

    const [tab, setTab] = useState('schedule')
    const [page, setPage] = useState(1)
    const [payFor, setPayFor] = useState(null)

    const { data, isLoading, error: loadError, refetch } = useGetInstallmentsQuery({ page, limit: 20 })
    const { data: arrears, isLoading: arrearsLoading } = useGetInstallmentArrearsQuery(undefined, {
        skip: tab !== 'arrears',
    })

    const rows = data?.data || []
    const summary = data?.summary


    if (loadError) return <ErrorState error={loadError} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('nav.installments')} />

            {summary && (
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-5">
                    <StatCard label={t('installment.scheduled')} amount={summary.scheduled} prefix="৳" />
                    <StatCard
                        label={t('installment.collected')}
                        amount={summary.collected}
                        prefix="৳"
                        tone="money"
                    />
                    <StatCard
                        label={t('installment.outstanding')}
                        amount={summary.outstanding}
                        prefix="৳"
                        tone={summary.outstanding > 0 ? 'alert' : undefined}
                    />
                </div>
            )}

            <div className="segment mb-4">
                <button
                    onClick={() => setTab('schedule')}
                    className={`segment-item ${tab === 'schedule' ? 'segment-item-on' : ''}`}
                >
                    {t('installment.schedule')}
                </button>
                <button
                    onClick={() => setTab('arrears')}
                    className={`segment-item ${tab === 'arrears' ? 'segment-item-on' : ''}`}
                >
                    {t('rent.due')}
                </button>
            </div>

            {tab === 'schedule' ? (
                isLoading ? (
                    <TableSkeleton cols={6} />
                ) : rows.length === 0 ? (
                    <EmptyState
                        icon={HiOutlineCalendarDays}
                        title={t('installment.noneTitle')}
                        hint={t('installment.noneHint')}
                    />
                ) : (
                    <>
                        <div className="card overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr>
                                        <th className="th">#</th>
                                        <th className="th">{t('booking.buyer')}</th>
                                        <th className="th">{t('unit.no')}</th>
                                        <th className="th">{t('installment.dueDate')}</th>
                                        <th className="th text-right">{t('common.amount')}</th>
                                        <th className="th text-right">{t('rent.due')}</th>
                                        <th className="th">{t('common.status')}</th>
                                        <th className="th"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row) => {
                                        const overdue = row.dueAmount > 0 && new Date(row.dueDate) < new Date()

                                        return (
                                            <tr key={row._id} className="tr-hover">
                                                <td className="td num font-semibold">
                                                    {num(row.installmentNo)}
                                                </td>
                                                <td className="td">{localName(row.partyId)}</td>
                                                <td className="td text-ink-soft">{row.unitId?.unitNo}</td>
                                                <td className="td">
                                                    <span className={overdue ? 'text-alert font-semibold' : ''}>
                                                        {date(row.dueDate)}
                                                    </span>
                                                    {/* ====== Tarikh-er pashe "koto din baki/parriye gache" —
                                                             sudhu tarikh dekhe matha-y hishab korte hoy */}
                                                    <span className="block text-[11.5px] text-ink-faint">
                                                        {relative(row.dueDate)}
                                                    </span>
                                                </td>
                                                <td className="td num text-right">{money(row.totalAmount)}</td>
                                                <td className="td num text-right font-semibold">
                                                    {row.dueAmount > 0 ? (
                                                        <span className="text-alert">{money(row.dueAmount)}</span>
                                                    ) : (
                                                        <span className="text-ink-faint">—</span>
                                                    )}
                                                </td>
                                                <td className="td">
                                                    <StatusPill status={row.status} />
                                                </td>
                                                <td className="td text-right">
                                                    {row.dueAmount > 0 && (
                                                        <button
                                                            onClick={() => setPayFor(row)}
                                                            className="btn btn-money btn-sm"
                                                        >
                                                            {t('nav.payments')}
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })}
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
                <EmptyState icon={HiOutlineCalendarDays} title={t('installment.noArrears')} />
            ) : (
                <>
                    {arrears?.summary?.aging && (
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                            {Object.entries(arrears.summary.aging).map(([bucket, amount]) => (
                                <div key={bucket} className="card p-3.5">
                                    <p className="text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
                                        {bucket} {t('common.days')}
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
                                                {num(row.daysOverdue)} {t('common.days')}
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
                defaultMethod="bank"
                target={
                    payFor && {
                        partyId: payFor.partyId?._id || payFor.partyId,
                        refType: 'installment',
                        refId: payFor._id,
                        dueAmount: payFor.dueAmount,
                        caption: `${localName(payFor.partyId)} · ${payFor.unitId?.unitNo} · #${num(payFor.installmentNo)}`,
                    }
                }
            />
        </>
    )
}

export default Installments
