import { apiSlice } from '../apiSlice'

export const accountingApi = apiSlice.injectEndpoints({
    endpoints: (builder) => ({
        getAccounts: builder.query({
            query: (params) => ({ url: '/accounting/account/all', params }),
            providesTags: ['Account'],
        }),
        createAccount: builder.mutation({
            query: (body) => ({ url: '/accounting/account/create', method: 'POST', body }),
            invalidatesTags: ['Account'],
        }),
        getJournal: builder.query({
            query: (params) => ({ url: '/accounting/journal/all', params }),
            providesTags: ['Account'],
        }),
        createJournalEntry: builder.mutation({
            query: (body) => ({ url: '/accounting/journal/create', method: 'POST', body }),
            invalidatesTags: ['Account', 'Report', 'Dashboard'],
        }),

        getExpenses: builder.query({
            query: (params) => ({ url: '/accounting/expense/all', params }),
            providesTags: [{ type: 'Expense', id: 'LIST' }],
        }),
        createExpense: builder.mutation({
            query: (body) => ({ url: '/accounting/expense/create', method: 'POST', body }),
            invalidatesTags: [{ type: 'Expense', id: 'LIST' }, 'Report', 'Dashboard'],
        }),
        cancelExpense: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/accounting/expense/cancel/${id}`, method: 'POST', body }),
            invalidatesTags: [{ type: 'Expense', id: 'LIST' }, 'Report', 'Dashboard'],
        }),
    }),
})

export const {
    useGetAccountsQuery,
    useCreateAccountMutation,
    useGetJournalQuery,
    useCreateJournalEntryMutation,
    useGetExpensesQuery,
    useCreateExpenseMutation,
    useCancelExpenseMutation,
} = accountingApi
