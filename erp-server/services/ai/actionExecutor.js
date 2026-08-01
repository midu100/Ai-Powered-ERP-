const { t } = require('../i18n')

// ====== Approve howa AI action ke ASOL document e poriNoto kore.
//
// GURUTTOPURNO design siddhanto: ekhane creation logic ABAR likhi na.
// Poriborte controller function-ta-i call kori ekta chhoto req/res shim die.
// Tate validation, transaction, ledger + journal posting, event emit, audit —
// sob hubahu ek-i vabe chole. Duita alada code path thakle ekta-r bug arek-tay
// dhora poRto na.

const buildReq = ({ source, body, params = {} }) => ({
    body,
    params,
    query: {},
    headers: {},
    user: source.user,
    tenant: source.tenant,
    tenantId: source.tenantId,
    lang: source.lang || 'bn',
    langExplicit: true,
    t: (key, vars) => t(key, source.lang || 'bn', vars),
    // ====== auditMiddleware ei ta poRe — tai AI-er kaj audit log-e 'ai' hisebe uthbe
    audit: { source: 'ai', aiActionId: source.actionId },
})

// ====== Controller res.status().send() kore — seta dhore rakhi
const buildRes = () => {
    const captured = { statusCode: 200, body: null }

    const res = {
        status(code) {
            captured.statusCode = code
            return res
        },
        send(payload) {
            captured.body = payload
            return res
        },
        json(payload) {
            captured.body = payload
            return res
        },
        cookie() {
            return res
        },
        clearCookie() {
            return res
        },
        on() {},
    }

    return { res, captured }
}

const invokeController = async (controllerFn, { source, body, params }) => {
    const req = buildReq({ source, body, params })
    const { res, captured } = buildRes()

    await controllerFn(req, res)

    return captured
}

// ====== type → kon controller, ar payload → oi controller-er body
const EXECUTORS = {
    lease: {
        docType: 'lease',
        load: () => require('../../packs/realEstate/controllers/leaseController').createLease,
        toBody: (action) => ({
            unitId: action.resolved.unitId,
            partyId: action.resolved.partyId,
            startDate: action.payload.startDate,
            endDate: action.payload.endDate,
            rent: action.payload.rent,
            serviceCharge: action.payload.serviceCharge,
            advanceMonths: action.payload.advanceMonths,
            advanceAmount: action.payload.advanceAmount,
            securityDeposit: action.payload.securityDeposit,
            collectAdvance: Boolean(action.payload.advanceAmount || action.payload.securityDeposit),
            advanceMethod: action.payload.method || 'cash',
            notes: action.payload.notes,
        }),
        pickId: (body) => body?.data?.lease?._id,
    },

    payment: {
        docType: 'payment',
        load: () => require('../../controllers/paymentController').collectPayment,
        toBody: (action) => ({
            partyId: action.resolved.partyId,
            amount: action.payload.amount,
            date: action.payload.date,
            method: action.payload.method || 'cash',
            reference: action.payload.reference,
            notes: action.payload.notes,
        }),
        pickId: (body) => body?.data?.payment?._id,
    },

    expense: {
        docType: 'expense',
        load: () => require('../../controllers/expenseController').createExpense,
        toBody: (action) => ({
            title: action.payload.title,
            titleBn: action.payload.titleBn,
            accountId: action.resolved.accountId,
            amount: action.payload.amount,
            date: action.payload.date,
            propertyId: action.resolved.propertyId,
            method: action.payload.method || 'cash',
            reference: action.payload.reference,
        }),
        pickId: (body) => body?.data?._id,
    },

    booking: {
        docType: 'booking',
        load: () => require('../../packs/realEstate/controllers/bookingController').createBooking,
        toBody: (action) => ({
            unitId: action.resolved.unitId,
            partyId: action.resolved.partyId,
            salePrice: action.payload.salePrice,
            discount: action.payload.discount,
            downPayment: action.payload.downPayment,
            installmentCount: action.payload.installmentCount,
            installmentFrequency: action.payload.installmentFrequency,
            bookingDate: action.payload.date,
        }),
        pickId: (body) => body?.data?.booking?._id,
    },

    maintenance: {
        docType: 'maintenance',
        load: () => require('../../packs/realEstate/controllers/maintenanceController').createTicket,
        toBody: (action) => ({
            propertyId: action.resolved.propertyId,
            unitId: action.resolved.unitId,
            title: action.payload.title,
            titleBn: action.payload.titleBn,
            category: action.payload.category,
            priority: action.payload.priority,
            estimatedCost: action.payload.estimatedCost,
        }),
        pickId: (body) => body?.data?._id,
    },

    party: {
        docType: 'party',
        load: () => require('../../controllers/partyController').createParty,
        toBody: (action) => ({
            name: action.payload.name,
            nameBn: action.payload.nameBn,
            phone: action.payload.phone,
            type: action.payload.type ? [action.payload.type] : ['tenant'],
        }),
        pickId: (body) => body?.data?._id,
    },
}

// ====== Ekta approved action chalao
const executeAction = async ({ action, user, tenant, tenantId, lang }) => {
    const executor = EXECUTORS[action.type]
    if (!executor) throw new Error(`No executor for action type "${action.type}"`)

    const controllerFn = executor.load()
    const body = executor.toBody(action)

    const result = await invokeController(controllerFn, {
        source: { user, tenant, tenantId, lang, actionId: action._id },
        body,
    })

    if (result.statusCode >= 400 || !result.body?.success) {
        const error = new Error(result.body?.message || `Execution failed (${result.statusCode})`)
        error.statusCode = result.statusCode
        throw error
    }

    return {
        docType: executor.docType,
        docId: executor.pickId(result.body),
        response: result.body,
    }
}

const supportedTypes = () => Object.keys(EXECUTORS)

module.exports = { executeAction, invokeController, supportedTypes }
