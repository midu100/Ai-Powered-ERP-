import { useSelector } from 'react-redux'
import { translations } from './translations'
import { selectLang } from '../store/slices/uiSlice'
import * as fmt from './format'

// ============= t() hook =========
// t('dash.title')
// t('unit.vacantFor', { days: 120 })   → placeholder replace
//
// bn te key na thakle en e fallback, en eo na thakle key ta-i ferot —
// tai UI kokhono khali string dekhabe na.
//
// Sathe format helper gulo-o dey, tai protita component e alada kore
// lang pass korte hoy na: money(5000) → ৳৫,০০০
export const useT = () => {
    const lang = useSelector(selectLang)

    const t = (key, vars) => {
        let str = translations[lang]?.[key] ?? translations.en?.[key] ?? key

        if (vars) {
            for (const [k, v] of Object.entries(vars)) {
                str = str.replaceAll(`{${k}}`, String(v))
            }
        }
        return str
    }

    return {
        t,
        lang,
        isBn: lang === 'bn',
        // ====== Format helper — lang already bandha
        money: (value, options) => fmt.currency(value, lang, options),
        num: (value, options) => fmt.number(value, lang, options),
        compact: (value) => fmt.compactNumber(value, lang),
        pct: (value, decimals) => fmt.percent(value, lang, decimals),
        date: (value, style) => fmt.date(value, lang, style),
        dateTime: (value) => fmt.dateTime(value, lang),
        relative: (value) => fmt.relativeDays(value, lang),
        month: (value) => fmt.monthLabel(value, lang),
        localName: (doc) => fmt.localName(doc, lang),
        // ====== title/titleBn, narration/narrationBn ityadi-r jonno
        localText: (doc, field) => fmt.localField(doc, field, lang),
        // ====== Server-er { titleKey, values } render korte:
        //   t(alert.titleKey, values(alert.values))
        values: (raw) => fmt.formatValues(raw, lang),
    }
}

export default useT
