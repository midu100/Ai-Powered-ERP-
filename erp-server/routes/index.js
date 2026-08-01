const express = require('express')
const authRoute = require('./auth')
const partyRoute = require('./party')
const paymentRoute = require('./payment')
const ledgerRoute = require('./ledger')
const accountingRoute = require('./accounting')
const reportRoute = require('./report')
const aiRoute = require('./ai')
const reminderRoute = require('./reminder')
const automationRoute = require('./automation')
const marketingRoute = require('./marketing')
const documentRoute = require('./document')
const { authMiddleware } = require('../middleware/authMiddleware')
const tenantMiddleware = require('../middleware/tenantMiddleware')
const { getPackRoutes, getActivePack } = require('../packs')
const { buildNavigation } = require('../services/navigation')

const route = express.Router()

// ====== Core Routes
route.use('/auth', authRoute)
route.use('/party', authMiddleware, tenantMiddleware, partyRoute)
route.use('/payment', authMiddleware, tenantMiddleware, paymentRoute)
route.use('/ledger', authMiddleware, tenantMiddleware, ledgerRoute)
route.use('/accounting', authMiddleware, tenantMiddleware, accountingRoute)
route.use('/report', authMiddleware, tenantMiddleware, reportRoute)
route.use('/ai', authMiddleware, tenantMiddleware, aiRoute)
route.use('/reminder', authMiddleware, tenantMiddleware, reminderRoute)
route.use('/automation', authMiddleware, tenantMiddleware, automationRoute)
route.use('/marketing', authMiddleware, tenantMiddleware, marketingRoute)
route.use('/document', authMiddleware, tenantMiddleware, documentRoute)

// ====== Active vertical pack er route (Decision 6)
// Core ekhane kono pack-er naam jane na — loader ja dey ta-i mount kore.
route.use('/pack', authMiddleware, tenantMiddleware, getPackRoutes())

// ====== Client shell-er jonno — kon pack chalche, ki ki nav item
route.get('/meta', (req, res) => {
    const pack = getActivePack()
    return res.status(200).send({
        success: true,
        message: req.t('common.fetched'),
        data: {
            pack: pack.key,
            navigation: buildNavigation(),
            documents: pack.documents,
            events: pack.events,
            language: req.lang,
        },
    })
})

module.exports = route
