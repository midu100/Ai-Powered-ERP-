import { apiSlice } from '../apiSlice'

export const aiApi = apiSlice.injectEndpoints({
    endpoints: (builder) => ({
        // ====== Chat (#1)
        ask: builder.mutation({
            query: (body) => ({ url: '/ai/ask', method: 'POST', body }),
            invalidatesTags: ['AiConversation', 'AiUsage'],
        }),
        // ====== Multi-agent (#21) — boro/broad prosno
        askAgents: builder.mutation({
            query: (body) => ({ url: '/ai/ask-agents', method: 'POST', body }),
            invalidatesTags: ['AiUsage'],
        }),
        getAgents: builder.query({ query: () => '/ai/agents' }),
        getConversations: builder.query({
            query: (params) => ({ url: '/ai/conversations', params }),
            providesTags: ['AiConversation'],
        }),
        getConversation: builder.query({
            query: (id) => `/ai/conversation/${id}`,
            providesTags: ['AiConversation'],
        }),
        // ====== Token usage-o ei endpoint dey, ar protita AI call ta bodlay —
        // tai AiUsage tag, ar niche protita AI mutation eta baticl kore
        getAiStatus: builder.query({ query: () => '/ai/status', providesTags: ['AiUsage'] }),

        // ====== NL entry (#2) / voice (#15) / OCR (#3)
        parseText: builder.mutation({
            query: (body) => ({ url: '/ai/entry/text', method: 'POST', body }),
            invalidatesTags: ['AiAction', 'AiUsage'],
        }),
        parseImage: builder.mutation({
            // ====== FormData — Content-Type nijei boshbe, hate set korle boundary hariye jay
            query: (formData) => ({ url: '/ai/entry/image', method: 'POST', body: formData }),
            invalidatesTags: ['AiAction', 'AiUsage'],
        }),

        // ====== Approval queue (Decision 4)
        getActions: builder.query({
            query: (params) => ({ url: '/ai/action/all', params }),
            providesTags: ['AiAction'],
        }),
        updateAction: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/ai/action/update/${id}`, method: 'PUT', body }),
            invalidatesTags: ['AiAction'],
        }),
        approveAction: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/ai/action/approve/${id}`, method: 'POST', body }),
            // ====== Approve holei asol document toiri hoy — tai prai sob cache baShi
            invalidatesTags: [
                'AiAction',
                'Party',
                'Ledger',
                'Dashboard',
                'Report',
                { type: 'Lease', id: 'LIST' },
                { type: 'Unit', id: 'LIST' },
                { type: 'Payment', id: 'LIST' },
                { type: 'Expense', id: 'LIST' },
            ],
        }),
        rejectAction: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/ai/action/reject/${id}`, method: 'POST', body }),
            invalidatesTags: ['AiAction'],
        }),

        // ====== Advisor (#11 / #19)
        getInsights: builder.query({
            query: (params) => ({ url: '/ai/insight/all', params }),
            providesTags: ['AiInsight'],
        }),
        refreshInsights: builder.mutation({
            query: () => ({ url: '/ai/insight/refresh', method: 'POST' }),
            invalidatesTags: ['AiInsight', 'AiUsage'],
        }),
        explainInsight: builder.query({
            query: (id) => `/ai/insight/explain/${id}`,
            providesTags: ['AiInsight'],
        }),
        updateInsightStatus: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/ai/insight/status/${id}`, method: 'PUT', body }),
            invalidatesTags: ['AiInsight'],
        }),

        // ====== Analytics — sob deterministic, AI bondho thakleo chole
        getProfitAnalysis: builder.query({
            query: (params) => ({ url: '/ai/analysis/profit', params }),
            providesTags: ['Report'],
        }),
        getCashflow: builder.query({ query: () => '/ai/analysis/cashflow', providesTags: ['Report'] }),
        getForecast: builder.query({
            query: (params) => ({ url: '/ai/analysis/forecast', params }),
            providesTags: ['Report'],
        }),
        getSegments: builder.query({ query: () => '/ai/analysis/segments', providesTags: ['Party'] }),
        getOpportunities: builder.query({
            query: (params) => ({ url: '/ai/analysis/opportunities', params }),
            providesTags: ['Report'],
        }),

        // ====== Reminder + fraud
        getReminders: builder.query({
            query: (params) => ({ url: '/reminder/all', params }),
            providesTags: ['Reminder'],
        }),
        refreshReminders: builder.mutation({
            query: () => ({ url: '/reminder/refresh', method: 'POST' }),
            invalidatesTags: ['Reminder'],
        }),
        updateReminder: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/reminder/update/${id}`, method: 'PUT', body }),
            invalidatesTags: ['Reminder'],
        }),
        getAnomalies: builder.query({ query: () => '/reminder/anomalies' }),

        // ====== Automation + marketing
        getRules: builder.query({
            query: (params) => ({ url: '/automation/rule/all', params }),
            providesTags: ['Automation'],
        }),
        parseRule: builder.mutation({
            query: (body) => ({ url: '/automation/rule/parse', method: 'POST', body }),
            invalidatesTags: ['AiUsage'],
        }),
        createRule: builder.mutation({
            query: (body) => ({ url: '/automation/rule/create', method: 'POST', body }),
            invalidatesTags: ['Automation'],
        }),
        updateRule: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/automation/rule/update/${id}`, method: 'PUT', body }),
            invalidatesTags: ['Automation'],
        }),
        deleteRule: builder.mutation({
            query: (id) => ({ url: `/automation/rule/delete/${id}`, method: 'DELETE' }),
            invalidatesTags: ['Automation'],
        }),
        getCampaigns: builder.query({
            query: (params) => ({ url: '/marketing/all', params }),
            providesTags: ['Campaign'],
        }),
        generateCampaign: builder.mutation({
            query: (body) => ({ url: '/marketing/generate', method: 'POST', body }),
            invalidatesTags: ['Campaign', 'AiUsage'],
        }),
        updateCampaign: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/marketing/update/${id}`, method: 'PUT', body }),
            invalidatesTags: ['Campaign'],
        }),
        getSendPayload: builder.query({
            query: (id) => `/marketing/send-payload/${id}`,
            providesTags: ['Campaign'],
        }),
        markCampaignSent: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/marketing/mark-sent/${id}`, method: 'POST', body }),
            invalidatesTags: ['Campaign'],
        }),
        // ====== Rule ta sotti-i fire korabe na — sudhu dekhabe ekhon chalale
        // kar kar upor porto. Tai save-er por nirbhoye bajiye dekha jay.
        testRule: builder.mutation({
            query: ({ id, ...body }) => ({ url: `/automation/rule/test/${id}`, method: 'POST', body }),
        }),
    }),
})

export const {
    useAskMutation,
    useAskAgentsMutation,
    useGetAgentsQuery,
    useGetConversationsQuery,
    useGetConversationQuery,
    useGetAiStatusQuery,
    useParseTextMutation,
    useParseImageMutation,
    useGetActionsQuery,
    useUpdateActionMutation,
    useApproveActionMutation,
    useRejectActionMutation,
    useGetInsightsQuery,
    useRefreshInsightsMutation,
    useLazyExplainInsightQuery,
    useUpdateInsightStatusMutation,
    useGetProfitAnalysisQuery,
    useGetCashflowQuery,
    useGetForecastQuery,
    useGetSegmentsQuery,
    useGetOpportunitiesQuery,
    useGetRemindersQuery,
    useRefreshRemindersMutation,
    useUpdateReminderMutation,
    useGetAnomaliesQuery,
    useGetRulesQuery,
    useParseRuleMutation,
    useCreateRuleMutation,
    useUpdateRuleMutation,
    useDeleteRuleMutation,
    useGetCampaignsQuery,
    useGenerateCampaignMutation,
    useUpdateCampaignMutation,
    useLazyGetSendPayloadQuery,
    useMarkCampaignSentMutation,
    useTestRuleMutation,
} = aiApi
