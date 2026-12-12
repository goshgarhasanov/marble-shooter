/**
 * Golden replays: recorded runs must keep producing the recorded hash.
 * A change here means the game plays differently for the same inputs —
 * either a regression, or a deliberate change that needs a SIM_VERSION
 * bump (and `npx tsx scripts/golden.ts`), because the server replays old
 * tickets with the version they were issued for.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { decodeLog, fromBase64, replay, SIM_VERSION, type SimParams } from '../src/core/sim'

const golden = JSON.parse(readFileSync('test/replays/golden.json', 'utf8')) as {
  simVersion: number
  cases: Array<{ name: string; params: SimParams; log: string; hash: number }>
}

test('golden fixtures belong to the current SIM_VERSION', () => {
  assert.equal(golden.simVersion, SIM_VERSION, 'regenerate with: npx tsx scripts/golden.ts')
  assert.ok(golden.cases.length >= 12)
})

for (const c of golden.cases) {
  test(`golden replay: ${c.name}`, () => {
    const log = decodeLog(fromBase64(c.log))
    const r = replay(c.params, log)
    if (r.firstDesync >= 0) {
      assert.fail(
        `${c.name}: first diverging checkpoint #${r.firstDesync} (tick ${(r.firstDesync + 1) * 300}). ` +
          'Bump SIM_VERSION and regenerate the fixtures if the change is deliberate.',
      )
    }
    assert.equal(r.summary.hash, c.hash, `${c.name}: final hash changed (bump SIM_VERSION or fix the regression)`)
    assert.equal(r.summary.hash, log.finalHash)
  })
}
