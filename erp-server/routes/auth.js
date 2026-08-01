const express = require('express')
const {
    signUp,
    verifyOtp,
    resendOtp,
    signIn,
    profile,
    logout,
    updateLanguage,
} = require('../controllers/authController')
const { authMiddleware } = require('../middleware/authMiddleware')
const tenantMiddleware = require('../middleware/tenantMiddleware')

const route = express.Router()

// ====== Public Routes
route.post('/signup', signUp)
route.post('/verify-otp', verifyOtp)
route.post('/resend-otp', resendOtp)
route.post('/signin', signIn)

// ====== Protected Routes
route.get('/profile', authMiddleware, tenantMiddleware, profile)
route.post('/logout', authMiddleware, logout)
route.patch('/language', authMiddleware, updateLanguage)

module.exports = route
