/**
 * Cross-engine determinism check (`npm run test:engines`).
 *
 * Bundles the simulation with the golden replay fixtures, serves it on a
 * loopback port and replays every fixture inside REAL browser engines —
 * Playwright's Chromium build and Firefox — then compares each hash with
 * Node's (= the server's). jsdom would prove nothing: it is Node's V8.
 *
 * Browsers are launched headless from their binaries (env CHROMIUM /
 * FIREFOX override the paths). Exit code 1 on any mismatch.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import { decodeLog, fromBase64, replay, type SimParams } from '../src/core/sim'

const golden = JSON.parse(readFileSync('test/replays/golden.json', 'utf8')) as {
  cases: Array<{ name: string; params: SimParams; log: string; hash: number }>
}
const node: Record<string, number> = {}
for (const c of golden.cases) node[c.name] = replay(c.params, decodeLog(fromBase64(c.log))).summary.hash

function chromiumPath(): string | null {
  if (process.env.CHROMIUM) return process.env.CHROMIUM
  const root = join(homedir(), '.cache/ms-playwright')
  if (!existsSync(root)) return null
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
  for (const d of dirs) {
    for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
      const p = join(root, d, sub)
      if (existsSync(p)) return p
    }
  }
  return null
}

function firefoxPath(): string | null {
  if (process.env.FIREFOX) return process.env.FIREFOX
  for (const p of ['/usr/bin/firefox', '/usr/local/bin/firefox', '/snap/bin/firefox']) if (existsSync(p)) return p
  return null
}

function firefoxProfileRoot(): string {
  const snap = join(homedir(), 'snap/firefox/common')
  return existsSync(snap) ? snap : tmpdir()
}

const bundle = await build({
  entryPoints: ['test/engines/entry.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  loader: { '.json': 'json' },
})
const js = bundle.outputFiles[0].text
const html = `<!doctype html><meta charset="utf-8"><title>engines</title><script>${js}</script>`

let waiting: ((r: { ua: string; hashes: Record<string, number> }) => void) | null = null
const server = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/result') {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      res.end('ok')
      waiting?.(JSON.parse(body))
    })
    return
  }
  res.setHeader('content-type', 'text/html')
  res.end(html)
})
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
const port = (server.address() as { port: number }).port
const url = `http://127.0.0.1:${port}/`

async function run(name: string, bin: string | null, args: (profile: string) => string[], profileRoot = tmpdir()): Promise<boolean | null> {
  if (!bin) {
    console.log(`- ${name}: not installed, skipped`)
    return null
  }
  mkdirSync(profileRoot, { recursive: true })
  const profile = mkdtempSync(join(profileRoot, 'engines-'))
  const got = new Promise<{ ua: string; hashes: Record<string, number> }>((resolve, reject) => {
    waiting = resolve
    setTimeout(() => reject(new Error('timeout')), 90_000)
  })
  const child = spawn(bin, args(profile), { stdio: 'ignore' })
  try {
    const r = await got
    let ok = true
    for (const [k, v] of Object.entries(node)) {
      if (r.hashes[k] !== v) {
        ok = false
        console.log(`  MISMATCH ${k}: node ${v} vs ${name} ${r.hashes[k]}`)
      }
    }
    console.log(`${ok ? '✓' : '✗'} ${name}: ${Object.keys(r.hashes).length} replays — ${r.ua}`)
    return ok
  } finally {
    child.kill('SIGTERM')
    setTimeout(() => rmSync(profile, { recursive: true, force: true }), 1500)
  }
}

const results = [
  await run('Chromium', chromiumPath(), (p) => ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${p}`, url]),
  // The Ubuntu Firefox is a snap: it can only see non-hidden folders under ~/snap.
  await run('Firefox', firefoxPath(), (p) => ['--headless', '--no-remote', '--profile', p, url], firefoxProfileRoot()),
]
server.close()
const ran = results.filter((r) => r !== null)
console.log(`node ${process.version}: ${Object.keys(node).length} golden replays`)
if (ran.length === 0 || ran.some((r) => !r)) process.exit(1)
process.exit(0)
