const express = require('express')
const {
    getAccounts,
    createAccount,
    updateAccount,
    deleteAccount,
    getJournalEntries,
    createJournalEntry,
} = require('../controllers/accountController')
const {
    getExpenses,
    getExpense,
    createExpense,
    cancelExpense,
} = require('../controllers/expenseController')
const permissionCheck = require('../middleware/permissionMiddleware')

const route = express.Router()

// ====== Chart of Accounts
route.get('/account/all', permissionCheck('accounting', 'view'), getAccounts)
route.post('/account/create', permissionCheck('accounting', 'create'), createAccount)
route.put('/account/update/:id', permissionCheck('accounting', 'edit'), updateAccount)
route.delete('/account/delete/:id', permissionCheck('accounting', 'delete'), deleteAccount)

// ====== Journal
route.get('/journal/all', permissionCheck('accounting', 'view'), getJournalEntries)
// ====== Hate journal voucher — 'post' permission lage, sadharon staff parbe na
route.post('/journal/create', permissionCheck('accounting', 'post'), createJournalEntry)

// ====== Expense
route.get('/expense/all', permissionCheck('expense', 'view'), getExpenses)
route.get('/expense/:id', permissionCheck('expense', 'view'), getExpense)
route.post('/expense/create', permissionCheck('expense', 'create'), createExpense)
route.post('/expense/cancel/:id', permissionCheck('expense', 'approve'), cancelExpense)

module.exports = route
