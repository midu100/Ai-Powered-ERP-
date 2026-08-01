import { apiSlice } from '../apiSlice'

export const partyApi = apiSlice.injectEndpoints({
    endpoints: (builder) => ({
        getParties: builder.query({
            query: (params) => ({ url: '/party/all', params }),
            providesTags: (result) =>
                result?.data
                    ? [
                          ...result.data.map(({ _id }) => ({ type: 'Party', id: _id })),
                          { type: 'Party', id: 'LIST' },
                      ]
                    : [{ type: 'Party', id: 'LIST' }],
        }),
        getParty: builder.query({
            query: (id) => `/party/${id}`,
            providesTags: (r, e, id) => [{ type: 'Party', id }],
        }),
        createParty: builder.mutation({
            query: (body) => ({ url: '/party/create', method: 'POST', body }),
            invalidatesTags: [{ type: 'Party', id: 'LIST' }],
        }),
        updateParty: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/party/update/${id}`, method: 'PUT', body }),
            invalidatesTags: (r, e, { id }) => [{ type: 'Party', id }, { type: 'Party', id: 'LIST' }],
        }),

        // ====== Payment
        getPayments: builder.query({
            query: (params) => ({ url: '/payment/all', params }),
            providesTags: [{ type: 'Payment', id: 'LIST' }],
        }),
        collectPayment: builder.mutation({
            query: (body) => ({ url: '/payment/collect', method: 'POST', body }),
            // ====== Taka nile bill, party balance, ledger, dashboard — sob palte jay
            invalidatesTags: [
                { type: 'Payment', id: 'LIST' },
                { type: 'Rent', id: 'LIST' },
                { type: 'Rent', id: 'ARREARS' },
                { type: 'Installment', id: 'LIST' },
                'Party',
                'Ledger',
                'Dashboard',
                'Report',
            ],
        }),
        cancelPayment: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/payment/cancel/${id}`, method: 'POST', body }),
            invalidatesTags: [
                { type: 'Payment', id: 'LIST' },
                { type: 'Rent', id: 'LIST' },
                'Party',
                'Ledger',
                'Dashboard',
                'Report',
            ],
        }),

        // ====== Ledger
        getStatement: builder.query({
            query: ({ partyId, ...params }) => ({ url: `/ledger/statement/${partyId}`, params }),
            providesTags: (r, e, { partyId }) => [{ type: 'Ledger', id: partyId }],
        }),
        getIntegrity: builder.query({
            query: () => '/ledger/integrity',
            providesTags: ['Ledger'],
        }),
    }),
})

export const {
    useGetPartiesQuery,
    useGetPartyQuery,
    useCreatePartyMutation,
    useUpdatePartyMutation,
    useGetPaymentsQuery,
    useCollectPaymentMutation,
    useCancelPaymentMutation,
    useGetStatementQuery,
    useGetIntegrityQuery,
} = partyApi
