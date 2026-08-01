const express = require('express')
const {
    generateCampaign,
    getCampaigns,
    updateCampaign,
    getSendPayload,
    markSent,
} = require('../controllers/aiMarketingController')
const permissionCheck = require('../middleware/permissionMiddleware')

const route = express.Router()

route.get('/all', permissionCheck('marketing', 'view'), getCampaigns)
route.post('/generate', permissionCheck('marketing', 'create'), generateCampaign)
route.put('/update/:id', permissionCheck('marketing', 'edit'), updateCampaign)
route.get('/send-payload/:id', permissionCheck('marketing', 'view'), getSendPayload)
route.post('/mark-sent/:id', permissionCheck('marketing', 'edit'), markSent)

module.exports = route
