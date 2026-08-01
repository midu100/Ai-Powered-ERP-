// ====== Protita t('...') key bn ar en dutoi te ache kina.
//
// Ei check-ta lage karon key missing hole kichu-i bhange na — t() key-ta-i
// ferot dey, tai screen e 'booking.salePrice' lekha uthe boshe thake ar
// build/console dutoi chup thake. Chokhe na porle dhora pore na.
//
//   node tests/checkTranslations.cjs
const fs = require('fs')
const path = require('path')

const SRC = path.join(__dirname, '..', 'src')

const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) return walk(full)
        return /\.jsx?$/.test(entry.name) ? [full] : []
    })

// ====== translations.js theke key gulo ber kori. import kora jay na —
// eta ES module ar ei file CommonJS. Regex-i jothesto, karon file-ta
// puro-i flat string literal.
const source = fs.readFileSync(path.join(SRC, 'lib', 'translations.js'), 'utf8')
const bnStart = source.indexOf('bn: {')
const enStart = source.indexOf('en: {')

const keysIn = (text) => new Set([...text.matchAll(/'([a-zA-Z0-9_.]+)':/g)].map((m) => m[1]))
const bnKeys = keysIn(source.slice(bnStart, enStart))
const enKeys = keysIn(source.slice(enStart))

// ====== t('literal') — template literal ba variable hole ekhane dhora jabe na,
// tai oi gulo icche kore likha hoy nai
const used = new Map()
for (const file of walk(SRC)) {
    if (file.endsWith(path.join('lib', 'translations.js'))) continue
    const text = fs.readFileSync(file, 'utf8')
    for (const match of text.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
        if (!used.has(match[1])) used.set(match[1], path.relative(SRC, file))
    }
}

const missingBn = []
const missingEn = []
for (const [key, file] of used) {
    if (!bnKeys.has(key)) missingBn.push(`${key}  (${file})`)
    if (!enKeys.has(key)) missingEn.push(`${key}  (${file})`)
}

// ====== bn ar en er moddhe je gulo ek dike ache onno dike nai
const onlyBn = [...bnKeys].filter((key) => !enKeys.has(key))
const onlyEn = [...enKeys].filter((key) => !bnKeys.has(key))

const report = (label, list) => {
    if (!list.length) return 0
    console.log(`\n${label} (${list.length})`)
    list.forEach((item) => console.log(`  - ${item}`))
    return list.length
}

console.log(`checked ${used.size} keys used across the app`)
console.log(`  bn: ${bnKeys.size}   en: ${enKeys.size}`)

let problems = 0
problems += report('MISSING in bn', missingBn)
problems += report('MISSING in en', missingEn)
problems += report('in bn but not en', onlyBn)
problems += report('in en but not bn', onlyEn)

// ====== Je key gulo kothao byabohar hoy na — bhul noy, kintu jommate thake.
// Server-er pathano key (alert.* insight.* reminder.* action.* agent.* status.*
// ityadi) dynamic bhabe daka hoy, tai ogulo ekhane baad.
const DYNAMIC = /^(alert|insight|reminder|action|agent|status|priority)\.|\.(cat|type|purpose|tone|action|cap)\./
const unused = [...bnKeys].filter((key) => !used.has(key) && !DYNAMIC.test(key))
if (unused.length) console.log(`\nnot referenced (${unused.length}) — harmless, just noise`)

console.log(problems === 0 ? '\nAll good.' : `\n${problems} problem(s).`)
process.exit(problems === 0 ? 0 : 1)
