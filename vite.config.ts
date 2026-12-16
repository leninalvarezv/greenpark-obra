import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // El manifest ya existe en public/manifest.webmanifest (y su <link> en index.html): no lo tocamos.
      manifest: false,
      registerType: 'autoUpdate',
      includeAssets: ['icon-192.png', 'icon-512.png', 'logo.png'],
      workbox: {
        // Para que la app abra sin red: deja todo el "cascarón" (html, js, css, iconos) guardado en el teléfono.
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        navigateFallback: './index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: { cacheName: 'fuentes', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
  base: './',
})
