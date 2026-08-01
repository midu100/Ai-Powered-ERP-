const partySchema = require('../models/partySchema')
const paymentSchema = require('../models/paymentSchema')
const { renderPdf } = require('../services/pdf/pdfService')
const templates = require('../services/pdf/templates')
const { getStatement } = require('../services/posting/ledgerPosting')
const { getPackModels } = require('../packs')
const { daysAgo } = require('../services/dateUtils')

// ====== PDF endpoint (Feature #17).
// Party-r nijer language onujayi document toiri hoy — Decision 7.

const sendPdf = (res, buffer, filename) => {
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`)
    res.setHeader('Content-Length', buffer.length)
    return res.end(buffer)
}

// ====== Kon bhasha-y — query > party-r preference > request language
const pickLanguage = (req, party) => {
    if (['bn', 'en'].includes(req.query.lang)) return req.query.lang
    if (party?.language) return party.language
    return req.lang
}

const moneyReceipt = async (req, res) => {
    try {
        const payment = await paymentSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!payment)
            return res.status(404).send({ success: false, message: req.t('payment.notFound') })

        const party = await partySchema.findById(payment.partyId).lean()
        const language = pickLanguage(req, party)

        const html = templates.moneyReceipt({ tenant: req.tenant, payment, party, language })
        const buffer = await renderPdf({ html, footerText: `${req.tenant.name} · ${payment.code}` })

        req.audit = { module: 'document', action: 'export', documentType: 'payment', documentId: payment._id }

        return sendPdf(res, buffer, `${payment.code}.pdf`)
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('document.renderFailed') })
    }
}

const rentInvoice = async (req, res) => {
    try {
        const { rentInvoiceSchema } = getPackModels()
        if (!rentInvoiceSchema)
            return res.status(404).send({ success: false, message: req.t('document.notAvailable') })

        const invoice = await rentInvoiceSchema
            .findOne({ _id: req.params.id, tenantId: req.tenantId })
            .populate('unitId', 'unitNo floor')
            .populate('propertyId', 'name nameBn address')
            .lean()

        if (!invoice)
            return res.status(404).send({ success: false, message: req.t('rent.notFound') })

        const party = await partySchema.findById(invoice.partyId).lean()
        const language = pickLanguage(req, party)

        const html = templates.rentInvoice({
            tenant: req.tenant,
            invoice,
            party,
            unit: invoice.unitId,
            property: invoice.propertyId,
            language,
        })
        const buffer = await renderPdf({ html, footerText: `${req.tenant.name} · ${invoice.code}` })

        req.audit = { module: 'document', action: 'export', documentType: 'rentInvoice', documentId: invoice._id }

        return sendPdf(res, buffer, `${invoice.code}.pdf`)
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('document.renderFailed') })
    }
}

const demandNote = async (req, res) => {
    try {
        const { rentInvoiceSchema } = getPackModels()
        if (!rentInvoiceSchema)
            return res.status(404).send({ success: false, message: req.t('document.notAvailable') })

        const party = await partySchema.findOne({ _id: req.params.partyId, tenantId: req.tenantId }).lean()
        if (!party) return res.status(404).send({ success: false, message: req.t('party.notFound') })

        const invoices = await rentInvoiceSchema
            .find({
                tenantId: req.tenantId,
                partyId: party._id,
                status: { $in: ['unpaid', 'partial'] },
                dueDate: { $lt: new Date() },
            })
            .sort({ dueDate: 1 })
            .lean()

        if (!invoices.length)
            return res.status(400).send({ success: false, message: req.t('document.nothingOverdue') })

        const totalDue = invoices.reduce((sum, invoice) => sum + invoice.dueAmount, 0)
        const language = pickLanguage(req, party)

        const html = templates.demandNote({
            tenant: req.tenant,
            party,
            invoices,
            totalDue,
            daysOverdue: daysAgo(invoices[0].dueDate),
            language,
        })
        const buffer = await renderPdf({ html, footerText: `${req.tenant.name} · ${party.code}` })

        req.audit = { module: 'document', action: 'export', documentType: 'party', documentId: party._id }

        return sendPdf(res, buffer, `demand-${party.code}.pdf`)
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('document.renderFailed') })
    }
}

const partyStatement = async (req, res) => {
    try {
        const party = await partySchema.findOne({ _id: req.params.partyId, tenantId: req.tenantId }).lean()
        if (!party) return res.status(404).send({ success: false, message: req.t('party.notFound') })

        const data = await getStatement({
            tenantId: req.tenantId,
            partyId: party._id,
            from: req.query.from,
            to: req.query.to,
        })

        const language = pickLanguage(req, party)

        const html = templates.statement({
            tenant: req.tenant,
            party,
            statement: data,
            from: req.query.from,
            to: req.query.to,
            language,
        })
        const buffer = await renderPdf({ html, footerText: `${req.tenant.name} · ${party.code}` })

        req.audit = { module: 'document', action: 'export', documentType: 'party', documentId: party._id }

        return sendPdf(res, buffer, `statement-${party.code}.pdf`)
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('document.renderFailed') })
    }
}

module.exports = { moneyReceipt, rentInvoice, demandNote, partyStatement }
