import React, { useEffect } from 'react'
import toast from 'react-hot-toast'
import { useCollectPaymentMutation } from '../../store/api/partyApi'
import { FormModal, NumField, TextField, ChoiceRow, FormNote } from '../form/Fields'
import { useForm } from '../form/useForm'
import { useT } from '../../lib/useT'

export const PAYMENT_METHODS = ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'cheque']

// ============= Taka neoa =========
//
// Ei ek-i modal Rent, Installments ar Payments — tinta page e lagto, ar tinta
// jaigha-y alada kore lekha chilo. Fol: Rent-e `allocations` pathato, Payments-e
// pathato na, ar Installments-e reference field-er niyom alada chilo. Ekhon ek
// jaigha-y, tai tinta page e byabohar ek rokom.
//
// Duita mode:
//   `target` deoa thakle  → oi NIRDISHTO bill-e taka boshe (user oi bill-tai dite eshechhe)
//   `target` na dile      → server nijei purono bill theke ek ek kore melay (FIFO)
const PaymentForm = ({
    open,
    onClose,
    // ====== { partyId, refType, refId, dueAmount, caption } — nirdishto bill
    target,
    // ====== target chara mode e party bachte hobe, tai list lage
    parties,
    defaultMethod = 'cash',
}) => {
    const { t, money, localName } = useT()
    const { values, set, field, error, setError, reset, submit } = useForm({
        partyId: '',
        amount: '',
        method: defaultMethod,
        reference: '',
    })

    const [collect, { isLoading }] = useCollectPaymentMutation()

    // ====== Bill bachle tar bokeya-ta agei boshiye di — beshirbhag khetre
    // purota-i deoa hoy, tai ekta typing bache
    useEffect(() => {
        if (open && target?.dueAmount) set('amount', String(target.dueAmount))
    }, [open, target, set])

    const selected = (parties || []).find((party) => party._id === values.partyId)

    const close = () => {
        reset()
        onClose()
    }

    const handleSubmit = async () => {
        const partyId = target?.partyId || values.partyId
        if (!partyId) return setError(t('payment.partyRequired'))

        const amount = Number(values.amount)
        if (!amount || amount <= 0) return setError(t('payment.amountRequired'))

        const ok = await submit(async () => {
            const result = await collect({
                partyId,
                amount,
                method: values.method,
                reference: values.reference || undefined,
                allocations: target?.refId
                    ? [
                          {
                              refType: target.refType,
                              refId: target.refId,
                              amount: Math.min(amount, target.dueAmount),
                          },
                      ]
                    : undefined,
            }).unwrap()

            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('payment.collect')}
            error={error}
            submitTone="btn-money"
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            {target?.caption && <div className="mb-4">
                <FormNote>{target.caption}</FormNote>
            </div>}

            <div className="space-y-4">
                {/* ====== Nirdishto bill na thakle tobe-i party bachte hoy */}
                {!target && (
                    <>
                        <label className="label">{t('common.name')}</label>
                        <select
                            value={values.partyId}
                            onChange={(event) => {
                                const party = (parties || []).find((p) => p._id === event.target.value)
                                set('partyId', event.target.value)
                                if (party?.dueBalance > 0) set('amount', String(party.dueBalance))
                            }}
                            className="select"
                        >
                            <option value="">—</option>
                            {(parties || []).map((party) => (
                                <option key={party._id} value={party._id}>
                                    {localName(party)}
                                    {party.dueBalance > 0 ? ` · ৳${party.dueBalance}` : ''}
                                </option>
                            ))}
                        </select>

                        {selected && (
                            <FormNote>
                                {selected.dueBalance > 0
                                    ? t('payment.dueNow', { amount: money(selected.dueBalance) })
                                    : t('payment.noDue')}
                            </FormNote>
                        )}
                    </>
                )}

                <NumField
                    label={t('common.amount')}
                    className="!text-[20px] !py-3"
                    {...field('amount')}
                />

                <ChoiceRow
                    label={t('common.method')}
                    options={PAYMENT_METHODS}
                    value={values.method}
                    onChange={(method) => set('method', method)}
                />

                {/* ====== Cash e reference-er kono mane nai — field ta lukiye rakhi */}
                {values.method !== 'cash' && (
                    <TextField label={t('common.reference')} placeholder="TRX…" {...field('reference')} />
                )}

                {!target && <FormNote>{t('payment.allocationHint')}</FormNote>}
            </div>
        </FormModal>
    )
}

export default PaymentForm
