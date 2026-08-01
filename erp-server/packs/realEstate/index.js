const routes = require('./routes')
const jobs = require('./jobs')
const tools = require('./tools')
const engines = require('./engines')
const propertySchema = require('./models/propertySchema')
const unitSchema = require('./models/unitSchema')
const leaseSchema = require('./models/leaseSchema')
const rentInvoiceSchema = require('./models/rentInvoiceSchema')
const bookingSchema = require('./models/bookingSchema')
const installmentSchema = require('./models/installmentSchema')
const maintenanceSchema = require('./models/maintenanceSchema')

// ====== Real Estate / Property Management pack (pack #1)
// Contract: packs/index.js er CONTRACT_KEYS dekho.
module.exports = {
    key: 'realEstate',

    // ====== Pack-er nijer mongoose model
    models: {
        propertySchema,
        unitSchema,
        leaseSchema,
        rentInvoiceSchema,
        bookingSchema,
        installmentSchema,
        maintenanceSchema,
    },

    // ====== /api/pack/* e mount hoy
    routes,

    // ====== Kon kon jinis-e taka bosano jay — core paymentController ei ta dekhe allocate kore.
    // Protita model e paidAmount / dueAmount / status / recalculate() thakte hobe.
    billing: {
        rentInvoice: { model: rentInvoiceSchema, labelKey: 'billing.rentInvoice' },
        installment: { model: installmentSchema, labelKey: 'billing.installment' },
    },

    // ====== AI tool registry te auto-register hoy (Decision 2)
    tools,

    // ====== analytics contributor — recommendationEngine ei gulo call kore (Decision 6)
    engines,

    // ====== PDF template (Phase 3)
    documents: ['lease', 'allotment', 'demandNote', 'moneyReceipt', 'handover'],

    // ====== automation trigger (Phase 9) — eventBus ei event gulo emit kore
    events: [
        'lease:created',
        'lease:renewed',
        'lease:expiring',
        'lease:expired',
        'lease:terminated',
        'rent:invoiced',
        'rent:collected',
        'rent:overdue',
        'booking:created',
        'booking:completed',
        'booking:handedOver',
        'booking:cancelled',
        'installment:due',
        'maintenance:raised',
        'maintenance:resolved',
        'unit:vacant',
    ],

    // ====== Core scheduler ei job gulo chalay (services/scheduler.js)
    jobs,

    // ====== Sidebar — label i18n key, client-er messages/{bn,en}.json e resolve hoy
    navigation: [
        { key: 'properties', href: '/properties', labelKey: 'nav.properties', icon: 'building' },
        { key: 'units', href: '/units', labelKey: 'nav.units', icon: 'home' },
        { key: 'leases', href: '/leases', labelKey: 'nav.leases', icon: 'fileSignature' },
        { key: 'rent', href: '/rent', labelKey: 'nav.rent', icon: 'banknote' },
        { key: 'bookings', href: '/bookings', labelKey: 'nav.bookings', icon: 'handshake' },
        { key: 'installments', href: '/installments', labelKey: 'nav.installments', icon: 'calendar' },
        { key: 'maintenance', href: '/maintenance', labelKey: 'nav.maintenance', icon: 'wrench' },
    ],
}
