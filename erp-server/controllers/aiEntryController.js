const aiActionSchema = require('../models/aiActionSchema')
const { extractIntent, extractFromImage } = require('../services/ai/entryService')
const { resolveEntities } = require('../services/ai/resolver')
const { nextNumber } = require('../services/docNumber')
const { emitToTenant } = require('../socket')

// ====== Natural Language Entry (#2), Voice (#15), OCR (#3).
// Tinta-i ek pipeline — shudhu input alada. Kono kichu-i sorasori post hoy na,
// sob aiAction queue-te draft hoye jay (Decision 4).

// ====== Intent theke ekta manush-porar moto title
const buildTitle = (intent, data, lang = 'bn') => {
    const amount = data.amount || data.rent || data.salePrice || data.estimatedCost
    const money = amount ? `৳${Number(amount).toLocaleString('en-IN')}` : ''

    const titles = {
        bn: {
            lease: `নতুন ভাড়া চুক্তি — ${data.unitNo || 'ইউনিট'} · ${data.partyName || ''} ${money}`,
            payment: `আদায় — ${data.partyName || ''} ${money}`,
            expense: `খরচ — ${data.title || data.category || ''} ${money}`,
            booking: `ফ্ল্যাট বুকিং — ${data.unitNo || ''} · ${data.partyName || ''} ${money}`,
            maintenance: `রক্ষণাবেক্ষণ — ${data.title || ''} ${money}`,
            party: `নতুন ব্যক্তি — ${data.name || ''}`,
            unknown: 'বুঝতে পারিনি',
        },
        en: {
            lease: `New lease — ${data.unitNo || 'unit'} · ${data.partyName || ''} ${money}`,
            payment: `Payment — ${data.partyName || ''} ${money}`,
            expense: `Expense — ${data.title || data.category || ''} ${money}`,
            booking: `Booking — ${data.unitNo || ''} · ${data.partyName || ''} ${money}`,
            maintenance: `Maintenance — ${data.title || ''} ${money}`,
            party: `New person — ${data.name || ''}`,
            unknown: 'Could not understand',
        },
    }

    return (titles[lang] || titles.bn)[intent] || titles.bn.unknown
}

// ====== Draft toiri kore queue-te rakhe
const createDraft = async ({ req, extraction, source, attachment }) => {
    const { resolved, unresolved, options } = await resolveEntities({
        tenantId: req.tenantId,
        intent: extraction.intent,
        data: extraction.data,
    })

    const code = await nextNumber({ tenantId: req.tenantId, prefix: 'AI', yearly: true })

    // ====== AI-er nijer sondeho + amader resolve korte na para — dutoi mile confirmation list
    const needsConfirmation = [
        ...new Set([...(extraction.needsConfirmation || []), ...unresolved]),
    ]

    const action = await aiActionSchema.create({
        tenantId: req.tenantId,
        code,
        type: extraction.intent === 'unknown' ? 'party' : extraction.intent,
        source,
        status: 'pending',
        title: buildTitle(extraction.intent, extraction.data, 'en'),
        titleBn: buildTitle(extraction.intent, extraction.data, 'bn'),
        reasoning: extraction.reasoning || null,
        confidence: extraction.confidence,
        needsConfirmation,
        payload: extraction.data,
        resolved,
        originalInput: extraction.raw || extraction.normalized,
        attachment,
        createdByUserId: req.user._id,
        provider: extraction.provider,
        tokens: extraction.tokens,
    })

    emitToTenant(req.tenantId, 'ai:action', {
        actionId: action._id,
        code: action.code,
        type: action.type,
        title: action.titleBn,
        confidence: action.confidence,
    })

    return { action, options, unresolved }
}

// ====== Text (#2) ar Voice (#15) — voice-er transcript client theke text hisebei ashe
const parseText = async (req, res) => {
    try {
        const { text, source } = req.body

        if (!text || !String(text).trim())
            return res.status(400).send({ success: false, message: req.t('entry.textRequired') })

        const extraction = await extractIntent({
            tenantId: req.tenantId,
            text,
            source: source === 'voice' ? 'voice' : 'text',
        })

        if (extraction.intent === 'unknown')
            return res.status(200).send({
                success: true,
                message: req.t('entry.notUnderstood'),
                data: { understood: false, normalized: extraction.normalized, intent: 'unknown' },
            })

        const { action, options, unresolved } = await createDraft({
            req,
            extraction,
            source: source === 'voice' ? 'voice' : 'nlEntry',
        })

        req.audit = { module: 'ai', documentType: 'aiAction', documentId: action._id, source: 'ai' }

        return res.status(201).send({
            success: true,
            message: req.t('entry.drafted'),
            data: {
                understood: true,
                action,
                // ====== UI ei gulo die dropdown dekhabe jekhane AI nishchit hoy nai
                options,
                unresolved,
                readyToApprove: unresolved.length === 0 && extraction.confidence >= 0.6,
            },
        })
    } catch (error) {
        console.log(error)
        if (error.code === 'budgetExceeded')
            return res.status(429).send({ success: false, message: req.t('ai.budgetExceeded') })
        return res.status(503).send({ success: false, message: req.t('ai.unavailable') })
    }
}

// ====== OCR (#3) — bill/deed/NID-er chobi
const parseImage = async (req, res) => {
    try {
        if (!req.file && !req.body.imageBase64)
            return res.status(400).send({ success: false, message: req.t('entry.imageRequired') })

        const imageBase64 = req.file
            ? req.file.buffer.toString('base64')
            : String(req.body.imageBase64).replace(/^data:[^;]+;base64,/, '')
        const mimeType = req.file?.mimetype || req.body.mimeType || 'image/jpeg'

        const ocr = await extractFromImage({ tenantId: req.tenantId, imageBase64, mimeType })

        // ====== Bill/receipt → khoroch draft. Onno document type gulo shudhu extract kore dekhai.
        const isBill = ['utilityBill', 'purchaseBill', 'rentReceipt'].includes(ocr.documentType)

        if (!isBill)
            return res.status(200).send({
                success: true,
                message: req.t('entry.documentRead'),
                data: { understood: true, drafted: false, ocr },
            })

        const extraction = {
            intent: 'expense',
            confidence: ocr.confidence,
            needsConfirmation: ocr.unreadableFields,
            data: {
                title: ocr.data.vendorName
                    ? `${ocr.data.vendorName} — ${ocr.data.invoiceNo || ''}`.trim()
                    : 'Scanned bill',
                amount: ocr.data.total,
                date: ocr.data.date,
                category: ocr.documentType === 'utilityBill' ? 'utility' : 'other',
            },
            raw: `[OCR ${ocr.documentType}] ${ocr.data.vendorName || ''}`,
            provider: ocr.provider,
            tokens: ocr.tokens,
        }

        const { action, options, unresolved } = await createDraft({
            req,
            extraction,
            source: 'ocr',
            attachment: req.body.attachment,
        })

        req.audit = { module: 'ai', documentType: 'aiAction', documentId: action._id, source: 'ai' }

        return res.status(201).send({
            success: true,
            message: req.t('entry.drafted'),
            data: {
                understood: true,
                drafted: true,
                action,
                ocr,
                options,
                unresolved,
                readyToApprove: unresolved.length === 0 && Boolean(ocr.data.total),
            },
        })
    } catch (error) {
        console.log(error)
        if (error.code === 'budgetExceeded')
            return res.status(429).send({ success: false, message: req.t('ai.budgetExceeded') })
        return res.status(503).send({ success: false, message: req.t('ai.unavailable') })
    }
}

module.exports = { parseText, parseImage, createDraft, buildTitle }
