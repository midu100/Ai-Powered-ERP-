# erp-server

AI-Powered ERP — backend. Express 5 + Mongoose 9, CommonJS, flat root (no `src/`).

**Status: complete and green — 803 verification checks, 0 failures.**

## Setup

```bash
npm install
cp .env.example .env      # DB_STRING, JWT_SECRET, GEMINI_API_KEY set koro
npm start                 # node --watch index.js
npm run verify            # sob verification suite (~13 min)
```

### Demo data

Server chalu rekhe **onno terminal e**:

```bash
npm run seed                      # prothom bar
node services/seed.js --reset     # abar banate (purono demo tenant muche)
```

**Login:** `admin@erp.com` / `admin1234`

Seed 12 mash-er purono data banay — na hole forecast, RFM ar anomaly engine gulor
dhorar moto kono pattern-i thake na. Sathe icche kore kichu somossa boshano ache:
2-ta unit 140 din khali, 1 jon 6 mash bhaRa dey nai, ekta ৳95,000 outlier khoroch, ar
eki din eki taka-r duplicate bill — jate insight ar fraud feed khali na thake.

⚠️ Seed ta **API die** kaj kore, model e sorasori lekhe na. Rent generation, payment
allocation ar double-entry posting sob controller-e — hate likhle logic duplicate hoto
ar dhire dhire asol code theke shore jeto.

### MongoDB
Accounting posting-e multi-document transaction lage — tai **replica set** ba **Atlas** dorkar.
Standalone `mongod` e server cholbe, kintu `withTransaction` fallback mode e jabe ar warning dibe.

### Email
`SMTP_USER` / `SMTP_PASS` khali rakhle email skip hobe ar dev e **OTP console e print hobe** —
email setup chara-o puro signup flow test kora jay.

### AI
`AI_PROVIDER=gemini` default (free tier). Quota shesh hole `AI_FALLBACK_CHAIN` onujayi
groq → openrouter → ollama e jabe. Paid e jete `AI_PROVIDER=claude` + `ANTHROPIC_API_KEY` —
kono code change lagbe na.

---

## Architecture — 7-ta decision

| # | Decision | Kothay |
|---|---|---|
| 1 | **AI provider adapter** — free → paid `.env` e ek line | `services/ai/index.js`, `providers/` |
| 2 | **Tool registry** — LLM raw query pay na, deterministic function call kore | `services/ai/tools/registry.js` |
| 3 | **Deterministic-first** — taka-r protita number JS math e, LLM shudhu bhasha dey | `services/analytics/` |
| 4 | **AI kokhono silently lekhe na** — sob draft approval queue e | `models/aiActionSchema.js` |
| 5 | **Immutable ledger + double-entry** | `services/posting/` |
| 6 | **Vertical pack contract** — `ACTIVE_PACK` die domain palte jay | `packs/index.js` |
| 7 | **Bilingual (bn/en)** protita layer e | `services/i18n.js` |

### Vertical pack
Core code kono pack ke naam dhore chene na — shudhu ei contract:

```js
{ key, models, routes, billing, tools, engines, documents, events, jobs, navigation }
```

Notun pack banale `packs/index.js` er `registry` te ek line add korlei hoy.

### Bilingual
Controller e hardcoded message likha jabe na — sob somoy `req.t('auth.emailRequired')`.
Notun message `services/i18n.js` er **dutoi** dictionary te add korte hobe.

```
x-lang header  →  lang cookie  →  user.language  →  DEFAULT_LANGUAGE  →  'en'
```

### ⚠️ Transaction niyom
`withTransaction` er callback **abar chalte pare** (WriteConflict hole). Tai callback-er
bhitore je document bodlabe, seta callback-er **bhitorei** session soho load korte hobe.
Baire load kore bhitore save korle retry-te save() chupchap no-op hoye jay — kono error chara
data purono theke jay. Bistarito `services/transaction.js` er uporer comment e.

---

## API

