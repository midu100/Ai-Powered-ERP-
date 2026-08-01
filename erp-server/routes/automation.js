const express = require('express')
const {
    parseRule,
    createRule,
    getRules,
    updateRule,
    deleteRule,
    testRule,
} = require('../controllers/automationController')
const permissionCheck = require('../middleware/permissionMiddleware')

const route = express.Router()

// ====== Workflow automation (bonus feature)
route.get('/rule/all', permissionCheck('automation', 'view'), getRules)
route.post('/rule/parse', permissionCheck('automation', 'create'), parseRule)
route.post('/rule/create', permissionCheck('automation', 'create'), createRule)
route.put('/rule/update/:id', permissionCheck('automation', 'edit'), updateRule)
route.delete('/rule/delete/:id', permissionCheck('automation', 'delete'), deleteRule)
route.post('/rule/test/:id', permissionCheck('automation', 'create'), testRule)

module.exports = route
