// ============= Number, taka ar tarikh format =========
//
// Ei file-ta EKMATRO jaigha jekhane number/date string e badlay. Kothao
// sorasori toLocaleString() daka jabe na — na hole ek page e ৳১,২৩,৪৫৬
// ar arek page e ৳123,456 dekhabe.
//
// Bangladesh-e taka lakh-crore grouping e lekha hoy (১,২৩,৪৫৬), western
// thousand grouping e (123,456) noy — ei tuku prai sob local app bhul kore.

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']

// ====== 123456 → ১২৩৪৫৬
export const toBnDigits = (value) =>
    String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)])

// ====== '১২৩' → '123'. NL entry ar search dutoi ei ta use kore.
export const toEnDigits = (value) =>
    String(value ?? '').replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))

// ====== 123456 → '1,23,456' (bn) | '123,456' (en)
export const number = (value, lang = 'bn', options = {}) => {
    const amount = Number(value)
    if (!Number.isFinite(amount)) return '—'

    // ====== bn-IN locale lakh grouping dey; bn-BD keo keo browser e nai
    const formatted = amount.toLocaleString(lang === 'bn' ? 'en-IN' : 'en-US', {
        maximumFractionDigits: 2,
        ...options,
    })

    return lang === 'bn' ? toBnDigits(formatted) : formatted
}

// ====== ৳1,23,456
export const currency = (value, lang = 'bn', { symbol = '৳', compact = false } = {}) => {
    const amount = Number(value)
    if (!Number.isFinite(amount)) return '—'

    if (compact) return `${symbol}${compactNumber(amount, lang)}`

    const sign = amount < 0 ? '−' : ''
    return `${sign}${symbol}${number(Math.abs(amount), lang)}`
}

// ====== Boro shonkha chart axis ar stat tile e — ৳১২.৫ লাখ
export const compactNumber = (value, lang = 'bn') => {
    const amount = Math.abs(Number(value) || 0)
    const sign = Number(value) < 0 ? '−' : ''

    const units =
        lang === 'bn'
            ? [
                  { limit: 10000000, suffix: ' কোটি' },
                  { limit: 100000, suffix: ' লাখ' },
                  { limit: 1000, suffix: ' হাজার' },
              ]
            : [
                  { limit: 10000000, suffix: 'Cr' },
                  { limit: 100000, suffix: 'L' },
                  { limit: 1000, suffix: 'K' },
              ]

    for (const unit of units) {
        if (amount >= unit.limit) {
            const scaled = (amount / unit.limit).toFixed(amount / unit.limit >= 10 ? 0 : 1)
            const clean = scaled.replace(/\.0$/, '')
            return `${sign}${lang === 'bn' ? toBnDigits(clean) : clean}${unit.suffix}`
        }
    }

    return `${sign}${number(amount, lang)}`
}

export const percent = (value, lang = 'bn', decimals = 1) => {
    const amount = Number(value)
    if (!Number.isFinite(amount)) return '—'
    const fixed = amount.toFixed(decimals).replace(/\.0$/, '')
    return `${lang === 'bn' ? toBnDigits(fixed) : fixed}%`
}

// ====== ২৫ জুলাই ২০২৬ | 25 Jul 2026
export const date = (value, lang = 'bn', style = 'medium') => {
    if (!value) return '—'
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) return '—'

    const options =
        style === 'short'
            ? { day: 'numeric', month: 'short' }
            : style === 'long'
              ? { day: 'numeric', month: 'long', year: 'numeric' }
              : { day: 'numeric', month: 'short', year: 'numeric' }

    return parsed.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', options)
}

export const dateTime = (value, lang = 'bn') => {
    if (!value) return '—'
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) return '—'

    return `${date(parsed, lang, 'short')}, ${parsed.toLocaleTimeString(
        lang === 'bn' ? 'bn-BD' : 'en-GB',
        { hour: 'numeric', minute: '2-digit' }
    )}`
}

// ====== '৩ দিন আগে' / 'in 5 days' — reminder ar arrears e lage
export const relativeDays = (value, lang = 'bn') => {
    if (!value) return '—'
    const target = new Date(value)
    const today = new Date()

    const utc = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
    const days = Math.round((utc(target) - utc(today)) / 86400000)

    if (days === 0) return lang === 'bn' ? 'আজ' : 'today'
    if (days === 1) return lang === 'bn' ? 'আগামীকাল' : 'tomorrow'
    if (days === -1) return lang === 'bn' ? 'গতকাল' : 'yesterday'

    const count = lang === 'bn' ? toBnDigits(Math.abs(days)) : Math.abs(days)
    if (days > 0) return lang === 'bn' ? `${count} দিন পরে` : `in ${count} days`
    return lang === 'bn' ? `${count} দিন আগে` : `${count} days ago`
}

// ====== '2026-07' → 'জুলাই ২০২৬'
export const monthLabel = (monthKey, lang = 'bn') => {
    if (!monthKey) return '—'
    const [year, month] = String(monthKey).split('-').map(Number)
    if (!year || !month) return monthKey

    return new Date(year, month - 1, 1).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
        month: 'long',
        year: 'numeric',
    })
}

// ====== Server alert/insight/reminder e { titleKey, values } pathay.
// Number gulo lang onujayi format kore t()-e pathate hoy, na hole Bangla mode e
// "১২টি ইউনিট" er jaigha-y "12টি ইউনিট" boshe.
//
// ⚠️ `value ? number(value) : ''` likha jabe NA — 0 falsy bole udhao hoye jay.
// Ei bug-e "Only {rate}% collected" → "Only % collected" hoye dekhachhilo, ar
// rate 0 thik oi obostha jokhon alert-ta sob cheye joruri. typeof dekha lage.
export const formatValues = (values, lang = 'bn') =>
    Object.fromEntries(
        Object.entries(values || {}).map(([key, value]) => [
            key,
            typeof value === 'number' ? number(value, lang) : value,
        ])
    )

// ====== bn mode e <field>Bn thakle seta, na thakle <field>.
// Server-e ei jora ta sob jaigha-y ek rokom: name/nameBn, title/titleBn,
// narration/narrationBn. Tai ekta helper-i sob khetre kaj kore.
//
// Fallback ta ekmukhi na — bn cheye na pele en dekhai, ar en cheye na pele
// bn dekhai. Karon ekta naam thaka SOB somoy '—' er cheye bhalo.
export const localField = (doc, field = 'name', lang = 'bn') => {
    if (!doc) return '—'
    const bn = doc[`${field}Bn`]
    if (lang === 'bn' && bn) return bn
    return doc[field] || bn || '—'
}

export const localName = (doc, lang = 'bn') => localField(doc, 'name', lang)

export const initials = (name) =>
    String(name || '?')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join('')
        .toUpperCase()
