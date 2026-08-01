const tenantSchema = require('../models/tenantSchema')

// ====== Multi-tenant isolation.
// authMiddleware er PORE chalate hobe. Protita controller `req.tenantId` die query filter korbe —
// ei middleware ta-i ekmatro jaigha jekhane tenant resolve hoy.

const tenantMiddleware = async (req, res, next) => {
    try {
        if (!req.user)
            return res.status(401).send({ success: false, message: req.t('authz.unauthorized') })

        if (!req.user.tenantId)
            return res.status(403).send({ success: false, message: req.t('authz.tenantMissing') })

        const tenant = await tenantSchema.findById(req.user.tenantId)

        if (!tenant)
            return res.status(403).send({ success: false, message: req.t('authz.tenantMissing') })
        if (!tenant.isActive)
            return res.status(403).send({ success: false, message: req.t('authz.tenantInactive') })

        req.tenant = tenant
        req.tenantId = tenant._id

        next()
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = tenantMiddleware
