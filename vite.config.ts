import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  build: { target: 'safari16', chunkSizeWarningLimit: 1500 },
  plugins: [react(), VitePWA({
    registerType: 'prompt',
    manifest: { name: 'Macros', short_name: 'Macros', start_url: '/', scope: '/', display: 'standalone', background_color: '#111312', theme_color: '#111312',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] },
    workbox: { globPatterns: ['**/*.{js,css,html,png}'], maximumFileSizeToCacheInBytes: 4e6, cleanupOutdatedCaches: true },
  })],
})