### Core
| Method | Route | Ki kore |
|---|---|---|
| POST | `/api/auth/signup` | tenant + 5 role + 42 account + admin user, ek transaction e |
| POST | `/api/auth/verify-otp` · `/signin` · `/logout` | |
| GET | `/api/auth/profile` | user + tenant + permissions + permission-filtered navigation |
| PATCH | `/api/auth/language` | bn / en |
| — | `/api/party/*` | tenant/buyer/owner/vendor/agent |
| — | `/api/payment/*` | collect (multi-invoice allocation), cancel |
| — | `/api/ledger/*` | statement, opening balance, adjustment, **integrity check** |
| — | `/api/accounting/*` | chart of accounts, journal, expense |
| — | `/api/report/*` | trial balance, P&L, balance sheet, cash book, per-property NOI, monthly trend |
| — | `/api/document/*` | Bangla PDF — receipt, rent invoice, demand note, statement |
| — | `/api/reminder/*` | reminders + **fraud/anomaly scan** |
| — | `/api/automation/*` | NL → workflow rule |
| — | `/api/marketing/*` | AI campaign copy |

### AI
| Method | Route | Feature |
|---|---|---|
| POST | `/api/ai/ask` | #1 Business chat (tool-calling) |
| POST | `/api/ai/ask-agents` | #21 Multi-agent + executive summary |
| GET | `/api/ai/dashboard` · `/narrative` | #20 Executive dashboard, #14 summary |
| POST | `/api/ai/entry/text` · `/entry/image` | #2 NL entry, #15 voice, #3 OCR |
| — | `/api/ai/action/*` | Approval queue (Decision 4) |
| — | `/api/ai/insight/*` | #11 Advisor, #19 recommendations |
| GET | `/api/ai/analysis/profit` | #8 "লাভ কম কেন?" variance breakdown |
| GET | `/api/ai/analysis/cashflow` | #10 15/30/90-day projection |
| GET | `/api/ai/analysis/forecast` | #4 Holt-Winters + #5 vacancy |
| GET | `/api/ai/analysis/segments` | #12 RFM |
| GET | `/api/ai/analysis/opportunities` | #6 renewal, #7 idle unit |

### Pack (realEstate)
`/api/pack/property/*` · `/unit/*` (bulk-create) · `/lease/*` · `/rent/*` · `/booking/*` ·
`/installment/*` · `/maintenance/*`

---

## Roles
`admin` · `manager` · `accountant` · `collector` · `viewer` — `services/permissions.js` e
define kora, signup-e auto toiri hoy.

Duita gate:
- `roleCheck('admin', 'manager')` — mota-dagher role gate
- `permissionCheck('accounting', 'post')` — module/action level

AI tool gulo-o eki permission mene chole — je module e `view` nai, sei tool AI-ke deoya-i hoy na.

---

## Scheduled jobs
`services/scheduler.js` pack-er `jobs[]` chalay. `DISABLE_CRON=true` die bondho kora jay.
Protita job idempotent — ek din miss holeo porer din nije-i dhore fele.

## Realtime
`socket/index.js` — handshake e JWT verify, tarpor `tenant:<id>` / `user:<id>` room.
Domain event `services/automation/eventBus.js` die jay: socket + automation rule engine dutoi shone.

---

## Tests

`tests/` — 12-ta suite. Protita nijei `mongodb-memory-server` replica set tole, asol server
spawn kore, ar HTTP die chalay. External DB lage na.

```bash
npm run verify              # sob
npm run verify Phase3       # ekta
```

`verifyPhase4/5/89` **asol Gemini API call kore** — quota shesh hole ei tinta fail korte pare,
baki gula tokhon-o cholbe.

⚠️ Ei tinta pashapashi chalale free tier-er **per-minute** limit-e thoke: Gemini 429 dey →
cooldown, tarpor Groq-o 429 → cooldown, chain khali, ar `503 AI unavailable` ashe. Fail gulo
tokhon code bug-er moto dekhay, kintu oi suite-ta **alada kore chalale 100% pass kore**.
Tai `run-all.js` AI suite-er age 75s opekkha kore. Taratari chaile:

```bash
AI_COOLDOWN_MS=0 npm run verify
```

Tinta invariant protita suite-e abar check hoy:
```
Trial balance:  debit === credit
Balance sheet:  assets === liabilities + equity
Party ledger:   cached balance === ledger sum
```
