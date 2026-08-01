const express = require('express')
const {
    ask,
    askAgents,
    getAgents,
    getConversations,
    getConversation,
    deleteConversation,
    getAiStatus,
} = require('../controllers/aiChatController')
const { getDashboard, getNarrative } = require('../controllers/dashboardController')
const { parseText, parseImage } = require('../controllers/aiEntryController')
const {
    getActions,
    getAction,
    updateAction,
    approveAction,
    rejectAction,
    retryAction,
} = require('../controllers/aiActionController')
const {
    getInsights,
    refreshInsights,
    explainInsight,
    updateInsightStatus,
    getProfitAnalysis,
    getCashflowProjection,
    getForecast,
    getSegments,
    getOpportunities,
} = require('../controllers/aiInsightController')
const permissionCheck = require('../middleware/permissionMiddleware')
const upload = require('../middleware/upload')

const route = express.Router()

// ====== Chat (Feature #1)
route.post('/ask', permissionCheck('ai', 'create'), ask)

// ====== Multi-agent (Feature #21) — boro/broad prosno-r jonno
route.post('/ask-agents', permissionCheck('ai', 'create'), askAgents)
route.get('/agents', permissionCheck('ai', 'view'), getAgents)
route.get('/conversations', permissionCheck('ai', 'view'), getConversations)
route.get('/conversation/:id', permissionCheck('ai', 'view'), getConversation)
route.delete('/conversation/:id', permissionCheck('ai', 'view'), deleteConversation)

// ====== Provider health + token meter
route.get('/status', permissionCheck('ai', 'view'), getAiStatus)

// ====== Executive dashboard (#20) — KPI deterministic, narrative alada
route.get('/dashboard', permissionCheck('dashboard', 'view'), getDashboard)
route.get('/narrative', permissionCheck('ai', 'view'), getNarrative)

// ====== NL entry (#2) + Voice (#15) + OCR (#3) — sob draft-e jay, sorasori post hoy na
route.post('/entry/text', permissionCheck('ai', 'create'), parseText)
route.post('/entry/image', permissionCheck('ai', 'create'), upload.single('file'), parseImage)

// ====== Approval inbox (Decision 4)
route.get('/action/all', permissionCheck('ai', 'view'), getActions)
route.get('/action/:id', permissionCheck('ai', 'view'), getAction)
route.put('/action/update/:id', permissionCheck('ai', 'create'), updateAction)
route.post('/action/retry/:id', permissionCheck('ai', 'create'), retryAction)
route.post('/action/reject/:id', permissionCheck('ai', 'create'), rejectAction)
// ====== Approve = asol document toiri — tai 'approve' permission lage
route.post('/action/approve/:id', permissionCheck('ai', 'approve'), approveAction)

// ====== Advisor feed (#11 + #19) — number deterministic, byakkha LLM
route.get('/insight/all', permissionCheck('ai', 'view'), getInsights)
route.post('/insight/refresh', permissionCheck('ai', 'create'), refreshInsights)
route.get('/insight/explain/:id', permissionCheck('ai', 'view'), explainInsight)
route.put('/insight/status/:id', permissionCheck('ai', 'create'), updateInsightStatus)

// ====== Analytics — sob puro-i JS math, AI bondho thakleo chole
route.get('/analysis/profit', permissionCheck('report', 'view'), getProfitAnalysis)
route.get('/analysis/cashflow', permissionCheck('report', 'view'), getCashflowProjection)
route.get('/analysis/forecast', permissionCheck('report', 'view'), getForecast)
route.get('/analysis/segments', permissionCheck('party', 'view'), getSegments)
route.get('/analysis/opportunities', permissionCheck('pack', 'view'), getOpportunities)

module.exports = route
