// ====== List endpoint gulor common kaj — search, filter, sort, pagination.
// ERP e 20+ list endpoint hobe, protita-y eki 20 line kora hobe na.
// Response shape ekdom eki thakche: { success, message, data, pagination }

const { toEnglishDigits } = require('./helpers')

// ====== Bangla naam-o khuje pay — name ar nameBn dutoi te regex chole (Decision 7)
const buildSearch = (search, fields = ['name', 'nameBn', 'code']) => {
    if (!search) return null
    const value = String(search).trim()
    if (!value) return null

    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

    return {
        $or: fields.map((field) => ({ [field]: { $regex: escaped, $options: 'i' } })),
    }
}

// ====== ?status=vacant&type=flat → { status: 'vacant', type: 'flat' }
// Shudhu allowed key gulo-i pass hoy — client icche moto field filter korte parbe na
const buildFilter = (query, allowed = []) => {
    const filter = {}

    allowed.forEach((key) => {
        const value = query[key]
        if (value === undefined || value === '') return

        if (value === 'true' || value === 'false') {
            filter[key] = value === 'true'
            return
        }

        // ?type=flat,shop → { $in: ['flat', 'shop'] }
        filter[key] = String(value).includes(',') ? { $in: String(value).split(',') } : value
    })

    return filter
}

// ====== ?page=2&limit=20 (Bangla digit dile-o cholbe)
const buildPagination = (query, defaultLimit = 20, maxLimit = 100) => {
    const page = Math.max(1, Number(toEnglishDigits(query.page || 1)) || 1)
    const limit = Math.min(maxLimit, Math.max(1, Number(toEnglishDigits(query.limit || defaultLimit)) || defaultLimit))
    const skip = (page - 1) * limit

    return { page, limit, skip }
}

const paginationMeta = (total, page, limit) => ({
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 0,
})

module.exports = { buildSearch, buildFilter, buildPagination, paginationMeta }
