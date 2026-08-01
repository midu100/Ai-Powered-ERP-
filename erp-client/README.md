# erp-client

AI-Powered ERP — frontend. React 19 + Vite + Tailwind v4 + RTK Query. JavaScript only, no TS.

## Setup

```bash
npm install
cp .env.example .env      # VITE_API_BASE_URL
npm run dev               # http://localhost:3000
```

`erp-server` age chalate hobe (`cd ../erp-server && npm start`), tarpor demo data:

```bash
cd ../erp-server && npm run seed        # abar banate: node services/seed.js --reset
```

**Login:** `admin@erp.com` / `admin1234`

⚠️ **Client ar server EK-I host e chalate hobe** — dutoi `localhost`, ba dutoi `127.0.0.1`.
Mishale cookie kaj korbe na: `localhost` ar `127.0.0.1` cookie-r kachhe **alada site**, tai
`SameSite=Lax` token cookie pathabe na ar sob request 401 hobe. Port alada thakle somossa nai.

---

## Design system

Token gulo `src/index.css` er `@theme` block e. Ei ta Panel ("Ventorie") project-er design
language — token-er NAM hubohu ek rakha hoyeche, tai duita product ek poribar-er mone hoy.

Mul niyom: **chrome ta nirob, data-i ekmatro rongin jinis.**

- Canvas neutral grey, card shada. Furniture chup thake, shonkha chokhe pore.
- Primary action + active nav = prai kalo. Lime = brand accent, SHUDHU data highlight e.
- Green ↑ / Red ↓ = delta, sathe sob somoy tir-chinho (colour-blind safe).

Component class: `.card` `.btn-primary` `.btn-lime` `.input` `.badge-*` `.pill-*` `.th/.td`
`.segment` `.meter` `.card-ai` `.skeleton`. Notun page e ei gulo-i use koro — nijer style likho na.

### Login page — icche kore alada
`.auth-*` class gulo (cream background, golakar input, golakar button) **SHUDHU login page e**.
App-er bhitorta chowkosh ar nirab; login-ta dorja, sekhane norom ar gorom hoya-i thik. Ei class
gulo onno kono page e use korle duita bhasha mishe jabe.

Dan pasher chhobi-ta stock photo noy — `components/common/SkylinePanel.jsx`, ekta SVG. Raat-er
bhoban, **jala janala = bhaRa deoa unit, ondhokar janala = khali**. Dokhol-har ei product-er sob
cheye boro shonkha, tai login-eii seta dekha jay. SVG bacha-r karon: kono network request nai,
kono licence-er jhamela nai, ~2kb, ar rong gulo token theke ashe bole app-er sathe hubohu mele.
Janala-r pattern seeded PRNG die — `Math.random()` dile protita re-render e janala jwolto-nibhto.

---

## Structure

```
src/
├── lib/         format.js (৳/lakh/Bangla onko/date) · useT.js · translations.js · apiBase.js
├── store/       apiSlice.js + api/*.js (injectEndpoints) + slices/{auth,ui}.js
├── layout/      Sidebar (server-driven nav) · Topbar · ErpLayout
├── components/
│   ├── common/  Ui (Modal/EmptyState/Pagination…) · StatCard · Guards · SkylinePanel
│   ├── form/    Fields.jsx (Field/TextField/NumField/SelectField/ChoiceRow/FormModal) · useForm.js
│   ├── forms/   ekta kore create-form: Property · Lease · Booking · Ticket · Party · Expense
│   │            · Payment · Campaign · Rule
│   └── ai/      AiPanel
└── pages/       shudhu talika + filter. Create/edit-er kaj forms/ e.
```

### Form
Page gulo **talika dekhay**, form gulo `components/forms/` e — protita nijer state, nijer
mutation ar nijer validation niye purno. Page sudhu `open` / `onClose` dey.

Ei bhag korar karon `PaymentForm`-e sob cheye sposhto: eki "taka neoa" modal Rent, Installments
ar Payments tinta page e alada kore lekha chilo, ar tinta-i alada bhabe behave korto — ekta
`allocations` pathato, arekta pathato na. Ekhon ek jaigha-y.

Input/label/error-box gulo `components/form/Fields.jsx` e. Notun form e `<input className="input">`
hate likho na — `TextField` / `NumField` / `SelectField` use koro, na hole label-er font ba
`input-num` er tabular onko ek jaigha-y bhul hoye jabe.

⚠️ **Ei bhag rendering FAST kore na.** React-er kaj prai eki thake. Ja pay ta holo ek rokom
chehara ar ek jaigha-y bodlanor sujog. Asol gati ashe **route-level code splitting** theke —
`App.jsx` e protita page `lazy()`, tai main bundle 560kb → 467kb ar protita page nijer chunk e.

### Data
Protita page-er data RTK Query hook die ashe — kothao `fetch()`/`axios` nai, kono mock nai.
Notun endpoint `store/api/*.js` e `injectEndpoints` die, domain onujayi file-e.

