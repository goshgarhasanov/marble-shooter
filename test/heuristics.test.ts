/**
 * Automation heuristics: a scripted perfect bot without aim telemetry scores
 * high, a human-like run with a smooth aim trace scores low, and nothing
 * below MIN_SHOTS is judged. The score never changes a verdict (see the
 * server test 'automation heuristics are stored, never acted on').
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultParams, replay, type Trace } from '../src/core/sim'
import { HUMAN, PERFECT, playLevel } from '../scripts/simBot'
import { coefficientOfVariation, MIN_SHOTS, snapShare, suspicionOf, type ShotSample } from '../server/heuristics'

function shotsOf(level: number, skill = HUMAN, seed = 1): ShotSample[] {
  const params = defaultParams(level, 1000 + level)
  const { rec } = playLevel(params, skill, seed, 60 * 900)
  return replay(params, rec.log()).shots
}

/** A pointer that glides to each target over ~0.5 s before the click. */
function smoothTrace(shots: readonly ShotSample[]): Trace {
  const aim: Trace['aim'] = []
  let prev = { ax: 0, ay: -800 }
  for (const s of shots) {
    const from = Math.max(aim.length ? aim[aim.length - 1].tick + 6 : 0, s.tick - 30)
    for (let t = from; t <= s.tick - 6; t += 6) {
      const k = Math.min(1, (t - (s.tick - 30)) / 18)
      aim.push({ tick: t, ax: Math.round(prev.ax + (s.ax - prev.ax) * k), ay: Math.round(prev.ay + (s.ay - prev.ay) * k) })
    }
    prev = { ax: s.ax, ay: s.ay }
  }
  return { aim, pausedMs: 0, pauses: 0 }
}

test('coefficient of variation and snap share', () => {
  assert.equal(coefficientOfVariation([10, 10, 10]), 0)
  assert.ok(coefficientOfVariation([5, 15, 5, 15]) > 0.4)
  const shots: ShotSample[] = [{ tick: 100, ax: 800, ay: 0, accepted: true, wait: 10 }]
  assert.equal(snapShare(shots, [{ tick: 60, ax: 0, ay: -800 }]), 1, 'aim was 90° away 40 ticks before')
  assert.equal(snapShare(shots, [{ tick: 60, ax: 0, ay: -800 }, { tick: 90, ax: 790, ay: 20 }]), 0)
})

test('too few shots are never judged', () => {
  const shots = shotsOf(1, PERFECT).slice(0, MIN_SHOTS - 1)
  assert.equal(suspicionOf(shots, null).score, 0)
})

test('a perfect script without aim telemetry scores high', () => {
  const shots = shotsOf(40, PERFECT)
  assert.ok(shots.length >= MIN_SHOTS, `${shots.length} shots`)
  const s = suspicionOf(shots, null)
  assert.ok(s.score >= 70, JSON.stringify(s))
  assert.ok((s.signals.instant ?? 0) > 0.8, 'fires the tick the reload ends')
})

test('a human-like run with a gliding pointer scores low', () => {
  for (const level of [20, 50, 77]) {
    const shots = shotsOf(level, HUMAN, level)
    const s = suspicionOf(shots, smoothTrace(shots.filter((x) => x.accepted)))
    assert.ok(s.score < 30, `L${level}: ${JSON.stringify(s)}`)
  }
})

test('a touch player (aim teleports on every tap) stays moderate on that signal alone', () => {
  const shots = shotsOf(50, HUMAN, 3)
  // One sample per tap, at the tap itself: every shot "snaps".
  const aim = shots.filter((x) => x.accepted).flatMap((x, i) => [{ tick: x.tick, ax: x.ax, ay: x.ay }, { tick: x.tick + 1, ax: i % 2 ? 800 : -800, ay: 0 }])
  const s = suspicionOf(shots, { aim, pausedMs: 0, pauses: 0 })
  assert.ok((s.signals.snap ?? 0) > 0.6)
  assert.ok(s.score <= 20, JSON.stringify(s))
})
