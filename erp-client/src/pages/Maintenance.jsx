import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { HiOutlineWrenchScrewdriver, HiOutlinePlus } from 'react-icons/hi2'
import { useGetTicketsQuery, useUpdateTicketMutation } from '../store/api/packApi'
import StatCard from '../components/common/StatCard'
import {
    PageHead,
    EmptyState,
    ErrorState,
    TableSkeleton,
    StatusPill,
    Pagination,
    SeverityDot,
} from '../components/common/Ui'
import TicketForm, { ResolveTicketForm } from '../components/forms/TicketForm'
import { useT } from '../lib/useT'

const FLOW = ['open', 'assigned', 'inProgress', 'resolved', 'closed']

// ============= Maintenance ticket =========
// Ticket kholar por-er poth ta: open → assigned → inProgress → resolved → closed.
// Protita step alada button na diye ekta "porer step" button — karon 90% khetre
// user porer step-eii jay, ar 5-ta button dile kono ta-i chokhe pore na.
const Maintenance = () => {
    const { t, money, num, date, localName, localText } = useT()

    const [page, setPage] = useState(1)
    const [status, setStatus] = useState('')
    const [creating, setCreating] = useState(false)
    const [closing, setClosing] = useState(null)

    const { data, isLoading, error, refetch } = useGetTicketsQuery({
        page,
        limit: 20,
        ...(status ? { status } : {}),
    })
    const [updateTicket, { isLoading: updating }] = useUpdateTicketMutation()

    const tickets = data?.data || []
    const summary = data?.summary

    const advance = async (ticket) => {
        const next = FLOW[FLOW.indexOf(ticket.status) + 1]
        if (!next) return

        // ====== resolved-e jaoar somoy asol khoroch-ta jene ni. Ei number-ta
        // journal e jay ar per-property NOI komay, tai chup kore 0 rakha jabe na.
        if (next === 'resolved') return setClosing(ticket)

        try {
            const result = await updateTicket({ id: ticket._id, status: next }).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }


    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('nav.maintenance')}>
                <button onClick={() => setCreating(true)} className="btn btn-primary btn-sm">
                    <HiOutlinePlus className="text-[16px]" />
                    {t('maintenance.new')}
                </button>
            </PageHead>

            {summary && (
                <div className="grid grid-cols-3 gap-3 sm:gap-4 mb-5">
                    <StatCard
                        label={t('maintenance.open')}
                        amount={summary.openCount}
                        tone={summary.openCount > 0 ? 'alert' : undefined}
                    />
                    <StatCard label={t('maintenance.estimated')} amount={summary.estimatedCost} prefix="৳" />
                    <StatCard label={t('maintenance.actual')} amount={summary.actualCost} prefix="৳" />
                </div>
            )}

            <div className="segment mb-4 flex-wrap">
                <button
                    onClick={() => {
                        setStatus('')
                        setPage(1)
                    }}
                    className={`segment-item ${status === '' ? 'segment-item-on' : ''}`}
                >
                    {t('common.all')}
                </button>
                {FLOW.map((value) => (
                    <button
                        key={value}
                        onClick={() => {
                            setStatus(value)
                            setPage(1)
                        }}
                        className={`segment-item ${status === value ? 'segment-item-on' : ''}`}
                    >
                        {t(`status.${value}`)}
                    </button>
                ))}
            </div>

            {isLoading ? (
                <TableSkeleton cols={6} />
            ) : tickets.length === 0 ? (
                <EmptyState
                    icon={HiOutlineWrenchScrewdriver}
                    title={t('maintenance.noneTitle')}
                    hint={t('maintenance.noneHint')}
                    action={
                        <button onClick={() => setCreating(true)} className="btn btn-primary btn-sm">
                            {t('maintenance.new')}
                        </button>
                    }
                />
            ) : (
                <>
                    <div className="card overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr>
                                    <th className="th">{t('common.title')}</th>
                                    <th className="th">{t('nav.properties')}</th>
                                    <th className="th">{t('maintenance.category')}</th>
                                    <th className="th">{t('common.date')}</th>
                                    <th className="th text-right">{t('maintenance.cost')}</th>
                                    <th className="th">{t('common.status')}</th>
                                    <th className="th"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {tickets.map((ticket) => {
                                    const next = FLOW[FLOW.indexOf(ticket.status) + 1]

                                    return (
                                        <tr key={ticket._id} className="tr-hover">
                                            <td className="td">
                                                <span className="flex items-center gap-2">
                                                    <SeverityDot severity={ticket.priority} />
                                                    <span className="font-semibold">
                                                        {localText(ticket, 'title')}
                                                    </span>
                                                </span>
                                                <span className="block pl-4 text-[11.5px] text-ink-faint">
                                                    {ticket.code}
                                                </span>
                                            </td>
                                            <td className="td">
                                                {localName(ticket.propertyId)}
                                                {ticket.unitId && (
                                                    <span className="ml-1.5 text-[11.5px] text-ink-faint">
                                                        {ticket.unitId.unitNo}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="td text-ink-soft">
                                                {t(`maintenance.cat.${ticket.category}`)}
                                            </td>
                                            <td className="td text-ink-soft">{date(ticket.createdAt)}</td>
                                            <td className="td num text-right">
                                                {ticket.actualCost > 0
                                                    ? money(ticket.actualCost)
                                                    : ticket.estimatedCost > 0
                                                      ? <span className="text-ink-faint">
                                                            ~{money(ticket.estimatedCost)}
                                                        </span>
                                                      : <span className="text-ink-faint">—</span>}
                                            </td>
                                            <td className="td">
                                                <StatusPill status={ticket.status} />
                                            </td>
                                            <td className="td text-right">
                                                {next && (
                                                    <button
                                                        onClick={() => advance(ticket)}
                                                        disabled={updating}
                                                        className="btn btn-ghost btn-sm"
                                                    >
                                                        {t(`status.${next}`)} →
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
            )}

            <TicketForm open={creating} onClose={() => setCreating(false)} />
            <ResolveTicketForm
                open={Boolean(closing)}
                onClose={() => setClosing(null)}
                ticket={closing}
            />
        </>
    )
}

export default Maintenance