⚠️ **Duita file e EK-I endpoint naam deoa jabe na.** RTK Query duitir moddhe pore-ta chup kore
skip kore dey (`overrideExisting` chara) — tokhon je file theke import korcho tar definition
cholche mone hobe, kintu asole cholche onno ta. Ekbar `dashboardApi` ar `reportApi` dutoi
`getTrialBalance` diyechilo; duita ek rokom chilo bole dhora poReni.

⚠️ **Protita `builder.query`-te `providesTags` dite hobe.** Na dile oi cache kono mutation-eii
baticl hoy na ar chirokal purono data dekhabe. Ei bhabe AI briefing, ledger integrity ar token
usage tinta baShi hoye boshechilo. Audit korte: `grep -c providesTags store/api/*.js`.

### Number & date — `lib/format.js`
Ei file-ta EKMATRO jaigha jekhane number string e badlay. Kothao sorasori `toLocaleString()`
dako na — na hole ek page e `৳১,২৩,৪৫৬` ar arek page e `৳123,456` dekhabe.

`useT()` hook lang-bandha helper dey: `money()` `num()` `pct()` `date()` `relative()` `localName()`.

⚠️ `<CountUp>` er nijer `separator` use korle English onko + western grouping ashe. Tai
`formattingFn` diye amader `num()` e pathate hobe (StatCard e ei bhabe kora ache).

### i18n
- **UI string** → `lib/translations.js`, bn + en dutoi te add korte hobe.
  `node tests/checkTranslations.cjs` protita `t('...')` key dutoi bhasha-y ache kina dekhe.
  Ei check-ta lage karon key missing hole kichu-i bhange na — screen e `booking.salePrice`
  lekha uthe boshe thake ar build/console dutoi chup thake.
- **Bhasha bodlate** sob somoy `useLanguage().changeLanguage()` — sorasori `setLang()`
  dispatch korle server-er lekha uttor (AI narrative, insight byakkha) purono bhasha-teii
  RTK Query cache e boshe thake, karon cache-er chabi te lang nai.
- **Server message** → API-r `message` field e already thik bhasha-y ashe (`x-lang` header
  protita request e jay). Client e abar anubad koro na.
- **Server-er i18n key** (alert / insight / reminder titleKey) → server key + values pathay,
  client `t(key, values)` kore. Tai ei key gulo **dutoi jaigha-y** thakte hobe.

### Nav
Sidebar-er item server theke ashe (`/auth/profile` → `navigation`), permission die chaka ar
active pack onujayi. Client sudhu icon-name → component map kore (`Sidebar.jsx` er `ICONS`)
ar group kore. Server e notun nav item add korle ekhane ekta line.

---

## Tests

```bash
node tests/checkTranslations.cjs   # protita t() key bn + en dutoi te ache?
node tests/verifyClient.cjs        # 33-ta screenshot → tests/shots/
```

Server + client dutoi chalu kore, in-memory MongoDB replica set e asol data seed kore,
Puppeteer die login kore, protita page ar protita create-form-er screenshot ney, ar console
error gone. Build pass korle UI thik ache seta bojha jay na — chokhe dekhte hoy.

Modal gulo-r khetre screenshot-er sathe field-o gona hoy. Karon bondho `<select>` shudhu
selected option dekhay — dropdown khali kina chhobi theke bojha jay NA, ar khali dropdown mane
oi form die kichu-i toiri kora jabe na.

`.cjs` extension-ta icche kore — `package.json` e `"type": "module"`, tai `.js` hole
ei file ta ES module hisebe cholto ar `require()` kaj korto na. Test-ta
`mongodb-memory-server` / `puppeteer` erp-server-er `node_modules` theke ney,
client e egulo alada kore install kora nai.

⚠️ Age-r run-er Vite dev server beche thakle notun ta `--strictPort` e fail kore, kintu test
purono server-tai peye jay (purono env baked in). Tai run-er age port ta khali ache kina dekho.

---

## Ja ekhono baki

Sob nav destination-er page toiri. Ja baki:

- **Insight-er `evidence[].detail`** server e English string hisebe toiri hoy, tai Bangla
  mode-eo "130 days vacant" dekhay. Thik korte hole server e oi detail-ta-o i18n key + values
  kore pathate hobe.
- **Monthly trend chart** ek-i scale-e ay ar byay dekhay. Ekta ৳৪৫ lakh-er flat bikri hole
  baki 12 mash-er bar prai adrisho hoye jay. Onek-din-er hishab hisebe eta SOTTI, kintu
  "trend" hisebe kaje lage na — ek-baar-er bikri ar niyomito bhaRa alada kore dekhale bhalo hoto.
  Seta server-er `monthly-trend` er songa bodlanor bepar.
- **Main bundle ekhono 467kb** (gzip 145kb) — page gulo split kora hoye gache, ja bakhi ta
  React + Redux + react-icons + framer-motion. Aro komate hole vendor chunk bhag korte hobe.
