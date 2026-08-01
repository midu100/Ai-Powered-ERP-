// ====== Forecast engine (Feature #4) — puro-i JS math, kono LLM nai.
//
// Keno LLM na: LLM number "ondaj" kore, ar oi ondaj protibar palte jay. Ekta forecast
// jodi protibar alada ashe, tahole seta die kono siddhanto neoya jay na. Ei function
// gulo eki data-y sob somoy eki uttor dey — ar free tier e ek poisa-o kharoch nai.

// ====== Kotota data ache tar upor nirbhor kore kon poddhoti
const MIN_FOR_SEASONAL = 24 // 2 bochor mashik data
const MIN_FOR_TREND = 4

const mean = (values) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0)

const stdDev = (values) => {
    if (values.length < 2) return 0
    const avg = mean(values)
    return Math.sqrt(values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / (values.length - 1))
}

// ====== Shesh N ta mash-er gor
const movingAverage = (series, window = 3) => {
    if (!series.length) return 0
    return mean(series.slice(-Math.min(window, series.length)))
}

// ====== Least squares — y = slope*x + intercept
const linearTrend = (series) => {
    const n = series.length
    if (n < 2) return { slope: 0, intercept: series[0] || 0 }

    const sumX = (n * (n - 1)) / 2
    const sumY = series.reduce((sum, v) => sum + v, 0)
    const sumXY = series.reduce((sum, v, i) => sum + i * v, 0)
    const sumXX = series.reduce((sum, _, i) => sum + i * i, 0)

    const denominator = n * sumXX - sumX * sumX
    if (!denominator) return { slope: 0, intercept: mean(series) }

    const slope = (n * sumXY - sumX * sumY) / denominator
    return { slope, intercept: (sumY - slope * sumX) / n }
}

// ====== Simple exponential smoothing — kom data-y bhalo kaj kore
const exponentialSmoothing = (series, alpha = 0.3) => {
    if (!series.length) return 0
    let level = series[0]
    for (let i = 1; i < series.length; i += 1) {
        level = alpha * series[i] + (1 - alpha) * level
    }
    return level
}

// ====== Holt's linear trend — level + trend, seasonality chara
const holtLinear = (series, { alpha = 0.4, beta = 0.2 } = {}) => {
    if (series.length < 2) return { level: series[0] || 0, trend: 0 }

    let level = series[0]
    let trend = series[1] - series[0]

    for (let i = 1; i < series.length; i += 1) {
        const previousLevel = level
        level = alpha * series[i] + (1 - alpha) * (level + trend)
        trend = beta * (level - previousLevel) + (1 - beta) * trend
    }

    return { level, trend }
}

// ====== Holt-Winters additive — level + trend + seasonality.
// Real estate e seasonality asol: bochor-er kon somoy manush bari palte, kon mash e
// advance ashe — ei gulo repeat hoy.
const holtWinters = (series, { alpha = 0.3, beta = 0.1, gamma = 0.2, period = 12 } = {}) => {
    if (series.length < period * 2) return null

    // ====== Prothom `period` ta mash die seasonal index initialize
    const seasons = Math.floor(series.length / period)
    const seasonAverages = []
    for (let s = 0; s < seasons; s += 1) {
        seasonAverages.push(mean(series.slice(s * period, (s + 1) * period)))
    }

    const overall = mean(seasonAverages)
    if (!overall) return null

    const seasonal = []
    for (let i = 0; i < period; i += 1) {
        const points = []
        for (let s = 0; s < seasons; s += 1) {
            points.push(series[s * period + i] - seasonAverages[s])
        }
        seasonal.push(mean(points))
    }

    let level = series[0] - seasonal[0]
    let trend = (mean(series.slice(period, period * 2)) - mean(series.slice(0, period))) / period

    for (let i = 0; i < series.length; i += 1) {
        const index = i % period
        const previousLevel = level

        level = alpha * (series[i] - seasonal[index]) + (1 - alpha) * (level + trend)
        trend = beta * (level - previousLevel) + (1 - beta) * trend
        seasonal[index] = gamma * (series[i] - level) + (1 - gamma) * seasonal[index]
    }

    return { level, trend, seasonal, period }
}

