import React, { useState } from 'react'
import { useNavigate } from 'react-router'
import toast from 'react-hot-toast'
import { HiOutlineBuildingOffice2, HiPlus } from 'react-icons/hi2'
import { useGetPropertiesQuery } from '../store/api/packApi'
import { PageHead, EmptyState, ErrorState, Meter, CardSkeleton } from '../components/common/Ui'
import PropertyForm, { BulkUnitForm } from '../components/forms/PropertyForm'
import { useT } from '../lib/useT'

// ============= Property list =========
// Protita card e unit count + occupancy — server ei stat gulo list-er sathe-i
// dey (N+1 call bachate), tai ekhane extra fetch nai.
const Properties = () => {
    const navigate = useNavigate()
    const { t, num, pct, localName } = useT()

    const [addOpen, setAddOpen] = useState(false)
    const [bulkFor, setBulkFor] = useState(null)

    const { data, isLoading, error: loadError, refetch } = useGetPropertiesQuery({ limit: 50 })

    const properties = data?.data || []


    if (loadError) return <ErrorState error={loadError} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('property.title')}>
                <button onClick={() => setAddOpen(true)} className="btn btn-primary btn-sm">
                    <HiPlus className="text-[16px]" />
                    {t('property.new')}
                </button>
            </PageHead>

            {isLoading ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[0, 1, 2].map((i) => (
                        <CardSkeleton key={i} />
                    ))}
                </div>
            ) : properties.length === 0 ? (
                <EmptyState
                    icon={HiOutlineBuildingOffice2}
                    title={t('property.noneTitle')}
                    hint={t('property.noneHint')}
                    action={
                        <button onClick={() => setAddOpen(true)} className="btn btn-primary btn-sm">
                            <HiPlus className="text-[16px]" />
                            {t('property.new')}
                        </button>
                    }
                />
            ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {properties.map((property) => (
                        <div key={property._id} className="card p-5 animate-rise">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h3 className="truncate text-[15px] font-bold text-ink">
                                        {localName(property)}
                                    </h3>
                                    <p className="mt-0.5 text-[12px] text-ink-faint">
                                        {property.code}
                                        {property.address?.area ? ` · ${property.address.area}` : ''}
                                    </p>
                                </div>
                                <span className="badge badge-mute shrink-0">{property.type}</span>
                            </div>

                            <div className="mt-4 flex items-baseline justify-between">
                                <span className="num text-[26px] font-extrabold leading-none text-ink">
                                    {pct(property.units?.occupancyRate || 0)}
                                </span>
                                <span className="text-[12px] text-ink-soft">
                                    {num(property.units?.total || 0)} {t('property.units')}
                                </span>
                            </div>

                            <div className="mt-2.5">
                                <Meter value={property.units?.occupancyRate || 0} />
                            </div>

                            <div className="mt-3.5 flex flex-wrap gap-1.5">
                                {property.units?.vacant > 0 && (
                                    <span className="badge pill-vacant">
                                        {num(property.units.vacant)} {t('status.vacant')}
                                    </span>
                                )}
                                {property.units?.occupied > 0 && (
                                    <span className="badge pill-occupied">
                                        {num(property.units.occupied)} {t('status.occupied')}
                                    </span>
                                )}
                                {property.units?.sold > 0 && (
                                    <span className="badge pill-sold">
                                        {num(property.units.sold)} {t('status.sold')}
                                    </span>
                                )}
                            </div>

                            <div className="mt-4 flex gap-2">
                                <button
                                    onClick={() => navigate(`/units?propertyId=${property._id}`)}
                                    className="btn btn-ghost btn-sm flex-1"
                                >
                                    {t('property.units')}
                                </button>
                                {/* ====== Boro sujog: 20-ta flat hate na bhore ek clicke */}
                                {!property.units?.total && (
                                    <button
                                        onClick={() => setBulkFor(property)}
                                        className="btn btn-lime btn-sm flex-1"
                                    >
                                        <HiPlus className="text-[15px]" />
                                        {t('property.units')}
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <PropertyForm open={addOpen} onClose={() => setAddOpen(false)} />
            <BulkUnitForm open={Boolean(bulkFor)} onClose={() => setBulkFor(null)} property={bulkFor} />
        </>
    )
}

export default Properties
