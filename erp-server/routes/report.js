const express = require('express')
const {
    getTrialBalance,
    getProfitAndLoss,
    getBalanceSheet,
    getCashBook,
    getPropertyNOI,
    getMonthlyTrend,
} = require('../controllers/reportController')
const permissionCheck = require('../middleware/permissionMiddleware')

const route = express.Router()

route.get('/trial-balance', permissionCheck('report', 'view'), getTrialBalance)
route.get('/profit-loss', permissionCheck('report', 'view'), getProfitAndLoss)
route.get('/balance-sheet', permissionCheck('report', 'view'), getBalanceSheet)
route.get('/cash-book', permissionCheck('report', 'view'), getCashBook)
route.get('/property-noi', permissionCheck('report', 'view'), getPropertyNOI)
route.get('/monthly-trend', permissionCheck('report', 'view'), getMonthlyTrend)

module.exports = route
