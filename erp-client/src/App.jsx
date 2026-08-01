import React, { lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router'
import { Toaster } from 'react-hot-toast'

import { PersistAuth, ProtectedRoute, PublicOnly } from './components/common/Guards'
import ErpLayout from './layout/ErpLayout'

// ====== Login ar Dashboard sorasori import — ei duita-i prothome lage,
// egulo lazy korle prothom load e ekta bajey khali muhurto ashto.
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'

// ====== Baki page gulo lazy. Ekta bundle 560kb hoye gechilo — mane ekjon
// user je sudhu bhaRa adaay kore, se-o accounting, report ar marketing-er
// puro code download korto. Ekhon protita page nijer chunk e, ar user je
// page e jay shudhu tar code-i ashe.
//
// ⚠️ EI TA-i asol gati. Component alada file e neoa (form/ folder) code-ta
// gochano kore, kintu render-er gati prai eki thake — React-er kaj bodlay na.
const Properties = lazy(() => import('./pages/Properties'))
const Units = lazy(() => import('./pages/Units'))
const Leases = lazy(() => import('./pages/Leases'))
const Rent = lazy(() => import('./pages/Rent'))
const Parties = lazy(() => import('./pages/Parties'))
const Bookings = lazy(() => import('./pages/Bookings'))
const Installments = lazy(() => import('./pages/Installments'))
const Maintenance = lazy(() => import('./pages/Maintenance'))
const Payments = lazy(() => import('./pages/Payments'))
const Expenses = lazy(() => import('./pages/Expenses'))
const Accounting = lazy(() => import('./pages/Accounting'))
const Reports = lazy(() => import('./pages/Reports'))
const Insights = lazy(() => import('./pages/Insights'))
const Approvals = lazy(() => import('./pages/Approvals'))
const Reminders = lazy(() => import('./pages/Reminders'))
const Automation = lazy(() => import('./pages/Automation'))
const Marketing = lazy(() => import('./pages/Marketing'))
const Settings = lazy(() => import('./pages/Settings'))

// ============= Routes =========
// Sidebar-er nav server theke ashe (permission-filtered), kintu route gulo
// ekhane — server route pathay na, sudhu href pathay. Server e notun nav item
// add korle ekhane-o ekta line lagbe, na hole "*" dhore dashboard e pathiye debe.
const App = () => (
    <BrowserRouter>
        <PersistAuth>
            <Routes>
                <Route element={<PublicOnly />}>
                    <Route path="/login" element={<Login />} />
                </Route>

                <Route element={<ProtectedRoute />}>
                    <Route element={<ErpLayout />}>
                        <Route index element={<Dashboard />} />

                        {/* ====== Pack (realEstate) */}
                        <Route path="properties" element={<Properties />} />
                        <Route path="units" element={<Units />} />
                        <Route path="leases" element={<Leases />} />
                        <Route path="rent" element={<Rent />} />
                        <Route path="bookings" element={<Bookings />} />
                        <Route path="installments" element={<Installments />} />
                        <Route path="maintenance" element={<Maintenance />} />

                        {/* ====== Core */}
                        <Route path="parties" element={<Parties />} />
                        <Route path="payments" element={<Payments />} />
                        <Route path="expense" element={<Expenses />} />
                        <Route path="accounting" element={<Accounting />} />
                        <Route path="reports" element={<Reports />} />

                        {/* ====== AI */}
                        <Route path="ai/insights" element={<Insights />} />
                        <Route path="ai/actions" element={<Approvals />} />
                        <Route path="ai/chat" element={<Navigate to="/" replace />} />
                        <Route path="reminders" element={<Reminders />} />
                        <Route path="automation" element={<Automation />} />
                        <Route path="marketing" element={<Marketing />} />
                        <Route path="settings" element={<Settings />} />
                    </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </PersistAuth>

        <Toaster
            position="top-center"
            toastOptions={{
                duration: 3000,
                style: {
                    background: 'var(--color-espresso)',
                    color: '#fff',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    borderRadius: '12px',
                    padding: '12px 16px',
                },
            }}
        />
    </BrowserRouter>
)

export default App
