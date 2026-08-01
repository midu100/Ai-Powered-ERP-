const express = require('express')
const {
    collectPayment,
    getPayments,
    getPayment,
    cancelPayment,
} = require('../controllers/paymentController')
const permissionCheck = require('../middleware/permissionMiddleware')

const route = express.Router()

route.get('/all', permissionCheck('accounting', 'view'), getPayments)
route.get('/:id', permissionCheck('accounting', 'view'), getPayment)
route.post('/collect', permissionCheck('accounting', 'create'), collectPayment)
// ====== Cancel = taka ferot neoya, tai 'approve' permission lage — sadharon staff parbe na
route.post('/cancel/:id', permissionCheck('accounting', 'approve'), cancelPayment)

module.exports = route
