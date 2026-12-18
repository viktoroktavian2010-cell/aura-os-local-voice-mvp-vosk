import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/',
  build: { outDir: 'dist' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['aura-mark.svg'],
      manifest: {
        name: 'Obsidian Gold — Aura OS',
        short_name: 'Aura OS',
        description: 'Автономная персональная цифровая экосистема',
        lang: 'ru',
        theme_color: '#050507',
        background_color: '#050507',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [{ src: '/aura-mark.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,webmanifest,mp4,jpg,mp3}'],
        navigateFallback: 'index.html',
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024, // the lazy vosk chunk is ~5.8 MB
        runtimeCaching: [{
          // Vosk models (45-75 MB) are cached on first use, never precached.
          urlPattern: ({ url }) => url.pathname.includes('/models/') && url.pathname.endsWith('.tar.gz'),
          handler: 'CacheFirst',
          options: { cacheName: 'aura-vosk-models', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 4 } }
        }]
      }
    })
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: ['.manus.computer']
  },
  preview: { host: '0.0.0.0', port: 4173, strictPort: true, allowedHosts: ['.manus.computer'] }
});
