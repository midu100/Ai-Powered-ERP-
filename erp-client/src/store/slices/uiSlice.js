import { createSlice } from '@reduxjs/toolkit'

// ====== Bhasha ta localStorage e rakhi, tai reload e mone thake.
// Server-eo user.language ache — login-er por seta ei state e boshe jay,
// tai je kono device e ek-i bhasha pay.
const savedLang = (() => {
    try {
        return localStorage.getItem('erp_lang') || 'bn'
    } catch {
        return 'bn'
    }
})()

const uiSlice = createSlice({
    name: 'ui',
    initialState: {
        lang: savedLang,
        sidebarOpen: false,
        aiPanelOpen: false,
    },
    reducers: {
        setLang: (state, action) => {
            state.lang = action.payload
            try {
                localStorage.setItem('erp_lang', action.payload)
            } catch {
                // private mode e localStorage bondho thakte pare — app tobu cholbe
            }
            // ====== <html lang> palte dei, tai CSS-er Bangla font stack chalu hoy
            document.documentElement.lang = action.payload
        },
        toggleSidebar: (state, action) => {
            state.sidebarOpen = action.payload ?? !state.sidebarOpen
        },
        toggleAiPanel: (state, action) => {
            state.aiPanelOpen = action.payload ?? !state.aiPanelOpen
        },
    },
})

export const { setLang, toggleSidebar, toggleAiPanel } = uiSlice.actions

export const selectLang = (state) => state.ui.lang
export const selectSidebarOpen = (state) => state.ui.sidebarOpen
export const selectAiPanelOpen = (state) => state.ui.aiPanelOpen

export default uiSlice.reducer
