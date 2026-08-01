import { apiSlice } from '../apiSlice'

// ====== Active vertical pack-er route. Server '/api/pack/*' e mount kore,
// tai pack palte gele ei file-er path gulo palte hobe — kintu core-er
// kichu na (Decision 6, client side-eo eki niyom).
export const packApi = apiSlice.injectEndpoints({
    endpoints: (builder) => ({
        // ====== Property
        getProperties: builder.query({
            query: (params) => ({ url: '/pack/property/all', params }),
            providesTags: (result) =>
                result?.data
                    ? [
                          ...result.data.map(({ _id }) => ({ type: 'Property', id: _id })),
                          { type: 'Property', id: 'LIST' },
                      ]
                    : [{ type: 'Property', id: 'LIST' }],
        }),
        getProperty: builder.query({
            query: (id) => `/pack/property/${id}`,
            providesTags: (result, error, id) => [{ type: 'Property', id }],
        }),
        createProperty: builder.mutation({
            query: (body) => ({ url: '/pack/property/create', method: 'POST', body }),
            invalidatesTags: [{ type: 'Property', id: 'LIST' }, 'Dashboard'],
        }),
        updateProperty: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/pack/property/update/${id}`, method: 'PUT', body }),
            invalidatesTags: (r, e, { id }) => [{ type: 'Property', id }, { type: 'Property', id: 'LIST' }],
        }),

        // ====== Unit
        getUnits: builder.query({
            query: (params) => ({ url: '/pack/unit/all', params }),
            providesTags: (result) =>
                result?.data
                    ? [
                          ...result.data.map(({ _id }) => ({ type: 'Unit', id: _id })),
                          { type: 'Unit', id: 'LIST' },
                      ]
                    : [{ type: 'Unit', id: 'LIST' }],
        }),
        createUnit: builder.mutation({
            query: (body) => ({ url: '/pack/unit/create', method: 'POST', body }),
            invalidatesTags: [{ type: 'Unit', id: 'LIST' }, { type: 'Property', id: 'LIST' }, 'Dashboard'],
        }),
        bulkCreateUnits: builder.mutation({
            query: (body) => ({ url: '/pack/unit/bulk-create', method: 'POST', body }),
            invalidatesTags: [{ type: 'Unit', id: 'LIST' }, { type: 'Property', id: 'LIST' }, 'Dashboard'],
        }),
        updateUnit: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/pack/unit/update/${id}`, method: 'PUT', body }),
            invalidatesTags: (r, e, { id }) => [{ type: 'Unit', id }, { type: 'Unit', id: 'LIST' }],
        }),

        // ====== Lease
        getLeases: builder.query({
            query: (params) => ({ url: '/pack/lease/all', params }),
            providesTags: [{ type: 'Lease', id: 'LIST' }],
        }),
        getLease: builder.query({
            query: (id) => `/pack/lease/${id}`,
            providesTags: (r, e, id) => [{ type: 'Lease', id }],
        }),
        createLease: builder.mutation({
            query: (body) => ({ url: '/pack/lease/create', method: 'POST', body }),
            // ====== Lease toiri hole unit occupied hoy ar ledger e entry poRe —
            // tai ei kota cache-i baShi hoye jay
            invalidatesTags: [
                { type: 'Lease', id: 'LIST' },
                { type: 'Unit', id: 'LIST' },
                { type: 'Property', id: 'LIST' },
                'Party',
                'Dashboard',
            ],
        }),
        renewLease: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/pack/lease/renew/${id}`, method: 'POST', body }),
            invalidatesTags: [{ type: 'Lease', id: 'LIST' }, { type: 'Unit', id: 'LIST' }, 'Dashboard'],
        }),
        terminateLease: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/pack/lease/terminate/${id}`, method: 'POST', body }),
            invalidatesTags: [{ type: 'Lease', id: 'LIST' }, { type: 'Unit', id: 'LIST' }, 'Dashboard'],
        }),

        // ====== Rent
        getRentInvoices: builder.query({
            query: (params) => ({ url: '/pack/rent/all', params }),
            providesTags: [{ type: 'Rent', id: 'LIST' }],
        }),
        getArrears: builder.query({
            query: (params) => ({ url: '/pack/rent/arrears', params }),
            providesTags: [{ type: 'Rent', id: 'ARREARS' }],
        }),
        generateMonthlyRent: builder.mutation({
            query: (body) => ({ url: '/pack/rent/generate-monthly', method: 'POST', body }),
            invalidatesTags: [{ type: 'Rent', id: 'LIST' }, 'Party', 'Dashboard', 'Report'],
        }),

        // ====== Booking / installment
        getBookings: builder.query({
            query: (params) => ({ url: '/pack/booking/all', params }),
            providesTags: [{ type: 'Booking', id: 'LIST' }],
        }),
        getBooking: builder.query({
            query: (id) => `/pack/booking/${id}`,
            providesTags: (r, e, id) => [{ type: 'Booking', id }],
        }),
        createBooking: builder.mutation({
            query: (body) => ({ url: '/pack/booking/create', method: 'POST', body }),
            // ====== Booking unit-er obostha `booked` kore, kisti banay ar
            // down payment post kore — tai eguloo sob refresh hote hobe
            invalidatesTags: [
                { type: 'Booking', id: 'LIST' },
                { type: 'Installment', id: 'LIST' },
                { type: 'Unit', id: 'LIST' },
                'Party',
                'Dashboard',
                'Report',
            ],
        }),
        handoverBooking: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/pack/booking/handover/${id}`, method: 'POST', body }),
            invalidatesTags: [
                { type: 'Booking', id: 'LIST' },
                { type: 'Unit', id: 'LIST' },
                'Dashboard',
                'Report',
            ],
        }),
        cancelBooking: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/pack/booking/cancel/${id}`, method: 'POST', body }),
            invalidatesTags: [
                { type: 'Booking', id: 'LIST' },
                { type: 'Installment', id: 'LIST' },
                { type: 'Unit', id: 'LIST' },
                'Party',
                'Dashboard',
                'Report',
            ],
        }),
        getInstallments: builder.query({
            query: (params) => ({ url: '/pack/installment/all', params }),
            providesTags: [{ type: 'Installment', id: 'LIST' }],
        }),
        getInstallmentArrears: builder.query({
            query: (params) => ({ url: '/pack/installment/arrears', params }),
            providesTags: [{ type: 'Installment', id: 'LIST' }],
        }),

        // ====== Maintenance
        getTickets: builder.query({
            query: (params) => ({ url: '/pack/maintenance/all', params }),
            providesTags: [{ type: 'Maintenance', id: 'LIST' }],
        }),
        createTicket: builder.mutation({
            query: (body) => ({ url: '/pack/maintenance/create', method: 'POST', body }),
            invalidatesTags: [{ type: 'Maintenance', id: 'LIST' }, 'Dashboard'],
        }),
        updateTicket: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/pack/maintenance/update/${id}`, method: 'PUT', body }),
            invalidatesTags: [{ type: 'Maintenance', id: 'LIST' }, 'Dashboard', 'Report'],
        }),
    }),
})

export const {
    useGetPropertiesQuery,
    useGetPropertyQuery,
    useCreatePropertyMutation,
    useUpdatePropertyMutation,
    useGetUnitsQuery,
    useCreateUnitMutation,
    useBulkCreateUnitsMutation,
    useUpdateUnitMutation,
    useGetLeasesQuery,
    useGetLeaseQuery,
    useCreateLeaseMutation,
    useRenewLeaseMutation,
    useTerminateLeaseMutation,
    useGetRentInvoicesQuery,
    useGetArrearsQuery,
    useGenerateMonthlyRentMutation,
    useGetBookingsQuery,
    useGetBookingQuery,
    useCreateBookingMutation,
    useHandoverBookingMutation,
    useCancelBookingMutation,
    useGetInstallmentsQuery,
    useGetInstallmentArrearsQuery,
    useGetTicketsQuery,
    useCreateTicketMutation,
    useUpdateTicketMutation,
} = packApi
