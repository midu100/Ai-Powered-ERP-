const auditLogSchema = require('../models/auditLogSchema')

// ====== Immutable audit trail.
// Shudhu write request (POST/PUT/PATCH/DELETE) ar successful response log hoy.
// Controller chaile `req.audit = { module, action, documentType, documentId, changes }`
// set kore aro nirdishto info dite pare — na dile ekhankar default use hoy.

const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE']

const METHOD_ACTION = {
    POST: 'create',
    PUT: 'update',
    PATCH: 'update',
    DELETE: 'delete',
}

// ====== Password/OTP/token kokhono audit log e jabe na
const SENSITIVE = ['password', 'newPassword', 'confirmPassword', 'otp', 'token', 'apiKey']

const sanitize = (body) => {
    if (!body || typeof body !== 'object') return undefined

    const clean = {}
    Object.keys(body).forEach((key) => {
        clean[key] = SENSITIVE.includes(key) ? '[redacted]' : body[key]
    })

    return clean
}

// ====== '/api/party/create' → 'party'
const moduleFromPath = (path) => {
    const parts = String(path).split('/').filter(Boolean)
    return parts[0] === 'api' ? parts[1] : parts[0]
}

const auditMiddleware = (req, res, next) => {
    if (!WRITE_METHODS.includes(req.method)) return next()

    const body = sanitize(req.body)

    // ====== Response chole jaoar por log likhi — request latency e effect porbe na
    res.on('finish', async () => {
        try {
            if (res.statusCode >= 400) return

            const enrich = req.audit || {}

            await auditLogSchema.create({
                tenantId: enrich.tenantId || req.tenantId || req.user?.tenantId,
                userId: req.user?._id,
                userName: req.user?.fullName,
                userRole: req.user?.role,
                action: enrich.action || METHOD_ACTION[req.method] || 'update',
                module: enrich.module || moduleFromPath(req.originalUrl),
                documentType: enrich.documentType,
                documentId: enrich.documentId,
                changes: enrich.changes || body,
                source: enrich.source || 'manual',
                aiActionId: enrich.aiActionId,
                method: req.method,
                path: req.originalUrl,
                statusCode: res.statusCode,
                ip: req.headers['x-forwarded-for'] || req.socket?.remoteAddress,
                userAgent: req.headers['user-agent'],
            })
        } catch (error) {
            console.log(error)
        }
    })

    next()
}

module.exports = auditMiddleware
