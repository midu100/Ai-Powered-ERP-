const { Server } = require('socket.io')
const jwt = require('jsonwebtoken')
const userSchema = require('../models/userSchema')

let io = null

// ====== Cookie header hate parse — socket handshake e cookie-parser chole na
const parseCookie = (cookieHeader, name) => {
    if (!cookieHeader) return null
    const value = `; ${cookieHeader}`
    const parts = value.split(`; ${name}=`)
    if (parts.length === 2) return parts.pop().split(';').shift()
    return null
}

const initSocket = (server) => {
    io = new Server(server, {
        cors: {
            origin: process.env.CLIENT_URL,
            credentials: true,
        },
    })

    // ====== Handshake e JWT verify — anonymous connection allow kori na
    io.use(async (socket, next) => {
        try {
            const token =
                socket.handshake.auth?.token ||
                parseCookie(socket.handshake.headers?.cookie, 'token')

            if (!token) return next(new Error('Unauthorized'))

            const decoded = jwt.verify(token, process.env.JWT_SECRET)
            const user = await userSchema.findById(decoded.id).select('-password')

            if (!user || !user.isActive || !user.isVerified) return next(new Error('Unauthorized'))

            socket.user = user
            next()
        } catch (error) {
            console.log(error)
            next(new Error('Unauthorized'))
        }
    })

    io.on('connection', (socket) => {
        // ====== Tenant room — protita tenant-er event alada, cross-tenant leak hobe na
        socket.join(`tenant:${socket.user.tenantId}`)
        socket.join(`user:${socket.user._id}`)

        socket.on('disconnect', () => {
            // room gulo socket.io nijei clear kore
        })
    })

    console.log('Socket.io ready')
    return io
}

// ====== Service/controller ei helper gulo die event pathabe
const emitToTenant = (tenantId, event, payload) => {
    if (!io || !tenantId) return
    io.to(`tenant:${tenantId}`).emit(event, payload)
}

const emitToUser = (userId, event, payload) => {
    if (!io || !userId) return
    io.to(`user:${userId}`).emit(event, payload)
}

const getIo = () => io

module.exports = { initSocket, emitToTenant, emitToUser, getIo }
