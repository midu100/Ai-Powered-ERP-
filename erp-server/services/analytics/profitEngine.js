const accountSchema = require('../../models/accountSchema')
const { accountTotals, signedBalance } = require('../../controllers/reportController')
const { addMonths, toMonthKey, monthRange, parseMonthKey } = require('../dateUtils')

// ====== "লাভ কম কেন?" (Feature #8) — variance decomposition.
//
// Ekta chart dekhe "lav komeche" bola sohoj. Kintu KENO komeche — seta jante hole
// duita somoy-er protita khat alada kore milate hoy, ar protita-r taka-y obodan ber
// korte hoy. Ei file-ta seta kore. LLM sudhu ei bhagta bhasha-y likhe dey.

// ⚠️ toISOString() diye korle Dhaka-y `from` ek din pichiye jay ar ager mash-er
// shesh diner lenden ei mash-e dhuke variance-ta bhul dekhay. monthRange local
// calendar date dey.
const monthBounds = (monthKey) => {
    const { year, monthIndex } = parseMonthKey(monthKey)
    return monthRange(new Date(year, monthIndex, 1))
}

// ====== Ekta somoy-er protita income/expense khat-er taka
const periodBreakdown = async ({ tenantId, from, to, propertyId }) => {
    const totals = await accountTotals({ tenantId, from, to, propertyId })

    const accounts = await accountSchema
        .find({ tenantId, isGroup: false, type: { $in: ['income', 'expense'] } })
        .lean()

    const byAccount = {}
    let totalIncome = 0
    let totalExpense = 0

    accounts.forEach((account) => {
        const total = totals[String(account._id)] || { debit: 0, credit: 0 }
        const amount = signedBalance(account.type, total.debit, total.credit)
        if (!amount) return

        byAccount[String(account._id)] = {
            accountId: String(account._id),
            code: account.code,
            name: account.name,
            nameBn: account.nameBn,
            type: account.type,
            amount,
        }

        if (account.type === 'income') totalIncome += amount
        else totalExpense += amount
    })

    return { byAccount, totalIncome, totalExpense, netProfit: totalIncome - totalExpense }
}

// ====== Duita mash milie dekhi — kon khat koto taka obodan rekheche
const compareMonths = async ({ tenantId, currentMonth, previousMonth, propertyId }) => {
    const current = monthBounds(currentMonth)
    const previous = monthBounds(previousMonth)

    const now = await periodBreakdown({ tenantId, ...current, propertyId })
    const before = await periodBreakdown({ tenantId, ...previous, propertyId })

    const accountIds = new Set([...Object.keys(now.byAccount), ...Object.keys(before.byAccount)])

    const drivers = []

    accountIds.forEach((id) => {
        const nowRow = now.byAccount[id]
        const beforeRow = before.byAccount[id]
        const meta = nowRow || beforeRow

        const nowAmount = nowRow?.amount || 0
        const beforeAmount = beforeRow?.amount || 0
        const delta = nowAmount - beforeAmount
        if (!delta) return

        // ====== Munafa-y obodan: ay barle munafa bare (+), khoroch barle munafa kome (-)
        const profitImpact = meta.type === 'income' ? delta : -delta

        drivers.push({
            accountId: id,
            code: meta.code,
            name: meta.name,
            nameBn: meta.nameBn,
            type: meta.type,
            previous: beforeAmount,
            current: nowAmount,
            change: delta,
            changePercent: beforeAmount
                ? Number(((delta / beforeAmount) * 100).toFixed(1))
                : null,
            profitImpact,
        })
    })

    // ====== Sob cheye boro khoti age
    drivers.sort((a, b) => a.profitImpact - b.profitImpact)

    const profitChange = now.netProfit - before.netProfit

    return {
        currentMonth,
        previousMonth,
        previous: {
            income: before.totalIncome,
            expense: before.totalExpense,
            netProfit: before.netProfit,
        },
        current: {
            income: now.totalIncome,
            expense: now.totalExpense,
            netProfit: now.netProfit,
        },
        profitChange,
        profitChangePercent: before.netProfit
            ? Number(((profitChange / Math.abs(before.netProfit)) * 100).toFixed(1))
            : null,
        // ====== Ei list-er profitImpact gulo jog korle thik profitChange hobe
        drivers,
        hurting: drivers.filter((row) => row.profitImpact < 0).slice(0, 5),
        helping: drivers.filter((row) => row.profitImpact > 0).slice(-5).reverse(),
    }
}

// ====== "লাভ কম কেন?" — puro uttor ek jaigha-y
const explainProfitChange = async ({ tenantId, month, propertyId }) => {
    const currentMonth = month || toMonthKey(new Date())
    const [year, monthNo] = currentMonth.split('-').map(Number)
    const previousMonth = toMonthKey(addMonths(new Date(year, monthNo - 1, 1), -1))

    const comparison = await compareMonths({ tenantId, currentMonth, previousMonth, propertyId })

    // ====== Protita driver-er obodan shotangsho — "revenue 68% dayi" er moto bola jay
    const totalNegative = comparison.hurting.reduce((sum, row) => sum + Math.abs(row.profitImpact), 0)

    const attributed = comparison.hurting.map((row) => ({
        ...row,
        shareOfDecline: totalNegative
            ? Number(((Math.abs(row.profitImpact) / totalNegative) * 100).toFixed(1))
            : 0,
    }))

    return {
        ...comparison,
        hurting: attributed,
        verdict:
            comparison.profitChange > 0
                ? 'improved'
                : comparison.profitChange < 0
                  ? 'declined'
                  : 'flat',
    }
}

// ====== Kon building theke sotti taka ashche — per-property margin
const propertyProfitability = async ({ tenantId, from, to }) => {
    const { getPackModels } = require('../../packs')
    const { propertySchema } = getPackModels()
    if (!propertySchema) return []

    const properties = await propertySchema
        .find({ tenantId, isActive: true })
        .select('name nameBn code')
        .lean()

    const rows = []
    for (const property of properties) {
        const breakdown = await periodBreakdown({ tenantId, from, to, propertyId: property._id })
        rows.push({
            propertyId: String(property._id),
            name: property.name,
            nameBn: property.nameBn,
            income: breakdown.totalIncome,
            expense: breakdown.totalExpense,
            netProfit: breakdown.netProfit,
            margin: breakdown.totalIncome
                ? Number(((breakdown.netProfit / breakdown.totalIncome) * 100).toFixed(1))
                : 0,
        })
    }

    return rows.sort((a, b) => b.netProfit - a.netProfit)
}

module.exports = { periodBreakdown, compareMonths, explainProfitChange, propertyProfitability, monthBounds }
