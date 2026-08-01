const express = require('express')
const {
    getParties,
    getParty,
    createParty,
    updateParty,
    deleteParty,
} = require('../controllers/partyController')
const permissionCheck = require('../middleware/permissionMiddleware')

const route = express.Router()

// ====== authMiddleware + tenantMiddleware routes/index.js e mount-er somoy lagano ache
route.get('/all', permissionCheck('party', 'view'), getParties)
route.get('/:id', permissionCheck('party', 'view'), getParty)
route.post('/create', permissionCheck('party', 'create'), createParty)
route.put('/update/:id', permissionCheck('party', 'edit'), updateParty)
route.delete('/delete/:id', permissionCheck('party', 'delete'), deleteParty)

module.exports = route
