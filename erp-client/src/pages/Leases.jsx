import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { HiOutlineDocumentText, HiPlus } from 'react-icons/hi2'
import { useGetLeasesQuery } from '../store/api/packApi'
import {
    PageHead,
    EmptyState,
    ErrorState,
    TableSkeleton,
    StatusPill,
    Pagination,
} from '../components/common/Ui'
import LeaseForm from '../components/forms/LeaseForm'
import { useT } from '../lib/useT'

// ============= Lease list + create =========
// Lease toiri korle unit occupied hoy, advance ledger e jay ar journal post hoy —
// sob server-e ek transaction e. Ekhane sudhu form.
const Leases = () => {
    const { t, money, num, date, localName, relative } = useT()

    const [page, setPage] = useState(1)
    const [status, setStatus] = useState('active')
    const [addOpen, setAddOpen] = useState(false)

    const { data, isLoading, error: loadError, refetch } = useGetLeasesQuery({
        page,
        limit: 20,
        ...(status ? { status } : {}),
    })

    const leases = data?.data || []


    if (loadError) return <ErrorState error={loadError} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('lease.title')}>
                <select
                    value={status}
                    onChange={(e) => {
                        setStatus(e.target.value)
                        setPage(1)
                    }}
                    className="select !w-auto !py-2"
                >
                    <option value="">{t('common.all')}</option>
                    {['active', 'expired', 'terminated', 'renewed'].map((value) => (
                        <option key={value} value={value}>
                            {t(`status.${value}`)}
                        </option>
                    ))}
                </select>
                <button onClick={() => setAddOpen(true)} className="btn btn-primary btn-sm">
                    <HiPlus className="text-[16px]" />
                    {t('lease.new')}
                </button>
            </PageHead>

            {isLoading ? (
                <TableSkeleton cols={6} />
            ) : leases.length === 0 ? (
                <EmptyState
                    icon={HiOutlineDocumentText}
                    title={t('common.noData')}
                    action={
                        <button onClick={() => setAddOpen(true)} className="btn btn-primary btn-sm">
                            <HiPlus className="text-[16px]" />
                            {t('lease.new')}
                        </button>
                    }
                />
            ) : (
                <>
                    <div className="card overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr>
                                    <th className="th">{t('unit.no')}</th>
                                    <th className="th">{t('lease.tenant')}</th>
                                    <th className="th text-right">{t('unit.rent')}</th>
                                    <th className="th">{t('lease.period')}</th>
                                    <th className="th">{t('common.status')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {leases.map((lease) => (
                                    <tr key={lease._id} className="tr-hover">
                                        <td className="td font-bold">
                                            {lease.unitId?.unitNo}
                                            <span className="ml-2 text-[11.5px] font-normal text-ink-faint">
                                                {localName(lease.propertyId)}
                                            </span>
                                        </td>
                                        <td className="td">
                                            {localName(lease.partyId)}
                                            {lease.partyId?.dueBalance > 0 && (
                                                <span className="ml-2 badge badge-alert">
                                                    {money(lease.partyId.dueBalance, { compact: true })}
                                                </span>
                                            )}
                                        </td>
                                        <td className="td num text-right font-semibold">{money(lease.rent)}</td>
                                        <td className="td text-[12.5px] text-ink-soft">
                                            {date(lease.startDate, 'short')} — {date(lease.endDate, 'short')}
                                            {lease.status === 'active' && (
                                                <span className="ml-2 text-warn font-semibold">
                                                    {relative(lease.endDate)}
                                                </span>
                                            )}
                                        </td>
                                        <td className="td">
                                            <StatusPill status={lease.status} />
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

            <LeaseForm open={addOpen} onClose={() => setAddOpen(false)} />
        </>
    )
}

export default Leases
