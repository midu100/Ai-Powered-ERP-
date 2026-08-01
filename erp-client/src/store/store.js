import { configureStore } from '@reduxjs/toolkit'
import { apiSlice } from './apiSlice'
import authReducer from './slices/authSlice'
import uiReducer from './slices/uiSlice'

// ====== Endpoint gulo import kora joruri — injectEndpoints module load
// hole tobe-i register hoy. Na korle hook gulo undefined ashe.
import './api/authApi'
import './api/dashboardApi'
import './api/partyApi'
import './api/packApi'
import './api/aiApi'
import './api/accountingApi'

export const store = configureStore({
    reducer: {
        [apiSlice.reducerPath]: apiSlice.reducer,
        auth: authReducer,
        ui: uiReducer,
    },
    middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware({ serializableCheck: false }).concat(apiSlice.middleware),
})
