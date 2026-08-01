import { useCallback, useState } from 'react'
import { useT } from '../../lib/useT'

// ============= Chhoto form hook =========
//
// Form library ana hoy nai (react-hook-form / zod) — ei app-er form gulo chhoto,
// schema library ana boja baRano. Kintu tin ta jinis protita form-e hubohu eki
// chilo ar sob jaigha-y hate lekha hocchilo:
//
//   1. `setForm({ ...form, x: value })`
//   2. error state + save-er por reset
//   3. `catch (err) { setError(err?.data?.message || t('common.retry')) }`
//
// Tinta-i ekhane. Validation ekhono guard-clause die — schema noy, karon
// protita form-er niyom alada ar tin-char line-er beshi lage na.
export const useForm = (initial) => {
    const { t } = useT()
    const [values, setValues] = useState(initial)
    const [error, setError] = useState('')

    // ====== useCallback: ei function gulo prop hisebe niche jay, tai reference
    // sthir na thakle protita keystroke e niche-r sob field re-render hoto.
    const set = useCallback((name, value) => {
        setValues((prev) => ({ ...prev, [name]: value }))
        setError('')
    }, [])

    // ====== <input onChange={field('name')} /> — sob cheye sadharon khetre
    const field = useCallback(
        (name) => ({
            value: values[name] ?? '',
            onChange: (event) => set(name, event.target.value),
        }),
        [values, set]
    )

    const reset = useCallback(() => {
        setValues(initial)
        setError('')
        // ====== `initial` object literal hisebe ashe, tai protibar notun reference.
        // Dependency te dile reset protita render e notun hoto ar useCallback-er
        // mane-i thakto na. Initial value kokhono bodlay na, tai baad deoa nirapod.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // ====== Mutation chalanor mocha: try/catch + server-er message dekhano.
    // Server-er message already thik bhasha-y ashe, tai ekhane anubad kori na.
    const submit = useCallback(
        async (run) => {
            try {
                await run()
                return true
            } catch (err) {
                setError(err?.data?.message || err?.message || t('common.retry'))
                return false
            }
        },
        [t]
    )

    return { values, set, field, error, setError, reset, submit }
}

export default useForm
