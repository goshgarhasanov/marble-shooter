import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeImpulse } from '../src/audio/master'
import { addTrauma, coinSemitones, decayTrauma, flashAlpha, hitStopMs, matchTrauma, punchZoom, shakeOffset } from '../src/game/juice/feel'
import { mapStops, nodeSize, settlePage, smoothPath } from '../src/game/worldMap/layout'
import { toneOfAccent } from '../src/game/gildedPaint'

test('impulse: pre-delay, normalised peak, decaying and darkening tail, decorrelated stereo', () => {
  const sr = 48000
  const [l, r] = makeImpulse(sr, { seconds: 2, preDelay: 0.02, seed: 5 })
  assert.equal(l.length, Math.floor(sr * 2.02))
  for (let i = 0; i < Math.floor(sr * 0.02); i++) assert.equal(l[i], 0)
  let peak = 0
  for (const d of [l, r]) for (const v of d) peak = Math.max(peak, Math.abs(v))
  assert.ok(Math.abs(peak - 0.9) < 1e-6)
  const energy = (d: Float32Array, a: number, b: number): number => {
    let e = 0
    for (let i = Math.floor(a * sr); i < Math.floor(b * sr); i++) e += d[i] * d[i]
    return e
  }
  // Tail decays: the last half-second holds far less energy than the first.
  assert.ok(energy(l, 1.5, 2.0) < energy(l, 0.1, 0.6) * 0.01)
  // Tail darkens: sample-to-sample differences (a high-frequency proxy)
  // shrink relative to the signal as it decays.
  const hf = (a: number, b: number): number => {
    let d = 0
    let s = 0
    for (let i = Math.floor(a * sr) + 1; i < Math.floor(b * sr); i++) {
      d += (l[i] - l[i - 1]) ** 2
      s += l[i] ** 2
    }
    return d / s
  }
  assert.ok(hf(1.2, 1.6) < hf(0.06, 0.3) * 0.5)
  // Left and right are different noise (stereo width).
  let corr = 0
  let nl = 0
  let nr = 0
  for (let i = sr * 0.1; i < sr * 0.5; i++) {
    corr += l[i] * r[i]
    nl += l[i] ** 2
    nr += r[i] ** 2
  }
  assert.ok(Math.abs(corr / Math.sqrt(nl * nr)) < 0.3)
})

test('juice curves: trauma clamps and decays, bigger combos feel bigger', () => {
  assert.equal(addTrauma(0.9, 0.5), 1)
  assert.equal(decayTrauma(0.1, 1), 0)
  assert.ok(matchTrauma(1, 3) < matchTrauma(3, 3))
  assert.ok(matchTrauma(10, 20) <= 0.75)
  assert.equal(hitStopMs(1, 3), 0)
  assert.ok(hitStopMs(2, 3) > 0 && hitStopMs(4, 3) > hitStopMs(2, 3))
  assert.ok(hitStopMs(20, 30) <= 120)
  assert.equal(flashAlpha(1), 0)
  assert.ok(flashAlpha(5) > flashAlpha(2))
  assert.equal(punchZoom(1), 1)
  assert.ok(punchZoom(9) <= 1.035)
  assert.ok(coinSemitones(3) > coinSemitones(0))
  // Shake is trauma²: half trauma gives at most a quarter of the amplitude.
  for (let t = 0; t < 2; t += 0.13) {
    const full = shakeOffset(1, t, 10)
    const half = shakeOffset(0.5, t, 10)
    assert.ok(Math.abs(half.x) <= Math.abs(full.x) * 0.25 + 1e-9)
    assert.ok(Math.abs(full.x) <= 10 && Math.abs(full.y) <= 10)
  }
  const still = shakeOffset(0, 1, 10)
  assert.ok(still.x === 0 && still.y === 0 && still.roll === 0)
})

test('world map: stops stay inside the map and keep their order', () => {
  for (const rect of [
    { x: 40, y: 200, w: 1800, h: 700 },
    { x: 10, y: 300, w: 800, h: 1300 },
  ]) {
    for (let chapter = 1; chapter <= 10; chapter++) {
      const stops = mapStops(rect, 11, chapter)
      assert.equal(stops.length, 11)
      for (const p of stops) {
        assert.ok(p.x >= rect.x && p.x <= rect.x + rect.w, `x in ${JSON.stringify(rect)}`)
        assert.ok(p.y >= rect.y && p.y <= rect.y + rect.h, `y in ${JSON.stringify(rect)}`)
      }
      const portrait = rect.h > rect.w
      for (let i = 1; i < stops.length; i++) assert.ok(portrait ? stops[i].y > stops[i - 1].y : stops[i].x > stops[i - 1].x)
      const size = nodeSize(stops, 1)
      assert.ok(size >= 34 && size <= 84)
      const road = smoothPath(stops, 10)
      assert.deepEqual(road[0], stops[0])
      assert.deepEqual(road[road.length - 1], stops[stops.length - 1])
    }
  }
})

test('world map: swipe settles by distance or flick, clamped to the pages', () => {
  assert.equal(settlePage(3, -10, 0, 1000, 10), 3)
  assert.equal(settlePage(3, -300, 0, 1000, 10), 4)
  assert.equal(settlePage(3, 300, 0, 1000, 10), 2)
  assert.equal(settlePage(3, -40, -0.9, 1000, 10), 4)
  assert.equal(settlePage(0, 500, 0, 1000, 10), 0)
  assert.equal(settlePage(9, -500, 0, 1000, 10), 9)
})

test('gilded buttons: legacy accents map to the expected inlaid stone', () => {
  assert.equal(toneOfAccent(0xf5d90a), 'lapis')
  assert.equal(toneOfAccent(0x30a46c), 'turquoise')
  assert.equal(toneOfAccent(0x46b37a - 0x1010), 'malachite')
  assert.equal(toneOfAccent(0xe5484d), 'carnelian')
  assert.equal(toneOfAccent(0x6a7ea6), 'lapis')
  assert.equal(toneOfAccent(0x808088), 'basalt')
  assert.equal(toneOfAccent(0x2fc8c8), 'turquoise')
})
