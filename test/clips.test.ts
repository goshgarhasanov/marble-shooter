/**
 * Shareable clips: highlight detection, clip timing and format choice,
 * the "My best moments" store and the WebM duration fix. Everything here
 * is pure; the browser half (rendering, MediaRecorder) is verified
 * headless, see docs/screenshots/clips/.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CLIP,
  EPIC_SCORE,
  HL,
  HighlightTracker,
  MOMENTS_MAX,
  addMoment,
  aimSlice,
  clipFileName,
  clipPhase,
  clipWindow,
  detectHighlights,
  extensionOf,
  framingZoom,
  loadMoments,
  makeMoment,
  patchMoment,
  pickMime,
  pickTop,
  scoreOf,
  validMoment,
  type Highlight,
  type KeyValueStore,
} from '../src/core/clips'
import { fixWebmDuration, webmDurationMs } from '../src/core/clips/webm'
import { AIM_UNIT, LevelSim, Recorder, defaultParams, encodeLog, toBase64, type SimEvent } from '../src/core/sim'
import { levelSpec } from '../src/core/levels'
import { HUMAN, PERFECT, playLevel } from '../scripts/simBot'
import { clipLocales } from '../src/i18n/clips'

// ------------------------------------------------------------ helpers

/** A stand-in simulation for exact, hand-written event sequences. */
function fakeSim(): LevelSim & { distance: number } {
  const f = {
    tick: 0,
    attempt: 0,
    attemptStart: 0,
    phase: 'play',
    listener: null as ((e: SimEvent) => void) | null,
    distance: 300,
    cfg: { spacing: 30 },
    chain: {
      ballCount: 20,
      get distanceToEnd() {
        return f.distance
      },
    },
  }
  return f as unknown as LevelSim & { distance: number }
}

const at = { x: 0, y: 0 }
const match = (combo: number, count = 3): SimEvent => ({ e: 'match', track: 0, points: [], color: 1, combo, at, gain: 100, count })

/** Plays until the chain is `wake` marbles from the hole, then plays well: a near save. */
function saviourRun(level: number, seed: number, wake: number, limit = 3400): Recorder {
  const rec = new Recorder(defaultParams(level, seed))
  const sim = rec.sim
  let awake = false
  while (!sim.finished && sim.tick < limit) {
    const m = sim.chain.ballCount ? sim.chain.distanceToEnd / sim.cfg.spacing : 99
    if (!awake && m <= wake && sim.tick > 200) awake = true
    if (awake && sim.canFire) {
      let best: { x: number; y: number; sc: number } | null = null
      for (const c of sim.chain.chains) {
        for (const seg of c.segments) {
          seg.balls.forEach((b, i) => {
            if (b.d < 0 || b.color !== sim.currentColor) return
            let n = 1
            for (let k = i - 1; k >= 0 && seg.balls[k].color === b.color; k--) n++
            for (let k = i + 1; k < seg.balls.length && seg.balls[k].color === b.color; k++) n++
            const p = c.pointOf(b)
            const sc = Math.min(n, 3) * 1000 + b.d
            if (!best || sc > best.sc) best = { ...p, sc }
          })
        }
      }
      if (best) {
        const b = best as { x: number; y: number }
        rec.apply({ t: 'fire', ax: Math.round((b.x - sim.frog.x) * AIM_UNIT), ay: Math.round((b.y - sim.frog.y) * AIM_UNIT) })
      }
    }
    rec.step()
    sim.drainEvents()
  }
  return rec
}

function memStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

const H = (o: Partial<Highlight>): Highlight => ({ kind: 'combo', tick: 600, from: 560, to: 650, attempt: 0, floor: 0, score: 300, value: 3, at: null, ...o })

// ------------------------------------------------------------ detection

