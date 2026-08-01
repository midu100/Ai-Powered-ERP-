// ====== Uttor kon bhasha-y jabe — detectReplyLanguage() er check.
//
// Ei ta pure function, tai DB ba server lage na, ar sathe sathe chole.
//
// Ei jinis-ta age LLM-er upor chhora chilo ("reply in the same language the user
// wrote in"). Tate regression kokhono pass kokhono fail korto: tool result gulo
// Bangla-y bhora thake, ar sei Bangla-r moddhe boshe model English proshner
// uttor-o Bangla-y likhe felto. Ekhon JS e thik kore prompt-e hard instruction
// hisebe pathano hoy (Decision 3 — ja nishchit kore bola jay ta LLM-ke jiggesh
// kori na).
const ROOT = require('path').join(__dirname, '..')
const { detectReplyLanguage } = require(`${ROOT}\\services\\i18n`)

let pass = 0
let fail = 0
const failures = []

const check = (name, condition, detail) => {
    if (condition) {
        pass += 1
        console.log(`  PASS  ${name}`)
    } else {
        fail += 1
        failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
        console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
    }
}

const expect = (input, want, fallback = 'bn') => {
    const got = detectReplyLanguage(input, fallback)
    check(`"${input}" → ${want}`, got === want, `got ${got}`)
}

console.log('\n--- 1. Bangla horof — nishchit')
expect('এই মাসে কত ভাড়া আদায় হয়েছে?', 'bn')
expect('কোন ফ্ল্যাট খালি আছে?', 'bn')
expect('কার ভাড়া বকেয়া আছে?', 'bn')
expect('লাভ কম কেন?', 'bn')
// ====== Mishe thakle-o Bangla — user Bangla-y likhchen
expect('unit 3-A এর ভাড়া কত?', 'bn')

console.log('\n--- 2. Banglish → Bangla-y uttor')
expect('ei mase koto vara uthlo?', 'bn')
expect('kon flat khali ache?', 'bn')
expect('kar taka baki?', 'bn')
expect('amar lav koto hoyeche', 'bn')
expect('ei mash e khoroch koto holo', 'bn')

console.log('\n--- 3. Purely English → English')
expect('How much rent did we collect this month?', 'en')
expect('Which units are vacant right now?', 'en')
expect('Show me the profit and loss for July', 'en')
expect('Who owes the most money?', 'en')
expect('What is the occupancy rate?', 'en')
expect('List overdue tenants', 'en')
expect('Why is profit down compared to last month?', 'en')
// ====== 'unit' ar 'flat' marker hisebe rakha hoy nai — ei duita English
// proshne-i sob cheye beshi ashe
expect('Is unit 3-A vacant?', 'en')
expect('Give me the flat list', 'en')

console.log('\n--- 4. Kichu bojha na gele user-er nijer preference')
expect('2026', 'bn', 'bn')
expect('2026', 'en', 'en')
expect('', 'bn', 'bn')
expect('???', 'en', 'en')

console.log('\n================================')
console.log(`PASS: ${pass}   FAIL: ${fail}`)
if (failures.length) {
    console.log('\nFailures:')
    failures.forEach((f) => console.log(`  - ${f}`))
}
console.log('================================')

process.exit(fail === 0 ? 0 : 1)
