/**
 * The deterministic simulation: same params + same input log → same hash,
 * whatever the frame rate, and the log survives a serialise/parse round trip.
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  decodeLog,
  decodeTrace,
  defaultParams,
  encodeLog,
  encodeTrace,
  fromBase64,
  LevelSim,
  LogFormatError,
  makeStreams,
  replay,
  streamRng,
  toBase64,
} from '../src/core/sim'
import { dcos, dexp, dlog, dpowAbs, dsin, dtanh } from '../src/core/sim/dmath'
import { HUMAN, PERFECT, playLevel } from '../scripts/simBot'

test('sfc32 streams are reproducible and independent', () => {
  const a = makeStreams(42)
  const b = makeStreams(42)
  const seqA = Array.from({ length: 20 }, () => a.chain())
  // Extra draws on another stream must not shift the chain stream.
  for (let i = 0; i < 50; i++) b.shooter()
  const seqB = Array.from({ length: 20 }, () => b.chain())
  assert.deepEqual(seqA, seqB)
  assert.notDeepEqual(seqA, Array.from({ length: 20 }, () => streamRng(43, 'chain')()))
  for (const v of seqA) assert.ok(v >= 0 && v < 1)
})

test('deterministic maths stays close to Math (and is pure arithmetic)', () => {
  for (let x = -20; x <= 20; x += 0.37) {
    assert.ok(Math.abs(dsin(x) - Math.sin(x)) < 1e-12, `sin ${x}`)
    assert.ok(Math.abs(dcos(x) - Math.cos(x)) < 1e-12, `cos ${x}`)
    assert.ok(Math.abs(dtanh(x / 4) - Math.tanh(x / 4)) < 1e-12, `tanh ${x}`)
    assert.ok(Math.abs(dexp(x / 2) - Math.exp(x / 2)) / Math.exp(x / 2) < 1e-12, `exp ${x}`)
  }
  for (let x = 0.001; x < 50; x *= 1.7) {
    assert.ok(Math.abs(dlog(x) - Math.log(x)) < 1e-12, `log ${x}`)
    assert.ok(Math.abs(dpowAbs(x, 0.42) - x ** 0.42) / x ** 0.42 < 1e-12, `pow ${x}`)
  }
})

test('same seed and inputs give the same run; replay reproduces it exactly', () => {
  for (const level of [1, 10, 13, 27]) {
    const params = defaultParams(level, 777 + level)
    const { rec } = playLevel(params, HUMAN, level)
    const summary = rec.sim.summary()
    const log = rec.log()
    const again = replay(params, log)
    assert.equal(again.summary.hash, summary.hash, `level ${level}`)
    assert.deepEqual(again.summary, summary)
    assert.equal(again.firstDesync, -1)
    // A second replay in the same process: no hidden module state.
    assert.equal(replay(params, log).summary.hash, summary.hash)
  }
})

test('log and trace survive the binary + base64 round trip', () => {
  const params = defaultParams(6, 99)
  const { rec } = playLevel(params, PERFECT, 6)
  const bytes = encodeLog(rec.log())
  const back = decodeLog(fromBase64(toBase64(bytes)))
  assert.deepEqual(back, rec.log())
  assert.equal(replay(params, back).summary.hash, rec.sim.summary().hash)
  const trace = rec.trace()
  assert.deepEqual(decodeTrace(encodeTrace(trace)), trace)
  // Compact: a whole level in about a kilobyte.
  assert.ok(bytes.length < 4096, `log is ${bytes.length} bytes`)
})

test('the parser rejects malformed logs', () => {
  const good = encodeLog(playLevel(defaultParams(1, 5), PERFECT, 1).rec.log())
  const bad = (bytes: Uint8Array, why: string): void => assert.throws(() => decodeLog(bytes), LogFormatError, why)
  bad(good.slice(0, good.length - 1), 'truncated')
  const magic = good.slice()
  magic[0] = 0
  bad(magic, 'magic')
  bad(new Uint8Array([...good, 0]), 'trailing')
  bad(new Uint8Array(60 * 1024), 'too large')
  assert.throws(() => fromBase64('not base64!'), LogFormatError)
})

test('two interleaved simulations do not affect each other', () => {
  const pa = defaultParams(10, 1)
  const pb = defaultParams(10, 2)
  const solo = playLevel(pa, PERFECT, 3).rec
  const a = new LevelSim(pa)
  const b = new LevelSim(pb)
  const log = solo.log()
  let i = 0
  while (a.tick < log.endTick) {
    while (i < log.records.length && log.records[i].tick === a.tick) a.apply(log.records[i++].input)
    a.step()
    b.step()
  }
  assert.equal(a.hash(), solo.sim.hash())
})

test('frame rate does not change the game (fixed tick accumulator)', () => {
  // Drive the same input timeline through different frame deltas, the way
  // GameScene.update does; inputs are applied at their tick.
  const params = defaultParams(23, 4242)
  const ref = playLevel(params, HUMAN, 9).rec
  const log = ref.log()
  const TICK_MS = 1000 / 60
  const run = (frame: () => number): number => {
    const sim = new LevelSim(params)
    let acc = 0
    let i = 0
    while (sim.tick < log.endTick) {
      acc += Math.min(frame(), 250)
      let steps = 0
      while (acc >= TICK_MS && steps < 8 && sim.tick < log.endTick) {
        while (i < log.records.length && log.records[i].tick === sim.tick) sim.apply(log.records[i++].input)
        sim.step()
        acc -= TICK_MS
        steps++
      }
      if (steps === 8) acc = Math.min(acc, TICK_MS)
    }
    while (i < log.records.length && log.records[i].tick === sim.tick) sim.apply(log.records[i++].input)
    return sim.hash()
  }
  let k = 0
  const want = ref.sim.hash()
  assert.equal(run(() => 1000 / 60), want, '60 Hz')
  assert.equal(run(() => 1000 / 144), want, '144 Hz')
  assert.equal(run(() => 1000 / 30), want, '30 Hz')
  assert.equal(run(() => (k++ % 7 === 0 ? 40 : 9)), want, 'jittery')
  assert.equal(run(() => (k++ % 200 === 0 ? 2000 : 16)), want, 'stalls')
})

test('illegal inputs are refused and counted, never crash', () => {
  const sim = new LevelSim(defaultParams(1, 3))
  assert.equal(sim.apply({ t: 'fire', ax: 0, ay: -800 }), true)
  // Inside the cooldown.
  assert.equal(sim.apply({ t: 'fire', ax: 0, ay: -800 }), false)
  assert.equal(sim.apply({ t: 'fire', ax: 1.5, ay: 2 }), false)
  assert.equal(sim.apply({ t: 'fire', ax: 1e9, ay: 0 }), false)
  assert.equal(sim.apply({ t: 'continue' }), false)
  assert.equal(sim.summary().illegalInputs, 4)
  // Fuzz: random inputs at random ticks.
  let seed = 7
  const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32)
  const types = ['fire', 'swap', 'continue', 'adBomb', 'power'] as const
  for (let n = 0; n < 5; n++) {
    const p = defaultParams(1 + n * 20, n)
    p.hero = ['lion', 'octopus', 'phoenix', 'owl', null][n]
    const s = new LevelSim(p)
    for (let t = 0; t < 3000 && !s.finished; t++) {
      if (rnd() < 0.2) {
        const kind = types[Math.floor(rnd() * types.length)]
        const ax = Math.round((rnd() - 0.5) * 4000)
        const ay = Math.round((rnd() - 0.5) * 4000)
        s.apply(kind === 'fire' || kind === 'power' ? { t: kind, ax, ay } : { t: kind })
      }
      s.step()
      s.drainEvents()
    }
  }
})

test('simulation code uses only deterministic operations', () => {
  const files = [
    ...readdirSync('src/core/sim').map((f) => join('src/core/sim', f)),
    ...readdirSync('src/core/powers').map((f) => join('src/core/powers', f)),
    'src/core/Polyline.ts',
    'src/core/mechanics.ts',
    'src/core/levels.ts',
    'src/core/config.ts',
    'src/core/rng.ts',
  ].filter((f) => statSync(f).isFile())
  const banned = /Math\.(random|sin|cos|tan|atan2?|hypot|pow|exp|log|cbrt|sinh|cosh|tanh|expm1|log1p|log2|log10)\b|\bDate\b|performance\.|setTimeout|setInterval|crypto\.|from 'phaser'|[\w)\]]\s*\*\*\s*[\w(]/
  for (const f of files) {
    readFileSync(f, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '').replace(/^\s*(\/\*\*|\*).*$/, '')
        assert.ok(!banned.test(code), `${f}:${i + 1}: ${line.trim()}`)
      })
  }
  // Chain.ts keeps a Math.random default for tests; the simulation always injects its stream.
  const chain = readFileSync('src/core/Chain.ts', 'utf8')
  assert.ok(!/Math\.(sin|cos|tan|atan2?|hypot|pow|exp|log)\b|[\w)\]]\s*\*\*\s*[\w(]/.test(chain))
})

test('the recorder keeps the same per-second score curve the server replay derives', () => {
  for (const [level, skill] of [[3, HUMAN], [50, HUMAN]] as const) {
    const params = defaultParams(level, 4242 + level)
    params.hero = 'lion'
    const { rec } = playLevel(params, skill, 1, 60 * 600)
    const r = replay(params, rec.log())
    assert.deepEqual(rec.timeline, r.timeline)
    assert.ok(r.timeline.length > 3)
  }
})
