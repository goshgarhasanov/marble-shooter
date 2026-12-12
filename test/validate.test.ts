/**
 * The validator against REAL play: these runs were recorded from the actual
 * game (perfect-aim bot and human-model bot, 2026-12-12, after the level
 * variety rules: ice, shot limit, boss, timer, stone, tide, twin tracks,
 * chameleon). Not included: a clear after a lost life (the server clock
 * spans every life of the attempt), and two perfect-bot clears at four
 * shots a second, faster than any human. An honest run must
 * never be rejected — if a balance change breaks this, the bounds in
 * server/validate.ts need new data, not a weaker test.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateRun, type RunSubmission } from '../server/validate'
import { heroPower } from '../src/core/powers'

const REAL_RUNS: Array<RunSubmission & { level: number; seconds: number }> = [
  {level: 3, seconds: 28.4, cleared: true, levelScore: 4955, shots: 21, ballsPopped: 31, longestCombo: 5, longestStreak: 1, powerUpsUsed: 1, coinsCollected: 0, gapShots: 1, durationMs: 28368},
  {level: 10, seconds: 34.5, cleared: true, levelScore: 4440, shots: 38, ballsPopped: 67, longestCombo: 4, longestStreak: 2, powerUpsUsed: 1, coinsCollected: 1, gapShots: 1, durationMs: 34493},
  {level: 13, seconds: 45.5, cleared: true, levelScore: 5890, shots: 55, ballsPopped: 61, longestCombo: 2, longestStreak: 3, powerUpsUsed: 4, coinsCollected: 1, gapShots: 6, durationMs: 45456},
  {level: 16, seconds: 143.6, cleared: true, levelScore: 11835, shots: 177, ballsPopped: 177, longestCombo: 4, longestStreak: 3, powerUpsUsed: 2, coinsCollected: 4, gapShots: 16, durationMs: 143611},
  {level: 23, seconds: 149.2, cleared: true, levelScore: 14315, shots: 192, ballsPopped: 211, longestCombo: 4, longestStreak: 3, powerUpsUsed: 6, coinsCollected: 4, gapShots: 21, durationMs: 149230},
  {level: 27, seconds: 43.2, cleared: true, levelScore: 5140, shots: 51, ballsPopped: 97, longestCombo: 3, longestStreak: 4, powerUpsUsed: 1, coinsCollected: 0, gapShots: 7, durationMs: 43198},
  {level: 36, seconds: 70.8, cleared: true, levelScore: 12540, shots: 86, ballsPopped: 99, longestCombo: 4, longestStreak: 4, powerUpsUsed: 5, coinsCollected: 0, gapShots: 27, durationMs: 70797},
  {level: 50, seconds: 34.2, cleared: true, levelScore: 4545, shots: 37, ballsPopped: 102, longestCombo: 3, longestStreak: 3, powerUpsUsed: 1, coinsCollected: 0, gapShots: 6, durationMs: 34210},
  {level: 70, seconds: 83.0, cleared: true, levelScore: 11140, shots: 96, ballsPopped: 159, longestCombo: 4, longestStreak: 2, powerUpsUsed: 2, coinsCollected: 3, gapShots: 16, durationMs: 82951},
  {level: 3, seconds: 53.6, cleared: true, levelScore: 11785, shots: 62, ballsPopped: 82, longestCombo: 8, longestStreak: 3, powerUpsUsed: 3, coinsCollected: 1, gapShots: 8, durationMs: 53631},
  {level: 10, seconds: 25.2, cleared: true, levelScore: 4875, shots: 48, ballsPopped: 59, longestCombo: 5, longestStreak: 2, powerUpsUsed: 0, coinsCollected: 0, gapShots: 1, durationMs: 25156},
  {level: 13, seconds: 43.4, cleared: true, levelScore: 10545, shots: 61, ballsPopped: 76, longestCombo: 7, longestStreak: 2, powerUpsUsed: 3, coinsCollected: 0, gapShots: 9, durationMs: 43442},
  {level: 27, seconds: 42.8, cleared: true, levelScore: 7435, shots: 84, ballsPopped: 96, longestCombo: 4, longestStreak: 4, powerUpsUsed: 3, coinsCollected: 1, gapShots: 10, durationMs: 42825},
  {level: 36, seconds: 34.0, cleared: true, levelScore: 9250, shots: 54, ballsPopped: 68, longestCombo: 5, longestStreak: 2, powerUpsUsed: 2, coinsCollected: 0, gapShots: 13, durationMs: 33957},
  {level: 50, seconds: 34.1, cleared: true, levelScore: 6590, shots: 58, ballsPopped: 93, longestCombo: 4, longestStreak: 3, powerUpsUsed: 0, coinsCollected: 0, gapShots: 10, durationMs: 34102},
  {level: 70, seconds: 50.1, cleared: true, levelScore: 14235, shots: 96, ballsPopped: 106, longestCombo: 9, longestStreak: 2, powerUpsUsed: 4, coinsCollected: 1, gapShots: 10, durationMs: 50134},
  {level: 100, seconds: 65.4, cleared: true, levelScore: 13605, shots: 125, ballsPopped: 159, longestCombo: 9, longestStreak: 3, powerUpsUsed: 4, coinsCollected: 2, gapShots: 8, durationMs: 65412},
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

/**
 * Hero power runs recorded headless (perfect-aim bot casting the power as
 * soon as the meter is full, every hero, levels 20 and 50, 2026-12-12).
 */
