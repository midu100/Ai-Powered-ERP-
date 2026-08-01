const aiService = require('./aiService')
const { entrySystemPrompt } = require('./prompts')
const { getActivePack } = require('../../packs')
const { toEnglishDigits } = require('../helpers')
const { toDateKey } = require('../dateUtils')

// ====== Natural Language Data Entry (Feature #2) + Voice (#15) + OCR (#3) —
// tinta-i EI ek pipeline e ashe:
//
//   text / voice transcript / image
//        ↓ normalize
//        ↓ LLM → intent JSON
//        ↓ resolve (unit/party fuzzy match)
//        ↓ PREVIEW CARD  ← ekhane user confirm kore (Decision 4)
//        ↓ real controller
//
// LLM kokhono nijei DB te lekhe na — shudhu draft banay.

// ====== Bangla numeral + Bangla shongkha shobdo → number
const NUMBER_WORDS = {
    'লাখ': 100000, 'লক্ষ': 100000, 'lakh': 100000, 'lac': 100000,
    'হাজার': 1000, 'hazar': 1000, 'hajar': 1000, 'thousand': 1000,
    'কোটি': 10000000, 'koti': 10000000, 'crore': 10000000,
}

// ====== '২ লাখ ৫০ হাজার' → 250000
const expandAmountWords = (text) => {
    let result = toEnglishDigits(text)

    Object.entries(NUMBER_WORDS).forEach(([word, multiplier]) => {
        const pattern = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${word}`, 'gi')
        result = result.replace(pattern, (match, number) => String(Number(number) * multiplier))
    })

    return result
}

// ====== Bangla, English, Banglish — tinta-i ek jaigha-y sompadona
const normalize = (text) =>
    expandAmountWords(String(text || '').trim())
        .replace(/\s+/g, ' ')
        .trim()

// ====== Pack onujayi kon kon record NL die banano jay
const REAL_ESTATE_SCHEMA = {
    type: 'object',
    intents: ['lease', 'payment', 'expense', 'booking', 'maintenance', 'party', 'unknown'],
}

const buildExtractionPrompt = (pack) => {
    if (pack === 'realEstate') {
        return `
Read the sentence and return this JSON shape:

{
  "intent": "lease" | "payment" | "expense" | "booking" | "maintenance" | "party" | "unknown",
  "confidence": 0.0-1.0,
  "needsConfirmation": ["field names you are unsure about"],
  "data": {
     // for "lease":   { unitNo, partyName, rent, serviceCharge, advanceAmount, securityDeposit, advanceMonths, startDate, endDate }
     // for "payment": { partyName, amount, method, reference, date }
     // for "expense": { title, amount, category, date, propertyName, method }
     // for "booking": { unitNo, partyName, salePrice, downPayment, installmentCount }
     // for "maintenance": { propertyName, unitNo, title, category, priority, estimatedCost }
     // for "party":   { name, phone, type }
  }
}

Notes:
- "method" is one of: cash, bkash, nagad, rocket, bank, cheque, card.
- "category" for expense is a short English label like "salary", "utility", "maintenance", "marketing".
- "priority" is one of: low, medium, high, urgent.
- Dates must be YYYY-MM-DD. "আজ"/"today" = the date given in the system prompt.
- unitNo looks like "4-B" or "3-A". Keep the exact form the user wrote.
- If the sentence is not about any of these, use intent "unknown" with empty data.
`.trim()
    }

    return `Return { "intent": "unknown", "confidence": 0, "needsConfirmation": [], "data": {} }`
}

// ====== Bakko → draft JSON
const extractIntent = async ({ tenantId, text, source = 'text' }) => {
    const pack = getActivePack().key
    const cleaned = normalize(text)

    const result = await aiService.chatJson({
        tenantId,
        feature: 'entry',
        temperature: 0,
        maxTokens: 2000,
        system: `${entrySystemPrompt({ pack, today: toDateKey(new Date()) })}\n\n${buildExtractionPrompt(pack)}`,
        messages: [{ role: 'user', content: cleaned }],
    })

    const data = result.data || {}

    return {
        raw: text,
        normalized: cleaned,
        source,
        intent: data.intent || 'unknown',
        confidence: typeof data.confidence === 'number' ? data.confidence : 0,
        needsConfirmation: Array.isArray(data.needsConfirmation) ? data.needsConfirmation : [],
        data: data.data || {},
        provider: result.provider,
        tokens: result.usage?.totalTokens || 0,
    }
}

// ====== OCR (#3) — deed / lease / bill / bank slip
const OCR_PROMPT = `
Read this document image and return JSON.

{
  "documentType": "rentReceipt" | "utilityBill" | "purchaseBill" | "leaseAgreement" | "deed" | "nid" | "bankSlip" | "other",
  "confidence": 0.0-1.0,
  "data": {
    "vendorName": string,
    "customerName": string,
    "invoiceNo": string,
    "date": "YYYY-MM-DD",
    "dueDate": "YYYY-MM-DD",
    "lineItems": [{ "description": string, "quantity": number, "unitPrice": number, "amount": number }],
    "subtotal": number,
    "vat": number,
    "total": number,
    "accountNumber": string,
    "nidNumber": string,
    "address": string
  },
  "unreadableFields": ["fields you could not read clearly"]
}

Rules:
- The document may be in Bangla or English. Read both.
- Convert Bangla numerals (১২৩) to English (123).
- Only include fields you can actually see. Do not guess a total by adding line items yourself —
  if the printed total is unreadable, put it in unreadableFields.
- Amounts are plain numbers, no commas, no currency symbol.
`.trim()

const extractFromImage = async ({ tenantId, imageBase64, mimeType }) => {
    const result = await aiService.vision({
        tenantId,
        feature: 'vision',
        imageBase64,
        mimeType,
        prompt: OCR_PROMPT,
        json: true,
    })

    const data = aiService.parseJson(result.text) || {}

    return {
        documentType: data.documentType || 'other',
        confidence: typeof data.confidence === 'number' ? data.confidence : 0,
        data: data.data || {},
        unreadableFields: Array.isArray(data.unreadableFields) ? data.unreadableFields : [],
        provider: result.provider,
        tokens: result.usage?.totalTokens || 0,
    }
}

module.exports = { normalize, expandAmountWords, extractIntent, extractFromImage, REAL_ESTATE_SCHEMA }
