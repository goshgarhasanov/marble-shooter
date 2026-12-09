/**
 * The validator against REAL play: these runs were recorded from the actual
 * game (perfect-aim bot and human-model bot, 2026-12-09). An honest run must
 * never be rejected — if a balance change breaks this, the bounds in
 * server/validate.ts need new data, not a weaker test.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateRun, type RunSubmission } from '../server/validate'

const REAL_RUNS: Array<RunSubmission & { level: number; seconds: number }> = [
  {level: 1, seconds: 36.0, cleared: true, levelScore: 6750, shots: 14, ballsPopped: 48, longestCombo: 5, longestStreak: 1, powerUpsUsed: 3, coinsCollected: 0, gapShots: 4, durationMs: 36000},
  {level: 5, seconds: 61.1, cleared: true, levelScore: 5270, shots: 68, ballsPopped: 75, longestCombo: 3, longestStreak: 2, powerUpsUsed: 5, coinsCollected: 0, gapShots: 0, durationMs: 61100},
  {level: 10, seconds: 36.1, cleared: true, levelScore: 5430, shots: 36, ballsPopped: 51, longestCombo: 5, longestStreak: 2, powerUpsUsed: 3, coinsCollected: 0, gapShots: 1, durationMs: 36100},
  {level: 20, seconds: 55.6, cleared: true, levelScore: 6375, shots: 57, ballsPopped: 78, longestCombo: 3, longestStreak: 3, powerUpsUsed: 4, coinsCollected: 0, gapShots: 2, durationMs: 55600},
  {level: 40, seconds: 69.1, cleared: true, levelScore: 7825, shots: 46, ballsPopped: 74, longestCombo: 6, longestStreak: 2, powerUpsUsed: 4, coinsCollected: 0, gapShots: 1, durationMs: 69100},
  {level: 1, seconds: 55.2, cleared: true, levelScore: 7095, shots: 27, ballsPopped: 54, longestCombo: 5, longestStreak: 3, powerUpsUsed: 3, coinsCollected: 1, gapShots: 5, durationMs: 55200},
  {level: 5, seconds: 51.8, cleared: true, levelScore: 5480, shots: 38, ballsPopped: 65, longestCombo: 3, longestStreak: 2, powerUpsUsed: 3, coinsCollected: 0, gapShots: 4, durationMs: 51800},
  {level: 10, seconds: 65.7, cleared: true, levelScore: 5930, shots: 33, ballsPopped: 61, longestCombo: 4, longestStreak: 2, powerUpsUsed: 5, coinsCollected: 2, gapShots: 1, durationMs: 65700},
  {level: 20, seconds: 84.3, cleared: true, levelScore: 7130, shots: 68, ballsPopped: 95, longestCombo: 6, longestStreak: 3, powerUpsUsed: 5, coinsCollected: 0, gapShots: 0, durationMs: 84300},
  {level: 40, seconds: 155.7, cleared: true, levelScore: 15420, shots: 143, ballsPopped: 167, longestCombo: 5, longestStreak: 3, powerUpsUsed: 11, coinsCollected: 2, gapShots: 25, durationMs: 155700},
  {level: 60, seconds: 78.4, cleared: true, levelScore: 9540, shots: 65, ballsPopped: 76, longestCombo: 3, longestStreak: 2, powerUpsUsed: 4, coinsCollected: 0, gapShots: 20, durationMs: 78400},
]

test('every recorded honest run is accepted', () => {
  for (const { level, seconds, ...run } of REAL_RUNS) {
    // The server measures a little more than the client (request latency).
    const v = validateRun(level, run, seconds + 0.5)
    assert.ok(v.ok, `level ${level}: ${v.reasons.join(', ')}`)
  }
})

test('the same runs forged to 1 shot are rejected', () => {
  for (const { level, seconds, ...run } of REAL_RUNS) {
    assert.equal(validateRun(level, { ...run, shots: 1, longestStreak: 1, gapShots: 0 }, seconds + 0.5).ok, false, `level ${level}`)
  }
})

test('feed-path clear needs the whole chain popped', () => {
  const run = REAL_RUNS[0]
  const { level, seconds, ...r } = run
  assert.equal(validateRun(level, { ...r, levelScore: 100, ballsPopped: 3 }, 300).ok, false)
})

test('the same runs forged to half the time are rejected', () => {
  let rejected = 0
  for (const { level, seconds, ...run } of REAL_RUNS) {
    if (!validateRun(level, run, seconds / 4).ok) rejected++
  }
  assert.ok(rejected >= REAL_RUNS.length - 1)
})
