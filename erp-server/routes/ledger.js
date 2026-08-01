const express = require('express')
const {
    getPartyStatement,
    postOpeningBalance,
    postAdjustment,
    checkIntegrity,
} = require('../controllers/ledgerController')
const permissionCheck = require('../middleware/permissionMiddleware')

const route = express.Router()

route.get('/statement/:partyId', permissionCheck('accounting', 'view'), getPartyStatement)
route.get('/integrity', permissionCheck('accounting', 'view'), checkIntegrity)
route.post('/opening-balance', permissionCheck('accounting', 'post'), postOpeningBalance)
// ====== Waiver/penalty — taka mafe deoya, tai 'approve' lage
route.post('/adjustment', permissionCheck('accounting', 'approve'), postAdjustment)

module.exports = route
