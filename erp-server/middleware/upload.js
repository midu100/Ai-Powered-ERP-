const multer = require('multer')

// ====== OCR-er chobi disk e rakhar dorkar nai — memory theke-i base64 kore
// Gemini vision e pathiye dei. Tai memoryStorage.
// Document sthayi vabe rakhte hole utils/cloudinaryService.js diye upload hobe.

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (!IMAGE_TYPES.includes(file.mimetype)) {
            return cb(new Error('Only JPG, PNG, WEBP or PDF files are allowed'))
        }
        cb(null, true)
    },
})

module.exports = upload
