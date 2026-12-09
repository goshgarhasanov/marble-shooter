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
  server: { host: true, port: 5173 },
})
