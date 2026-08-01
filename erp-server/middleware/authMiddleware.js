const jwt = require('jsonwebtoken')
const userSchema = require('../models/userSchema')

const authMiddleware = async (req, res, next) => {
    try {
        let token = req.cookies.token
        if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
            token = req.headers.authorization.split(' ')[1]
        }
        if (!token)
            return res.status(401).send({ success: false, message: req.t('authz.unauthorized') })

        const decoded = jwt.verify(token, process.env.JWT_SECRET)
        const user = await userSchema.findById(decoded.id).select('-password')

        if (!user)
            return res.status(401).send({ success: false, message: req.t('authz.userNotFound') })
        if (!user.isVerified)
            return res.status(403).send({ success: false, message: req.t('auth.notVerified') })
        if (!user.isActive)
            return res.status(403).send({ success: false, message: req.t('auth.accountDisabled') })

        req.user = user

        // ====== Request e explicit language na dile user-er nijer preference (Decision 7)
        if (!req.langExplicit && user.language) {
            req.lang = user.language
        }

        next()
    } catch (error) {
        console.log(error)
        return res.status(401).send({ success: false, message: req.t('authz.invalidToken') })
    }
}

module.exports = { authMiddleware }
