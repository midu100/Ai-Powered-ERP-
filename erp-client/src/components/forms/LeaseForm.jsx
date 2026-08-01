import React from 'react'
import toast from 'react-hot-toast'
import { useCreateLeaseMutation, useGetUnitsQuery } from '../../store/api/packApi'
import { useGetPartiesQuery } from '../../store/api/partyApi'
import { FormModal, SelectField, NumField, DateField, FormNote } from '../form/Fields'
import { useForm } from '../form/useForm'
import { useT } from '../../lib/useT'

// ============= Notun bhaRar chukti =========
//
// Chukti toiri korle server ek transaction e: unit `occupied` kore, advance
// ledger e credit kore ar journal post kore. Ekhane sudhu form-ta.
const LeaseForm = ({ open, onClose }) => {
    const { t, money, localName } = useT()
    const { values, set, field, error, setError, reset, submit } = useForm({
        unitId: '',
        partyId: '',
        startDate: '',
        endDate: '',
        rent: '',
        serviceCharge: '',
        advanceAmount: '',
        securityDeposit: '',
    })

    // ====== Shudhu khali unit-e chukti hoy. `skip` — modal bondho thakle
    // ei duita list ana-i hobe na.
    const { data: units } = useGetUnitsQuery({ status: 'vacant', limit: 200 }, { skip: !open })
    const { data: parties } = useGetPartiesQuery({ limit: 200 }, { skip: !open })
    const [createLease, { isLoading }] = useCreateLeaseMutation()

    const close = () => {
        reset()
        onClose()
    }

    // ====== Unit bachle tar nijer bhaRa-ta bosiye di — bar bar type korte hoy na
    const pickUnit = (unitId) => {
        set('unitId', unitId)
        const unit = (units?.data || []).find((item) => item._id === unitId)
        if (unit?.rent) set('rent', String(unit.rent))
        if (unit?.propertyId?.defaultServiceCharge)
            set('serviceCharge', String(unit.propertyId.defaultServiceCharge))
    }

    const upfront = (Number(values.advanceAmount) || 0) + (Number(values.securityDeposit) || 0)

    const handleSubmit = async () => {
        if (!values.unitId) return setError(t('lease.unitRequired'))
        if (!values.partyId) return setError(t('lease.tenantRequired'))
        if (!values.startDate || !values.endDate) return setError(t('lease.periodRequired'))
        if (values.endDate <= values.startDate) return setError(t('lease.endBeforeStart'))

        const ok = await submit(async () => {
            const result = await createLease({
                unitId: values.unitId,
                partyId: values.partyId,
                startDate: values.startDate,
                endDate: values.endDate,
                rent: Number(values.rent) || undefined,
                serviceCharge: Number(values.serviceCharge) || undefined,
                advanceAmount: Number(values.advanceAmount) || 0,
                securityDeposit: Number(values.securityDeposit) || 0,
                // ====== Taka ekhon-i nile payment + ledger credit-o ek shathe hobe
                collectAdvance: upfront > 0,
            }).unwrap()

            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('lease.new')}
            width="max-w-xl"
            error={error}
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                    label={t('unit.title')}
                    value={values.unitId}
                    onChange={(event) => pickUnit(event.target.value)}
                    options={(units?.data || []).map((unit) => ({
                        value: unit._id,
                        label: `${unit.unitNo} · ${localName(unit.propertyId)}`,
                    }))}
                />

                <SelectField
                    label={t('lease.tenant')}
                    value={values.partyId}
                    onChange={(event) => set('partyId', event.target.value)}
                    options={(parties?.data || []).map((party) => ({
                        value: party._id,
                        label: `${localName(party)}${party.phone ? ` · ${party.phone}` : ''}`,
                    }))}
                />

                <DateField label={t('lease.startDate')} {...field('startDate')} />
                <DateField label={t('lease.endDate')} {...field('endDate')} />

                <NumField label={t('unit.rent')} {...field('rent')} />
                <NumField label={t('property.serviceCharge')} {...field('serviceCharge')} />

                <NumField label={t('party.advance')} {...field('advanceAmount')} />
                <NumField label={t('lease.deposit')} {...field('securityDeposit')} />
            </div>

            {/* ====== Save chaple koto taka ekhon-i nite hobe — agei bole dei,
                     karon eta sathe sathe ledger ar journal e chole jabe */}
            {upfront > 0 && (
                <div className="mt-4">
                    <FormNote tone="accent">
                        {t('lease.upfrontNote', { amount: money(upfront) })}
                    </FormNote>
                </div>
            )}
        </FormModal>
    )
}

export default LeaseForm
