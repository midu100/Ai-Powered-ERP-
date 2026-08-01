const express = require('express')
const {
    getReminders,
    refreshReminders,
    updateReminder,
    getAnomalies,
} = require('../controllers/reminderController')
const permissionCheck = require('../middleware/permissionMiddleware')

const route = express.Router()

route.get('/all', permissionCheck('reminder', 'view'), getReminders)
route.post('/refresh', permissionCheck('reminder', 'create'), refreshReminders)
route.put('/update/:id', permissionCheck('reminder', 'create'), updateReminder)

// ====== Fraud/anomaly scan — sensitive, tai 'approve' level permission
route.get('/anomalies', permissionCheck('accounting', 'approve'), getAnomalies)

module.exports = route