const POWER_RUNS = [
  {hero: 'frog', level: 20, seconds: 71.2, cleared: true, levelScore: 7265, shots: 51, ballsPopped: 54, longestCombo: 6, longestStreak: 2, powerUpsUsed: 3, coinsCollected: 2, gapShots: 0, heroPowers: 1, durationMs: 71178},
  {hero: 'frog', level: 50, seconds: 93.2, cleared: true, levelScore: 4525, shots: 67, ballsPopped: 100, longestCombo: 3, longestStreak: 3, powerUpsUsed: 4, coinsCollected: 1, gapShots: 3, heroPowers: 2, durationMs: 93181},
  {hero: 'turtle', level: 20, seconds: 62.9, cleared: true, levelScore: 5325, shots: 55, ballsPopped: 59, longestCombo: 4, longestStreak: 1, powerUpsUsed: 2, coinsCollected: 0, gapShots: 0, heroPowers: 1, durationMs: 62942},
  {hero: 'turtle', level: 50, seconds: 102.7, cleared: true, levelScore: 6815, shots: 71, ballsPopped: 94, longestCombo: 5, longestStreak: 3, powerUpsUsed: 4, coinsCollected: 2, gapShots: 3, heroPowers: 2, durationMs: 102679},
  {hero: 'penguin', level: 20, seconds: 77.5, cleared: true, levelScore: 7270, shots: 47, ballsPopped: 54, longestCombo: 5, longestStreak: 2, powerUpsUsed: 4, coinsCollected: 0, gapShots: 1, heroPowers: 2, durationMs: 77506},
  {hero: 'fox', level: 20, seconds: 65.9, cleared: true, levelScore: 10910, shots: 42, ballsPopped: 52, longestCombo: 7, longestStreak: 3, powerUpsUsed: 4, coinsCollected: 5, gapShots: 3, heroPowers: 2, durationMs: 65890},
  {hero: 'fox', level: 50, seconds: 95.4, cleared: true, levelScore: 8580, shots: 69, ballsPopped: 104, longestCombo: 3, longestStreak: 3, powerUpsUsed: 2, coinsCollected: 7, gapShots: 5, heroPowers: 2, durationMs: 95387},
  {hero: 'cat', level: 20, seconds: 71.9, cleared: true, levelScore: 8585, shots: 52, ballsPopped: 65, longestCombo: 7, longestStreak: 2, powerUpsUsed: 4, coinsCollected: 2, gapShots: 1, heroPowers: 2, durationMs: 71947},
  {hero: 'cat', level: 50, seconds: 107.2, cleared: true, levelScore: 7230, shots: 86, ballsPopped: 118, longestCombo: 3, longestStreak: 3, powerUpsUsed: 1, coinsCollected: 1, gapShots: 11, heroPowers: 2, durationMs: 107197},
  {hero: 'panda', level: 20, seconds: 60.0, cleared: true, levelScore: 6815, shots: 37, ballsPopped: 56, longestCombo: 6, longestStreak: 2, powerUpsUsed: 4, coinsCollected: 1, gapShots: 0, heroPowers: 1, durationMs: 59993},
  {hero: 'octopus', level: 20, seconds: 61.0, cleared: true, levelScore: 7110, shots: 44, ballsPopped: 56, longestCombo: 6, longestStreak: 2, powerUpsUsed: 3, coinsCollected: 1, gapShots: 0, heroPowers: 1, durationMs: 60985},
  {hero: 'octopus', level: 50, seconds: 83.0, cleared: true, levelScore: 8080, shots: 76, ballsPopped: 110, longestCombo: 6, longestStreak: 3, powerUpsUsed: 2, coinsCollected: 1, gapShots: 7, heroPowers: 1, durationMs: 83004},
  {hero: 'sobek', level: 20, seconds: 91.6, cleared: true, levelScore: 6805, shots: 35, ballsPopped: 56, longestCombo: 6, longestStreak: 2, powerUpsUsed: 3, coinsCollected: 1, gapShots: 0, heroPowers: 1, durationMs: 91619},
  {hero: 'sobek', level: 50, seconds: 84.7, cleared: true, levelScore: 5360, shots: 74, ballsPopped: 82, longestCombo: 4, longestStreak: 3, powerUpsUsed: 5, coinsCollected: 1, gapShots: 3, heroPowers: 1, durationMs: 84710},
  {hero: 'lion', level: 20, seconds: 92.8, cleared: true, levelScore: 5880, shots: 83, ballsPopped: 101, longestCombo: 4, longestStreak: 2, powerUpsUsed: 3, coinsCollected: 1, gapShots: 1, heroPowers: 1, durationMs: 92846},
  {hero: 'dragon', level: 20, seconds: 76.4, cleared: true, levelScore: 7295, shots: 34, ballsPopped: 57, longestCombo: 7, longestStreak: 1, powerUpsUsed: 2, coinsCollected: 1, gapShots: 0, heroPowers: 1, durationMs: 76398},
  {hero: 'dragon', level: 50, seconds: 92.0, cleared: true, levelScore: 7475, shots: 72, ballsPopped: 96, longestCombo: 6, longestStreak: 3, powerUpsUsed: 5, coinsCollected: 1, gapShots: 6, heroPowers: 1, durationMs: 91964},
  {hero: 'phoenix', level: 20, seconds: 96.1, cleared: true, levelScore: 7825, shots: 44, ballsPopped: 56, longestCombo: 8, longestStreak: 3, powerUpsUsed: 2, coinsCollected: 0, gapShots: 1, heroPowers: 1, durationMs: 96142},
  {hero: 'phoenix', level: 50, seconds: 85.2, cleared: true, levelScore: 7050, shots: 79, ballsPopped: 100, longestCombo: 6, longestStreak: 4, powerUpsUsed: 4, coinsCollected: 1, gapShots: 7, heroPowers: 1, durationMs: 85215},
  {hero: 'anubis', level: 20, seconds: 81.3, cleared: true, levelScore: 10115, shots: 80, ballsPopped: 55, longestCombo: 9, longestStreak: 2, powerUpsUsed: 1, coinsCollected: 1, gapShots: 4, heroPowers: 1, durationMs: 81255},
]

