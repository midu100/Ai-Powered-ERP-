import React from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { store } from './store/store'
import App from './App'
import './index.css'

// ====== Prothom paint-er agei <html lang> thik kore dei, tai Bangla mode e
// prothom frame-e-o Bangla font stack chalu thake (font swap flash hoy na)
document.documentElement.lang = store.getState().ui.lang

createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <Provider store={store}>
            <App />
        </Provider>
    </React.StrictMode>
)
