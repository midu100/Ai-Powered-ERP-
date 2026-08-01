import React from 'react'
import toast from 'react-hot-toast'
import { HiOutlineBell, HiOutlineArrowPath, HiOutlineCheck, HiOutlineClock } from 'react-icons/hi2'
import {
    useGetRemindersQuery,
    useRefreshRemindersMutation,
    useUpdateReminderMutation,
} from '../store/api/aiApi'
import { PageHead, EmptyState, ErrorState, CardSkeleton, SeverityDot } from '../components/common/Ui'
import { useT } from '../lib/useT'

// ============= Reminder =========
// Server protidin cron e scan kore (bhaRa due, chukti shesh, VAT deadline).
// Ekhane sudhu dekhano ar nispotti kora.
const Reminders = () => {
    const { t, money, num, relative, values } = useT()

    const { data, isLoading, error, refetch } = useGetRemindersQuery({ limit: 60 })
    const [refresh, { isLoading: refreshing }] = useRefreshRemindersMutation()
    const [update] = useUpdateReminderMutation()

    const reminders = data?.data || []

    const handleRefresh = async () => {
        try {
            const result = await refresh().unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    const act = async (reminder, status, snoozeDays) => {
        try {
            await update({ id: reminder._id, status, snoozeDays }).unwrap()
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    // ====== Server i18n key + values dey; number gulo lang onujayi format hoy
    const renderTitle = (reminder) => t(reminder.titleKey, values(reminder.values))

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead
                title={t('nav.reminders')}
                hint={
                    data?.summary
                        ? `${num(data.summary.pending)} · ${money(data.summary.totalAmount)}`
                        : undefined
                }
            >
                <button onClick={handleRefresh} disabled={refreshing} className="btn btn-ghost btn-sm">
                    <HiOutlineArrowPath className={`text-[16px] ${refreshing ? 'animate-spin' : ''}`} />
                    {t('insight.refresh')}
                </button>
            </PageHead>

            {isLoading ? (
                <div className="space-y-2.5">
                    {[0, 1, 2].map((i) => (
                        <CardSkeleton key={i} rows={1} />
                    ))}
                </div>
            ) : reminders.length === 0 ? (
                <EmptyState icon={HiOutlineBell} title={t('common.noData')} />
            ) : (
                <div className="space-y-2.5">
                    {reminders.map((reminder) => (
                        <div key={reminder._id} className="card px-4 py-3.5 flex items-start gap-3 animate-rise">
                            <span className="mt-1.5">
                                <SeverityDot severity={reminder.severity} />
                            </span>

                            <div className="flex-1 min-w-0">
                                <p className="text-[13.5px] leading-relaxed text-ink">{renderTitle(reminder)}</p>
                                <p className="mt-1 text-[11.5px] text-ink-faint">
                                    {relative(reminder.dueDate)}
                                    {reminder.partyId?.phone ? ` · ${reminder.partyId.phone}` : ''}
                                </p>
                            </div>

                            {reminder.amount > 0 && (
                                <span className="num shrink-0 text-[13px] font-bold text-ink">
                                    {money(reminder.amount)}
                                </span>
                            )}

                            <div className="flex shrink-0 gap-1.5">
                                <button
                                    onClick={() => act(reminder, 'snoozed', 3)}
                                    className="btn-icon !h-8 !w-8"
                                    title="Snooze"
                                >
                                    <HiOutlineClock className="text-[16px]" />
                                </button>
                                <button
                                    onClick={() => act(reminder, 'done')}
                                    className="btn-icon !h-8 !w-8 hover:!text-money"
                                    title={t('common.confirm')}
                                >
                                    <HiOutlineCheck className="text-[16px]" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </>
    )
}

export default Reminders
