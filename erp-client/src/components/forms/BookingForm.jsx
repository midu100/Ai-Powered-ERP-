import React from 'react'
import toast from 'react-hot-toast'
import { useCreateBookingMutation, useGetUnitsQuery } from '../../store/api/packApi'
import { useGetPartiesQuery } from '../../store/api/partyApi'
import { FormModal, SelectField, NumField, ChoiceRow, FormNote } from '../form/Fields'
import { PAYMENT_METHODS } from './PaymentForm'
import { useForm } from '../form/useForm'
import { useT } from '../../lib/useT'

// ============= Notun booking (flat bikri) =========
//
// Save korle server: unit `booked` kore, down payment post kore, ar puro kisti
// schedule-ta toiri kore dey. Tai save-er AGE mase koto porbe seta dekhano hoy.
const BookingForm = ({ open, onClose }) => {
    const { t, num, money, localName } = useT()
    const { values, set, field, error, setError, reset, submit } = useForm({
        unitId: '',
        partyId: '',
        salePrice: '',
        discount: '',
        downPayment: '',
        installmentCount: '12',
        downPaymentMethod: 'bank',
    })

    const { data: units } = useGetUnitsQuery({ status: 'vacant', limit: 200 }, { skip: !open })
    const { data: parties } = useGetPartiesQuery({ type: 'buyer', limit: 200 }, { skip: !open })
    const [createBooking, { isLoading }] = useCreateBookingMutation()

    const close = () => {
        reset()
        onClose()
    }

    const salePrice = Number(values.salePrice) || 0
    const discount = Number(values.discount) || 0
    const down = Number(values.downPayment) || 0
    const count = Number(values.installmentCount) || 0
    // ====== Server-i asol hishab kore; eta shudhu user-ke dekhanor jonno
    const perInstallment = count > 0 ? Math.round((salePrice - discount - down) / count) : 0

    const handleSubmit = async () => {
        if (!values.unitId) return setError(t('booking.unitRequired'))
        if (!values.partyId) return setError(t('booking.buyerRequired'))
        if (salePrice <= 0) return setError(t('booking.priceRequired'))
        if (down > salePrice - discount) return setError(t('booking.downTooBig'))

        const ok = await submit(async () => {
            const result = await createBooking({
                unitId: values.unitId,
                partyId: values.partyId,
                salePrice,
                discount,
                downPayment: down,
                installmentCount: count,
                downPaymentMethod: values.downPaymentMethod,
            }).unwrap()

            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('booking.new')}
            width="max-w-xl"
            error={error}
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                    <SelectField
                        label={t('unit.no')}
                        value={values.unitId}
                        onChange={(event) => set('unitId', event.target.value)}
                        options={(units?.data || []).map((unit) => ({
                            value: unit._id,
                            label: `${unit.unitNo} · ${localName(unit.propertyId)}`,
                        }))}
                    />
                    <SelectField
                        label={t('booking.buyer')}
                        value={values.partyId}
                        onChange={(event) => set('partyId', event.target.value)}
                        options={(parties?.data || []).map((party) => ({
                            value: party._id,
                            label: localName(party),
                        }))}
                    />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <NumField label={t('booking.salePrice')} {...field('salePrice')} />
                    <NumField label={t('booking.discount')} {...field('discount')} />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <NumField label={t('booking.downPayment')} {...field('downPayment')} />
                    <NumField label={t('booking.installmentCount')} {...field('installmentCount')} />
                </div>

                <ChoiceRow
                    label={t('booking.downMethod')}
                    options={PAYMENT_METHODS.filter((method) => method !== 'rocket')}
                    value={values.downPaymentMethod}
                    onChange={(method) => set('downPaymentMethod', method)}
                />

                {perInstallment > 0 && (
                    <FormNote tone="accent">
                        {t('booking.preview', { count: num(count), amount: money(perInstallment) })}
                    </FormNote>
                )}
            </div>
        </FormModal>
    )
}

export default BookingForm
