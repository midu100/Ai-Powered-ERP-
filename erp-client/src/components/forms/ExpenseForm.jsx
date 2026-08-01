import React, { useMemo } from 'react'
import toast from 'react-hot-toast'
import { useCreateExpenseMutation, useGetAccountsQuery } from '../../store/api/accountingApi'
import { useGetPropertiesQuery } from '../../store/api/packApi'
import { useGetPartiesQuery } from '../../store/api/partyApi'
import { FormModal, SelectField, TextField, NumField, ChoiceRow, FormNote } from '../form/Fields'
import { PAYMENT_METHODS } from './PaymentForm'
import { useForm } from '../form/useForm'
import { useT } from '../../lib/useT'

// ============= Notun khoroch =========
//
// Save korlei ekta balanced journal entry post hoy — tai ekhane "save" mane
// sudhu ekta row noy, hishab-er khata-o sathe sathe thik hoy.
const ExpenseForm = ({ open, onClose }) => {
    const { t, localName } = useT()
    const { values, set, field, error, setError, reset, submit } = useForm({
        title: '',
        titleBn: '',
        accountId: '',
        amount: '',
        propertyId: '',
        partyId: '',
        method: 'cash',
        reference: '',
    })

    const { data: accounts } = useGetAccountsQuery({ type: 'expense' }, { skip: !open })
    const { data: properties } = useGetPropertiesQuery({ limit: 100 }, { skip: !open })
    const { data: parties } = useGetPartiesQuery({ type: 'vendor', limit: 200 }, { skip: !open })
    const [createExpense, { isLoading }] = useCreateExpenseMutation()

    // ====== Account list gaach hisebe ashe (group + children). Khoroch shudhu
    // leaf account e post hoy — group e post korle report-e double gona hoto.
    const expenseAccounts = useMemo(() => {
        const out = []
        const walk = (nodes) => {
            for (const node of nodes || []) {
                if (!node.isGroup && node.type === 'expense') out.push(node)
                if (node.children?.length) walk(node.children)
            }
        }
        walk(accounts?.data || [])
        return out
    }, [accounts])

    const close = () => {
        reset()
        onClose()
    }

    const handleSubmit = async () => {
        if (!values.title.trim()) return setError(t('expense.titleRequired'))
        if (!values.accountId) return setError(t('expense.headRequired'))
        const amount = Number(values.amount)
        if (!amount || amount <= 0) return setError(t('expense.amountRequired'))

        const ok = await submit(async () => {
            const result = await createExpense({
                title: values.title.trim(),
                titleBn: values.titleBn.trim() || undefined,
                accountId: values.accountId,
                amount,
                propertyId: values.propertyId || undefined,
                partyId: values.partyId || undefined,
                method: values.method,
                reference: values.reference || undefined,
            }).unwrap()

            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('expense.new')}
            width="max-w-xl"
            error={error}
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        label={`${t('common.title')} (EN)`}
                        placeholder="Guard salary"
                        {...field('title')}
                    />
                    <TextField
                        label={`${t('common.title')} (বাংলা)`}
                        placeholder="দারোয়ানের বেতন"
                        {...field('titleBn')}
                    />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <SelectField
                        label={t('expense.head')}
                        value={values.accountId}
                        onChange={(event) => set('accountId', event.target.value)}
                        options={expenseAccounts.map((account) => ({
                            value: account._id,
                            label: `${account.code} · ${localName(account)}`,
                        }))}
                    />
                    <NumField label={t('common.amount')} {...field('amount')} />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <SelectField
                        label={t('nav.properties')}
                        optional
                        value={values.propertyId}
                        onChange={(event) => set('propertyId', event.target.value)}
                        options={(properties?.data || []).map((property) => ({
                            value: property._id,
                            label: localName(property),
                        }))}
                    />
                    <SelectField
                        label={t('expense.vendor')}
                        optional
                        value={values.partyId}
                        onChange={(event) => set('partyId', event.target.value)}
                        options={(parties?.data || []).map((party) => ({
                            value: party._id,
                            label: localName(party),
                        }))}
                    />
                </div>

                <ChoiceRow
                    label={t('common.method')}
                    options={PAYMENT_METHODS.filter((method) => method !== 'rocket')}
                    value={values.method}
                    onChange={(method) => set('method', method)}
                />

                {values.method !== 'cash' && (
                    <TextField label={t('common.reference')} placeholder="TRX…" {...field('reference')} />
                )}

                {/* ====== Bhoban tag na dile per-property NOI ber kora jabe na */}
                <FormNote>{t('expense.propertyHint')}</FormNote>
            </div>
        </FormModal>
    )
}

export default ExpenseForm
