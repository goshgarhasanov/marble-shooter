import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Single source of truth for the version: package.json.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  // Portallar (Poki / CrazyGames) oyunu bir alt klasörden servis eder.
  // Mutlak yol kullanırsan build orada çalışmaz.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'es2022',
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        // Phaser'ı ayrı chunk'ta tut: oyun kodu değiştiğinde tarayıcı
        // önbelleği motoru yeniden indirmesin.
        manualChunks: { phaser: ['phaser'] },
      },
    },
  },
  // Server mode (`npm run api:dev` + VITE_SERVER=1): same-origin /api, so
  // the session cookie stays SameSite=Strict and no CORS is ever needed.
  server: { host: true, port: 5173, proxy: { '/api': 'http://127.0.0.1:8787' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8787' } },
})
