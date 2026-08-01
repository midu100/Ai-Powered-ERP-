const reminderSchema = require('../models/reminderSchema')
const { scanAll } = require('../services/reminderService')
const { scanAll: scanAnomalies } = require('../services/analytics/anomalyEngine')
const { buildFilter, buildPagination, paginationMeta } = require('../services/queryBuilder')
const { addDays } = require('../services/dateUtils')

// ====== Reminder (#16) + Fraud/Expense intelligence (#18 + #9) endpoints.

const getReminders = async (req, res) => {
    try {
        const { page, limit, skip } = buildPagination(req.query, 50)

        const query = {
            tenantId: req.tenantId,
            ...buildFilter(req.query, ['type', 'severity', 'status', 'partyId']),
        }
        if (!req.query.status) query.status = 'pending'

        // ====== Snooze kora gulo somoy na hole dekhabo na
        if (query.status === 'pending') {
            query.$or = [{ snoozedUntil: null }, { snoozedUntil: { $lte: new Date() } }]
        }

        if (req.query.withinDays) {
            query.dueDate = { $lte: addDays(new Date(), Number(req.query.withinDays)) }
        }

        const total = await reminderSchema.countDocuments(query)
        const reminders = await reminderSchema
            .find(query)
            .populate('partyId', 'name nameBn phone language')
            .sort({ severityRank: -1, dueDate: 1 })
            .skip(skip)
            .limit(limit)

        const overdue = await reminderSchema.countDocuments({
            tenantId: req.tenantId,
            status: 'pending',
            dueDate: { $lt: new Date() },
        })

        return res.status(200).send({
            success: true,
            message: req.t('common.fetched'),
            data: reminders,
            summary: {
                pending: total,
                overdue,
                totalAmount: reminders.reduce((sum, row) => sum + (row.amount || 0), 0),
            },
            pagination: paginationMeta(total, page, limit),
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

const refreshReminders = async (req, res) => {
    try {
        const result = await scanAll({ tenantId: req.tenantId })

        return res.status(200).send({
            success: true,
            message: req.t('reminder.generated', { count: result.count }),
            data: { count: result.count },
        })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

const updateReminder = async (req, res) => {
    try {
        const { status, snoozeDays } = req.body

        const reminder = await reminderSchema.findOne({ _id: req.params.id, tenantId: req.tenantId })
        if (!reminder)
            return res.status(404).send({ success: false, message: req.t('reminder.notFound') })

        if (status === 'snoozed') {
            reminder.status = 'snoozed'
            reminder.snoozedUntil = addDays(new Date(), Number(snoozeDays) || 3)
        } else if (status === 'done') {
            reminder.status = 'done'
            reminder.completedAt = new Date()
            reminder.completedBy = req.user._id
        } else if (status === 'dismissed') {
            reminder.status = 'dismissed'
        } else {
            return res.status(400).send({ success: false, message: req.t('reminder.invalidStatus') })
        }

        await reminder.save()

        return res
            .status(200)
            .send({ success: true, message: req.t('reminder.updated'), data: reminder })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

// ====== Fraud + expense anomaly scan (#18 + #9)
const getAnomalies = async (req, res) => {
    try {
        const result = await scanAnomalies({ tenantId: req.tenantId })

        return res.status(200).send({ success: true, message: req.t('common.fetched'), data: result })
    } catch (error) {
        console.log(error)
        return res.status(500).send({ success: false, message: req.t('common.serverError') })
    }
}

module.exports = { getReminders, refreshReminders, updateReminder, getAnomalies }
