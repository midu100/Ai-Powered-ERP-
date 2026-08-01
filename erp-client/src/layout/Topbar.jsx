import React from 'react'
import { useNavigate } from 'react-router'
import { useDispatch, useSelector } from 'react-redux'
import toast from 'react-hot-toast'
import {
    HiBars3,
    HiOutlineSparkles,
    HiOutlineBell,
    HiOutlineArrowRightOnRectangle,
    HiOutlineLanguage,
} from 'react-icons/hi2'
import { selectCurrentUser, logout } from '../store/slices/authSlice'
import { toggleAiPanel } from '../store/slices/uiSlice'
import { useLogoutMutation } from '../store/api/authApi'
import { useGetRemindersQuery } from '../store/api/aiApi'
import { useT } from '../lib/useT'
import { useLanguage } from '../lib/useLanguage'
import { initials } from '../lib/format'

// ============= Topbar =========
// Halka, prai khali. Ekhane sudhu tinta jinis: bhasha, reminder, ar AI.
// Page-er nijer action gulo `.page-bar` e thake — dutoy misle mathar upor
// duita bar hoye jay ar kono ta-i chokhe pore na.
const Topbar = ({ onMenu }) => {
    const dispatch = useDispatch()
    const navigate = useNavigate()
    const user = useSelector(selectCurrentUser)
    const { t } = useT()
    const { lang, changeLanguage } = useLanguage()

    const [signOut] = useLogoutMutation()
    // ====== Reminder count — bell-er badge. Poll kori na, socket e update ashbe.
    const { data: reminders } = useGetRemindersQuery({ limit: 1 })

    const pending = reminders?.summary?.pending || 0

    const handleLogout = async () => {
        try {
            await signOut().unwrap()
        } catch {
            // cookie expire hoye thakle-o local state clear korbo
        }
        dispatch(logout())
        navigate('/login')
    }

    return (
        <header
            className="sticky top-0 z-20 h-16 flex items-center gap-3 px-4 sm:px-6 border-b border-line"
            style={{ backgroundColor: 'var(--color-canvas)' }}
        >
            <button onClick={onMenu} className="btn-icon lg:hidden" aria-label="Menu">
                <HiBars3 className="text-xl" />
            </button>

            <div className="flex-1" />

            {/* ====== AI — sob page theke ek click e */}
            <button
                onClick={() => dispatch(toggleAiPanel())}
                className="btn btn-ghost btn-sm gap-2"
                title={t('ai.title')}
            >
                <HiOutlineSparkles className="text-[16px] text-accent" />
                <span className="hidden sm:inline">{t('ai.title')}</span>
            </button>

            {/* ====== Bhasha toggle. Icon-only chilo — kon bhasha ekhon chalu ache
                     seta dekha jeto na. Duita label-i dekhai, chalu ta highlight kori,
                     tai ek nojore bojha jay ar ek click e palte jay. */}
            <div className="segment" role="group" aria-label="বাংলা / English">
                <button
                    onClick={() => changeLanguage('bn')}
                    className={`segment-item !px-2.5 !py-1.5 inline-flex items-center gap-1.5
                                ${lang === 'bn' ? 'segment-item-on' : ''}`}
                    aria-pressed={lang === 'bn'}
                >
                    <HiOutlineLanguage className="text-[15px]" />
                    বাংলা
                </button>
                <button
                    onClick={() => changeLanguage('en')}
                    className={`segment-item !px-2.5 !py-1.5 ${lang === 'en' ? 'segment-item-on' : ''}`}
                    aria-pressed={lang === 'en'}
                >
                    EN
                </button>
            </div>

            <button
                onClick={() => navigate('/reminders')}
                className="btn-icon relative"
                title={t('nav.reminders')}
            >
                <HiOutlineBell className="text-[19px]" />
                {pending > 0 && (
                    <span
                        className="absolute top-1 right-1 h-2 w-2 rounded-full"
                        style={{ backgroundColor: 'var(--color-alert)' }}
                    />
                )}
            </button>

            {/* ====== User. Ke login kora ache — sudhu dekhanor jonno, click kore
                     kholar kichu nai. Age eta ekta dropdown chilo ar logout tar
                     bhitore luki chilo — bahir howar poth luki ye rakha thik na. */}
            <div className="flex items-center gap-2.5 pl-1">
                <span className="grid place-items-center h-9 w-9 rounded-full bg-espresso text-white text-[12px] font-bold">
                    {initials(user?.fullName)}
                </span>
                <span className="hidden sm:block">
                    <span className="block text-[13px] font-bold text-ink leading-tight">
                        {user?.fullName}
                    </span>
                    <span className="block text-[11px] text-ink-faint capitalize leading-tight">
                        {user?.role}
                    </span>
                </span>
            </div>

            {/* ====== Logout — sob somoy dekha jay.
                     Rong dei nai: eta bipojjonok kaj noy, sudhu bahir howa. Lal
                     korle "delete" er moto lagto ar hat kepe jeto. */}
            <button
                onClick={handleLogout}
                className="btn btn-ghost btn-sm gap-2"
                title={t('auth.logout')}
            >
                <HiOutlineArrowRightOnRectangle className="text-[17px]" />
                <span className="hidden sm:inline">{t('auth.logout')}</span>
            </button>
        </header>
    )
}

export default Topbar
