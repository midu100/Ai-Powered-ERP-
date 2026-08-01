import { createSlice } from '@reduxjs/toolkit'

// ====== Login-er por server ja ja dey (user + tenant + permissions + navigation)
// sob ekhane rakhi — tai protita page e abar profile call korte hoy na.
const authSlice = createSlice({
    name: 'auth',
    initialState: {
        user: null,
        tenant: null,
        permissions: [],
        navigation: [],
        pack: null,
        isAuthenticated: false,
        // ====== Prothom profile call shesh na hoya porjonto route guard opekkha kore,
        // na hole logged-in user-o ek jhilik login page dekhe fele
        checked: false,
    },
    reducers: {
        setCredentials: (state, action) => {
            const { user, tenant, permissions, navigation, pack } = action.payload
            state.user = user || null
            state.tenant = tenant || null
            state.permissions = permissions || []
            state.navigation = navigation || []
            state.pack = pack || null
            state.isAuthenticated = Boolean(user)
            state.checked = true
        },
        setChecked: (state) => {
            state.checked = true
        },
        logout: (state) => {
            state.user = null
            state.tenant = null
            state.permissions = []
            state.navigation = []
            state.pack = null
            state.isAuthenticated = false
            state.checked = true
        },
    },
})

export const { setCredentials, setChecked, logout } = authSlice.actions

export const selectCurrentUser = (state) => state.auth.user
export const selectTenant = (state) => state.auth.tenant
export const selectNavigation = (state) => state.auth.navigation
export const selectIsAuthenticated = (state) => state.auth.isAuthenticated
export const selectAuthChecked = (state) => state.auth.checked
export const selectPermissions = (state) => state.auth.permissions

// ====== can('accounting', 'post') — UI te button lukate ei ta use kori.
// ⚠️ Eta shudhu UI-r subidha. Asol gate server e (permissionCheck middleware) —
// client-er check bypass kore-o kichu kora jabe na.
export const selectCan = (module, action) => (state) =>
    (state.auth.permissions || []).some(
        (entry) => entry.module === module && (entry.actions || []).includes(action)
    )

export default authSlice.reducer