// ====== Data koto ache sei onujayi sob cheye bhalo poddhoti-ta bache
const forecast = (series, periods = 3) => {
    const clean = (series || []).map((v) => Number(v) || 0)

    if (!clean.length) {
        return { method: 'none', points: [], confidence: 0, note: 'no history' }
    }

    if (clean.length < MIN_FOR_TREND) {
        // ====== Etoi kom data je trend ber kora bhul hobe — sudhu gor
        const value = Math.round(mean(clean))
        return {
            method: 'average',
            points: Array.from({ length: periods }, () => value),
            confidence: 0.3,
            note: `only ${clean.length} period(s) of history`,
        }
    }

    const seasonalModel = clean.length >= MIN_FOR_SEASONAL ? holtWinters(clean) : null

    if (seasonalModel) {
        const points = []
        for (let h = 1; h <= periods; h += 1) {
            const index = (clean.length + h - 1) % seasonalModel.period
            points.push(
                Math.max(0, Math.round(seasonalModel.level + h * seasonalModel.trend + seasonalModel.seasonal[index]))
            )
        }
        return { method: 'holtWinters', points, confidence: 0.75, note: 'trend + seasonality' }
    }

    const { level, trend } = holtLinear(clean)
    const points = []
    for (let h = 1; h <= periods; h += 1) {
        points.push(Math.max(0, Math.round(level + h * trend)))
    }

    return {
        method: 'holtLinear',
        points,
        confidence: clean.length >= 6 ? 0.6 : 0.45,
        note: clean.length < MIN_FOR_SEASONAL ? 'not enough history for seasonality' : 'trend only',
    }
}

// ====== Confidence band — residual-er standard deviation die
const forecastWithBand = (series, periods = 3, z = 1.28) => {
    const result = forecast(series, periods)
    const clean = (series || []).map((v) => Number(v) || 0)

    if (clean.length < 3) {
        return { ...result, band: result.points.map((value) => ({ low: value, high: value })) }
    }

    // ====== In-sample error dekhe kotota beshi-kom hote pare
    const fitted = []
    for (let i = 1; i < clean.length; i += 1) {
        fitted.push(exponentialSmoothing(clean.slice(0, i)))
    }
    const residuals = fitted.map((value, i) => clean[i + 1] - value)
    const sigma = stdDev(residuals)

    return {
        ...result,
        sigma: Math.round(sigma),
        band: result.points.map((value, i) => ({
            // ====== Doorer forecast e osshchoyota bare — tai √h
            low: Math.max(0, Math.round(value - z * sigma * Math.sqrt(i + 1))),
            high: Math.round(value + z * sigma * Math.sqrt(i + 1)),
        })),
    }
}

// ====== Backtest — shesh `holdout` mash lukiye rekhe forecast kore mape kori.
// Ei ta na thakle kono din jana jabe na forecast-ta asole bhalo kina.
const backtest = (series, holdout = 3) => {
    const clean = (series || []).map((v) => Number(v) || 0)
    if (clean.length < holdout + MIN_FOR_TREND) return null

    const train = clean.slice(0, -holdout)
    const actual = clean.slice(-holdout)

    const predicted = forecast(train, holdout).points
    // ====== Naive = "porer mash age-r mash-er moton" — ei tar cheye bhalo na hole forecast-er dam nai
    const naive = Array.from({ length: holdout }, () => train[train.length - 1])

    const mape = (values) => {
        const errors = actual
            .map((value, i) => (value ? Math.abs((value - values[i]) / value) : null))
            .filter((v) => v !== null)
        return errors.length ? Number(((mean(errors) * 100)).toFixed(1)) : null
    }

    const modelMape = mape(predicted)
    const naiveMape = mape(naive)

    return {
        holdout,
        actual,
        predicted,
        mape: modelMape,
        naiveMape,
        beatsNaive: modelMape !== null && naiveMape !== null ? modelMape < naiveMape : null,
    }
}

// ====== Bare na kome — shotangsho poriborton
const growthRate = (series) => {
    if (series.length < 2) return 0
    const previous = series[series.length - 2]
    const current = series[series.length - 1]
    if (!previous) return current ? 100 : 0
    return Number((((current - previous) / previous) * 100).toFixed(1))
}

module.exports = {
    mean,
    stdDev,
    movingAverage,
    linearTrend,
    exponentialSmoothing,
    holtLinear,
    holtWinters,
    forecast,
    forecastWithBand,
    backtest,
    growthRate,
}
