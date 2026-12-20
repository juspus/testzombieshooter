import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  // Bridge Vercel's build-time VERCEL_ENV ('production' | 'preview' | 'development')
  // into client code so debug-only features can check it at runtime.
  define: {
    'import.meta.env.VITE_VERCEL_ENV': JSON.stringify(process.env.VERCEL_ENV || 'development'),
    // Ads kill switch (src/main.jsx loads src/ads/index.js only when it is set): always defined, so a build without a
    // client id folds the ads import away at build time (vite leaves an unset VITE_ variable as a runtime lookup).
    'import.meta.env.VITE_ADSENSE_CLIENT': JSON.stringify(loadEnv(mode, process.cwd(), 'VITE_').VITE_ADSENSE_CLIENT || ''),
  },
  plugins: [
    react(),
    VitePWA({
      // Auto-install the updated service worker without asking the user
      registerType: 'autoUpdate',

      // Don't generate a new manifest — we already have public/manifest.webmanifest
      // and index.html already links to it.
      manifest: false,

      // Cache everything the build emits (the skybox is a canvas texture, no file)
      workbox: {
        // Pre-cache all build output (JS chunks, CSS, HTML, images, fonts)
        globPatterns: ['**/*.{js,css,html,png,jpg,jpeg,webp,svg,ico,woff,woff2,wasm}'],

        // Runtime caching for anything not covered by the pre-cache list
        runtimeCaching: [
          {
            // Large static assets (textures, models) — serve from cache, refresh in bg
            urlPattern: /\.(?:png|jpg|jpeg|webp|svg|wasm)$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'static-assets',
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
              },
            },
          },
          {
            // JS / CSS chunks — cache-first so the game starts instantly offline
            urlPattern: /\.(?:js|css)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'code-chunks',
              expiration: {
                maxEntries: 120,
                maxAgeSeconds: 7 * 24 * 60 * 60, // 7 days
              },
            },
          },
        ],

        // Don't block the install step while warming up the runtime cache
        skipWaiting: true,
        clientsClaim: true,
      },

      // Keep the SW inactive in dev so hot-reload works normally
      devOptions: {
        enabled: false,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // Stable vendor chunks: they only change when the dependency does, so they stay
        // cached across deploys. peerjs / supabase are dynamic imports, split by Rollup.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          // drei (and three-stdlib) are used only by the /?models playground: left to Rollup so they ride
          // with that lazy chunk instead of weighing down vendor-three for every player.
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react'
          if (/node_modules\/(three|@react-three\/fiber|its-fine|react-reconciler|suspend-react|zustand)\//.test(id)) return 'vendor-three'
          return undefined
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.js'],
    // .claude/worktrees holds agent checkouts of this repo; don't run their copies
    exclude: ['**/node_modules/**', '**/dist/**', '.claude/**'],
    globals: true,
  },
}))
