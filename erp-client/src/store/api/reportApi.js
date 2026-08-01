import { apiSlice } from '../apiSlice'

// ====== Report. Sob gulo-i read-only, tai `Report` tag-e cache hoy ar
// journal/payment/expense post korle apnaap-i baticl hoye jay.
export const reportApi = apiSlice.injectEndpoints({
    endpoints: (builder) => ({
        getTrialBalance: builder.query({
            query: (params) => ({ url: '/report/trial-balance', params }),
            providesTags: ['Report'],
        }),
        getProfitLoss: builder.query({
            query: (params) => ({ url: '/report/profit-loss', params }),
            providesTags: ['Report'],
        }),
        getBalanceSheet: builder.query({
            query: (params) => ({ url: '/report/balance-sheet', params }),
            providesTags: ['Report'],
        }),
        getCashBook: builder.query({
            query: (params) => ({ url: '/report/cash-book', params }),
            providesTags: ['Report'],
        }),
        getPropertyNoi: builder.query({
            query: (params) => ({ url: '/report/property-noi', params }),
            providesTags: ['Report'],
        }),
        getMonthlyTrend: builder.query({
            query: (params) => ({ url: '/report/monthly-trend', params }),
            providesTags: ['Report'],
        }),
    }),
})

export const {
    useGetTrialBalanceQuery,
    useGetProfitLossQuery,
    useGetBalanceSheetQuery,
    useGetCashBookQuery,
    useGetPropertyNoiQuery,
    useGetMonthlyTrendQuery,
} = reportApi
