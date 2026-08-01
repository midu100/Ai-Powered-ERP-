import React, { useState } from 'react'
import { HiOutlineBookOpen, HiChevronRight, HiChevronDown, HiOutlineScale } from 'react-icons/hi2'
import { useGetAccountsQuery, useGetJournalQuery } from '../store/api/accountingApi'
import { useGetTrialBalanceQuery } from '../store/api/reportApi'
import { useGetIntegrityQuery } from '../store/api/partyApi'
import StatCard from '../components/common/StatCard'
import {
    PageHead,
    EmptyState,
    ErrorState,
    TableSkeleton,
    CardSkeleton,
    StatusPill,
    Pagination,
} from '../components/common/Ui'
import { useT } from '../lib/useT'

const TYPE_TONE = {
    asset: 'text-ink',
    liability: 'text-warn',
    equity: 'text-accent-deep',
    income: 'text-money',
    expense: 'text-alert',
}

// ====== Ekta account ar tar niche-r sob — recursive, karon CoA gaach
// koto গভীর হবে ta age theke jana nai
const AccountRow = ({ account, depth, money, localName }) => {
    const [open, setOpen] = useState(depth < 1)
    const children = account.children || []
    const hasChildren = children.length > 0

    return (
        <>
            <div
                className="flex items-center gap-2 px-4 py-2.5 border-b border-line/70 hover:bg-sunken/60 transition-colors"
                style={{ paddingLeft: `${16 + depth * 20}px` }}
            >
                {hasChildren ? (
                    <button onClick={() => setOpen((v) => !v)} className="text-ink-faint shrink-0">
                        {open ? <HiChevronDown className="text-[15px]" /> : <HiChevronRight className="text-[15px]" />}
                    </button>
                ) : (
                    <span className="w-[15px] shrink-0" />
                )}

                <span className="num text-[11.5px] text-ink-faint w-12 shrink-0">{account.code}</span>

                <span
                    className={`flex-1 truncate text-[13.5px] ${
                        account.isGroup ? 'font-bold text-ink' : 'text-ink'
                    }`}
                >
                    {localName(account)}
                </span>

                {/* ====== Group-er nijer balance dekhai na — oita bhranti toiri kore.
                         Group ekta khat noy, sudhu chhata. */}
                {!account.isGroup && (
                    <span className={`num text-[13px] font-semibold shrink-0 ${TYPE_TONE[account.type] || ''}`}>
                        {money(account.currentBalance)}
                    </span>
                )}
            </div>

            {open &&
                children.map((child) => (
                    <AccountRow
                        key={child._id}
                        account={child}
                        depth={depth + 1}
                        money={money}
                        localName={localName}
                    />
                ))}
        </>
    )
}

