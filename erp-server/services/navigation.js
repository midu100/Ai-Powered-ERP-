const { getPackNavigation } = require('../packs')

// ====== Sidebar. Core item gulo sob vertical e ek-i, pack item gulo active pack theke ashe.
// `module` field-ta permission matrix er module name — client ei diye menu hide/show korbe.
// `labelKey` client-er messages/{bn,en}.json e resolve hoy (Decision 7).

const CORE_TOP = [
    { key: 'dashboard', href: '/', labelKey: 'nav.dashboard', icon: 'gauge', module: 'dashboard' },
]

const CORE_BOTTOM = [
    { key: 'parties', href: '/parties', labelKey: 'nav.parties', icon: 'users', module: 'party' },
    { key: 'payments', href: '/payments', labelKey: 'nav.payments', icon: 'wallet', module: 'accounting' },
    { key: 'expense', href: '/expense', labelKey: 'nav.expense', icon: 'receipt', module: 'expense' },
    { key: 'accounting', href: '/accounting', labelKey: 'nav.accounting', icon: 'book', module: 'accounting' },
    { key: 'reports', href: '/reports', labelKey: 'nav.reports', icon: 'chart', module: 'report' },
    { key: 'ai', href: '/ai/chat', labelKey: 'nav.ai', icon: 'sparkles', module: 'ai' },
    { key: 'automation', href: '/automation', labelKey: 'nav.automation', icon: 'workflow', module: 'automation' },
    { key: 'reminders', href: '/reminders', labelKey: 'nav.reminders', icon: 'bell', module: 'reminder' },
    { key: 'settings', href: '/settings', labelKey: 'nav.settings', icon: 'settings', module: 'settings' },
]

// ====== Pack nav-e module deoya na thakle 'pack' dhore nei
const withModule = (items) =>
    items.map((item) => ({ module: 'pack', ...item }))

// ====== Dashboard → pack module → core module
const buildNavigation = () => [...CORE_TOP, ...withModule(getPackNavigation()), ...CORE_BOTTOM]

// ====== User-er permission onujayi chheke dey — je module e 'view' nai seta sidebar e ashbe na
const visibleNavigation = (permissions = []) => {
    const allowed = new Set(
        permissions.filter((item) => item.actions?.includes('view')).map((item) => item.module)
    )

    return buildNavigation().filter((item) => allowed.has(item.module))
}

module.exports = { buildNavigation, visibleNavigation }
