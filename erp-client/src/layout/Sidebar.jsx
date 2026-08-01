import React from 'react'
import { NavLink } from 'react-router'
import { useSelector } from 'react-redux'
import {
    HiOutlineSquares2X2,
    HiOutlineBuildingOffice2,
    HiOutlineHome,
    HiOutlineDocumentText,
    HiOutlineBanknotes,
    HiOutlineHandRaised,
    HiOutlineCalendarDays,
    HiOutlineWrenchScrewdriver,
    HiOutlineUsers,
    HiOutlineWallet,
    HiOutlineReceiptPercent,
    HiOutlineBookOpen,
    HiOutlineChartBarSquare,
    HiOutlineSparkles,
    HiOutlineBolt,
    HiOutlineBell,
    HiOutlineMegaphone,
    HiOutlineCog6Tooth,
    HiOutlineLightBulb,
    HiOutlineInboxArrowDown,
    HiXMark,
} from 'react-icons/hi2'
import { selectNavigation, selectTenant } from '../store/slices/authSlice'
import { useT } from '../lib/useT'

// ====== Server icon-er NAAM pathay (string), component na. Ei map-ta oi
// naam ke asol icon e badlay. Server e notun nav item add korle ekhane
// ekta line — na thakle default icon poRbe, app vangbe na.
const ICONS = {
    gauge: HiOutlineSquares2X2,
    building: HiOutlineBuildingOffice2,
    home: HiOutlineHome,
    fileSignature: HiOutlineDocumentText,
    banknote: HiOutlineBanknotes,
    handshake: HiOutlineHandRaised,
    calendar: HiOutlineCalendarDays,
    wrench: HiOutlineWrenchScrewdriver,
    users: HiOutlineUsers,
    wallet: HiOutlineWallet,
    receipt: HiOutlineReceiptPercent,
    book: HiOutlineBookOpen,
    chart: HiOutlineChartBarSquare,
    sparkles: HiOutlineSparkles,
    bulb: HiOutlineLightBulb,
    inbox: HiOutlineInboxArrowDown,
    workflow: HiOutlineBolt,
    bell: HiOutlineBell,
    megaphone: HiOutlineMegaphone,
    settings: HiOutlineCog6Tooth,
}

// ====== Nav item gulo group kore dekhai. 15+ link ek shathe thakle chokh
// hariye jay; group korle jaiga ta mone thake ("সম্পত্তির নিচে ২ নম্বর").
//
// Server flat list dey, tai group-ta ekhane — kon module kon group e,
// seta UI-r siddhanto, server-er na.
const GROUP_OF = {
    dashboard: 'nav.groupOverview',
    properties: 'nav.groupProperty',
    units: 'nav.groupProperty',
    leases: 'nav.groupProperty',
    rent: 'nav.groupProperty',
    bookings: 'nav.groupProperty',
    installments: 'nav.groupProperty',
    maintenance: 'nav.groupProperty',
    parties: 'nav.groupMoney',
    payments: 'nav.groupMoney',
    expense: 'nav.groupMoney',
    accounting: 'nav.groupMoney',
    reports: 'nav.groupMoney',
    ai: 'nav.groupAi',
    insights: 'nav.groupAi',
    actions: 'nav.groupAi',
    automation: 'nav.groupAi',
    reminders: 'nav.groupAi',
    marketing: 'nav.groupAi',
    settings: 'nav.groupSettings',
}

const GROUP_ORDER = [
    'nav.groupOverview',
    'nav.groupProperty',
    'nav.groupMoney',
    'nav.groupAi',
    'nav.groupSettings',
]