// ============= Hishab khata =========
// Tinta tab: khat-er gaach, journal entry, ar trial balance.
// Trial balance-ta ekhane rakhlam (report page e noy) karon eta report noy —
// eta "khata thik ache to?" er uttor, ar seta accountant ei page-eii khoje.
const Accounting = () => {
    const { t, money, num, date, localName, localText } = useT()

    const [tab, setTab] = useState('coa')
    const [page, setPage] = useState(1)
    const [expanded, setExpanded] = useState(null)

    const { data: accounts, isLoading: coaLoading, error: coaError, refetch } = useGetAccountsQuery()
    const { data: journal, isLoading: journalLoading } = useGetJournalQuery(
        { page, limit: 20 },
        { skip: tab !== 'journal' }
    )
    const { data: trial, isLoading: trialLoading } = useGetTrialBalanceQuery(undefined, {
        skip: tab !== 'trial',
    })
    // ====== Ledger ar cached balance mile kina — mismatch hole ekhane-i dhora porbe
    const { data: integrity } = useGetIntegrityQuery(undefined, { skip: tab !== 'trial' })

    if (coaError) return <ErrorState error={coaError} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('nav.accounting')} hint={t('accounting.hint')} />

            <div className="segment mb-4">
                <button
                    onClick={() => setTab('coa')}
                    className={`segment-item ${tab === 'coa' ? 'segment-item-on' : ''}`}
                >
                    {t('accounting.coa')}
                </button>
                <button
                    onClick={() => setTab('journal')}
                    className={`segment-item ${tab === 'journal' ? 'segment-item-on' : ''}`}
                >
                    {t('accounting.journal')}
                </button>
                <button
                    onClick={() => setTab('trial')}
                    className={`segment-item ${tab === 'trial' ? 'segment-item-on' : ''}`}
                >
                    {t('accounting.trialBalance')}
                </button>
            </div>

            {/* ====== Chart of accounts */}
            {tab === 'coa' &&
                (coaLoading ? (
                    <CardSkeleton rows={8} />
                ) : (
                    <div className="card overflow-hidden">
                        {(accounts?.data || []).map((account) => (
                            <AccountRow
                                key={account._id}
                                account={account}
                                depth={0}
                                money={money}
                                localName={localName}
                            />
                        ))}
                    </div>
                ))}

            {/* ====== Journal — protita row-e click korle line gulo khole */}
            {tab === 'journal' &&
                (journalLoading ? (
                    <TableSkeleton cols={5} />
                ) : (journal?.data || []).length === 0 ? (
                    <EmptyState icon={HiOutlineBookOpen} title={t('common.noData')} />
                ) : (
                    <>
                        <div className="card overflow-hidden">
                            {journal.data.map((entry) => {
                                const open = expanded === entry._id

                                return (
                                    <div key={entry._id} className="border-b border-line/70 last:border-0">
                                        <button
                                            onClick={() => setExpanded(open ? null : entry._id)}
                                            className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-sunken/60 transition-colors"
                                        >
                                            {open ? (
                                                <HiChevronDown className="text-[15px] text-ink-faint shrink-0" />
                                            ) : (
                                                <HiChevronRight className="text-[15px] text-ink-faint shrink-0" />
                                            )}

                                            <span className="num text-[11.5px] text-ink-faint w-24 shrink-0">
                                                {entry.code}
                                            </span>

                                            <span className="text-[12.5px] text-ink-soft w-24 shrink-0 hidden sm:block">
                                                {date(entry.date)}
                                            </span>

                                            <span className="flex-1 truncate text-[13px] text-ink">
                                                {localText(entry, 'narration')}
                                            </span>

                                            <span className="num text-[13px] font-semibold text-ink shrink-0">
                                                {money(entry.totalDebit)}
                                            </span>
                                        </button>

                                        {open && (
                                            <div className="bg-sunken/50 px-4 pb-3 pt-1">
                                                <table className="w-full">
                                                    <thead>
                                                        <tr>
                                                            <th className="th !py-1.5">{t('accounting.account')}</th>
                                                            <th className="th !py-1.5 text-right">
                                                                {t('accounting.debit')}
                                                            </th>
                                                            <th className="th !py-1.5 text-right">
                                                                {t('accounting.credit')}
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {(entry.lines || []).map((line, index) => (
                                                            <tr key={index}>
                                                                <td className="td !py-1.5">
                                                                    <span className="num text-[11.5px] text-ink-faint mr-2">
                                                                        {line.accountCode}
                                                                    </span>
                                                                    {line.accountName}
                                                                </td>
                                                                <td className="td !py-1.5 num text-right">
                                                                    {line.debit > 0 ? money(line.debit) : ''}
                                                                </td>
                                                                <td className="td !py-1.5 num text-right">
                                                                    {line.credit > 0 ? money(line.credit) : ''}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>

                        <Pagination
                            page={journal?.pagination?.page || 1}
                            totalPages={journal?.pagination?.totalPages || 1}
                            onChange={setPage}
                        />
                    </>
                ))}

            {/* ====== Trial balance */}
            {tab === 'trial' &&
                (trialLoading ? (
                    <TableSkeleton cols={4} />
                ) : (
                    <>
                        <div className="grid sm:grid-cols-3 gap-3 sm:gap-4 mb-4">
                            <StatCard label={t('accounting.debit')} amount={trial?.data?.totalDebit} prefix="৳" />
                            <StatCard label={t('accounting.credit')} amount={trial?.data?.totalCredit} prefix="৳" />

                            {/* ====== Ei card-ta-i ashol. Debit ≠ credit hole hishab-e
                                     gorbor, ar seta lal kore boro kore bola dorkar. */}
                            <div
                                className={`card p-4 sm:p-[18px] ${
                                    trial?.data?.balanced ? '' : 'ring-1 ring-alert'
                                }`}
                            >
                                <p className="text-[12.5px] font-semibold text-ink-soft">
                                    {t('accounting.balanced')}
                                </p>
                                <p
                                    className={`mt-2.5 flex items-center gap-2 text-[19px] font-extrabold ${
                                        trial?.data?.balanced ? 'text-money' : 'text-alert'
                                    }`}
                                >
                                    <HiOutlineScale className="text-[20px]" />
                                    {trial?.data?.balanced ? t('common.yes') : t('common.no')}
                                </p>
                                {!trial?.data?.balanced && (
                                    <p className="num mt-1.5 text-[12.5px] text-alert">
                                        {t('accounting.difference')} {money(trial?.data?.difference)}
                                    </p>
                                )}
                            </div>
                        </div>

                        {integrity?.data && (
                            <div
                                className={`card px-4 py-3 mb-4 text-[13px] ${
                                    integrity.data.healthy ? 'text-ink-soft' : 'ring-1 ring-alert text-alert'
                                }`}
                            >
                                {integrity.data.healthy
                                    ? t('accounting.ledgerOk', { count: num(integrity.data.checked) })
                                    : t('accounting.ledgerMismatch', {
                                          count: num(integrity.data.mismatchCount),
                                      })}
                            </div>
                        )}

                        <div className="card overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr>
                                        <th className="th">{t('common.code')}</th>
                                        <th className="th">{t('accounting.account')}</th>
                                        <th className="th">{t('accounting.type')}</th>
                                        <th className="th text-right">{t('accounting.debit')}</th>
                                        <th className="th text-right">{t('accounting.credit')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(trial?.data?.rows || []).map((row) => (
                                        <tr key={row.accountId} className="tr-hover">
                                            <td className="td num text-ink-faint">{row.code}</td>
                                            <td className="td font-semibold">{localName(row)}</td>
                                            <td className="td">
                                                <span className={`badge badge-mute capitalize`}>
                                                    {t(`accounting.type.${row.type}`)}
                                                </span>
                                            </td>
                                            <td className="td num text-right">
                                                {row.debit > 0 ? money(row.debit) : '—'}
                                            </td>
                                            <td className="td num text-right">
                                                {row.credit > 0 ? money(row.credit) : '—'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                ))}
        </>
    )
}

export default Accounting
