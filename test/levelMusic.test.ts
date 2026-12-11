import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compose, levelMusicParams, loopSeconds } from '../src/audio/levelMusic'
import { LEVEL_COUNT } from '../src/core/levels'
import { levelScene } from '../src/core/scenes'

const all = Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1)

test('music parameters are unique for all 100 levels', () => {
  const seen = new Map<string, number>()
  for (const n of all) {
    const p = levelMusicParams(n)
    const key = JSON.stringify([p.archetype, p.root, p.bpm, p.mode, p.lead, p.progressionA, p.progressionB, p.form])
    assert.ok(!seen.has(key), `level ${n} has the same music as level ${seen.get(key)}`)
    seen.set(key, n)
  }
})

test('every level plays a different melody', () => {
  const seen = new Map<string, number>()
  for (const n of all) {
    const s = compose(levelMusicParams(n))
    const melody = s.events
      .filter((e) => e.part === 'lead')
      .slice(0, 24)
      .map((e) => `${e.step}:${e.midi}`)
      .join(',')
    assert.ok(!seen.has(melody), `level ${n} melody repeats level ${seen.get(melody)}`)
    seen.set(melody, n)
  }
})

test('music follows the level scene', () => {
  for (const n of all) assert.equal(levelMusicParams(n).archetype, levelScene(n).archetype)
})

test('each piece is a 60-90 s loop with A/B sections and real content', () => {
  for (const n of all) {
    const p = levelMusicParams(n)
    const s = compose(p)
    const secs = loopSeconds(s)
    assert.ok(secs >= 55 && secs <= 95, `level ${n}: loop ${secs.toFixed(1)} s`)
    assert.ok(p.form.includes('A') && p.form.includes('B'), `level ${n}: form ${p.form}`)
    assert.ok(s.events.some((e) => e.part === 'lead'), `level ${n}: no melody`)
    assert.ok(s.events.some((e) => e.part === 'bass'), `level ${n}: no bass`)
    for (const e of s.events) {
      assert.ok(e.step >= 0 && e.step < s.totalSteps, `level ${n}: event outside the loop`)
      if (e.part !== 'drum' && e.part !== 'hot') assert.ok(e.midi >= 24 && e.midi <= 100, `level ${n}: note ${e.midi}`)
    }
  }
})

test('composition is deterministic', () => {
  assert.deepEqual(compose(levelMusicParams(7)), compose(levelMusicParams(7)))
})
