import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterLoad } from '../src/afterLoad'

/**
 * Client fixes from the v0.17 review (bugs.md / code.md): each test pins
 * one regression.
 */

test('afterLoad: runs at once when the page already loaded (the service worker registers)', () => {
  let ran = 0
  let listened = 0
  afterLoad(() => ran++, { readyState: 'complete' }, { addEventListener: () => listened++ } as never)
  assert.equal(ran, 1)
  assert.equal(listened, 0)
})

test('afterLoad: waits for load while the page is still loading', () => {
  let ran = 0
  let handler: (() => void) | null = null
  afterLoad(() => ran++, { readyState: 'interactive' }, {
    addEventListener: (type: string, fn: () => void) => {
      assert.equal(type, 'load')
      handler = fn
    },
  } as never)
  assert.equal(ran, 0)
  handler!()
  assert.equal(ran, 1)
})

test('audio lifecycle: visibilitychange + pagehide (bfcache) still restarts the music on return', async () => {
  const { makeLifecycle } = await import('../src/audio/lifecycle')
  const music = { isPlaying: true, starts: 0, start() { this.starts++; this.isPlaying = true } }
  const menuMusic = { isPlaying: false, starts: 0, start() { this.starts++ } }
  const audio = {
    music,
    menuMusic,
    stopAll() { music.isPlaying = false },
    engine: { suspend() {}, unlock() {} },
  }
  const lc = makeLifecycle(audio as never, () => undefined)
  lc.hide() // visibilitychange(hidden)
  lc.hide() // pagehide: the music is already stopped
  lc.show() // pageshow
  assert.equal(music.starts, 1)
  assert.equal(menuMusic.starts, 0)
  lc.show() // visibilitychange(visible) right after: no second start
  assert.equal(music.starts, 1)
})

// ------------------------------------------------------------ canonical board (bugs.md HIGH-3)

test('the board is the same on every screen: an old client squash changes nothing', async () => {
  const { defaultParams, LevelSim } = await import('../src/core/sim/LevelSim')
  const { CANON_SQUASH32 } = await import('../src/core/sim/paths')
  const { playLevel, HUMAN } = await import('../scripts/simBot')
  for (const level of [1, 46, 65]) {
    const base = defaultParams(level, 4242)
    assert.equal(base.squash32, CANON_SQUASH32)
    const lengths = (sq: number) => new LevelSim({ ...base, squash32: sq }).paths.map((p) => Math.round(p.length))
    assert.deepEqual(lengths(16), lengths(61), `level ${level}`)
    const portrait = playLevel({ ...base, squash32: 16 }, HUMAN, 3)
    const desktop = playLevel({ ...base, squash32: 61 }, HUMAN, 3)
    assert.equal(portrait.rec.sim.hash(), desktop.rec.sim.hash(), `level ${level}`)
    assert.equal(portrait.result, desktop.result)
  }
})

test('the Daily Tomb and event boards do not depend on the device', async () => {
  const { tombParams } = await import('../src/core/tomb')
  const { CANON_SQUASH32 } = await import('../src/core/sim/paths')
  assert.equal(tombParams('2026-12-12', 99).squash32, CANON_SQUASH32)
})

// ------------------------------------------------------------ Anubis judgement clamp (known item)

test('Anubis judgement never shoves a short or young chain into the start tunnel', async () => {
  const { judgement } = await import('../src/core/powers/strikes')
  const { TUNING } = await import('../src/core/powers/tuning')
  const board = (d: number, length = 2000) => ({ tracks: [{ length, segments: [{ balls: [{ d }] }] }] })
  const cast = (d: number, length?: number) =>
    (judgement({ rt: { magnitude: 25 }, board: board(d, length) } as never) as { effects: Array<{ distance: number }> }).effects[0].distance
  // Near the hole: the full 25% of the track.
  assert.equal(cast(1800), 500)
  // Just out of the start: at most 35% of the way the front came; it stays on the track.
  assert.equal(cast(200), (200 * TUNING.judgementMaxShare) / 100)
  assert.ok(200 - cast(200) > 0)
  // Nothing visible yet: no push.
  assert.equal(cast(-50), 0)
})

// ------------------------------------------------------------ golden marble pays coins (known item)

test('the golden marble pays coins, the same on the device and on the server', async () => {
  const { levelCoinReward } = await import('../src/core/powers')
  const { FROG_POWER, BALANCE } = await import('../src/core')
  const base = { coinsCollected: 2, cleared: true, level: 10 }
  const without = levelCoinReward({ ...base, goldenPopped: 0 }, FROG_POWER, 0)
  const withGold = levelCoinReward({ ...base, goldenPopped: 1 }, FROG_POWER, 0)
  assert.equal(withGold - without, BALANCE.economy.goldenCoins)
  assert.ok(BALANCE.economy.goldenCoins > 0)
  // A forged count never pays more than one golden marble.
  assert.equal(levelCoinReward({ ...base, goldenPopped: 5 }, FROG_POWER, 0), withGold)
})

test('the simulation counts the golden marble in its summary', async () => {
  const { defaultParams, LevelSim } = await import('../src/core/sim/LevelSim')
  const { playLevel, PERFECT } = await import('../scripts/simBot')
  let seen = false
  for (let seed = 1; seed < 40 && !seen; seed++) {
    const p = defaultParams(20, seed)
    p.golden = true
    const { rec } = playLevel(p, PERFECT, seed)
    const events: string[] = []
    const replayed = new LevelSim(p)
    const log = rec.log()
    let i = 0
    for (;;) {
      while (i < log.records.length && log.records[i].tick === replayed.tick) replayed.apply(log.records[i++].input)
      for (const e of replayed.drainEvents()) events.push(e.e)
      if (replayed.tick >= log.endTick) break
      replayed.step()
    }
    const golden = events.includes('golden')
    if (!golden) assert.equal(rec.sim.summary().goldenPopped, 0)
    if (golden && rec.sim.attempt === 0) {
      assert.equal(rec.sim.summary().goldenPopped, 1)
      seen = true
    }
  }
  assert.ok(seen, 'a run that pops the golden marble')
})