test('every recorded honest hero-power run is accepted with its hero', () => {
  for (const { hero, level, seconds, ...run } of POWER_RUNS) {
    const v = validateRun(level, run, seconds + 0.5, heroPower(hero))
    assert.ok(v.ok, `${hero} level ${level}: ${v.reasons.join(', ')}`)
  }
})

test('hero-power runs forged to many more casts are rejected', () => {
  for (const { hero, level, seconds, ...run } of POWER_RUNS) {
    const v = validateRun(level, { ...run, heroPowers: run.heroPowers + 6 }, seconds + 0.5, heroPower(hero))
    assert.equal(v.ok, false, `${hero} level ${level}`)
  }
})

test('hero-power runs forged to 1 shot are rejected', () => {
  for (const { hero, level, seconds, ...run } of POWER_RUNS) {
    const v = validateRun(level, { ...run, shots: 1, longestStreak: 1, gapShots: 0 }, seconds + 0.5, heroPower(hero))
    assert.equal(v.ok, false, `${hero} level ${level}`)
  }
})

test('sim-bot runs on the canonical board pass the sanity bounds (SIM_VERSION 2 calibration)', async () => {
  // Fast early clears through a full meter, opening chain reactions, hero
  // powers on a boss: all honest, none may trip the tripwire.
  const { defaultParams } = await import('../src/core/sim/LevelSim')
  const { playLevel, HUMAN, PERFECT, WEAK } = await import('../scripts/simBot')
  const { submissionOf } = await import('../server/verify')
  const cases: Array<[number, string | null, typeof HUMAN, number]> = [
    [1, 'lion', HUMAN, 5031], [1, 'anubis', PERFECT, 5032], [8, 'fox', WEAK, 5249], [13, 'anubis', PERFECT, 5404],
    [16, 'unicorn', PERFECT, 5497], [31, 'lion', WEAK, 5961], [50, 'anubis', HUMAN, 6551], [50, 'fox', PERFECT, 6550], [100, 'dragon', PERFECT, 8100],
  ]
  for (const [level, hero, skill, seed] of cases) {
    const p = defaultParams(level, seed)
    p.hero = hero
    const { rec } = playLevel(p, skill, (seed % 2) + 1)
    const sum = rec.sim.summary()
    const v = validateRun(level, submissionOf(sum), sum.ticks / 60 + 0.5, heroPower(hero))
    assert.ok(v.ok, `L${level} ${hero}: ${v.reasons.join(', ')}`)
  }
})
