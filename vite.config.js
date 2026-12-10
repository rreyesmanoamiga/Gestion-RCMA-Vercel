import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // 'prompt': la versión nueva queda en espera y el usuario decide cuándo
      // actualizar (aviso en PWAUpdatePrompt). Antes era 'autoUpdate' con
      // skipWaiting/clientsClaim: al publicar, la página se recargaba sola y quien
      // estaba capturando perdía lo que llevaba.
      registerType: 'prompt',
      injectRegister: 'auto',
      includeAssets: ['favicon.ico', 'logo.png'],
      manifest: {
        name: 'Sistema RCMA',
        short_name: 'RCMA',
        description: 'Coordinación de Obras y Mantenimiento',
        theme_color: '#0f172a',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        icons: [
          {
            src: 'logo.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'logo.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
      workbox: {
        // Límite de tamaño por archivo para precaché offline — el default de Workbox
        // es 2 MB, y el sistema ya lo superó. Se sube a 5 MB para dar margen de
        // crecimiento sin tener que tocar esto de nuevo pronto.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Cachear todos los assets del build
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Estrategia: intentar red primero, si falla usar caché
        runtimeCaching: [
          {
            // Lo que el colegio marca como realizado SIEMPRE se lee de la red.
            // Con NetworkFirst, si la conexión tardaba más de 5 s se mostraba la
            // copia guardada (de antes de marcar) y la actividad volvía a salir
            // pendiente al recargar la página.
            urlPattern: /^https:\/\/wwghvummkxekrenfgzsd\.supabase\.co\/rest\/v1\/maintenance_completions.*/i,
            handler: 'NetworkOnly',
          },
          {
            // Cachear llamadas a Supabase
            urlPattern: /^https:\/\/wwghvummkxekrenfgzsd\.supabase\.co\/rest\/v1\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-api-cache',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 7, // 7 días
              },
              networkTimeoutSeconds: 5,
            },
          },
          {
            // Cachear assets estáticos
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|ico)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'images-cache',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 días
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 3000,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
