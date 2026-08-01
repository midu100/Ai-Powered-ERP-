import React, { useState } from 'react'
import { useSearchParams } from 'react-router'
import { HiOutlineHome } from 'react-icons/hi2'
import { useGetUnitsQuery, useGetPropertiesQuery } from '../store/api/packApi'
import { PageHead, EmptyState, ErrorState, TableSkeleton, StatusPill, Pagination } from '../components/common/Ui'
import { useT } from '../lib/useT'

const STATUSES = ['vacant', 'occupied', 'booked', 'sold', 'maintenance']

// ============= Unit list =========
// Filter gulo URL e rakhi na (chhoto list), kintu propertyId URL theke ashe —
// tai Properties page theke "ইউনিট" click korle sekhane-i namey.
const Units = () => {
    const { t, money, num, localName, relative } = useT()
    const [params] = useSearchParams()

    const [page, setPage] = useState(1)
    const [status, setStatus] = useState('')
    const [search, setSearch] = useState('')

    const propertyId = params.get('propertyId') || ''

    const { data, isLoading, error, refetch } = useGetUnitsQuery({
        page,
        limit: 20,
        ...(propertyId ? { propertyId } : {}),
        ...(status ? { status } : {}),
        ...(search ? { search } : {}),
    })
    const { data: properties } = useGetPropertiesQuery({ limit: 50 })

    const units = data?.data || []

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead
                title={t('unit.title')}
                hint={
                    propertyId
                        ? localName(properties?.data?.find((p) => p._id === propertyId))
                        : undefined
                }
            >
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
                    value={status}
                    onChange={(e) => {
                        setStatus(e.target.value)
                        setPage(1)
                    }}
                    className="select !w-auto !py-2"
                >
                    <option value="">{t('common.all')}</option>
                    {STATUSES.map((value) => (
                        <option key={value} value={value}>
                            {t(`status.${value}`)}
                        </option>
                    ))}
                </select>
            </PageHead>

            {isLoading ? (
                <TableSkeleton cols={5} />
            ) : units.length === 0 ? (
                <EmptyState icon={HiOutlineHome} title={t('common.noData')} />
            ) : (
                <>
                    <div className="card overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr>
                                    <th className="th">{t('unit.no')}</th>
                                    <th className="th">{t('property.title')}</th>
                                    <th className="th">{t('unit.floor')}</th>
                                    <th className="th">{t('unit.size')}</th>
                                    <th className="th text-right">{t('unit.rent')}</th>
                                    <th className="th">{t('common.status')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {units.map((unit) => (
                                    <tr key={unit._id} className="tr-hover">
                                        <td className="td font-bold">{unit.unitNo}</td>
                                        <td className="td text-ink-soft">{localName(unit.propertyId)}</td>
                                        <td className="td num">{num(unit.floor)}</td>
                                        <td className="td num text-ink-soft">
                                            {unit.sizeSqft ? `${num(unit.sizeSqft)} ft²` : '—'}
                                        </td>
                                        <td className="td num text-right font-semibold">{money(unit.rent)}</td>
                                        <td className="td">
                                            <div className="flex items-center gap-2">
                                                <StatusPill status={unit.status} />
                                                {/* ====== Koto din khali — ei ta-i idle-unit khoti-r mul */}
                                                {unit.status === 'vacant' && unit.vacantSince && (
                                                    <span className="text-[11.5px] text-ink-faint">
                                                        {relative(unit.vacantSince)}
                                                    </span>
                                                )}
                                                {unit.currentPartyId && (
                                                    <span className="text-[11.5px] text-ink-faint">
                                                        {localName(unit.currentPartyId)}
                                                    </span>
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
        </>
    )
}

export default Units
