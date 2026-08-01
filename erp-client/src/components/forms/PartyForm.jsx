import React from 'react'
import toast from 'react-hot-toast'
import { useCreatePartyMutation } from '../../store/api/partyApi'
import { FormModal, TextField, ChoiceRow } from '../form/Fields'
import { useForm } from '../form/useForm'
import { useT } from '../../lib/useT'

export const PARTY_TYPES = ['tenant', 'buyer', 'owner', 'vendor', 'agent']

// ============= Notun byakti / protishthan =========
// Tenant, buyer, owner, vendor, agent — sob ek collection e (server-eo tai).
// Ekjon manush ekadhik bhumika-y thakte pare, tai server e `type` ekta array;
// ekhane ekta bachai kori, pore edit kore aro joga jay.
const PartyForm = ({ open, onClose, defaultType = 'tenant' }) => {
    const { t } = useT()
    const { values, set, field, error, setError, reset, submit } = useForm({
        name: '',
        nameBn: '',
        phone: '',
        type: defaultType,
    })

    const [createParty, { isLoading }] = useCreatePartyMutation()

    const close = () => {
        reset()
        onClose()
    }

    const handleSubmit = async () => {
        if (!values.name.trim()) return setError(t('party.nameRequired'))

        const ok = await submit(async () => {
            const result = await createParty({
                name: values.name.trim(),
                nameBn: values.nameBn.trim() || undefined,
                phone: values.phone.trim() || undefined,
                type: [values.type],
            }).unwrap()

            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('party.new')}
            error={error}
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            <div className="space-y-4">
                <TextField
                    label={`${t('common.name')} (English)`}
                    placeholder="Abdul Karim"
                    {...field('name')}
                />
                <TextField
                    label={`${t('common.name')} (বাংলা)`}
                    placeholder="আব্দুল করিম"
                    {...field('nameBn')}
                />
                <TextField
                    label={t('common.phone')}
                    placeholder="01711…"
                    inputMode="tel"
                    className="num"
                    {...field('phone')}
                />

                <ChoiceRow
                    label={t('party.type')}
                    options={PARTY_TYPES.map((value) => ({ value, label: t(`party.type.${value}`) }))}
                    value={values.type}
                    onChange={(type) => set('type', type)}
                />
            </div>
        </FormModal>
    )
}

export default PartyForm
