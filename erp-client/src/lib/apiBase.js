// ====== API base URL. Dev e Vite proxy na diye sorasori server e jai,
// tai cookie credentials: 'include' die pathate hoy (server-e CORS
// credentials: true set kora ache).
export const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

// ====== Cookie helper — hand-rolled, kono library nai
export const getCookie = (name) => {
    const value = `; ${document.cookie}`
    const parts = value.split(`; ${name}=`)
    if (parts.length === 2) return parts.pop().split(';').shift()
    return null
}

export const setCookie = (name, value, days = 7) => {
    const date = new Date()
    date.setTime(date.getTime() + days * 24 * 60 * 60 * 1000)
    document.cookie = `${name}=${value || ''}; expires=${date.toUTCString()}; path=/; SameSite=Lax`
}

export const deleteCookie = (name) => {
    document.cookie = `${name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;`
}
