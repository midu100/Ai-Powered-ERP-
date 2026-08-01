import { useDispatch, useSelector } from 'react-redux'
import { apiSlice } from '../store/apiSlice'
import { setLang, selectLang } from '../store/slices/uiSlice'
import { selectCurrentUser } from '../store/slices/authSlice'
import { useUpdateLanguageMutation } from '../store/api/authApi'

// ============= Bhasha bodlanor EKMATRO poth =========
//
// ⚠️ Sudhu setLang() dile kaj purota hoy na. `x-lang` header protita request e
// jay thik-i, kintu RTK Query cache-er chabi holo endpoint + argument — bhasha
// tar moddhe nai. Tai jei uttor gulo SERVER banay (AI narrative, insight-er
// byakkha, protita `message`) segulo purono bhasha-tei cache e bose thake ar
// notun kore chaoa-i hoy na.
//
// Dhora poRechilo English mode e: puro UI English, othocho dashboard-er AI
// briefing-ta Bangla-tei roye gelo.
//
// resetApiState() sob cache fele dey — bhasha bodlano to prai-i hoy na, tai
// ei kharochta thik ache, ar ekhane bhul howar sujog-o nai.
export const useLanguage = () => {
    const dispatch = useDispatch()
    const lang = useSelector(selectLang)
    const user = useSelector(selectCurrentUser)
    const [saveLanguage] = useUpdateLanguageMutation()

    const changeLanguage = async (next) => {
        if (!next || next === lang) return

        dispatch(setLang(next))
        dispatch(apiSlice.util.resetApiState())

        // ====== Login page-eo ei toggle ache, kintu tokhon kono user nai —
        // PATCH /auth/language 401 diye console e error felto. Preference
        // rakhar jaigha-i to nai jokhon keu login kore nai.
        if (!user) return

        // ====== Server-eo rakhi, tai onno device e-o eki bhasha pabe.
        // Fail korle-o UI palte gache — tai chup thaki.
        try {
            await saveLanguage(next).unwrap()
        } catch {
            // preference save holo na, kintu ei session e bhasha palte gache
        }
    }

    return { lang, changeLanguage }
}

export default useLanguage
