import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import { API_BASE } from '../lib/apiBase'

// ====== Ekta-i root API, domain onujayi injectEndpoints (store/api/*.js).
//
// `credentials: 'include'` — server httpOnly cookie e token dey, tai
// Authorization header hate boshate hoy na.
//
// `x-lang` protita request e jay, tai server-er `message` gulo-o thik
// bhasha-y ashe (Decision 7) — client e alada kore anubad korte hoy na.
const baseQuery = fetchBaseQuery({
    baseUrl: `${API_BASE}/api`,
    credentials: 'include',
    prepareHeaders: (headers, { getState }) => {
        const lang = getState()?.ui?.lang
        if (lang) headers.set('x-lang', lang)
        return headers
    },
})

export const apiSlice = createApi({
    reducerPath: 'api',
    baseQuery,
    tagTypes: [
        'Auth',
        'Party',
        'Property',
        'Unit',
        'Lease',
        'Rent',
        'Booking',
        'Installment',
        'Maintenance',
        'Payment',
        'Ledger',
        'Account',
        'Expense',
        'Report',
        'Dashboard',
        'AiAction',
        'AiInsight',
        'AiConversation',
        'AiUsage',
        'Reminder',
        'Automation',
        'Campaign',
    ],
    endpoints: () => ({}),
})
