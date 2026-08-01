import React from 'react'
import { Modal } from '../common/Ui'
import { useT } from '../../lib/useT'

// ============= Form-er choto ongsho gulo =========
//
// Ei file-er age protita page e eki jinis hate lekha hoto:
//
//     <div>
//       <label className="label">…</label>
//       <input value={form.x} onChange={(e) => setForm({ ...form, x: e.target.value })} … />
//     </div>
//
// 60+ bar. Ekta jaigha-y niye ashar laav sudhu kom lekha noy — ekta bhul
// (jemon `input-num` na diye `input` deoa, ba label-er font alada hoye jaoa)
// ekhon ek jaigha-y thik korlei sob jaigha-y thik hoy.
//
// ⚠️ Ei gulo "render fast" kore na — React-er kaj prai eki thake. Ja pay ta holo
// ek rokom chehara ar ek jaigha-y bodlanor sujog. Asol gati ashe route-level
// code splitting theke (App.jsx dekho).

// ====== Label + input-er mocha. Protita field ei ta die mora.
export const Field = ({ label, hint, optional, children }) => {
    const { t } = useT()

    return (
        <div>
            {label && (
                <label className="label">
                    {label}
                    {optional && (
                        <span className="ml-1 font-normal text-ink-faint">({t('common.optional')})</span>
                    )}
                </label>
            )}
            {children}
            {hint && <p className="mt-1 text-[11.5px] text-ink-faint">{hint}</p>}
        </div>
    )
}

// ====== Sadharon text
export const TextField = ({ label, hint, optional, ...input }) => (
    <Field label={label} hint={hint} optional={optional}>
        <input {...input} className={`input ${input.className || ''}`} />
    </Field>
)

// ====== Taka ba shonkha. `input-num` mono + tabular, tai onko gulo line-e thake.
export const NumField = ({ label, hint, optional, ...input }) => (
    <Field label={label} hint={hint} optional={optional}>
        <input inputMode="numeric" {...input} className={`input-num ${input.className || ''}`} />
    </Field>
)

export const DateField = ({ label, hint, optional, ...input }) => (
    <Field label={label} hint={hint} optional={optional}>
        <input type="date" {...input} className={`input ${input.className || ''}`} />
    </Field>
)

// ====== Dropdown. `options` holo [{ value, label }] — na hole protita page e
// alada kore <option> map korte hoto ar khali-r ("—") niyom alada hoye jeto.
export const SelectField = ({ label, hint, optional, options = [], placeholder = '—', ...select }) => (
    <Field label={label} hint={hint} optional={optional}>
        <select {...select} className={`select ${select.className || ''}`}>
            {placeholder !== null && <option value="">{placeholder}</option>}
            {options.map((option) => (
                <option key={option.value} value={option.value}>
                    {option.label}
                </option>
            ))}
        </select>
    </Field>
)

// ====== Ek shari button — payment method, category, priority, tone…
// Dropdown-er cheye bhalo karon option kom ar sob gulo ek nojore dekha jay,
// tai ekta click bache.
export const ChoiceRow = ({ label, hint, options = [], value, onChange, tone = 'btn-primary' }) => (
    <Field label={label} hint={hint}>
        <div className="flex flex-wrap gap-2">
            {options.map((option) => {
                const optionValue = option.value ?? option
                const optionLabel = option.label ?? option

                return (
                    <button
                        key={optionValue}
                        type="button"
                        onClick={() => onChange(optionValue)}
                        className={`btn btn-sm ${value === optionValue ? tone : 'btn-ghost'}`}
                    >
                        {optionLabel}
                    </button>
                )
            })}
        </div>
    </Field>
)

// ====== Lal error box. Sob form-e eki chehara — ekhane ekbar.
export const FormError = ({ children }) =>
    children ? (
        <p className="mb-4 rounded-[10px] bg-alert-soft px-3.5 py-2.5 text-[13px] text-alert">
            {children}
        </p>
    ) : null

// ====== Note box — "save korle ki hobe" bolar jonno
export const FormNote = ({ tone, children }) => {
    const background = tone === 'accent' ? 'bg-lime-soft' : 'bg-sunken'
    const color = tone === 'accent' ? 'text-accent-deep font-semibold' : 'text-ink-soft'

    return (
        <p className={`rounded-[10px] px-3.5 py-2.5 text-[13px] leading-relaxed ${background} ${color}`}>
            {children}
        </p>
    )
}

// ====== Modal + cancel/save footer. Protita create-form e eki cheyechilo,
// tai footer-ta ekhane bandha — sudhu `submitLabel` ar `tone` bodlay.
export const FormModal = ({
    open,
    onClose,
    title,
    width,
    error,
    submitLabel,
    submitTone = 'btn-primary',
    onSubmit,
    busy,
    children,
}) => {
    const { t } = useT()

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={title}
            width={width}
            footer={
                <>
                    <button onClick={onClose} className="btn btn-ghost btn-sm">
                        {t('common.cancel')}
                    </button>
                    <button onClick={onSubmit} disabled={busy} className={`btn ${submitTone} btn-sm`}>
                        {busy ? t('common.loading') : submitLabel || t('common.save')}
                    </button>
                </>
            }
        >
            <FormError>{error}</FormError>
            {children}
        </Modal>
    )
}
