import React, { Suspense } from 'react'
import { Outlet } from 'react-router'
import { useDispatch, useSelector } from 'react-redux'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import AiPanel from '../components/ai/AiPanel'
import { CardSkeleton } from '../components/common/Ui'
import { selectSidebarOpen, toggleSidebar } from '../store/slices/uiSlice'

// ============= App shell =========
// Bame kalo sidebar (lg+ e fixed), dane halka canvas. AI panel dan dik theke
// slide kore ashe — page palte hoy na, tai kaj-er majhe prosno kora jay.
const ErpLayout = () => {
    const dispatch = useDispatch()
    const sidebarOpen = useSelector(selectSidebarOpen)

    return (
        <div className="min-h-screen">
            <Sidebar open={sidebarOpen} onClose={() => dispatch(toggleSidebar(false))} />

            <div className="lg:pl-[252px]">
                <Topbar onMenu={() => dispatch(toggleSidebar(true))} />

                {/* ====== Page gulo lazy (App.jsx dekho), tai chunk namar somoy
                         ekta fallback lage. Suspense ta EKHANE — Outlet-er gaye —
                         tai sidebar ar topbar boshe thake ar sudhu majh-tuku
                         badlay. App.jsx e Routes-er bahire dile puro shell ta
                         protita page bodole jhilik marto. */}
                <main className="px-4 sm:px-6 py-5 pb-16">
                    <Suspense
                        fallback={
                            <div className="space-y-4">
                                <CardSkeleton rows={2} />
                                <CardSkeleton rows={5} />
                            </div>
                        }
                    >
                        <Outlet />
                    </Suspense>
                </main>
            </div>

            <AiPanel />
        </div>
    )
}

export default ErpLayout
