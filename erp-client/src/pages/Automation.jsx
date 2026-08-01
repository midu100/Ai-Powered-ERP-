import React, { useState } from 'react'
import toast from 'react-hot-toast'
import {
    HiOutlineBolt,
    HiOutlineSparkles,
    HiOutlineTrash,
    HiOutlinePlay,
    HiArrowRight,
} from 'react-icons/hi2'
import {
    useGetRulesQuery,
    useUpdateRuleMutation,
    useDeleteRuleMutation,
    useTestRuleMutation,
} from '../store/api/aiApi'
import {
    PageHead,
    EmptyState,
    ErrorState,
    CardSkeleton,
    Modal,
} from '../components/common/Ui'
import RuleForm from '../components/forms/RuleForm'
import { useT } from '../lib/useT'

// ============= AI Workflow Automation (Bonus feature) =========
// AI ekhane EKBAR-i lage — Bangla bakko theke rule JSON banate. Tarpor rule ta
// pure JS engine chalay, tai protibar trigger hole kono AI cost nai.
//
// Ar AI ja bujhlo ta save korar AGE dekhano hoy. "reminder pathao" bolle jodi
// AI "email pathao" bujhe thake, seta user ekhane-i dhorbe — rule chalu howar
// por na.
const Automation = () => {
    const { t, num, date } = useT()

    const [creating, setCreating] = useState(false)
    const [testResult, setTestResult] = useState(null)

    const { data, isLoading, error, refetch } = useGetRulesQuery({ limit: 50 })
    const [updateRule] = useUpdateRuleMutation()
    const [deleteRule] = useDeleteRuleMutation()
    const [testRule, { isLoading: testing }] = useTestRuleMutation()

    const rules = data?.data || []


    const handleToggle = async (rule) => {
        try {
            await updateRule({ id: rule._id, isActive: !rule.isActive }).unwrap()
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    const handleDelete = async (rule) => {
        try {
            const result = await deleteRule(rule._id).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    const handleTest = async (rule) => {
        try {
            const result = await testRule({ id: rule._id }).unwrap()
            setTestResult({ rule, ...result })
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('nav.automation')} hint={t('automation.hint')}>
                <button onClick={() => setCreating(true)} className="btn btn-lime btn-sm">
                    <HiOutlineBolt className="text-[16px]" />
                    {t('automation.new')}
                </button>
            </PageHead>

            {isLoading ? (
                <CardSkeleton rows={4} />
            ) : rules.length === 0 ? (
                <EmptyState
                    icon={HiOutlineBolt}
                    title={t('automation.noneTitle')}
                    hint={t('automation.noneHint')}
                    action={
                        <button onClick={() => setCreating(true)} className="btn btn-lime btn-sm">
                            {t('automation.new')}
                        </button>
                    }
                />
            ) : (
                <div className="space-y-3">
                    {rules.map((rule) => (
                        <div key={rule._id} className="card p-4 sm:p-5">
                            <div className="flex items-start justify-between gap-4 flex-wrap">
                                <div className="min-w-0 flex-1">
                                    <p className="text-[14px] font-bold text-ink">{rule.name}</p>

                                    {/* ====== User ja likhechilo ta-i dekhai. Rule JSON ta
                                             niche chhoto kore — asol jinis holo user-er nijer bakko. */}
                                    <p className="mt-1 text-[13px] text-ink-soft leading-relaxed">
                                        “{rule.nlText}”
                                    </p>

                                    <div className="mt-3 flex items-center gap-2 flex-wrap text-[11.5px]">
                                        <span className="badge badge-accent num">{rule.trigger?.event}</span>
                                        {(rule.trigger?.conditions || []).map((condition, index) => (
                                            <span key={index} className="badge badge-mute num">
                                                {condition.field} {condition.op} {String(condition.value)}
                                            </span>
                                        ))}
                                        <HiArrowRight className="text-[13px] text-ink-faint" />
                                        {(rule.actions || []).map((action, index) => (
                                            <span key={index} className="badge badge-money">
                                                {t(`automation.action.${action.type}`)}
                                            </span>
                                        ))}
                                    </div>

                                    <p className="mt-2.5 text-[11.5px] text-ink-faint">
                                        {t('automation.runCount', { count: num(rule.runCount || 0) })}
                                        {rule.lastRunAt && ` · ${date(rule.lastRunAt)}`}
                                        {rule.lastError && (
                                            <span className="text-alert"> · {rule.lastError}</span>
                                        )}
                                    </p>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        onClick={() => handleTest(rule)}
                                        disabled={testing}
                                        className="btn btn-ghost btn-sm"
                                        title={t('automation.testHint')}
                                    >
                                        <HiOutlinePlay className="text-[15px]" />
                                    </button>

                                    {/* ====== Chalu/bondho — delete-er cheye ei tai beshi dorkar hoy,
                                             tai boro ar sposhto */}
                                    <button
                                        onClick={() => handleToggle(rule)}
                                        className={`btn btn-sm ${rule.isActive ? 'btn-lime' : 'btn-ghost'}`}
                                    >
                                        {rule.isActive ? t('automation.on') : t('automation.off')}
                                    </button>

                                    <button onClick={() => handleDelete(rule)} className="btn btn-ghost btn-sm">
                                        <HiOutlineTrash className="text-[15px] text-alert" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <RuleForm open={creating} onClose={() => setCreating(false)} />

            {/* ====== Test-er fol */}
            <Modal
                open={Boolean(testResult)}
                onClose={() => setTestResult(null)}
                title={t('automation.testTitle')}
                footer={
                    <button onClick={() => setTestResult(null)} className="btn btn-ghost btn-sm">
                        {t('common.close')}
                    </button>
                }
            >
                <p className="text-[13.5px] font-semibold text-ink mb-3">{testResult?.message}</p>

                <pre className="num overflow-x-auto rounded-[10px] bg-sunken px-3.5 py-3 text-[11.5px] leading-relaxed text-ink-soft">
                    {JSON.stringify(testResult?.data, null, 2)}
                </pre>
            </Modal>
        </>
    )
}

export default Automation
