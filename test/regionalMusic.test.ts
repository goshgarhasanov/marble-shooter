import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compose, levelMusicParams, loopSeconds, musicParams } from '../src/audio/levelMusic'
import { WORLDS, WORLD_VARIANTS } from '../src/core/events'

const VOICES: Record<string, readonly string[]> = {
  istanbul: ['ney', 'oud'],
  baku: ['tar', 'kamancha'],
  moscow: ['balalaika', 'bell'],
}

test('each regional world has its own instruments, and every variant its own tune', () => {
  const seen = new Set<string>()
  for (const w of WORLDS) {
    for (let v = 0; v < WORLD_VARIANTS; v++) {
      const p = musicParams(w, v)
      const s = compose(p)
      const loop = loopSeconds(s)
      assert.ok(loop > 40 && loop < 120, `${w}/${v} loop ${loop}`)
      assert.ok(VOICES[w].includes(p.lead), `${w}/${v} leads with ${p.lead}`)
      const melody = s.events.filter((e) => e.part === 'lead').slice(0, 24).map((e) => `${e.step}:${e.midi}`).join(',')
      assert.ok(!seen.has(melody), `${w}/${v} repeats a melody`)
      seen.add(melody)
    }
  }
})

test('makam and mugham modes use quarter tones; the campaign mapping is unchanged', () => {
  const micro = (w: (typeof WORLDS)[number]) =>
    [0, 1, 2].some((v) => compose(musicParams(w, v)).events.some((e) => !Number.isInteger(e.midi)))
  assert.ok(micro('istanbul'))
  assert.ok(micro('baku'))
  // Campaign levels never pick up a regional world's music.
  for (let n = 1; n <= 100; n++) assert.ok(!(WORLDS as readonly string[]).includes(levelMusicParams(n).archetype), `level ${n}`)
})
