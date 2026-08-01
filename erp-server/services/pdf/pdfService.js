const puppeteer = require('puppeteer')

// ====== PDF generator (Feature #17).
//
// Keno Puppeteer, pdfkit/pdfmake na: Bangla juktakkhor (ক্ষ, ঞ্চ, র্স) thik vabe
// render korte hole complex text shaping lage. pdfkit ei shaping kore na — okkhor
// gulo bhengge alada hoye jay. Browser engine seta kore, tai HTML → PDF-i ekmatro
// bhorosajogyo poth.

let browserPromise = null

// ====== Browser chalu korte 1-2 second lage. Protita PDF-e notun browser kholle
// server bose thakbe — tai ekta-i browser share kori.
const getBrowser = async () => {
    if (!browserPromise) {
        browserPromise = puppeteer.launch({
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
        })
    }

    const browser = await browserPromise
    // ====== Crash korle abar chalu
    if (!browser.connected) {
        browserPromise = null
        return getBrowser()
    }

    return browser
}

const closeBrowser = async () => {
    if (!browserPromise) return
    const browser = await browserPromise
    await browser.close()
    browserPromise = null
}

// ====== Bangla font. Google Fonts theke ashe, tai internet lagbe.
// Offline chalate hole font-ta local kore data URI te dite hobe.
const FONT_LINK = `
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
`

const BASE_CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: 'Noto Sans Bengali', 'Inter', sans-serif;
  font-size: 12px;
  line-height: 1.6;
  color: #1a1a1a;
  padding: 32px 36px;
}

/* ====== Bangla juktakkhor er jonno — browser ke shaping korte dei */
.bn { font-family: 'Noto Sans Bengali', sans-serif; font-feature-settings: 'liga' 1, 'calt' 1; }

.head { display: flex; justify-content: space-between; align-items: flex-start;
        border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 22px; }
.org { font-size: 17px; font-weight: 700; color: #0f172a; }
.org-meta { font-size: 10px; color: #64748b; margin-top: 3px; }
.doc-title { font-size: 15px; font-weight: 700; text-align: right; color: #0f172a; }
.doc-meta { font-size: 10px; color: #64748b; text-align: right; margin-top: 3px; }

.cols { display: flex; gap: 28px; margin-bottom: 20px; }
.col { flex: 1; }
.label { font-size: 9px; text-transform: uppercase; letter-spacing: .5px;
         color: #94a3b8; margin-bottom: 3px; }
.value { font-size: 12px; font-weight: 500; }

table { width: 100%; border-collapse: collapse; margin: 16px 0; }
th { background: #f1f5f9; text-align: left; padding: 8px 10px;
     font-size: 10px; text-transform: uppercase; letter-spacing: .4px; color: #475569;
     border-bottom: 1px solid #e2e8f0; }
td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; }
.num { text-align: right; font-variant-numeric: tabular-nums; }

.totals { margin-left: auto; width: 260px; margin-top: 12px; }
.totals .row { display: flex; justify-content: space-between; padding: 5px 0; }
.totals .grand { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 8px;
                 font-size: 14px; font-weight: 700; }

.note { margin-top: 22px; padding: 10px 12px; background: #f8fafc;
        border-left: 3px solid #cbd5e1; font-size: 10px; color: #475569; }

.signs { display: flex; justify-content: space-between; margin-top: 52px; }
.sign { width: 190px; border-top: 1px solid #94a3b8; padding-top: 6px;
        font-size: 10px; color: #64748b; text-align: center; }

.foot { position: fixed; bottom: 18px; left: 36px; right: 36px;
        font-size: 9px; color: #94a3b8; display: flex; justify-content: space-between;
        border-top: 1px solid #e2e8f0; padding-top: 6px; }
`

// ====== HTML e boshanor age escape — naam-e < > thakle layout vangbe na
const esc = (value) =>
    String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')

// ====== ৳১,২৩,৪৫৬ (lakh grouping) — BD-te ei bhabe-i lekha hoy
const money = (amount, { locale = 'en-IN', symbol = '৳' } = {}) =>
    `${symbol}${Number(amount || 0).toLocaleString(locale, { maximumFractionDigits: 2 })}`

const formatDate = (date, language = 'bn') => {
    if (!date) return ''
    return new Date(date).toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    })
}

const wrapDocument = ({ title, body, language = 'bn' }) => `
<!doctype html>
<html lang="${language}">
<head>
  <meta charset="utf-8">
  <title>${esc(title)}</title>
  ${FONT_LINK}
  <style>${BASE_CSS}</style>
</head>
<body class="${language === 'bn' ? 'bn' : ''}">
  ${body}
</body>
</html>
`

// ====== HTML → PDF buffer
const renderPdf = async ({ html, landscape = false, footerText = '' }) => {
    const browser = await getBrowser()
    const page = await browser.newPage()

    try {
        await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30000 })
        // ====== Font na ashle Bangla vangbe, tai font load-er jonno opekkha kori
        await page.evaluateHandle('document.fonts.ready')

        return await page.pdf({
            format: 'A4',
            landscape,
            printBackground: true,
            margin: { top: '0', right: '0', bottom: '48px', left: '0' },
            displayHeaderFooter: Boolean(footerText),
            footerTemplate: footerText
                ? `<div style="font-size:8px;color:#94a3b8;width:100%;padding:0 36px;display:flex;justify-content:space-between;">
                     <span>${esc(footerText)}</span>
                     <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
                   </div>`
                : '<div></div>',
            headerTemplate: '<div></div>',
        })
    } finally {
        await page.close()
    }
}

module.exports = {
    getBrowser,
    closeBrowser,
    renderPdf,
    wrapDocument,
    esc,
    money,
    formatDate,
    BASE_CSS,
}