test('a save: danger, a match, then the chain pushed back', () => {
  const sim = fakeSim()
  const tr = new HighlightTracker().attach(sim)
  sim.tick = 100
  sim.distance = 30 * 2.5 // 2.5 marbles from the hole
  tr.afterStep(sim)
  sim.tick = 130
  sim.listener?.(match(1, 4))
  for (let t = 131; t < 160; t++) {
    sim.tick = t
    sim.distance = 30 * (2.5 + (t - 130))
    tr.afterStep(sim)
  }
  const saves = tr.all().filter((h) => h.kind === 'nearSave')
  assert.equal(saves.length, 1)
  assert.equal(saves[0].value, 2, 'floor of the closest approach')
  assert.equal(saves[0].tick, 130, 'the moment is the saving match')
  assert.equal(saves[0].from, 100)
  assert.ok(saves[0].to >= 130)
})

test('a lost life is not a save', () => {
  const sim = fakeSim()
  const tr = new HighlightTracker().attach(sim)
  sim.tick = 100
  sim.distance = 30
  tr.afterStep(sim)
  sim.listener?.({ e: 'lifeLost', reason: 'hole', lives: 2 })
  sim.tick = 300
  sim.distance = 900
  tr.afterStep(sim)
  assert.equal(tr.all().filter((h) => h.kind === 'nearSave').length, 0)
})

test('clearing the board while in danger is a save', () => {
  const sim = fakeSim()
  const tr = new HighlightTracker().attach(sim)
  sim.tick = 50
  sim.distance = 30 * 1.2
  tr.afterStep(sim)
  sim.tick = 80
  sim.listener?.({ e: 'win', bonus: 25 })
  const kinds = tr.all().map((h) => h.kind)
  assert.deepEqual(kinds.sort(), ['nearSave', 'win'])
})

test('a chain reaction is one combo highlight at its top', () => {
  const sim = fakeSim()
  const tr = new HighlightTracker().attach(sim)
  sim.tick = 100
  sim.listener?.(match(1))
  sim.tick = 140
  sim.listener?.(match(2))
  sim.tick = 190
  sim.listener?.(match(3, 5))
  // Far later: a new burst.
  sim.tick = 900
  sim.listener?.(match(1))
  const combos = tr.all().filter((h) => h.kind === 'combo')
  assert.equal(combos.length, 1)
  assert.equal(combos[0].value, 3)
  assert.equal(combos[0].tick, 190)
  assert.equal(combos[0].from, 100 - HL.lead)
  assert.equal(combos[0].score, scoreOf('combo', 3, 11))
})

test('gap shots, hero powers and the guardian are highlights; small ones are not', () => {
  const sim = fakeSim()
  const tr = new HighlightTracker().attach(sim)
  sim.tick = 200
  sim.listener?.({ e: 'insert', at, color: 1, ballId: 3, gaps: 2, gapBonus: 100 })
  sim.listener?.({ e: 'insert', at, color: 1, ballId: 4, gaps: 0, gapBonus: 0 })
  sim.tick = 500
  sim.listener?.({ e: 'heroPop', by: 'roar' as never, points: Array.from({ length: 9 }, () => at), colors: [], gain: 10 })
  sim.listener?.({ e: 'heroPop', by: 'roar' as never, points: [at, at], colors: [], gain: 10 })
  sim.tick = 900
  sim.listener?.({ e: 'bossDead', points: [at], color: 1, gain: 50 })
  const byKind = tr.all().map((h) => `${h.kind}:${h.value}`)
  assert.deepEqual(byKind.sort(), ['boss:0', 'gap:2', 'power:9'])
})

