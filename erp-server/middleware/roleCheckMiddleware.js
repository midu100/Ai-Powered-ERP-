// ====== roleCheck('admin') / roleCheck('admin', 'manager')
const roleCheck =
    (...roles) =>
    (req, res, next) => {
        if (!req.user)
            return res.status(401).send({ success: false, message: req.t('authz.unauthorized') })
        if (!roles.includes(req.user.role))
            return res.status(403).send({ success: false, message: req.t('authz.forbidden') })
        next()
    }

module.exports = roleCheck
