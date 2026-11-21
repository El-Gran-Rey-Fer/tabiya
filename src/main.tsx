import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/bitter/latin-600.css'
import '@fontsource/bitter/latin-700.css'
import './index.css'
import { applyTheme } from './lib/useTheme'
import './i18n'
import App from './App.tsx'

// La app se guarda para funcionar sin conexión. Cuando hay una versión nueva,
// se instala y la página se recarga sola, para no seguir usando la copia vieja.
// Además se busca una versión nueva cada 10 minutos y al volver a la pestaña.
const updateSW = registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}) }
    setInterval(check, 10 * 60e3)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
  },
})
void updateSW
applyTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
