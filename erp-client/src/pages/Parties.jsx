import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { HiOutlineUsers, HiPlus } from 'react-icons/hi2'
import { useGetPartiesQuery } from '../store/api/partyApi'
import { PageHead, EmptyState, ErrorState, TableSkeleton, Pagination } from '../components/common/Ui'
import PartyForm, { PARTY_TYPES } from '../components/forms/PartyForm'
import { useT } from '../lib/useT'

const SEGMENT_CLASS = {
    vip: 'badge-gold',
    highValue: 'badge-accent',
    returning: 'badge-mute',
    atRisk: 'badge-warn',
    lost: 'badge-alert',
}

// ============= People =========
// Tenant, buyer, owner, vendor, agent — sob ek jaigha-y (server-eo ek collection).
// Segment ta RFM engine theke ashe, tai ekhane hishab kori na.
const Parties = () => {
    const { t, money, num, localName } = useT()

    const [page, setPage] = useState(1)
    const [type, setType] = useState('')
    const [search, setSearch] = useState('')
    const [addOpen, setAddOpen] = useState(false)

    const { data, isLoading, error: loadError, refetch } = useGetPartiesQuery({
        page,
        limit: 20,
        ...(type ? { type } : {}),
        ...(search ? { search } : {}),
    })

    const parties = data?.data || []


    if (loadError) return <ErrorState error={loadError} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('party.title')}>
                <input
                    value={search}
                    onChange={(e) => {
                        setSearch(e.target.value)
                        setPage(1)
                    }}
                    placeholder={t('common.search')}
                    className="input !w-48 !py-2"
                />
                <select
                    value={type}
                    onChange={(e) => {
                        setType(e.target.value)
                        setPage(1)
                    }}
                    className="select !w-auto !py-2"
                >
                    <option value="">{t('common.all')}</option>
                    {PARTY_TYPES.map((value) => (
                        <option key={value} value={value}>
                            {value}
                        </option>
                    ))}
                </select>
                <button onClick={() => setAddOpen(true)} className="btn btn-primary btn-sm">
                    <HiPlus className="text-[16px]" />
                    {t('party.new')}
                </button>
            </PageHead>

            {isLoading ? (
                <TableSkeleton cols={5} />
            ) : parties.length === 0 ? (
                <EmptyState
                    icon={HiOutlineUsers}
                    title={t('common.noData')}
                    action={
                        <button onClick={() => setAddOpen(true)} className="btn btn-primary btn-sm">
                            <HiPlus className="text-[16px]" />
                            {t('party.new')}
                        </button>
                    }
                />
            ) : (
                <>
                    <div className="card overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr>
                                    <th className="th">{t('common.name')}</th>
                                    <th className="th">{t('common.phone')}</th>
                                    <th className="th">Type</th>
                                    <th className="th">{t('party.segment')}</th>
                                    <th className="th text-right">{t('party.due')}</th>
                                    <th className="th text-right">{t('party.advance')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {parties.map((party) => (
                                    <tr key={party._id} className="tr-hover">
                                        <td className="td">
                                            <span className="font-semibold">{localName(party)}</span>
                                            <span className="ml-2 text-[11.5px] text-ink-faint">{party.code}</span>
                                        </td>
                                        <td className="td num text-ink-soft">{party.phone || '—'}</td>
                                        <td className="td">
                                            <div className="flex flex-wrap gap-1">
                                                {(party.type || []).map((value) => (
                                                    <span key={value} className="badge badge-mute">
                                                        {value}
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="td">
                                            {party.segment ? (
                                                <span className={`badge ${SEGMENT_CLASS[party.segment] || 'badge-mute'}`}>
                                                    {t(`segment.${party.segment}`)}
                                                </span>
                                            ) : (
                                                <span className="text-ink-faint">—</span>
                                            )}
                                        </td>
                                        <td className="td num text-right font-semibold">
                                            {party.dueBalance > 0 ? (
                                                <span className="text-alert">{money(party.dueBalance)}</span>
                                            ) : (
                                                <span className="text-ink-faint">—</span>
                                            )}
                                        </td>
                                        <td className="td num text-right">
                                            {party.advanceBalance > 0 ? (
                                                <span className="text-money">{money(party.advanceBalance)}</span>
                                            ) : (
                                                <span className="text-ink-faint">—</span>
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

            <PartyForm open={addOpen} onClose={() => setAddOpen(false)} />
        </>
    )
}

export default Parties
