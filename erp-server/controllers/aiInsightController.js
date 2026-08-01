const aiInsightSchema = require('../models/aiInsightSchema')
const aiService = require('../services/ai/aiService')
const { advisorSystemPrompt } = require('../services/ai/prompts')
const { generateInsights } = require('../services/analytics/recommendationEngine')
const { explainProfitChange } = require('../services/analytics/profitEngine')
const { project } = require('../services/analytics/cashflowEngine')
const { computeSegments } = require('../services/analytics/rfmEngine')
const { forecastWithBand, backtest } = require('../services/analytics/forecastEngine')
const { getPackEngines } = require('../packs')
const { buildFilter, buildPagination, paginationMeta } = require('../services/queryBuilder')

// ====== AI Advisor (#11) + Recommendation (#19) + Forecast (#4) + Cash flow (#10) endpoints.
// Sob number deterministic engine theke. LLM shudhu chaile byakkha likhe dey.

// ====== Insight feed — taka die sajano
const getInsights = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query)

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['type', 'severity', 'status']),
        }
        if (!req.query.status) query.status = { $in: ['open', 'acknowledged'] }

        const total = await aiInsightSchema.countDocuments(query)
        const insights = await aiInsightSchema
            .find(query)
            .sort({ impactAmount: -1, createdAt: -1 })
            .skip(skip)
            .limit(limit)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: insights,
            summary: {
                totalImpact: insights.reduce((sum, row) => sum + row.impactAmount, 0),
                high: insights.filter((row) => row.severity === 'high').length,
            },
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Notun kore sob detector chalao
const refreshInsights = async (req, res) => {
    try {
        const result = await generateInsights({ tenantId: req.tenantId })

        req.audit = { module: 'ai', action: 'create', documentType: 'aiInsight' }

        return res.status(200).send({
            success: true,
            message: req.t('insight.generated', { count: result.count }),
            data: result,
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== LLM ke die ekta insight-er byakkha + koroniyo likhano.
// Number gulo agei hishab kora — LLM shudhu bhasha dey (Decision 3).
const explainInsight = async (req, res) => {
    try {
        const insight = await aiInsightSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!insight)
            return res.status(404).send({ success: false, message: req.t('insight.notFound') })

        // ====== Ekbar likha hole cache — protibar token khoroch korbo na
        if (insight.explanation && req.query.refresh !== 'true') {
            return res.status(200).send({
                success: true,
                message: req.t('common.fetched'),
                data: { insight, cached: true },
            })
        }

        const result = await aiService.chat({
            tenantId: req.tenantId,
            feature: 'advisor',
            temperature: 0.4,
            maxTokens: 2000,
            system: advisorSystemPrompt({ tenant: req.tenant, language: req.lang }),
            messages: [
                {
                    role: 'user',
                    content: `Explain this finding and say what to do about it.\n\n${JSON.stringify(
                        {
                            type: insight.type,
                            severity: insight.severity,
                            impactTaka: insight.impactAmount,
                            figures: insight.values,
                            evidence: insight.evidence,
                        },
                        null,
                        1
                    )}`,
                },
            ],
        })

        if (req.lang === 'bn') insight.explanationBn = result.text
        else insight.explanation = result.text
        // ====== `explanation` field-ta-i cache check kore, tai dutoi ekhane rakhi
        if (!insight.explanation) insight.explanation = result.text
        await insight.save()

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: { insight, cached: false, provider: result.provider },
        })
    } catch (error) {
        console.log(error)
        if (error.code === 'budgetExceeded')
            return res.status(429).send({ success: false, message: req.t('ai.budgetExceeded') })
        return res.status(503).send({ success: false, message: req.t('ai.unavailable') })
    }
}

const updateInsightStatus = async (req, res) => {
    try {
        const { status, reason } = req.body

        if (!['acknowledged', 'resolved', 'dismissed'].includes(status))
            return res.status(400).send({ success: false, message: req.t('insight.invalidStatus') })

        const insight = await aiInsightSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!insight)
            return res.status(404).send({ success: false, message: req.t('insight.notFound') })

        insight.status = status
        if (status === 'acknowledged') insight.acknowledgedBy = req.user._id
        if (status === 'resolved') insight.resolvedAt = new Date()
        if (status === 'dismissed') insight.dismissedReason = reason
        await insight.save()

        return res
            .status(200)
            .send({ success: true, message: req.t('insight.updated'), data: insight })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== "লাভ কম কেন?" — Feature #8
const getProfitAnalysis = async (req, res) => {
    try {
        const analysis = await explainProfitChange({
            tenantId: req.tenantId,
            month: req.query.month,
            propertyId: req.query.propertyId,
        })

        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: analysis })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Cash flow projection — Feature #10
const getCashflowProjection = async (req, res) => {
    try {
        const result = await project({ tenantId: req.tenantId })
        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: result })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Collection / occupancy forecast — Feature #4 + #5
const getForecast = async (req, res) => {
    try {
        const engines = getPackEngines()
        const periods = Math.min(12, Number(req.query.periods) || 3)

        const collection = engines.collectionHistory
            ? await engines.collectionHistory({ tenantId: req.tenantId, months: 24 })
            : []
        const occupancy = engines.occupancyHistory
            ? await engines.occupancyHistory({ tenantId: req.tenantId, months: 12 })
            : []

        const collectedSeries = collection.map((row) => row.collected)
        const occupancySeries = occupancy.map((row) => row.occupancyRate)

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                collection: {
                    history: collection,
                    forecast: forecastWithBand(collectedSeries, periods),
                    // ====== Ei forecast-ta naive-er cheye bhalo kina — nijer upor nojor
                    backtest: backtest(collectedSeries, 3),
                },
                occupancy: {
                    history: occupancy,
                    forecast: forecastWithBand(occupancySeries, periods),
                },
                vacancy: engines.vacancyForecast
                    ? await engines.vacancyForecast({ tenantId: req.tenantId, withinDays: 90 })
                    : null,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Tenant/customer segmentation — Feature #12
const getSegments = async (req, res) => {
    try {
        const result = await computeSegments({ tenantId: req.tenantId, persist: true })
        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: result })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Idle unit + renewal suggestion — Feature #6 + #7
const getOpportunities = async (req, res) => {
    try {
        const engines = getPackEngines()

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: {
                idleUnits: engines.idleUnits
                    ? await engines.idleUnits({ tenantId: req.tenantId, minDays: Number(req.query.minDays) || 60 })
                    : null,
                renewals: engines.renewalSuggestions
                    ? await engines.renewalSuggestions({ tenantId: req.tenantId, withinDays: 90 })
                    : null,
                maintenanceBurden: engines.maintenanceBurden
                    ? await engines.maintenanceBurden({ tenantId: req.tenantId })
                    : null,
            },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = {
    getInsights,
    refreshInsights,
    explainInsight,
    updateInsightStatus,
    getProfitAnalysis,
    getCashflowProjection,
    getForecast,
    getSegments,
    getOpportunities,
}
