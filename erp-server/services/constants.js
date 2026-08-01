// ====== Domain enum — model, controller, validation, ar AI tool schema sob ekhan theke nebe.
// Ek jaigha-y thakle enum ar i18n label kokhono out of sync hobe na.

// ====== Core
const PARTY_TYPES = ['tenant', 'buyer', 'owner', 'vendor', 'agent']
const LANGUAGES = ['bn', 'en']

// ====== Real Estate pack
const PROPERTY_TYPES = ['apartment', 'commercial', 'mixed', 'plot', 'warehouse']
const PROPERTY_STATUS = ['active', 'underConstruction', 'soldOut', 'inactive']

const UNIT_TYPES = ['flat', 'shop', 'office', 'parking', 'plot', 'godown']
const UNIT_STATUS = ['vacant', 'occupied', 'booked', 'sold', 'maintenance', 'reserved']
const FACING = ['north', 'south', 'east', 'west', 'northEast', 'northWest', 'southEast', 'southWest']

const FACILITIES = ['lift', 'generator', 'parking', 'security', 'gas', 'cctv', 'waterReserve', 'fireExit']

// ====== Ledger (Decision 5)
const LEDGER_REF_TYPES = [
    'openingBalance',
    'rentInvoice',
    'installment',
    'payment',
    'refund',
    'adjustment',
    'reversal',
]

// ====== Lease / rental cycle
const LEASE_STATUS = ['draft', 'active', 'expired', 'terminated', 'renewed']

// ====== Billing contract-er common status.
// Rent invoice ar installment dutoi ei set use kore — na hole core paymentController-er
// autoAllocate ek-ta ke khuje pabe ar arek-ta ke pabe na.
const INVOICE_STATUS = ['unpaid', 'partial', 'paid', 'cancelled']

// ====== Payment
const PAYMENT_METHODS = ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'cheque', 'card', 'adjustment']
const PAYMENT_STATUS = ['posted', 'cancelled']

// ====== Booking / sales cycle
const BOOKING_STATUS = ['booked', 'active', 'completed', 'handedOver', 'cancelled']
const INSTALLMENT_FREQUENCY = ['monthly', 'quarterly', 'halfYearly', 'yearly']

// ====== Maintenance
const MAINTENANCE_STATUS = ['open', 'assigned', 'inProgress', 'resolved', 'closed', 'cancelled']
const MAINTENANCE_PRIORITY = ['low', 'medium', 'high', 'urgent']
const MAINTENANCE_CATEGORY = [
    'electrical',
    'plumbing',
    'lift',
    'generator',
    'civil',
    'cleaning',
    'security',
    'other',
]

module.exports = {
    PARTY_TYPES,
    LANGUAGES,
    PROPERTY_TYPES,
    PROPERTY_STATUS,
    UNIT_TYPES,
    UNIT_STATUS,
    FACING,
    FACILITIES,
    LEDGER_REF_TYPES,
    LEASE_STATUS,
    INVOICE_STATUS,
    PAYMENT_METHODS,
    PAYMENT_STATUS,
    BOOKING_STATUS,
    INSTALLMENT_FREQUENCY,
    MAINTENANCE_STATUS,
    MAINTENANCE_PRIORITY,
    MAINTENANCE_CATEGORY,
}
