import React, { useEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useDispatch, useSelector } from 'react-redux'
import { useLazyGetProfileQuery } from '../../store/api/authApi'
import {
    setCredentials,
    setChecked,
    selectIsAuthenticated,
    selectAuthChecked,
} from '../../store/slices/authSlice'
import { setLang } from '../../store/slices/uiSlice'

// ============= PersistAuth =========
// Token httpOnly cookie te — JS eta poRte pare na. Tai reload-er por
// "login ache kina" jante ekbar /profile call kori. Ei call shesh na
// hoya porjonto route guard opekkha kore, na hole logged-in user-o ek
// jhilik login page dekhe fele.
export const PersistAuth = ({ children }) => {
    const dispatch = useDispatch()
    const checked = useSelector(selectAuthChecked)
    const [fetchProfile] = useLazyGetProfileQuery()

    useEffect(() => {
        if (checked) return

        let cancelled = false

        const load = async () => {
            try {
                const result = await fetchProfile().unwrap()
                if (cancelled) return

                dispatch(setCredentials(result.data))
                // ====== Server e rakha bhasha-i asol — device palte gele-o eki thake
                if (result.data?.user?.language) dispatch(setLang(result.data.user.language))
            } catch {
                // ====== 401 mane login nai — swabhabik, error dekhabo na
                if (!cancelled) dispatch(setChecked())
            }
        }

        load()
        return () => {
            cancelled = true
        }
    }, [checked, dispatch, fetchProfile])

    if (!checked) {
        return (
            <div className="min-h-screen grid place-items-center">
                <div className="flex flex-col items-center gap-3">
                    <span
                        className="h-9 w-9 rounded-[10px] animate-pulse-soft"
                        style={{ backgroundColor: 'var(--color-lime)' }}
                    />
                    <span className="text-[13px] text-ink-faint">…</span>
                </div>
            </div>
        )
    }

    return children
}

// ============= ProtectedRoute =========
// Login na thakle /login e pathai, ar kothay jete chachhilo seta
// state e rekhe dei — login-er por sekhane-i firiye ani.
export const ProtectedRoute = () => {
    const isAuthenticated = useSelector(selectIsAuthenticated)
    const location = useLocation()

    if (!isAuthenticated) return <Navigate to="/login" state={{ from: location }} replace />

    return <Outlet />
}

// ============= PublicOnly =========
// Login kora obosthay /login e gele dashboard e pathiye dei
export const PublicOnly = () => {
    const isAuthenticated = useSelector(selectIsAuthenticated)

    if (isAuthenticated) return <Navigate to="/" replace />

    return <Outlet />
}
