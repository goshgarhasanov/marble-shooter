import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Single source of truth for the version: package.json.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

/** Where the dev/preview proxy sends /api: the local API, port from API_PORT (default 8787). */
function apiTarget(): string {
  return `http://127.0.0.1:${process.env.API_PORT || '8787'}`
}

/** Dev server bind address: localhost unless VITE_LAN=1. */
export function devHost(env: Record<string, string | undefined> = process.env): string | boolean {
  return env.VITE_LAN === '1' ? true : 'localhost'
}

export default defineConfig({
  // Portals (Poki / CrazyGames) serve the game from a subfolder.
  // With absolute paths the build does not work there.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'es2022',
    // Fonts are never inlined as data: URLs (the nginx CSP has font-src 'self').
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined),
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        // Keep Phaser in its own chunk: when game code changes, the browser
        // cache does not download the engine again.
        manualChunks: { phaser: ['phaser'] },
      },
    },
  },
  // Server mode (`npm run api:dev` + VITE_SERVER=1): same-origin /api, so
  // the session cookie stays SameSite=Strict and no CORS is ever needed.
  // The dev server answers this machine only; opt in to the LAN (testing on
  // a phone) with VITE_LAN=1 npm run dev, or npm run dev -- --host.
  server: { host: devHost(), port: 5173, proxy: { '/api': apiTarget() } },
  preview: { proxy: { '/api': apiTarget() } },
})
