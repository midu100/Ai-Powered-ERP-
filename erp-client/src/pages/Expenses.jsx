import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { HiOutlineReceiptPercent, HiOutlinePlus, HiOutlineArrowUturnLeft } from 'react-icons/hi2'
import { useGetExpensesQuery, useCancelExpenseMutation } from '../store/api/accountingApi'
import StatCard from '../components/common/StatCard'
import {
    PageHead,
    EmptyState,
    ErrorState,
    TableSkeleton,
    StatusPill,
    Pagination,
    Meter,
} from '../components/common/Ui'
import ExpenseForm from '../components/forms/ExpenseForm'
import { useT } from '../lib/useT'

// ============= Khoroch =========
// Protita khoroch nijei ekta balanced journal entry post kore — tai ekhane
// "save" mane sudhu ekta row noy, hishab-er khata-o sathe sathe thik hoy.
const Expenses = () => {
    const { t, money, date, localName, localText } = useT()

    const [page, setPage] = useState(1)
    const [creating, setCreating] = useState(false)

    const { data, isLoading, error, refetch } = useGetExpensesQuery({ page, limit: 20 })
    const [cancelExpense] = useCancelExpenseMutation()

    const expenses = data?.data || []
    const summary = data?.summary


    const biggest = summary?.byCategory?.[0]?.amount || 0


    const handleCancel = async (expense) => {
        try {
            const result = await cancelExpense({ id: expense._id }).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('nav.expense')}>
                <button onClick={() => setCreating(true)} className="btn btn-primary btn-sm">
                    <HiOutlinePlus className="text-[16px]" />
                    {t('expense.new')}
                </button>
            </PageHead>

            <div className="grid lg:grid-cols-3 gap-4 mb-5">
                <StatCard
                    label={t('expense.total')}
                    amount={summary?.totalAmount}
                    prefix="৳"
                    loading={isLoading}
                    tone="alert"
                />

                {/* ====== Kon khate koto — bar chart-er dorkar nai, meter-i
                         "kon ta boro" ta ek nojore bole dey */}
                <div className="card p-4 sm:p-[18px] lg:col-span-2">
                    <p className="text-[12.5px] font-semibold text-ink-soft mb-3">
                        {t('expense.byHead')}
                    </p>
                    <div className="space-y-2.5">
                        {(summary?.byCategory || []).slice(0, 4).map((row) => (
                            <div key={row._id}>
                                <div className="flex items-center justify-between gap-3 mb-1">
                                    <span className="text-[13px] text-ink truncate">
                                        {localName(row.account)}
                                    </span>
                                    <span className="num text-[12.5px] font-bold text-ink shrink-0">
                                        {money(row.amount)}
                                    </span>
                                </div>
                                <Meter value={biggest ? (row.amount / biggest) * 100 : 0} tone="alert" />
                            </div>
                        ))}
                        {!summary?.byCategory?.length && (
                            <p className="text-[13px] text-ink-faint">{t('common.noData')}</p>
                        )}
                    </div>
                </div>
            </div>

            {isLoading ? (
                <TableSkeleton cols={6} />
            ) : expenses.length === 0 ? (
                <EmptyState
                    icon={HiOutlineReceiptPercent}
                    title={t('expense.noneTitle')}
                    hint={t('expense.noneHint')}
                    action={
                        <button onClick={() => setCreating(true)} className="btn btn-primary btn-sm">
                            {t('expense.new')}
                        </button>
                    }
                />
            ) : (
                <>
                    <div className="card overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr>
                                    <th className="th">{t('common.date')}</th>
                                    <th className="th">{t('common.title')}</th>
                                    <th className="th">{t('expense.head')}</th>
                                    <th className="th">{t('nav.properties')}</th>
                                    <th className="th text-right">{t('common.amount')}</th>
                                    <th className="th">{t('common.status')}</th>
                                    <th className="th"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {expenses.map((expense) => (
                                    <tr key={expense._id} className="tr-hover">
                                        <td className="td text-ink-soft">{date(expense.date)}</td>
                                        <td className="td">
                                            <span className="font-semibold">
                                                {localText(expense, 'title')}
                                            </span>
                                            <span className="block text-[11.5px] text-ink-faint">
                                                {expense.code}
                                            </span>
                                        </td>
                                        <td className="td text-ink-soft">{localName(expense.accountId)}</td>
                                        <td className="td text-ink-soft">
                                            {expense.propertyId ? localName(expense.propertyId) : '—'}
                                        </td>
                                        <td className="td num text-right font-bold text-alert">
                                            {money(expense.amount)}
                                        </td>
                                        <td className="td">
                                            <StatusPill status={expense.status} />
                                        </td>
                                        <td className="td text-right">
                                            {expense.status === 'posted' && (
                                                <button
                                                    onClick={() => handleCancel(expense)}
                                                    className="btn btn-ghost btn-sm"
                                                    title={t('expense.cancelHint')}
                                                >
                                                    <HiOutlineArrowUturnLeft className="text-[15px]" />
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <Pagination
                        page={data?.pagination?.page || 1}
                        totalPages={data?.pagination?.totalPages || 1}
                        onChange={setPage}
                    />
                </>
            )}

            <ExpenseForm open={creating} onClose={() => setCreating(false)} />
        </>
    )
}

export default Expenses
