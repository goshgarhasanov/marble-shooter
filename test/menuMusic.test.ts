import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BARS, LOOP_SECONDS, ROOT, SCALE, SECTIONS, degreeToMidi, melodyFor, oudFor } from '../src/audio/menuMusic'

const inScale = (midi: number): boolean => SCALE.includes((((midi - ROOT) % 12) + 12) % 12)

test('menu theme loops every 60-90 seconds and the sections fill the loop', () => {
  assert.ok(LOOP_SECONDS >= 60 && LOOP_SECONDS <= 90, `loop is ${LOOP_SECONDS}s`)
  assert.equal(SECTIONS.length * 4, BARS)
  for (const s of SECTIONS) assert.equal(s.chords.length, 4)
})

test('every melody, oud and chord note stays in the double harmonic scale', () => {
  for (let loop = 0; loop < 6; loop++) {
    SECTIONS.forEach((s, i) => {
      for (const n of melodyFor(loop, i)) {
        assert.ok(inScale(degreeToMidi(n.degree)), `melody ${n.degree}`)
        assert.ok(n.step >= 0 && n.step < 64 && n.len > 0)
      }
      s.chords.forEach((chord, bar) => {
        for (const d of chord) assert.ok(inScale(degreeToMidi(d)))
        for (const n of oudFor(loop, i * 4 + bar, chord[0])) {
          assert.ok(inScale(degreeToMidi(n.degree)))
          assert.ok(n.step >= 0 && n.step < 16)
        }
      })
    })
  }
})

test('the theme varies from loop to loop but is deterministic per loop', () => {
  const sig = (loop: number): string =>
    SECTIONS.map((_, i) => melodyFor(loop, i).map((n) => `${n.step}:${n.degree}`).join(',')).join('|')
  assert.equal(sig(3), sig(3))
  const distinct = new Set([0, 1, 2, 3, 4].map(sig))
  assert.ok(distinct.size >= 4, `only ${distinct.size} distinct loops`)
})

test('the scale is double harmonic: two augmented seconds', () => {
  const steps = SCALE.map((v, i) => (SCALE[(i + 1) % SCALE.length] - v + 12) % 12)
  assert.deepEqual(steps, [1, 3, 1, 2, 1, 3, 1])
})
