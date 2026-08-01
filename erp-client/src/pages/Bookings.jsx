import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { HiOutlineClipboardDocumentCheck, HiOutlinePlus, HiOutlineKey } from 'react-icons/hi2'
import {
    useGetBookingsQuery,
    useHandoverBookingMutation,
    useCancelBookingMutation,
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
import BookingForm from '../components/forms/BookingForm'
import { useT } from '../lib/useT'

// ============= Booking (flat bikri) =========
// Bhara-r pashapashi ei pack-er onno dhara: unit bikri → down payment →
// kisti schedule → handover. Ekhane booking-er talika ar notun booking.
// Kisti gulo alada page e — ekta booking-er 24-ta kisti ei table e dhukale
// asol jinis (kon flat kar kache gelo) hariye jeto.
const Bookings = () => {
    const { t, money, num, date, localName } = useT()

    const [page, setPage] = useState(1)
    const [creating, setCreating] = useState(false)

    const { data, isLoading, error, refetch } = useGetBookingsQuery({ page, limit: 20 })
    const [handover, { isLoading: handingOver }] = useHandoverBookingMutation()
    const [cancelBooking] = useCancelBookingMutation()

    const bookings = data?.data || []
    const summary = data?.summary


    const handleHandover = async (booking) => {
        try {
            const result = await handover({ id: booking._id }).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    const handleCancel = async (booking) => {
        try {
            const result = await cancelBooking({ id: booking._id }).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('nav.bookings')}>
                <button onClick={() => setCreating(true)} className="btn btn-primary btn-sm">
                    <HiOutlinePlus className="text-[16px]" />
                    {t('booking.new')}
                </button>
            </PageHead>

            {summary && (
                <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-5 max-w-lg">
                    <StatCard label={t('booking.totalValue')} amount={summary.totalValue} prefix="৳" />
                    <StatCard label={t('booking.count')} amount={summary.bookingCount} />
                </div>
            )}

            {isLoading ? (
                <TableSkeleton cols={6} />
            ) : bookings.length === 0 ? (
                <EmptyState
                    icon={HiOutlineClipboardDocumentCheck}
                    title={t('booking.noneTitle')}
                    hint={t('booking.noneHint')}
                    action={
                        <button onClick={() => setCreating(true)} className="btn btn-primary btn-sm">
                            {t('booking.new')}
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
                                    <th className="th">{t('unit.no')}</th>
                                    <th className="th">{t('booking.buyer')}</th>
                                    <th className="th text-right">{t('booking.salePrice')}</th>
                                    <th className="th text-right">{t('booking.downPayment')}</th>
                                    <th className="th text-right">{t('booking.installments')}</th>
                                    <th className="th">{t('common.status')}</th>
                                    <th className="th"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {bookings.map((booking) => (
                                    <tr key={booking._id} className="tr-hover">
                                        <td className="td num text-[12px] text-ink-faint">{booking.code}</td>
                                        <td className="td font-semibold">
                                            {booking.unitId?.unitNo}
                                            <span className="ml-1.5 text-[11.5px] font-normal text-ink-faint">
                                                {localName(booking.propertyId)}
                                            </span>
                                        </td>
                                        <td className="td">{localName(booking.partyId)}</td>
                                        <td className="td num text-right">{money(booking.netPayable)}</td>
                                        <td className="td num text-right text-money font-semibold">
                                            {money(booking.downPayment)}
                                        </td>
                                        <td className="td num text-right text-ink-soft">
                                            {num(booking.installmentCount)}
                                        </td>
                                        <td className="td">
                                            <StatusPill status={booking.status} />
                                        </td>
                                        <td className="td">
                                            <div className="flex justify-end gap-2">
                                                {booking.status === 'booked' && (
                                                    <>
                                                        <button
                                                            onClick={() => handleHandover(booking)}
                                                            disabled={handingOver}
                                                            className="btn btn-money btn-sm"
                                                            title={t('booking.handoverHint')}
                                                        >
                                                            <HiOutlineKey className="text-[15px]" />
                                                            {t('booking.handover')}
                                                        </button>
                                                        <button
                                                            onClick={() => handleCancel(booking)}
                                                            className="btn btn-ghost btn-sm"
                                                        >
                                                            {t('common.cancel')}
                                                        </button>
                                                    </>
                                                )}
                                            </div>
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

            <BookingForm open={creating} onClose={() => setCreating(false)} />
        </>
    )
}

export default Bookings
