/**
 * Every portal build compiles, and each one ships only its own SDK glue
 * (portal QA rejects builds that call into another portal's SDK).
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'

const MARKERS: Record<string, string> = {
  yandex: 'YaGames',
  crazygames: 'crazygames-sdk',
  poki: 'poki-sdk',
  telegram: 'telegram-web-app',
}

for (const target of ['none', 'yandex', 'crazygames', 'poki', 'telegram']) {
  test(`build target ${target} compiles and carries only its own SDK`, async () => {
    const out = mkdtempSync(join(tmpdir(), `marble-${target}-`))
    const prev = process.env.VITE_TARGET
    process.env.VITE_TARGET = target
    try {
      await build({ root: join(import.meta.dirname, '..', '..'), logLevel: 'silent', build: { outDir: out, emptyOutDir: true } })
      const js = readdirSync(join(out, 'assets'))
        .filter((f) => f.endsWith('.js'))
        .map((f) => readFileSync(join(out, 'assets', f), 'utf8'))
        .join('\n')
      assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes('./assets/'), 'relative asset paths for portal zips')
      for (const [t, marker] of Object.entries(MARKERS)) {
        assert.equal(js.includes(marker), t === target, `${target} build ${t === target ? 'lacks' : 'contains'} ${marker}`)
      }
    } finally {
      if (prev === undefined) delete process.env.VITE_TARGET
      else process.env.VITE_TARGET = prev
      rmSync(out, { recursive: true, force: true })
    }
  })
}
