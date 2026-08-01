const roleSchema = require('../models/roleSchema')

// ====== Fine-grained check: permissionCheck('accounting', 'post')
// roleCheck() ekta mota-dagher gate (kon role), eta module/action level.
// authMiddleware + tenantMiddleware er PORE chalate hobe.

const permissionCheck = (module, action) => async (req, res, next) => {
    try {
        if (!req.user)
            return res.status(401).send({ success: false, message: req.t('authz.unauthorized') })

        const role = await roleSchema.findOne({
            tenantId: req.user.tenantId,
            key: req.user.role,
            isActive: true,
        })

        if (!role || !role.has(module, action))
            return res.status(403).send({ success: false, message: req.t('authz.forbidden') })

        req.role = role
        next()
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = permissionCheck