test('ranking: a save beats a guardian beats any combo; top moments do not overlap', () => {
  assert.ok(scoreOf('nearSave', HL.dangerMarbles) > scoreOf('combo', 30, 200))
  assert.ok(scoreOf('nearSave', 0) > scoreOf('nearSave', 4))
  assert.ok(scoreOf('boss', 0) > scoreOf('combo', 30, 200))
  assert.ok(scoreOf('combo', 3, 9) > scoreOf('combo', 2, 6))
  assert.ok(scoreOf('win', 9999) < scoreOf('combo', 2, 6))
  assert.ok(scoreOf('combo', 3, 6) >= EPIC_SCORE && scoreOf('combo', 2, 6) < EPIC_SCORE)
  const top = pickTop([H({ tick: 100, score: 500 }), H({ tick: 150, score: 900 }), H({ tick: 1000, score: 300 }), H({ tick: 2000, score: 100 })], 3)
  assert.deepEqual(
    top.map((h) => h.tick),
    [150, 1000, 2000],
  )
})

test('live detection (as the GameScene runs it) equals detection from the replay', () => {
  for (const [level, skill] of [
    [5, HUMAN],
    [10, PERFECT],
    [13, HUMAN],
  ] as const) {
    const params = defaultParams(level, 900 + level)
    // Live: the tracker watches while a bot plays, events drained per "frame".
    const rec = new Recorder(params)
    const live = new HighlightTracker().attach(rec.sim)
    const { rec: played } = playLevel(params, skill, level)
    // Re-drive the same inputs through the live recorder, three ticks a frame.
    const log = played.log()
    let i = 0
    while (rec.sim.tick < log.endTick) {
      for (let k = 0; k < 3 && rec.sim.tick < log.endTick; k++) {
        while (i < log.records.length && log.records[i].tick === rec.sim.tick) rec.apply(log.records[i++].input)
        rec.step()
        live.afterStep(rec.sim)
      }
      rec.sim.drainEvents()
    }
    assert.deepEqual(live.top(), detectHighlights(params, log), `level ${level}`)
  }
})

test('the tracker never changes the run', () => {
  const params = defaultParams(7, 31337)
  const { rec } = playLevel(params, HUMAN, 7)
  const log = rec.log()
  const sim = new LevelSim(params)
  new HighlightTracker().attach(sim)
  let i = 0
  for (;;) {
    while (i < log.records.length && log.records[i].tick === sim.tick) sim.apply(log.records[i++].input)
    if (sim.tick >= log.endTick) break
    sim.step()
  }
  assert.equal(sim.hash(), log.finalHash)
})

test('real runs: a guardian kill, a top combo and a near save are found', () => {
  const boss = defaultParams(10, 787)
  assert.ok(levelSpec(10).rules.bossHp > 0)
  const b = playLevel(boss, HUMAN, 10).rec.log()
  assert.equal(detectHighlights(boss, b)[0].kind, 'boss')

  const comboParams = defaultParams(5, 782)
  const c = playLevel(comboParams, PERFECT, 5).rec
  const top = detectHighlights(comboParams, c.log(), 10).filter((h) => h.kind === 'combo')
  assert.equal(Math.max(...top.map((h) => h.value)), c.sim.summary().longestCombo)

  const save = saviourRun(8, 4250, 3, 4500)
  const best = detectHighlights(save.sim.params, save.log())[0]
  assert.equal(best.kind, 'nearSave')
  assert.ok(best.value <= 3, `value ${best.value}`)
  assert.ok(best.from <= best.tick && best.tick <= best.to)
})

// ------------------------------------------------------------ timing

