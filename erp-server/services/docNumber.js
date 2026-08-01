const counterSchema = require('../models/counterSchema')

// ====== Document number generator — 'PROP-0001', 'LEASE-2026-0007'
// Protita ERP document ei service theke number nebe. Kothao Math.random ba count()+1 kora jabe na —
// duita request ek shathe ashle duplicate number hoye jabe.

const pad = (value, width) => String(value).padStart(width, '0')

// ====== nextNumber({ tenantId, prefix: 'LEASE', yearly: true })
const nextNumber = async ({ tenantId, prefix, yearly = false, width = 4, session = null }) => {
    const year = yearly ? new Date().getFullYear() : 0

    const counter = await counterSchema.findOneAndUpdate(
        { tenantId, prefix, year },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true, ...(session ? { session } : {}) }
    )

    return yearly
        ? `${prefix}-${year}-${pad(counter.seq, width)}`
        : `${prefix}-${pad(counter.seq, width)}`
}

module.exports = { nextNumber }
