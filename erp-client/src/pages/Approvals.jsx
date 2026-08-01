import React, { useState } from 'react'
import toast from 'react-hot-toast'
import {
    HiOutlineInboxArrowDown,
    HiOutlineCheck,
    HiXMark,
    HiOutlineMicrophone,
    HiOutlineCamera,
    HiOutlinePencilSquare,
    HiOutlineExclamationTriangle,
} from 'react-icons/hi2'
import {
    useGetActionsQuery,
    useApproveActionMutation,
    useRejectActionMutation,
} from '../store/api/aiApi'
import { PageHead, EmptyState, ErrorState, CardSkeleton, StatusPill } from '../components/common/Ui'
import { useT } from '../lib/useT'

const SOURCE_ICON = {
    nlEntry: HiOutlinePencilSquare,
    voice: HiOutlineMicrophone,
    ocr: HiOutlineCamera,
    agent: HiOutlineInboxArrowDown,
    automation: HiOutlineInboxArrowDown,
}

// ============= AI approval inbox =========
// Decision 4-er mukh: AI ja-i proposal dik, ekhane manush na dekhle DB te
// kichu jay na. Tai protita card e — ki korte chay, kotota nishchit, ar
// kon field gulo se nije-o buJhe nai.
const Approvals = () => {
    const { t, money, num, dateTime, localText } = useT()

    const [filter, setFilter] = useState('pending')

    const { data, isLoading, error, refetch } = useGetActionsQuery({
        limit: 50,
        ...(filter ? { status: filter } : {}),
    })
    const [approve, { isLoading: approving }] = useApproveActionMutation()
    const [reject] = useRejectActionMutation()

    const actions = data?.data || []

    const handleApprove = async (action, force = false) => {
        try {
            const result = await approve({ id: action._id, force }).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    const handleReject = async (action) => {
        try {
            await reject({ id: action._id }).unwrap()
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    // ====== payload-er field gulo manush-porar moto kore dekhai
    const renderPayload = (payload) =>
        Object.entries(payload || {})
            .filter(([, value]) => value !== null && value !== undefined && value !== '')
            .map(([key, value]) => ({
                key,
                value:
                    typeof value === 'number' && /amount|rent|price|charge|deposit|cost/i.test(key)
                        ? money(value)
                        : typeof value === 'number'
                          ? num(value)
                          : String(value),
            }))

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('action.title')} hint={data?.summary?.pendingCount ? `${num(data.summary.pendingCount)}` : undefined}>
                <div className="segment">
                    {['pending', 'executed', ''].map((value) => (
                        <button
                            key={value || 'all'}
                            onClick={() => setFilter(value)}
                            className={`segment-item ${filter === value ? 'segment-item-on' : ''}`}
                        >
                            {value ? t(`status.${value}`) : t('common.all')}
                        </button>
                    ))}
                </div>
            </PageHead>

            {isLoading ? (
                <div className="space-y-3">
                    {[0, 1].map((i) => (
                        <CardSkeleton key={i} rows={3} />
                    ))}
                </div>
            ) : actions.length === 0 ? (
                <EmptyState
                    icon={HiOutlineInboxArrowDown}
                    title={t('action.empty')}
                    hint={
                        t('action.empty') === 'অনুমোদনের জন্য কিছু নেই'
                            ? 'উপরের AI বোতামে গিয়ে বাংলায় লিখুন — যেমন "৪-বি ফ্ল্যাট করিমকে ২৫০০০ টাকায় ভাড়া দিলাম"। খসড়া এখানে আসবে।'
                            : 'Open the AI panel and type something like "rented flat 4-B to Karim for 25000" — the draft will land here.'
                    }
                />
            ) : (
                <div className="space-y-3">
                    {actions.map((action) => {
                        const SourceIcon = SOURCE_ICON[action.source] || HiOutlinePencilSquare
                        const fields = renderPayload(action.payload)
                        const blocked = action.needsConfirmation?.length > 0

                        return (
                            <div key={action._id} className="card-ai p-4 sm:p-5 animate-rise">
                                <div className="flex items-start justify-between gap-4 flex-wrap">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="ai-mark">
                                                <SourceIcon className="text-[14px]" />
                                                {action.source}
                                            </span>
                                            <StatusPill status={action.status} />
                                            <span className="badge badge-mute">{action.type}</span>
                                        </div>

                                        <p className="mt-2.5 text-[15px] font-bold text-ink">
                                            {localText(action, 'title')}
                                        </p>

                                        {action.originalInput && (
                                            <p className="mt-1.5 text-[12.5px] italic text-ink-faint">
                                                “{action.originalInput}”
                                            </p>
                                        )}
                                    </div>

                                    <div className="shrink-0 text-right">
                                        <p className="num text-[15px] font-extrabold text-ink">
                                            {Math.round((action.confidence || 0) * 100)}%
                                        </p>
                                        <p className="text-[10.5px] font-bold uppercase tracking-wide text-ink-faint">
                                            {t('action.confidence')}
                                        </p>
                                    </div>
                                </div>

                                {/* ====== AI ja bujhechhe */}
                                {fields.length > 0 && (
                                    <div className="mt-3.5 grid sm:grid-cols-2 gap-x-6 gap-y-1.5 rounded-[10px] bg-sunken px-3.5 py-3">
                                        {fields.map((field) => (
                                            <div key={field.key} className="flex items-baseline justify-between gap-3">
                                                <span className="text-[11.5px] text-ink-faint capitalize">
                                                    {field.key.replace(/([A-Z])/g, ' $1')}
                                                </span>
                                                <span className="text-[12.5px] font-semibold text-ink">
                                                    {field.value}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* ====== AI nije-i je field e nishchit noy */}
                                {blocked && (
                                    <p className="mt-3 flex items-start gap-2 rounded-[10px] bg-warn-soft px-3.5 py-2.5 text-[12.5px] text-warn">
                                        <HiOutlineExclamationTriangle className="mt-0.5 shrink-0 text-[15px]" />
                                        <span>
                                            {t('action.needsCheck')}: {action.needsConfirmation.join(', ')}
                                        </span>
                                    </p>
                                )}

                                {action.failureReason && (
                                    <p className="mt-3 rounded-[10px] bg-alert-soft px-3.5 py-2.5 text-[12.5px] text-alert">
                                        {action.failureReason}
                                    </p>
                                )}

                                {['pending', 'failed'].includes(action.status) && (
                                    <div className="mt-4 flex items-center gap-2.5">
                                        <button
                                            onClick={() => handleApprove(action, blocked)}
                                            disabled={approving}
                                            className={`btn btn-sm ${blocked ? 'btn-ghost' : 'btn-money'}`}
                                        >
                                            <HiOutlineCheck className="text-[16px]" />
                                            {t('action.approve')}
                                        </button>
                                        <button
                                            onClick={() => handleReject(action)}
                                            className="btn btn-ghost btn-sm"
                                        >
                                            <HiXMark className="text-[16px]" />
                                            {t('action.reject')}
                                        </button>
                                        <span className="ml-auto text-[11.5px] text-ink-faint">
                                            {dateTime(action.createdAt)}
                                        </span>
                                    </div>
                                )}

                                {action.status === 'executed' && (
                                    <p className="mt-3 text-[12px] text-money font-semibold">
                                        ✓ {action.executedDocType}
                                    </p>
                                )}
                            </div>
                        )
                    })}
                </div>
            )}
        </>
    )
}

export default Approvals
