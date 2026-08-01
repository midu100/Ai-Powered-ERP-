const { EventEmitter } = require('events')
const { emitToTenant } = require('../../socket')

// ====== Domain event bus.
// Posting service gulo ekhane event emit kore. Duijon shone:
//   1. socket.io  → client-e live update
//   2. ruleEngine → user-er banano automation rule (Phase 9)
// Controller-e socket emit hardcode kora hoy na, tai Phase 9 e kichu retrofit lagbe na.

const bus = new EventEmitter()
// ====== Ek event e onek rule bandha thakte pare — default 10 limit-er warning bondho
bus.setMaxListeners(50)

// ====== emit('rent:overdue', { tenantId, ... })
const emit = (event, payload = {}) => {
    const enriched = { event, ...payload, at: new Date() }

    // ====== Live UI update
    if (payload.tenantId) emitToTenant(payload.tenantId, event, enriched)

    // ====== Automation rule listener (Phase 9)
    bus.emit(event, enriched)
    bus.emit('*', enriched)

    return enriched
}

const on = (event, handler) => bus.on(event, handler)
const off = (event, handler) => bus.off(event, handler)

module.exports = { emit, on, off, bus }
