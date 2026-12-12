/**
 * Where the headless browsers live (scripts/engines.ts, scripts/smoke.ts).
 * Env CHROMIUM / FIREFOX override; then Playwright's cache; then the
 * system install (GitHub's Ubuntu runners ship Chrome and Firefox).
 */
import { existsSync, readdirSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

export function chromiumPath(): string | null {
  if (process.env.CHROMIUM) return process.env.CHROMIUM
  const root = join(homedir(), '.cache/ms-playwright')
  if (existsSync(root)) {
    const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
    for (const d of dirs) {
      for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const p = join(root, d, sub)
        if (existsSync(p)) return p
      }
    }
  }
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) if (existsSync(p)) return p
  return null
}

export function firefoxPath(): string | null {
  if (process.env.FIREFOX) return process.env.FIREFOX
  for (const p of ['/usr/bin/firefox', '/usr/local/bin/firefox', '/snap/bin/firefox']) if (existsSync(p)) return p
  return null
}

/** The Ubuntu Firefox is a snap: it can only see non-hidden folders under ~/snap. */
export function firefoxProfileRoot(): string {
  const snap = join(homedir(), 'snap/firefox/common')
  return existsSync(snap) ? snap : tmpdir()
}
