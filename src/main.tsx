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
import './estx.css'
import { applyTheme } from './lib/useTheme'
import { iniciarAnalitica } from './lib/analitica'
import './i18n'
import App from './App.tsx'

// La app se guarda para funcionar sin conexión. Cuando hay una versión nueva,
// se instala y la página se recarga sola, para no seguir usando la copia vieja.
// Sin comprobaciones periódicas: la versión publicada se mira al arrancar y al volver a la app (useAutoUpdate).
registerSW({ immediate: true })
applyTheme()
iniciarAnalitica()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
