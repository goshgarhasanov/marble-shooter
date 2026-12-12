/**
 * Browser smoke test (`npm run test:smoke`).
 *
 * Builds the self-hosted game (VITE_EXPOSE_GAME=1, so the page exposes
 * `window.__game`), serves it on loopback and drives headless Chromium over
 * the DevTools protocol (no Playwright dependency; Node's own WebSocket):
 *
 *   boot -> menu -> level 1 (real clicks fire marbles) -> menu -> shop ->
 *   world map -> Daily Tomb, with no uncaught page error anywhere, and the
 *   service worker registered (the offline/PWA build).
 *
 * Env: CHROMIUM (browser path, see scripts/browsers.ts), SMOKE_DIST (serve
 * an existing build instead of building), SMOKE_SHOTS (folder for a
 * screenshot per step). Exit code 1 on any failure.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { build } from 'vite'
import { chromiumPath } from './browsers'

const root = join(import.meta.dirname, '..')
const shots = process.env.SMOKE_SHOTS
if (shots) mkdirSync(shots, { recursive: true })

// ------------------------------------------------------------ build + serve

let dist = process.env.SMOKE_DIST
const ownDist = !dist
if (!dist) {
  dist = mkdtempSync(join(tmpdir(), 'marble-smoke-'))
  process.env.VITE_EXPOSE_GAME = '1'
  process.env.VITE_TARGET = 'none'
  delete process.env.VITE_SERVER
  await build({ root, logLevel: 'warn', build: { outDir: dist, emptyOutDir: true } })
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^(\.\.[/\\])+/, '')
  let file = join(dist!, path)
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!existsSync(file)) {
    res.statusCode = 404
    res.end('not found')
    return
  }
  res.setHeader('content-type', MIME[extname(file)] ?? 'application/octet-stream')
  res.end(readFileSync(file))
})
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`

// ------------------------------------------------------------ browser + CDP

const bin = chromiumPath()
if (!bin) {
  console.error('smoke: no Chromium found (set CHROMIUM)')
  process.exit(1)
}
const profile = mkdtempSync(join(tmpdir(), 'marble-smoke-profile-'))
const chrome = spawn(
  bin,
  [
    '--headless=new',
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    '--enable-unsafe-swiftshader',
    '--window-size=480,900',
    `--user-data-dir=${profile}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
)

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** Multiplier for every `until` timeout (env SMOKE_TIMEOUT_SCALE, default 1). */
const TIMEOUT_SCALE = Math.max(1, Number(process.env.SMOKE_TIMEOUT_SCALE) || 1)

async function devtoolsPort(): Promise<number> {
  const file = join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 200; i++) {
    if (existsSync(file)) {
      const port = Number(readFileSync(file, 'utf8').split('\n')[0])
      if (port > 0) return port
    }
    await wait(100)
  }
  throw new Error('Chromium did not open its DevTools port')
}

type Msg = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string } }

class Cdp {
  private seq = 0
  private readonly pending = new Map<number, { resolve: (r: Record<string, unknown>) => void; reject: (e: Error) => void }>()
  readonly errors: string[] = []
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data)) as Msg
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) p?.reject(new Error(msg.error.message))
        else p?.resolve(msg.result ?? {})
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = (msg.params as { exceptionDetails: { text: string; exception?: { description?: string } } }).exceptionDetails
        this.errors.push(d.exception?.description ?? d.text)
      }
    })
  }

  static async open(wsUrl: string): Promise<Cdp> {
    const ws = new WebSocket(wsUrl)
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve(), { once: true })
      ws.addEventListener('error', () => reject(new Error('CDP connection failed')), { once: true })
    })
    return new Cdp(ws)
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const id = ++this.seq
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }))
  }

  /** Evaluates an expression in the page (promises awaited) and returns its JSON value. */
  async eval<T = unknown>(expression: string): Promise<T> {
    const r = (await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })) as {
      result: { value?: T }
      exceptionDetails?: { text: string; exception?: { description?: string } }
    }
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value as T
  }

  async until(what: string, expression: string, timeoutMs = 30_000): Promise<void> {
    // CI runners have no GPU (software WebGL), so everything is several times
    // slower there: SMOKE_TIMEOUT_SCALE stretches every wait (CI sets 4).
    const end = Date.now() + timeoutMs * TIMEOUT_SCALE
    while (Date.now() < end) {
      if (await this.eval<boolean>(expression).catch(() => false)) return
      await wait(100)
    }
    // Say why: page errors so far, the renderer and the running scenes.
    const state = await this.eval<string>(
      `(() => { const g = window.__game; if (!g) return 'no game object';
        const r = g.renderer && g.renderer.type === 2 ? 'WEBGL' : 'CANVAS';
        return 'renderer ' + r + ', active scenes: ' + g.scene.getScenes(true).map((x) => x.sys.settings.key).join(', ') })()`,
    ).catch((e) => `state unavailable: ${e}`)
    await this.shot(`fail-${what.replace(/\W+/g, '-')}`).catch(() => undefined)
    throw new Error(`timed out waiting for ${what}\n  ${state}\n  page errors: ${this.errors.join(' | ') || 'none'}`)
  }

  async click(x: number, y: number): Promise<void> {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
    }
  }

  async shot(name: string): Promise<void> {
    if (!shots) return
    const r = (await this.send('Page.captureScreenshot', { format: 'png' })) as { data: string }
    writeFileSync(join(shots, `${name}.png`), Buffer.from(r.data, 'base64'))
  }

  close(): void {
    this.ws.close()
  }
}

