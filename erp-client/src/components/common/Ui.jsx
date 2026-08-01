import React from 'react'
import { HiOutlineInbox, HiOutlineExclamationTriangle, HiXMark } from 'react-icons/hi2'
import { useT } from '../../lib/useT'

// ============= Chhoto shared UI =========
// Ei gulo ekta file e — protita 20-30 line, alada file kore khuje beRano-r
// cheye ek jaigha-y thaka sohoj.

// ====== Loader. Spinner noy — skeleton, karon skeleton bole "ki ashbe",
// spinner sudhu bole "opekkha koro".
export const Skeleton = ({ className = 'h-5 w-32' }) => <span className={`skeleton block ${className}`} />

export const CardSkeleton = ({ rows = 3 }) => (
    <div className="card-pad space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
            <Skeleton key={i} className={`h-4 ${i === 0 ? 'w-1/3' : 'w-full'}`} />
        ))}
    </div>
)

export const TableSkeleton = ({ rows = 5, cols = 4 }) => (
    <div className="card overflow-hidden">
        {Array.from({ length: rows }).map((_, r) => (
            <div key={r} className="flex gap-4 px-4 py-3.5 border-b border-line/70">
                {Array.from({ length: cols }).map((_, c) => (
                    <Skeleton key={c} className={`h-4 ${c === 0 ? 'w-1/4' : 'flex-1'}`} />
                ))}
            </div>
        ))}
    </div>
)

// ====== Empty state. Sob somoy bole KI korte hobe — sudhu "kichu nai"
// likhle user atke jay.
export const EmptyState = ({ icon: Icon = HiOutlineInbox, title, hint, action }) => {
    const { t } = useT()

    return (
        <div className="card flex flex-col items-center justify-center py-14 px-6 text-center">
            <span className="grid place-items-center h-12 w-12 rounded-full bg-sunken text-ink-faint">
                <Icon className="text-[22px]" />
            </span>
            <p className="mt-3.5 text-[15px] font-bold text-ink">{title || t('common.noData')}</p>
            {hint && <p className="mt-1.5 max-w-sm text-[13px] text-ink-soft leading-relaxed">{hint}</p>}
            {action && <div className="mt-4">{action}</div>}
        </div>
    )
}

// ====== Error state. Karon dekhai ar abar chesta korar path dei.
export const ErrorState = ({ error, onRetry }) => {
    const { t } = useT()
    const message = error?.data?.message || error?.message || t('common.retry')

    return (
        <div className="card flex flex-col items-center justify-center py-12 px-6 text-center">
            <span className="grid place-items-center h-12 w-12 rounded-full bg-alert-soft text-alert">
                <HiOutlineExclamationTriangle className="text-[22px]" />
            </span>
            <p className="mt-3.5 max-w-md text-[14px] font-semibold text-ink">{message}</p>
            {onRetry && (
                <button onClick={onRetry} className="btn btn-ghost btn-sm mt-4">
                    {t('common.retry')}
                </button>
            )}
        </div>
    )
}

// ====== Modal. Backdrop click ar Escape — duitai bondho kore.
export const Modal = ({ open, onClose, title, children, footer, width = 'max-w-lg' }) => {
    const { t } = useT()

    React.useEffect(() => {
        if (!open) return
        const onKey = (event) => {
            if (event.key === 'Escape') onClose?.()
        }
        window.addEventListener('keydown', onKey)
        // ====== Modal khola thakle pichoner page scroll korle bibhranti hoy
        document.body.style.overflow = 'hidden'
        return () => {
            window.removeEventListener('keydown', onKey)
            document.body.style.overflow = ''
        }
    }, [open, onClose])

    if (!open) return null

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div
                className="absolute inset-0"
                style={{ background: 'rgb(15 17 21 / 0.45)' }}
                onClick={onClose}
            />

            <div
                className={`card relative w-full ${width} max-h-[92vh] overflow-hidden flex flex-col
                            rounded-b-none sm:rounded-[14px] animate-rise shadow-pop`}
            >
                <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-line shrink-0">
                    <h3 className="h-section">{title}</h3>
                    <button onClick={onClose} className="btn-icon" aria-label={t('common.close')}>
                        <HiXMark className="text-xl" />
                    </button>
                </div>

                <div className="px-5 py-5 overflow-y-auto">{children}</div>

                {footer && (
                    <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-line shrink-0">
                        {footer}
                    </div>
                )}
            </div>
        </div>
    )
}

// ====== Status pill. Ek jaigha-y map, tai protita page e alada kore
// rong thik korte hoy na — ar duita page e ek-i status alada rong pay na.
const STATUS_CLASS = {
    vacant: 'pill-vacant',
    occupied: 'pill-occupied',
    booked: 'pill-booked',
    sold: 'pill-sold',
    maintenance: 'badge-warn',
    reserved: 'badge-mute',
    unpaid: 'badge-alert',
    partial: 'badge-warn',
    paid: 'badge-money',
    cancelled: 'badge-mute',
    active: 'badge-money',
    expired: 'badge-warn',
    terminated: 'badge-mute',
    renewed: 'badge-accent',
    pending: 'badge-warn',
    executed: 'badge-money',
    rejected: 'badge-mute',
    failed: 'badge-alert',
    open: 'badge-warn',
    assigned: 'badge-accent',
    inProgress: 'badge-accent',
    resolved: 'badge-money',
    closed: 'badge-mute',
}

export const StatusPill = ({ status }) => {
    const { t } = useT()
    if (!status) return null

    return (
        <span className={`badge ${STATUS_CLASS[status] || 'badge-mute'}`}>
            {t(`status.${status}`)}
        </span>
    )
}

// ====== Severity dot — alert/insight/reminder e
export const SeverityDot = ({ severity }) => {
    const color =
        severity === 'high'
            ? 'var(--color-alert)'
            : severity === 'medium'
              ? 'var(--color-warn)'
              : 'var(--color-ink-faint)'

    return <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
}

// ====== Meter — occupancy, collection rate
export const Meter = ({ value, tone }) => {
    const pct = Math.max(0, Math.min(100, Number(value) || 0))
    const color =
        tone === 'alert'
            ? 'var(--color-alert)'
            : tone === 'money'
              ? 'var(--color-money)'
              : 'var(--color-lime)'

    return (
        <div className="meter">
            <div className="meter-fill" style={{ width: `${pct}%`, backgroundColor: color }} />
        </div>
    )
}

// ====== Pagination
export const Pagination = ({ page, totalPages, onChange }) => {
    const { t, num } = useT()
    if (!totalPages || totalPages <= 1) return null

    return (
        <div className="flex items-center justify-between gap-3 pt-4">
            <p className="text-[12.5px] text-ink-soft">
                {t('common.page')} {num(page)} {t('common.of')} {num(totalPages)}
            </p>
            <div className="flex gap-2">
                <button
                    onClick={() => onChange(page - 1)}
                    disabled={page <= 1}
                    className="btn btn-ghost btn-sm"
                >
                    ←
                </button>
                <button
                    onClick={() => onChange(page + 1)}
                    disabled={page >= totalPages}
                    className="btn btn-ghost btn-sm"
                >
                    →
                </button>
            </div>
        </div>
    )
}

// ====== Page heading + action
export const PageHead = ({ title, hint, children }) => (
    <div className="flex items-start justify-between gap-4 flex-wrap mb-5">
        <div>
            <h1 className="h-page">{title}</h1>
            {hint && <p className="mt-1 text-[13px] text-ink-soft">{hint}</p>}
        </div>
        {children && <div className="flex items-center gap-2.5 flex-wrap">{children}</div>}
    </div>
)