test('clip windows are 8-12 s with the end card, and frame the moment', () => {
  const cases: Array<[Partial<Highlight>, number]> = [
    [{ tick: 600, from: 560, to: 650 }, 5000],
    [{ tick: 30, from: 0, to: 60 }, 5000], // at the very start
    [{ tick: 4990, from: 4950, to: 5050 }, 5000], // at the very end
    [{ kind: 'nearSave', tick: 3000, from: 1200, to: 3100 }, 9000], // a long creeping danger
    [{ kind: 'boss', tick: 500, from: 410, to: 590 }, 501],
    [{ tick: 2000, from: 1990, to: 2010, floor: 1900 }, 8000], // second attempt
  ]
  for (const [h, end] of cases) {
    const w = clipWindow(H(h), end)
    const label = JSON.stringify(h)
    assert.ok(w.from <= w.peak && w.peak <= w.to, label)
    assert.ok(w.from >= (h.floor ?? 0), label)
    assert.ok(w.to <= end, label)
    assert.ok(w.peak - w.from <= CLIP.maxLead * 60, label)
    assert.ok(w.totalMs <= CLIP.maxTotal * 1000, label)
    // Enough footage exists in all cases but the 6th (attempt began 100 ticks earlier).
    if (h.floor === undefined) assert.ok(w.totalMs >= CLIP.minTotal * 1000 - 20, `${label} ${w.totalMs}`)
    assert.equal(w.endCardMs, CLIP.endCard * 1000)
  }
  const w = clipWindow(H({ tick: 600, from: 560, to: 650 }), 5000)
  assert.ok(w.peak - w.from >= CLIP.lead * 60, 'about 3 s of set-up')
})

test('clip phases and the camera push-in', () => {
  const w = clipWindow(H({ tick: 600, from: 560, to: 650 }), 5000)
  assert.equal(clipPhase(w, 0).phase, 'footage')
  assert.equal(clipPhase(w, 0).tick, w.from)
  assert.equal(clipPhase(w, w.footageMs - 1).phase, 'footage')
  assert.equal(clipPhase(w, w.footageMs).phase, 'card')
  assert.equal(clipPhase(w, w.totalMs).phase, 'done')
  assert.equal(clipPhase(w, w.totalMs).progress, 1)
  assert.equal(framingZoom(w, w.from), 1)
  assert.ok(Math.abs(framingZoom(w, w.peak, 1.3) - 1.3) < 1e-9)
  assert.ok(framingZoom(w, w.to, 1.3) < 1.3 && framingZoom(w, w.to, 1.3) > 1)
})

test('format: H.264 MP4 first, WebM next, bare MP4 last, none without MediaRecorder', () => {
  assert.equal(pickMime(() => true), 'video/mp4;codecs=avc1.42E01E,mp4a.40.2')
  assert.equal(pickMime((m) => m.startsWith('video/webm') || m === 'video/mp4'), 'video/webm;codecs=vp9,opus')
  assert.equal(pickMime((m) => m === 'video/mp4'), 'video/mp4')
  assert.equal(pickMime(() => false), null)
  assert.equal(
    pickMime(() => {
      throw new Error('x')
    }),
    null,
  )
  assert.equal(extensionOf('video/mp4;codecs=avc1'), 'mp4')
  assert.equal(extensionOf('video/webm'), 'webm')
  assert.equal(clipFileName(12, 'nearSave', 'mp4'), 'marble-l12-nearsave.mp4')
  assert.equal(clipFileName(0, '../x', 'webm'), 'marble-l1-x.webm')
})

// ------------------------------------------------------------ moments

