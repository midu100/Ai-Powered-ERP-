require('dotenv').config()
const express = require('express')
const http = require('http')
const cors = require('cors')
const cookieParser = require('cookie-parser')
const dbConfig = require('./dbConfig')
const route = require('./routes')
const languageMiddleware = require('./middleware/languageMiddleware')
const auditMiddleware = require('./middleware/auditMiddleware')
const { loadPack } = require('./packs')
const { initSocket } = require('./socket')
const { startScheduler } = require('./services/scheduler')
const { startRuleEngine } = require('./services/automation/ruleEngine')

const app = express()
const server = http.createServer(app)
const port = process.env.PORT || 8000

// ====== Middleware
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }))
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true }))
app.use(cookieParser())

// ====== Language resolve — routes er AGE, jate req.t() sob jaigha-y pawa jay (Decision 7)
app.use(languageMiddleware)

// ====== Audit trail — protita write request log kore
app.use(auditMiddleware)

// ====== Database
dbConfig()

// ====== Active vertical pack (Decision 6)
loadPack()

// ====== Routes
app.use('/api', route)
app.get('/', (req, res) =>
    res.status(200).send({ success: true, message: req.t('common.apiRunning'), data: null })
)

// ====== 404
app.use((req, res) =>
    res.status(404).send({ success: false, message: req.t('common.notFound') })
)

// ====== Error handler — kono controller e catch miss hole ekhane porbe
app.use((error, req, res, next) => {
    console.log(error)
    return res.status(500).send({
        success: false,
        message: req.t ? req.t('common.serverError') : 'Internal server error',
    })
})

// ====== Realtime
initSocket(server)

// ====== Scheduled job (pack theke ashe)
startScheduler()

// ====== User-er banano automation rule — eventBus e listen kore
startRuleEngine()

// ====== Server
server.listen(port, () => {
    console.log(`server is running on port ${port}`)
})
