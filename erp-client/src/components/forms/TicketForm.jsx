import React from 'react'
import toast from 'react-hot-toast'
import {
    useCreateTicketMutation,
    useUpdateTicketMutation,
    useGetPropertiesQuery,
    useGetUnitsQuery,
} from '../../store/api/packApi'
import { FormModal, SelectField, TextField, NumField, ChoiceRow, FormNote } from '../form/Fields'
import { useForm } from '../form/useForm'
import { useT } from '../../lib/useT'

export const TICKET_CATEGORIES = ['electrical', 'plumbing', 'lift', 'civil', 'cleaning', 'security', 'other']
export const TICKET_PRIORITIES = ['low', 'medium', 'high']

// ============= Notun rokkhonabekkhon ticket =========
const TicketForm = ({ open, onClose }) => {
    const { t, localName } = useT()
    const { values, set, field, error, setError, reset, submit } = useForm({
        propertyId: '',
        unitId: '',
        title: '',
        titleBn: '',
        category: 'electrical',
        priority: 'medium',
        estimatedCost: '',
    })

    const { data: properties } = useGetPropertiesQuery({ limit: 100 }, { skip: !open })
    // ====== Bhoban na bachle unit list-er kono mane nai
    const { data: units } = useGetUnitsQuery(
        { propertyId: values.propertyId, limit: 200 },
        { skip: !values.propertyId }
    )
    const [createTicket, { isLoading }] = useCreateTicketMutation()

    const close = () => {
        reset()
        onClose()
    }

    const handleSubmit = async () => {
        if (!values.propertyId) return setError(t('maintenance.propertyRequired'))
        if (!values.title.trim()) return setError(t('maintenance.titleRequired'))

        const ok = await submit(async () => {
            const result = await createTicket({
                propertyId: values.propertyId,
                unitId: values.unitId || undefined,
                title: values.title.trim(),
                titleBn: values.titleBn.trim() || undefined,
                category: values.category,
                priority: values.priority,
                estimatedCost: Number(values.estimatedCost) || 0,
            }).unwrap()

            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('maintenance.new')}
            width="max-w-xl"
            error={error}
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                    <SelectField
                        label={t('nav.properties')}
                        value={values.propertyId}
                        onChange={(event) => {
                            set('propertyId', event.target.value)
                            set('unitId', '')
                        }}
                        options={(properties?.data || []).map((property) => ({
                            value: property._id,
                            label: localName(property),
                        }))}
                    />
                    <SelectField
                        label={t('unit.no')}
                        optional
                        value={values.unitId}
                        onChange={(event) => set('unitId', event.target.value)}
                        disabled={!values.propertyId}
                        placeholder={t('maintenance.wholeProperty')}
                        options={(units?.data || []).map((unit) => ({
                            value: unit._id,
                            label: unit.unitNo,
                        }))}
                    />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        label={`${t('common.title')} (EN)`}
                        placeholder="Lift motor repair"
                        {...field('title')}
                    />
                    <TextField
                        label={`${t('common.title')} (বাংলা)`}
                        placeholder="লিফটের মোটর মেরামত"
                        {...field('titleBn')}
                    />
                </div>

                <ChoiceRow
                    label={t('maintenance.category')}
                    options={TICKET_CATEGORIES.map((value) => ({
                        value,
                        label: t(`maintenance.cat.${value}`),
                    }))}
                    value={values.category}
                    onChange={(category) => set('category', category)}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                    <ChoiceRow
                        label={t('maintenance.priority')}
                        options={TICKET_PRIORITIES.map((value) => ({
                            value,
                            label: t(`priority.${value}`),
                        }))}
                        value={values.priority}
                        onChange={(priority) => set('priority', priority)}
                    />
                    <NumField label={t('maintenance.estimated')} {...field('estimatedCost')} />
                </div>
            </div>
        </FormModal>
    )
}

// ============= Kaj shesh — asol khoroch =========
// Alada modal, karon ei shonkha-ta journal e jay ar oi bhoban-er laav komay.
// Chup kore 0 rakha jabe na, tai step-ta alada kore jiggesh kori.
export const ResolveTicketForm = ({ open, onClose, ticket }) => {
    const { t } = useT()
    const { values, field, error, reset, submit } = useForm({ actualCost: '' })
    const [updateTicket, { isLoading }] = useUpdateTicketMutation()

    const close = () => {
        reset()
        onClose()
    }

    const handleSubmit = async () => {
        const ok = await submit(async () => {
            const result = await updateTicket({
                id: ticket._id,
                status: 'resolved',
                actualCost: Number(values.actualCost) || 0,
            }).unwrap()

            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('maintenance.resolveTitle')}
            error={error}
            submitTone="btn-money"
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            <div className="mb-4">
                <FormNote>{t('maintenance.resolveHint')}</FormNote>
            </div>

            <NumField
                label={t('maintenance.actual')}
                className="!text-[20px] !py-3"
                placeholder={ticket?.estimatedCost ? String(ticket.estimatedCost) : '0'}
                {...field('actualCost')}
            />
        </FormModal>
    )
}

export default TicketForm