// ------------------------------------------------------------ the run

const steps: string[] = []
let failed: string | null = null
let cdp: Cdp | null = null
try {
  const port = await devtoolsPort()
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()) as { webSocketDebuggerUrl: string }
  cdp = await Cdp.open(target.webSocketDebuggerUrl)
  await cdp.send('Runtime.enable')
  await cdp.send('Page.enable')
  await cdp.send('Page.navigate', { url })

  const game = 'window.__game'
  const active = (key: string): string => `!!${game} && ${game}.scene.isActive(${JSON.stringify(key)})`
  /** Starts scene `key` from whatever scene is running (as the game's own buttons do). */
  const go = (key: string, data = '{}'): Promise<unknown> =>
    cdp!.eval(`(() => { const g = ${game}; const s = g.scene.getScenes(true)[0]; s.scene.start(${JSON.stringify(key)}, ${data}); return true })()`)
  const settle = (): Promise<void> => wait(1500)

  await cdp.until('the menu', active('menu'), 60_000)
  await settle()
  await cdp.shot('1-menu')
  steps.push('menu')

  await cdp.until('the service worker', `navigator.serviceWorker.getRegistration().then((r) => !!r)`, 20_000)
  steps.push('service worker registered')

  // Level 1 the way the menu starts it (audio unlock, music, transition).
  await cdp.eval(`${game}.scene.getScene('menu').startGame(1)`)
  await cdp.until('level 1', `${active('game')} && !!${game}.scene.getScene('game').debugRun.rec`, 30_000)
  await wait(2500)
  // Real clicks on the upper half of the board: the first may close the
  // tutorial card, the others fire.
  const size = await cdp.eval<{ w: number; h: number }>('({ w: innerWidth, h: innerHeight })')
  for (let i = 0; i < 12; i++) {
    await cdp.click(size.w * (0.3 + 0.04 * i), size.h * 0.25)
    await wait(450)
  }
  // On a slow runner the sim advances fewer ticks per second: wait for the
  // level to actually run rather than trusting the fixed waits above.
  await cdp.until('level 1 to run 120 ticks', `${game}.scene.getScene('game').debugRun.rec.sim.tick >= 120`, 20_000)
  const played = await cdp.eval<{ tick: number; shots: number }>(
    `(() => { const s = ${game}.scene.getScene('game').debugRun.rec.sim; return { tick: s.tick, shots: s.shots } })()`,
  )
  await cdp.shot('2-level1')
  if (played.tick < 120) throw new Error(`level 1 did not run (tick ${played.tick})`)
  if (played.shots < 1) throw new Error('clicks fired no marble on level 1')
  steps.push(`level 1 (${played.shots} shots, ${played.tick} ticks)`)

  for (const [key, label] of [
    ['menu', 'back to the menu'],
    ['shop', 'shop'],
    ['levels', 'world map'],
    ['daily', 'Daily Tomb'],
  ] as const) {
    await go(key)
    await cdp.until(label, active(key), 20_000)
    await settle()
    await cdp.shot(`3-${key}`)
    steps.push(label)
  }

  if (cdp.errors.length) throw new Error(`page errors:\n  ${cdp.errors.join('\n  ')}`)
} catch (e) {
  failed = e instanceof Error ? e.message : String(e)
} finally {
  cdp?.close()
  chrome.kill('SIGTERM')
  server.close()
  await wait(500)
  rmSync(profile, { recursive: true, force: true })
  if (ownDist) rmSync(dist, { recursive: true, force: true })
}

for (const s of steps) console.log(`✓ ${s}`)
if (failed) {
  console.error(`✗ smoke: ${failed}`)
  process.exit(1)
}
console.log('smoke: ok')
process.exit(0)
