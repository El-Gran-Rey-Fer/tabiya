// Vite build settings: React plugin, installable offline app (PWA) and the version label shown in Settings.
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { numeroDePr } from './src/lib/versionPr.js'

// Entrada automática con la cuenta de prueba, solo en las vistas previas de Vercel.
// Las variables no llevan el prefijo VITE_, así que Vite nunca las mete en el
// código por su cuenta: solo entran aquí, y solo si VERCEL_ENV es "preview".
// En la app publicada (VERCEL_ENV = "production") esto vale siempre null.
const env = process.env
const testLogin =
  env.VERCEL_ENV === 'preview' && env.TEST_EMAIL && env.TEST_PASSWORD
    ? { email: env.TEST_EMAIL.trim(), password: env.TEST_PASSWORD }
    : null

// Versión visible en Ajustes y que va con cada comentario.
// En producción, el número de la última PR mergeada (el commit de squash
// acaba en "(#38)" o "(PR 38)") -> "v0.38". En las vistas previas, el número de su PR (v0.87), o la rama si no lo hay. En local, "local".
const pr = env.VERCEL_GIT_COMMIT_MESSAGE ? numeroDePr(env.VERCEL_GIT_COMMIT_MESSAGE) : undefined
const sha = env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7)
const version =
  env.VERCEL_ENV === 'production' && pr ? `v0.${pr}`
  : env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_PULL_REQUEST_ID ? `v0.${env.VERCEL_GIT_PULL_REQUEST_ID}`
  : env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF ? `vista previa: ${env.VERCEL_GIT_COMMIT_REF}`
  : sha ?? 'local'

export default defineConfig({
  define: { __TEST_LOGIN__: JSON.stringify(testLogin), __APP_VERSION__: JSON.stringify(version), __APP_SHA__: JSON.stringify(env.VERCEL_GIT_COMMIT_SHA ?? null) },
  plugins: [
    react(),
    // version.json con el commit publicado: las pruebas automáticas esperan a que
    // la vista previa sirva este commit antes de empezar.
    {
      name: 'version-json',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ sha: env.VERCEL_GIT_COMMIT_SHA ?? null, version }) })
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // se registra en main.tsx
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'logo.png'],
      manifest: {
        name: 'Tabiya',
        short_name: 'Tabiya',
        description: 'Entrena tu repertorio de aperturas y aprende de tus partidas',
        lang: 'es',
        theme_color: '#f3ecd4',
        background_color: '#f3ecd4',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // La app completa queda en caché para funcionar sin conexión.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wav}'],
        // Nunca se cachean respuestas de Supabase: los datos privados no pasan por la caché del service worker.
        navigateFallbackDenylist: [/^\/auth/, /^\/_vercel\//],
      },
    }),
  ],
})
