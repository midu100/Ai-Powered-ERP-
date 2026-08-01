const express = require('express')
const {
    moneyReceipt,
    rentInvoice,
    demandNote,
    partyStatement,
} = require('../controllers/documentController')
const permissionCheck = require('../middleware/permissionMiddleware')

const route = express.Router()

// ====== Sob PDF — ?lang=bn/en die bhasha jor kora jay, na hole party-r preference
route.get('/receipt/:id', permissionCheck('document', 'view'), moneyReceipt)
route.get('/rent-invoice/:id', permissionCheck('document', 'view'), rentInvoice)
route.get('/demand-note/:partyId', permissionCheck('document', 'create'), demandNote)
route.get('/statement/:partyId', permissionCheck('document', 'view'), partyStatement)

module.exports = route
