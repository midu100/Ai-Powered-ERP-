import { apiSlice } from '../apiSlice'

export const authApi = apiSlice.injectEndpoints({
    endpoints: (builder) => ({
        signUp: builder.mutation({
            query: (payload) => ({ url: '/auth/signup', method: 'POST', body: payload }),
        }),
        verifyOtp: builder.mutation({
            query: (payload) => ({ url: '/auth/verify-otp', method: 'POST', body: payload }),
            invalidatesTags: ['Auth'],
        }),
        resendOtp: builder.mutation({
            query: (payload) => ({ url: '/auth/resend-otp', method: 'POST', body: payload }),
        }),
        signIn: builder.mutation({
            query: (payload) => ({ url: '/auth/signin', method: 'POST', body: payload }),
            invalidatesTags: ['Auth'],
        }),
        getProfile: builder.query({
            query: () => '/auth/profile',
            providesTags: ['Auth'],
        }),
        logout: builder.mutation({
            query: () => ({ url: '/auth/logout', method: 'POST' }),
            invalidatesTags: ['Auth'],
        }),
        updateLanguage: builder.mutation({
            query: (language) => ({ url: '/auth/language', method: 'PATCH', body: { language } }),
            invalidatesTags: ['Auth'],
        }),
    }),
})

export const {
    useSignUpMutation,
    useVerifyOtpMutation,
    useResendOtpMutation,
    useSignInMutation,
    useGetProfileQuery,
    useLazyGetProfileQuery,
    useLogoutMutation,
    useUpdateLanguageMutation,
} = authApi
