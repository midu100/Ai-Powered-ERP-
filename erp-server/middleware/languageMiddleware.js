const { t, isSupported, FALLBACK } = require('../services/i18n')

// ====== Language resolve (Decision 7)
// Priority: x-lang header → lang cookie → DEFAULT_LANGUAGE env → 'en'
// User-er nijer preference authMiddleware e apply hoy, kintu shudhu tokhon-i jokhon
// request e explicit ভাবে kono language chawa hoy nai (langExplicit === false).

const languageMiddleware = (req, res, next) => {
    const headerLang = req.headers['x-lang']
    const cookieLang = req.cookies?.lang

    let lang = null
    let explicit = false

    if (isSupported(headerLang)) {
        lang = headerLang
        explicit = true
    } else if (isSupported(cookieLang)) {
        lang = cookieLang
        explicit = true
    } else if (isSupported(process.env.DEFAULT_LANGUAGE)) {
        lang = process.env.DEFAULT_LANGUAGE
    } else {
        lang = FALLBACK
    }

    req.lang = lang
    req.langExplicit = explicit

    // ====== Controller ei shortcut ta use korbe — req.t('auth.emailRequired')
    req.t = (key, vars) => t(key, req.lang, vars)

    next()
}

module.exports = languageMiddleware
