// ====== Permission constants + system role definitions
// roleSchema, permissionCheck middleware, ar signUp — tinta-i ekhan theke nebe.

// ====== Core module. Pack-er nijer module 'pack' er niche.
const MODULES = [
    'dashboard',
    'party',
    'expense',
    'accounting',
    'report',
    'document',
    'ai',
    'automation',
    'reminder',
    'marketing',
    'user',
    'settings',
    'pack',
]

const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'post', 'export']

const ALL = (...modules) =>
    modules.map((module) => ({ module, actions: [...ACTIONS] }))

const VIEW_ONLY = (...modules) =>
    modules.map((module) => ({ module, actions: ['view'] }))

// ====== System role — signUp/seed ei gulo protita tenant-e toiri korbe
const SYSTEM_ROLES = [
    {
        key: 'admin',
        name: 'Administrator',
        nameBn: 'অ্যাডমিনিস্ট্রেটর',
        isSystem: true,
        permissions: ALL(...MODULES),
    },
    {
        key: 'manager',
        name: 'Manager',
        nameBn: 'ম্যানেজার',
        isSystem: true,
        permissions: [
            ...ALL('party', 'expense', 'document', 'reminder', 'marketing', 'pack'),
            { module: 'dashboard', actions: ['view'] },
            { module: 'accounting', actions: ['view', 'export'] },
            { module: 'report', actions: ['view', 'export'] },
            { module: 'ai', actions: ['view', 'create', 'approve'] },
            { module: 'automation', actions: ['view', 'create', 'edit'] },
        ],
    },
    {
        key: 'accountant',
        name: 'Accountant',
        nameBn: 'হিসাবরক্ষক',
        isSystem: true,
        permissions: [
            ...ALL('accounting', 'expense'),
            { module: 'dashboard', actions: ['view'] },
            { module: 'party', actions: ['view', 'edit'] },
            { module: 'report', actions: ['view', 'export'] },
            { module: 'document', actions: ['view', 'create', 'export'] },
            { module: 'ai', actions: ['view', 'create'] },
            { module: 'pack', actions: ['view'] },
        ],
    },
    {
        key: 'collector',
        name: 'Collection Officer',
        nameBn: 'আদায়কারী',
        isSystem: true,
        permissions: [
            { module: 'dashboard', actions: ['view'] },
            { module: 'party', actions: ['view'] },
            { module: 'pack', actions: ['view', 'create', 'edit'] },
            { module: 'document', actions: ['view', 'create'] },
            { module: 'reminder', actions: ['view', 'create'] },
            { module: 'ai', actions: ['view'] },
        ],
    },
    {
        key: 'viewer',
        name: 'Viewer',
        nameBn: 'দর্শক',
        isSystem: true,
        permissions: VIEW_ONLY('dashboard', 'party', 'report', 'accounting', 'pack', 'ai'),
    },
]

const ROLE_KEYS = SYSTEM_ROLES.map((role) => role.key)

module.exports = { MODULES, ACTIONS, SYSTEM_ROLES, ROLE_KEYS }
