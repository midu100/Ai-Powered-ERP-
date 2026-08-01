import { apiSlice } from '../apiSlice'

// ====== Executive dashboard.
//
// ⚠️ Report endpoint gulo ekhane rakha jabe NA — ogulo `reportApi.js` e.
// Duita injectEndpoints ek-i naam-er endpoint dile RTK Query duitir moddhe
// pore-ta chup kore SKIP kore dey (overrideExisting chara). Tokhon
// `reportApi` theke import kora hook ta asole `dashboardApi`-r sesha
// definition chalay — duita ek rokom thakle bujha-i jay na, ar ek jaigha-y
// tag bodlale onno jaigha-y kono kaj hoy na.
export const dashboardApi = apiSlice.injectEndpoints({
    endpoints: (builder) => ({
        // ====== KPI deterministic ar fast — sathe sathe ashe
        getDashboard: builder.query({
            query: () => '/ai/dashboard',
            providesTags: ['Dashboard'],
        }),
        // ====== Narrative LLM theke, tai alada call. Dashboard ei tar jonno
        // opekkha kore na — AI slow ba bondho thakleo KPI dekha jay.
        getNarrative: builder.query({
            query: () => '/ai/narrative',
            // ====== Dashboard-er ongsho. Taka nile ba khoroch dile ei briefing-o
            // baShi — tai eki tag, ar mutation gulo eta agei baticl kore.
            providesTags: ['Dashboard'],
        }),
    }),
})

export const { useGetDashboardQuery, useGetNarrativeQuery, useLazyGetNarrativeQuery } = dashboardApi
