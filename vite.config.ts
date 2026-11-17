import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Tabiya',
        short_name: 'Tabiya',
        description: 'Entrena tu repertorio de aperturas y aprende de tus partidas',
        lang: 'es',
        theme_color: '#1f2937',
        background_color: '#111827',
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
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Nunca se cachean respuestas de Supabase: los datos privados no pasan por la caché del service worker.
        navigateFallbackDenylist: [/^\/auth/],
      },
    }),
  ],
})