test('moments: newest first, at most 10, validated, replayable only', () => {
  const store = memStore()
  const params = defaultParams(3, 55)
  const { rec } = playLevel(params, HUMAN, 3)
  const log = rec.log()
  const best = detectHighlights(params, log)[0]
  for (let i = 0; i < 13; i++) {
    addMoment(store, makeMoment({ params, log, aim: rec.trace().aim, highlight: best, mode: 'campaign', score: 100 + i, cleared: true, now: i, id: `m${i}` }))
  }
  let list = loadMoments(store)
  assert.equal(list.length, MOMENTS_MAX)
  assert.equal(list[0].id, 'm12')
  assert.equal(list[9].id, 'm3')
  // Same id again: replaced, not duplicated.
  addMoment(store, { ...list[5], score: 1 })
  list = loadMoments(store)
  assert.equal(list.length, MOMENTS_MAX)
  assert.equal(list.filter((m) => m.id === list[0].id).length, 1)
  assert.equal(list[0].score, 1)
  // The stored log replays the same highlights.
  assert.deepEqual(detectHighlights(list[0].params, (() => log)())[0], best)

  patchMoment(store, list[0].id, { duelId: '0b9c3f0e-1111-4222-8333-944455556666' })
  assert.equal(loadMoments(store)[0].duelId, '0b9c3f0e-1111-4222-8333-944455556666')

  // Tampered and foreign entries are dropped, the rest survive.
  const raw = JSON.parse(store.data.get('ms.moments') ?? '[]') as unknown[]
  raw.push({ v: 1, id: 'evil', at: 1, level: 1, mode: 'campaign', params: {}, log: 'AAAA', highlight: {}, aim: [] })
  raw.push('nonsense')
  const otherVersion = { ...(raw[1] as Record<string, unknown>), id: 'old', log: toBase64(encodeLog({ ...log, simVersion: 999 })) }
  raw.push(otherVersion)
  store.data.set('ms.moments', JSON.stringify(raw))
  assert.equal(loadMoments(store).length, MOMENTS_MAX)
  assert.ok(!loadMoments(store).some((m) => m.id === 'evil' || m.id === 'old'))
  store.data.set('ms.moments', '{broken')
  assert.deepEqual(loadMoments(store), [])
})

test('a moment carries no personal data and only the aim around the clip', () => {
  const params = defaultParams(4, 77)
  const { rec } = playLevel(params, HUMAN, 4)
  const log = rec.log()
  const h = detectHighlights(params, log)[0]
  const m = makeMoment({ params, log, aim: rec.trace().aim, highlight: h, mode: 'campaign', score: 5, cleared: true, now: 1 })
  assert.deepEqual(Object.keys(m).sort(), ['aim', 'at', 'cleared', 'day', 'duelId', 'highlight', 'id', 'level', 'log', 'mode', 'params', 'runId', 'score', 'v'])
  const w = clipWindow(h, log.endTick)
  assert.ok(m.aim.every(([t]) => t >= w.from - 60 && t <= w.to))
  assert.ok(validMoment(JSON.parse(JSON.stringify(m))))
  assert.equal(aimSlice([{ tick: 1, ax: 1, ay: 1 }, { tick: 5, ax: 2, ay: 2 }, { tick: 9, ax: 3, ay: 3 }], 2, 8).length, 1)
})

// ------------------------------------------------------------ webm

/** A minimal live-style WebM: EBML header, unknown-size Segment, Info, a Cluster. */
function liveWebm(): Uint8Array {
  const ebmlBody = [0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d] // DocType "webm"
  const info = [0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40] // TimecodeScale 1 000 000
  const cluster = [0x1f, 0x43, 0xb6, 0x75, 0x84, 0xe7, 0x81, 0x00, 0xa3]
  return new Uint8Array([
    0x1a, 0x45, 0xdf, 0xa3, 0x80 | ebmlBody.length, ...ebmlBody,
    0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
    0x15, 0x49, 0xa9, 0x66, 0x80 | info.length, ...info,
    ...cluster,
  ])
}

test('webm: a duration is added once, everything after Info is kept', () => {
  const file = liveWebm()
  assert.equal(webmDurationMs(file), null)
  const fixed = fixWebmDuration(file, 9876)
  assert.equal(webmDurationMs(fixed), 9876)
  assert.deepEqual([...fixed.subarray(fixed.length - 9)], [...file.subarray(file.length - 9)])
  assert.equal(fixWebmDuration(fixed, 1), fixed, 'already has a duration')
  const junk = new Uint8Array([1, 2, 3, 4])
  assert.equal(fixWebmDuration(junk, 100), junk)
  assert.equal(fixWebmDuration(file, 0), file)
})

// ------------------------------------------------------------ strings

test('clip strings exist in every locale', () => {
  const all = clipLocales()
  const keys = Object.keys(all.en)
  for (const [loc, dict] of Object.entries(all)) {
    for (const k of keys) assert.ok((dict as Record<string, string>)[k]?.length > 0, `${loc}.${k}`)
  }
})
