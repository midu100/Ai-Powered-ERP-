const express = require('express')
const {
    getProperties,
    getProperty,
    createProperty,
    updateProperty,
    deleteProperty,
} = require('./controllers/propertyController')
const {
    getUnits,
    getUnit,
    createUnit,
    bulkCreateUnits,
    updateUnit,
    deleteUnit,
} = require('./controllers/unitController')
const {
    getLeases,
    getLease,
    createLease,
    updateLease,
    terminateLease,
    renewLease,
} = require('./controllers/leaseController')
const {
    getInvoices,
    getInvoice,
    generateMonthlyInvoices,
    generateSingleInvoice,
    updateInvoiceCharges,
    cancelInvoice,
    getArrears,
    runOverdueScan,
} = require('./controllers/rentInvoiceController')
const {
    getBookings,
    getBooking,
    createBooking,
    handoverBooking,
    cancelBooking,
} = require('./controllers/bookingController')
const {
    getInstallments,
    getInstallment,
    updateInstallmentCharges,
    getInstallmentArrears,
} = require('./controllers/installmentController')
const {
    getTickets,
    getTicket,
    createTicket,
    updateTicket,
    getMaintenanceSummary,
} = require('./controllers/maintenanceController')
const permissionCheck = require('../../middleware/permissionMiddleware')

const route = express.Router()

// ====== authMiddleware + tenantMiddleware routes/index.js e '/pack' mount-er somoy lagano ache
route.get('/ping', (req, res) =>
    res.status(200).send({ success: true, message: 'realEstate pack is mounted', data: null })
)

// ====== Property
route.get('/property/all', permissionCheck('pack', 'view'), getProperties)
route.get('/property/:id', permissionCheck('pack', 'view'), getProperty)
route.post('/property/create', permissionCheck('pack', 'create'), createProperty)
route.put('/property/update/:id', permissionCheck('pack', 'edit'), updateProperty)
route.delete('/property/delete/:id', permissionCheck('pack', 'delete'), deleteProperty)

// ====== Unit
route.get('/unit/all', permissionCheck('pack', 'view'), getUnits)
route.get('/unit/:id', permissionCheck('pack', 'view'), getUnit)
route.post('/unit/create', permissionCheck('pack', 'create'), createUnit)
route.post('/unit/bulk-create', permissionCheck('pack', 'create'), bulkCreateUnits)
route.put('/unit/update/:id', permissionCheck('pack', 'edit'), updateUnit)
route.delete('/unit/delete/:id', permissionCheck('pack', 'delete'), deleteUnit)

// ====== Lease
route.get('/lease/all', permissionCheck('pack', 'view'), getLeases)
route.get('/lease/:id', permissionCheck('pack', 'view'), getLease)
route.post('/lease/create', permissionCheck('pack', 'create'), createLease)
route.put('/lease/update/:id', permissionCheck('pack', 'edit'), updateLease)
route.post('/lease/renew/:id', permissionCheck('pack', 'create'), renewLease)
// ====== Terminate = unit khali kore deoya, tai 'approve' lage
route.post('/lease/terminate/:id', permissionCheck('pack', 'approve'), terminateLease)

// ====== Rent invoice
// NOTE: /rent/arrears ar /rent/:id — nirdishto path age, na hole 'arrears' ke id dhorbe
route.get('/rent/all', permissionCheck('pack', 'view'), getInvoices)
route.get('/rent/arrears', permissionCheck('pack', 'view'), getArrears)
route.get('/rent/:id', permissionCheck('pack', 'view'), getInvoice)
route.post('/rent/generate-monthly', permissionCheck('pack', 'create'), generateMonthlyInvoices)
route.post('/rent/generate', permissionCheck('pack', 'create'), generateSingleInvoice)
route.post('/rent/scan-overdue', permissionCheck('pack', 'view'), runOverdueScan)
route.put('/rent/charges/:id', permissionCheck('pack', 'edit'), updateInvoiceCharges)
route.post('/rent/cancel/:id', permissionCheck('pack', 'approve'), cancelInvoice)

// ====== Booking (bikri)
route.get('/booking/all', permissionCheck('pack', 'view'), getBookings)
route.get('/booking/:id', permissionCheck('pack', 'view'), getBooking)
route.post('/booking/create', permissionCheck('pack', 'create'), createBooking)
route.post('/booking/handover/:id', permissionCheck('pack', 'approve'), handoverBooking)
route.post('/booking/cancel/:id', permissionCheck('pack', 'approve'), cancelBooking)

// ====== Installment (kisti) — nirdishto path age, tarpor /:id
route.get('/installment/all', permissionCheck('pack', 'view'), getInstallments)
route.get('/installment/arrears', permissionCheck('pack', 'view'), getInstallmentArrears)
route.get('/installment/:id', permissionCheck('pack', 'view'), getInstallment)
// ====== Late fee / waiver — taka mafe deoya, tai 'approve' lage
route.put('/installment/charges/:id', permissionCheck('pack', 'approve'), updateInstallmentCharges)

// ====== Maintenance
route.get('/maintenance/all', permissionCheck('pack', 'view'), getTickets)
route.get('/maintenance/summary', permissionCheck('pack', 'view'), getMaintenanceSummary)
route.get('/maintenance/:id', permissionCheck('pack', 'view'), getTicket)
route.post('/maintenance/create', permissionCheck('pack', 'create'), createTicket)
route.put('/maintenance/update/:id', permissionCheck('pack', 'edit'), updateTicket)

module.exports = route
