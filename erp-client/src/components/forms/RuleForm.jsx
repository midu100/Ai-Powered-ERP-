import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { HiOutlineSparkles } from 'react-icons/hi2'
import { useParseRuleMutation, useCreateRuleMutation } from '../../store/api/aiApi'
import { FormModal, Field } from '../form/Fields'
import { useT } from '../../lib/useT'

const EXAMPLES = [
    'কারো ভাড়া ৭ দিন বাকি থাকলে reminder পাঠাও',
    'কোনো চুক্তি ৩০ দিনের মধ্যে শেষ হলে আমাকে জানাও',
    'কোনো ইউনিট ৬০ দিনের বেশি খালি থাকলে আমাকে জানাও',
]

// ============= Bangla bakko theke automation rule =========
//
// AI ekhane EKBAR-i lage — bakko theke rule JSON banate. Tarpor rule ta pure JS
// engine chalay, tai protibar trigger hole kono AI cost nai.
//
// Duita dhap ek modal e: likho → "bujhe nao" → AI ja bujhlo ta dekho → save.
// Preview-ta joruri: "reminder pathao" bolle jodi AI "email pathao" bujhe thake,
// user ekhane-i dhorbe — rule chalu howar por na.
const RuleForm = ({ open, onClose }) => {
    const { t } = useT()

    const [text, setText] = useState('')
    const [draft, setDraft] = useState(null)
    const [error, setError] = useState('')

    const [parseRule, { isLoading: parsing }] = useParseRuleMutation()
    const [createRule, { isLoading: saving }] = useCreateRuleMutation()

    const close = () => {
        setText('')
        setDraft(null)
        setError('')
        onClose()
    }

    const handleParse = async () => {
        if (!text.trim()) return
        setError('')
        setDraft(null)

        try {
            const result = await parseRule({ text: text.trim() }).unwrap()

            if (!result.data?.understood) {
                setError(
                    result.data?.unsupported?.length
                        ? t('automation.unsupported', { list: result.data.unsupported.join(', ') })
                        : t('automation.notUnderstood')
                )
                return
            }

            setDraft(result.data)
        } catch (err) {
            setError(err?.data?.message || t('common.retry'))
        }
    }

    const handleSave = async () => {
        try {
            const result = await createRule(draft.draft).unwrap()
            toast.success(result.message)
            close()
        } catch (err) {
            setError(err?.data?.message || t('common.retry'))
        }
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('automation.new')}
            width="max-w-xl"
            error={error}
            // ====== Draft na thakle button-ta "bujhe nao", thakle "save"
            submitLabel={draft ? t('common.save') : t('automation.parse')}
            submitTone={draft ? 'btn-primary' : 'btn-lime'}
            onSubmit={draft ? handleSave : handleParse}
            busy={parsing || saving}
        >
            <Field label={t('automation.writeRule')}>
                <textarea
                    value={text}
                    onChange={(event) => {
                        setText(event.target.value)
                        // ====== Bakko bodlale purono preview ta ar khate na
                        setDraft(null)
                    }}
                    rows={3}
                    className="input resize-none"
                    placeholder={EXAMPLES[0]}
                />
            </Field>

            {!draft && (
                <div className="mt-3 space-y-1.5">
                    <p className="text-[12px] font-semibold text-ink-faint">{t('automation.examples')}</p>
                    {EXAMPLES.map((example) => (
                        <button
                            key={example}
                            type="button"
                            onClick={() => setText(example)}
                            className="block w-full rounded-[10px] bg-sunken px-3 py-2 text-left text-[12.5px] text-ink-soft transition-colors hover:text-ink"
                        >
                            {example}
                        </button>
                    ))}
                </div>
            )}

            {/* ====== AI ja bujhlo — save-er AGE */}
            {draft && (
                <div className="card-ai mt-4 animate-rise p-4">
                    <span className="ai-mark">
                        <HiOutlineSparkles className="text-[14px]" />
                        {t('automation.understood')}
                    </span>

                    <p className="mt-2.5 text-[13.5px] font-bold text-ink">{draft.draft?.name}</p>

                    <div className="mt-3 space-y-2 text-[12.5px]">
                        <div className="flex items-start gap-2">
                            <span className="w-16 shrink-0 font-semibold text-ink-faint">
                                {t('automation.when')}
                            </span>
                            <span className="num text-ink">{draft.draft?.trigger?.event}</span>
                        </div>

                        {(draft.draft?.trigger?.conditions || []).map((condition, index) => (
                            <div key={index} className="flex items-start gap-2">
                                <span className="w-16 shrink-0 font-semibold text-ink-faint">
                                    {index === 0 ? t('automation.ifCond') : ''}
                                </span>
                                <span className="num text-ink">
                                    {condition.field} {condition.op} {String(condition.value)}
                                </span>
                            </div>
                        ))}

                        {(draft.draft?.actions || []).map((action, index) => (
                            <div key={index} className="flex items-start gap-2">
                                <span className="w-16 shrink-0 font-semibold text-ink-faint">
                                    {index === 0 ? t('automation.then') : ''}
                                </span>
                                <span className="text-ink">{t(`automation.action.${action.type}`)}</span>
                            </div>
                        ))}
                    </div>

                    {/* ====== Je shorto AI felle diyeche — chup kore fela jabe na,
                             na hole user bhabbe tar puro bakko-ta dhora hoyeche */}
                    {(draft.droppedConditions || []).length > 0 && (
                        <p className="mt-3 rounded-[10px] bg-warn-soft px-3 py-2 text-[12px] text-warn">
                            {t('automation.dropped', {
                                list: draft.droppedConditions.map((item) => item.field).join(', '),
                            })}
                        </p>
                    )}
                </div>
            )}
        </FormModal>
    )
}

export default RuleForm