// ====== Server theke asha flat nav → group kora list.
// Server e nai emon screen (advisor, approvals) client-side e joga hoy —
// ogulo 'ai' module-er niche, tai permission ta already checked.
const buildGroups = (navigation, hasAi) => {
    const items = [...navigation]

    if (hasAi) {
        const aiIndex = items.findIndex((item) => item.key === 'ai')
        if (aiIndex >= 0) {
            items.splice(
                aiIndex + 1,
                0,
                { key: 'insights', href: '/ai/insights', labelKey: 'nav.insights', icon: 'bulb', module: 'ai' },
                { key: 'actions', href: '/ai/actions', labelKey: 'nav.actions', icon: 'inbox', module: 'ai' }
            )
        }
    }

    const byGroup = {}
    items.forEach((item) => {
        const group = GROUP_OF[item.key] || 'nav.groupSettings'
        if (!byGroup[group]) byGroup[group] = []
        byGroup[group].push(item)
    })

    return GROUP_ORDER.filter((group) => byGroup[group]?.length).map((group) => ({
        label: group,
        items: byGroup[group],
    }))
}

// ============= Sidebar =========
// Kalo panel, halka canvas — dui er majhe spostho ekta bhag. Nav ta ekta
// alada jinis hoye thake, ar data-r shada card gulo tar pashe aro ujjol dekhay.
//
// Active item = lime pill. Kalo-r upor lime-i sob cheye jore lafay, ar
// brand-er rong-o oita — tai "kothay achi" khujte hoy na.
const Sidebar = ({ open, onClose }) => {
    const navigation = useSelector(selectNavigation)
    const tenant = useSelector(selectTenant)
    const { t, localName } = useT()

    const hasAi = navigation.some((item) => item.key === 'ai')
    const groups = buildGroups(navigation, hasAi)

    return (
        <>
            {open && (
                <div
                    className="fixed inset-0 z-30 lg:hidden"
                    style={{ background: 'rgb(15 17 21 / 0.4)' }}
                    onClick={onClose}
                />
            )}

            <aside
                className={`fixed z-40 inset-y-0 left-0 w-[252px] flex flex-col
                    transition-transform duration-300 lg:translate-x-0
                    ${open ? 'translate-x-0' : '-translate-x-full'}`}
                style={{ backgroundColor: 'var(--color-espresso)' }}
            >
                {/* ====== Brand */}
                <div className="h-16 px-5 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                        {/* Lime mark — brand-er ekmatro ujjol jinis */}
                        <span
                            className="grid place-items-center h-8 w-8 rounded-[10px] shrink-0 text-[15px] font-extrabold text-ink"
                            style={{ backgroundColor: 'var(--color-lime)' }}
                        >
                            {(tenant?.name || 'E')[0].toUpperCase()}
                        </span>
                        <span className="truncate text-[14px] font-bold text-white">
                            {localName(tenant) || 'ERP'}
                        </span>
                    </div>

                    <button
                        onClick={onClose}
                        className="lg:hidden text-latte hover:text-white transition-colors"
                        aria-label={t('common.close')}
                    >
                        <HiXMark className="text-xl" />
                    </button>
                </div>

                {/* ====== Nav */}
                <nav className="flex-1 overflow-y-auto px-3 pb-6">
                    {groups.map((group) => (
                        <div key={group.label}>
                            <p className="nav-group !text-latte/60">{t(group.label)}</p>

                            {group.items.map((item) => {
                                const Icon = ICONS[item.icon] || HiOutlineInboxArrowDown
                                const isDashboard = item.href === '/'

                                return (
                                    <NavLink
                                        key={item.key}
                                        to={item.href}
                                        end={isDashboard}
                                        onClick={onClose}
                                        className={({ isActive }) =>
                                            `flex items-center gap-3 px-3 py-2.5 rounded-[10px] mb-0.5
                                             text-[13.5px] font-semibold transition-all duration-200
                                             ${
                                                 isActive
                                                     ? 'text-ink'
                                                     : 'text-latte hover:text-white hover:bg-white/5'
                                             }`
                                        }
                                        style={({ isActive }) =>
                                            isActive ? { backgroundColor: 'var(--color-lime)' } : undefined
                                        }
                                    >
                                        <Icon className="text-[18px] shrink-0" />
                                        <span className="truncate">{t(item.labelKey)}</span>
                                    </NavLink>
                                )
                            })}
                        </div>
                    ))}
                </nav>
            </aside>
        </>
    )
}

export default Sidebar
