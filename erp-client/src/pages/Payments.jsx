import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { HiOutlineBanknotes, HiOutlinePlus, HiOutlineArrowUturnLeft } from 'react-icons/hi2'
import {
    useGetPaymentsQuery,
    useCancelPaymentMutation,
    useGetPartiesQuery,
} from '../store/api/partyApi'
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

// ============= Payment — ja taka HATE eshechhe =========
// Rent page-er "আদায়" button-o ekhane-i ashe, kintu oikhane ekta NIRDISHTO
// bill-e boshe. Ekhane party select kore taka nile server nijei purono bill
// theke ek ek kore melay (FIFO) — tai ke kon mash-er taka dilo seta niye
// user-ke matha ghamate hoy na.
const Payments = () => {
    const { t, money, num, date, localName } = useT()

    const [page, setPage] = useState(1)
    const [collecting, setCollecting] = useState(false)

    const { data, isLoading, error, refetch } = useGetPaymentsQuery({ page, limit: 20 })
    const { data: parties } = useGetPartiesQuery({ limit: 300 }, { skip: !collecting })

    const [cancelPayment] = useCancelPaymentMutation()

    const payments = data?.data || []
    const summary = data?.summary



    const handleCancel = async (payment) => {
        try {
            const result = await cancelPayment({ id: payment._id }).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('nav.payments')}>
                <button onClick={() => setCollecting(true)} className="btn btn-money btn-sm">
                    <HiOutlinePlus className="text-[16px]" />
                    {t('payment.collect')}
                </button>
            </PageHead>

            {summary && (
                <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-5 max-w-lg">
                    <StatCard
                        label={t('payment.totalCollected')}
                        amount={summary.totalCollected}
                        prefix="৳"
                        tone="money"
                    />
                    <StatCard label={t('payment.count')} amount={data?.pagination?.total} />
                </div>
            )}

            {isLoading ? (
                <TableSkeleton cols={6} />
            ) : payments.length === 0 ? (
                <EmptyState
                    icon={HiOutlineBanknotes}
                    title={t('payment.noneTitle')}
                    hint={t('payment.noneHint')}
                    action={
                        <button onClick={() => setCollecting(true)} className="btn btn-money btn-sm">
                            {t('payment.collect')}
                        </button>
                    }
                />
            ) : (
                <>
                    <div className="card overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr>
                                    <th className="th">{t('common.code')}</th>
                                    <th className="th">{t('common.date')}</th>
                                    <th className="th">{t('common.name')}</th>
                                    <th className="th">{t('common.method')}</th>
                                    <th className="th text-right">{t('common.amount')}</th>
                                    <th className="th">{t('common.status')}</th>
                                    <th className="th"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {payments.map((payment) => (
                                    <tr key={payment._id} className="tr-hover">
                                        <td className="td num text-[12px] text-ink-faint">{payment.code}</td>
                                        <td className="td text-ink-soft">{date(payment.date)}</td>
                                        <td className="td font-semibold">{localName(payment.partyId)}</td>
                                        <td className="td">
                                            <span className="badge badge-mute capitalize">{payment.method}</span>
                                            {payment.reference && (
                                                <span className="ml-1.5 num text-[11.5px] text-ink-faint">
                                                    {payment.reference}
                                                </span>
                                            )}
                                        </td>
                                        <td className="td num text-right font-bold text-money">
                                            {money(payment.amount)}
                                            {/* ====== Je taka kono bill-e bosheni — advance hisebe
                                                     party-r kachhe jama. Na dekhale "taka gelo kothay"
                                                     proshno tori hoy. */}
                                            {payment.unallocatedAmount > 0 && (
                                                <span className="block text-[11px] font-normal text-ink-faint">
                                                    {t('payment.unallocated', {
                                                        amount: money(payment.unallocatedAmount),
                                                    })}
                                                </span>
                                            )}
                                        </td>
                                        <td className="td">
                                            <StatusPill status={payment.status} />
                                        </td>
                                        <td className="td text-right">
                                            {payment.status === 'posted' && (
                                                <button
                                                    onClick={() => handleCancel(payment)}
                                                    className="btn btn-ghost btn-sm"
                                                    title={t('payment.cancelHint')}
                                                >
                                                    <HiOutlineArrowUturnLeft className="text-[15px]" />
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
            )}

            <PaymentForm
                open={collecting}
                onClose={() => setCollecting(false)}
                parties={parties?.data}
            />
        </>
    )
}

export default Payments
