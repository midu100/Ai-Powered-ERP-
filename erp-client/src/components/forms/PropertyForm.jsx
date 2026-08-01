import React from 'react'
import toast from 'react-hot-toast'
import { useCreatePropertyMutation, useBulkCreateUnitsMutation } from '../../store/api/packApi'
import { FormModal, TextField, NumField, FormNote } from '../form/Fields'
import { useForm } from '../form/useForm'
import { useT } from '../../lib/useT'

// ============= Notun bhoban =========
const PropertyForm = ({ open, onClose }) => {
    const { t } = useT()
    const { values, field, error, setError, reset, submit } = useForm({
        name: '',
        nameBn: '',
        floors: '',
        defaultServiceCharge: '',
    })

    const [createProperty, { isLoading }] = useCreatePropertyMutation()

    const close = () => {
        reset()
        onClose()
    }

    const handleSubmit = async () => {
        if (!values.name.trim()) return setError(t('property.nameRequired'))

        const ok = await submit(async () => {
            const result = await createProperty({
                name: values.name.trim(),
                nameBn: values.nameBn.trim() || undefined,
                floors: Number(values.floors) || 0,
                defaultServiceCharge: Number(values.defaultServiceCharge) || 0,
            }).unwrap()

            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('property.new')}
            error={error}
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            <div className="space-y-4">
                <TextField label={`${t('common.name')} (English)`} placeholder="Rahim Tower" {...field('name')} />
                <TextField label={`${t('common.name')} (বাংলা)`} placeholder="রহিম টাওয়ার" {...field('nameBn')} />

                <div className="grid grid-cols-2 gap-4">
                    <NumField label={t('unit.floor')} placeholder="4" {...field('floors')} />
                    <NumField
                        label={t('property.serviceCharge')}
                        placeholder="2000"
                        {...field('defaultServiceCharge')}
                    />
                </div>

                <FormNote>{t('property.newHint')}</FormNote>
            </div>
        </FormModal>
    )
}

// ============= Ek click e sob unit =========
// Sob cheye boro somoy-bachanor jaigha: 20-ta flat hate na bhore ek shathe.
// Server 1-A, 1-B, 2-A … eibhabe naam dey.
export const BulkUnitForm = ({ open, onClose, property }) => {
    const { t, num, localName } = useT()
    const { values, field, error, setError, reset, submit } = useForm({
        toFloor: '',
        unitsPerFloor: '',
        rent: '',
        sizeSqft: '',
    })

    const [bulkCreate, { isLoading }] = useBulkCreateUnitsMutation()

    const close = () => {
        reset()
        onClose()
    }

    const total = Number(values.toFloor) * Number(values.unitsPerFloor)

    const handleSubmit = async () => {
        if (!values.toFloor || !values.unitsPerFloor) return setError(t('property.floorsRequired'))

        const ok = await submit(async () => {
            const result = await bulkCreate({
                propertyId: property._id,
                fromFloor: 1,
                toFloor: Number(values.toFloor),
                unitsPerFloor: Number(values.unitsPerFloor),
                rent: Number(values.rent) || 0,
                sizeSqft: Number(values.sizeSqft) || 0,
            }).unwrap()

            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={`${t('property.units')} — ${property ? localName(property) : ''}`}
            error={error}
            submitTone="btn-lime"
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            <div className="mb-4">
                <FormNote>{t('property.bulkHint')}</FormNote>
            </div>

            <div className="grid grid-cols-2 gap-4">
                <NumField label={t('unit.floor')} placeholder="5" {...field('toFloor')} />
                <NumField
                    label={`${t('property.units')} / ${t('unit.floor')}`}
                    placeholder="4"
                    {...field('unitsPerFloor')}
                />
                <NumField label={t('unit.rent')} placeholder="25000" {...field('rent')} />
                <NumField label={`${t('unit.size')} (sqft)`} placeholder="1200" {...field('sizeSqft')} />
            </div>

            {/* ====== Koto ta unit toiri hobe — save-er AGE bole dei */}
            {total > 0 && (
                <div className="mt-4">
                    <FormNote tone="accent">
                        {t('property.bulkPreview', { count: num(total) })}
                    </FormNote>
                </div>
            )}
        </FormModal>
    )
}

export default PropertyForm
