// ====== Date helper.
// ERP-e tarikh-er hishab timezone-safe hote HOBE. '2026-01-15' UTC midnight hisebe parse hoy,
// kintu new Date(2026, 0, 31) LOCAL midnight — Dhaka (UTC+6) e 6 ghontar gap.
// Sei gap-e ek din kome jay ar pro-rated bhaRa bhul ashe.
// Tai din gona sob somoy calendar date-e hoy, raw millisecond-e na.

// ====== Local calendar date → UTC midnight (comparison-er jonno stable point)
const toUtcMidnight = (date) => {
    const value = new Date(date)
    return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())
}

// ====== 15 Jan theke 31 Jan = 17 din (dutoi dhore)
const inclusiveDays = (from, to) =>
    Math.round((toUtcMidnight(to) - toUtcMidnight(from)) / (24 * 60 * 60 * 1000)) + 1

const daysBetween = (from, to) =>
    Math.round((toUtcMidnight(to) - toUtcMidnight(from)) / (24 * 60 * 60 * 1000))

const daysInMonth = (year, monthIndex) => new Date(year, monthIndex + 1, 0).getDate()

const startOfMonth = (year, monthIndex) => new Date(year, monthIndex, 1)
const endOfMonth = (year, monthIndex) =>
    new Date(year, monthIndex, daysInMonth(year, monthIndex), 23, 59, 59, 999)

// ====== '2026-08-01' — LOCAL calendar date.
// ⚠️ Ekhane .toISOString() use kora jabe NA. new Date(2026, 7, 1) local midnight,
// Dhaka (UTC+6) e seta UTC-te 2026-07-31T18:00Z — tai toISOString().slice(0,10)
// ek din PICHIYE dey. Mash-er shuru ek din age hole ager mash-er shesh diner
// lenden ei mash-e dhuke jay. UTC-r poschim-e (jemon New York) ulto dike shore.
const toDateKey = (date) => {
    const value = new Date(date)
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(
        value.getDate()
    ).padStart(2, '0')}`
}

// ====== Ek mash-er from/to (dutoi inclusive), tool-er date arg hisebe pathanor jonno
const monthRange = (date = new Date()) => {
    const value = new Date(date)
    return {
        from: toDateKey(startOfMonth(value.getFullYear(), value.getMonth())),
        to: toDateKey(endOfMonth(value.getFullYear(), value.getMonth())),
    }
}

// ====== '2026-07'
const toMonthKey = (date) => {
    const value = new Date(date)
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`
}

const parseMonthKey = (month) => {
    const [year, monthNo] = String(month).split('-').map(Number)
    return { year, monthIndex: monthNo - 1 }
}

// ====== Aaj theke koto din age/pore
const daysAgo = (date, asOf = new Date()) => daysBetween(date, asOf)
const daysUntil = (date, asOf = new Date()) => daysBetween(asOf, date)

const addDays = (date, days) => {
    const value = new Date(date)
    value.setDate(value.getDate() + days)
    return value
}

const addMonths = (date, months) => {
    const value = new Date(date)
    value.setMonth(value.getMonth() + months)
    return value
}

module.exports = {
    toUtcMidnight,
    inclusiveDays,
    daysBetween,
    daysInMonth,
    startOfMonth,
    endOfMonth,
    toDateKey,
    monthRange,
    toMonthKey,
    parseMonthKey,
    daysAgo,
    daysUntil,
    addDays,
    addMonths,
}
