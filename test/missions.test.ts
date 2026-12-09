import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ALL_DONE_BONUS,
  DAILY_REWARDS,
  MISSIONS_PER_DAY,
  advance,
  dailyReward,
  dayKey,
  missionsFor,
  type RunTally,
} from '../src/core/missions'
import * as missions from '../src/missions'
import * as profile from '../src/profile'
import * as wallet from '../src/wallet'

const run = (over: Partial<RunTally> = {}): RunTally => ({
  ballsPopped: 0,
  longestCombo: 0,
  cleared: false,
  stars: 0,
  coinsCollected: 0,
  powerUpsUsed: 0,
  gapShots: 0,
  longestStreak: 0,
  ...over,
})

test('each day has three different missions, stable for that day', () => {
  for (const day of ['2026-12-09', '2026-12-10', '2027-01-01']) {
    const a = missionsFor(day, 40)
    assert.equal(a.length, MISSIONS_PER_DAY)
    assert.equal(new Set(a.map((m) => m.kind)).size, MISSIONS_PER_DAY, 'kinds must differ')
    assert.deepEqual(missionsFor(day, 40), a, 'same day, same missions')
    for (const m of a) assert.ok(m.target > 0 && m.reward > 0)
  }
})

test('new players never get star or gap-shot missions', () => {
  for (let d = 1; d <= 28; d++) {
    const kinds = missionsFor(`2026-02-${String(d).padStart(2, '0')}`, 1).map((m) => m.kind)
    assert.ok(!kinds.includes('stars3') && !kinds.includes('gap'), kinds.join(','))
  }
})

test('sum kinds add up, best kinds keep the maximum', () => {
  assert.equal(advance('pop', 50, run({ ballsPopped: 30 })), 80)
  assert.equal(advance('combo', 4, run({ longestCombo: 2 })), 4)
  assert.equal(advance('combo', 2, run({ longestCombo: 5 })), 5)
  assert.equal(advance('clear', 1, run({ cleared: false })), 1)
  assert.equal(advance('stars3', 0, run({ cleared: true, stars: 3 })), 1)
})

test('login calendar cycles through seven days', () => {
  assert.deepEqual(dailyReward(0), { day: 1, coins: DAILY_REWARDS[0] })
  assert.deepEqual(dailyReward(6), { day: 7, coins: DAILY_REWARDS[6] })
  assert.deepEqual(dailyReward(7), { day: 1, coins: DAILY_REWARDS[0] })
  assert.equal(dayKey(new Date(2026, 0, 5)), '2026-01-05')
})

test('missions pay once, bonus after all three, reset next day', () => {
  profile.createProfile('Tester')
  let now = new Date(2026, 11, 9, 10)
  missions.setClock(() => now)

  const list = missions.dailyMissions()
  // A run that completes everything.
  const done = missions.recordMissionRun(
    run({
      ballsPopped: 10000,
      longestCombo: 10,
      cleared: true,
      stars: 3,
      coinsCollected: 50,
      powerUpsUsed: 50,
      gapShots: 50,
      longestStreak: 50,
    }),
  )
  // `clear`/`stars3` count one per run, so feed a few more clears.
  for (let i = 0; i < 6; i++) missions.recordMissionRun(run({ cleared: true, stars: 3 }))
  assert.ok(done.length >= 1)
  assert.ok(list.every((m) => missions.isDone(m)))

  const before = wallet.coins()
  const paid = list.reduce((sum, _, i) => sum + missions.claimMission(i), 0)
  assert.equal(wallet.coins(), before + paid)
  assert.equal(missions.claimMission(0), 0, 'cannot claim twice')
  assert.equal(missions.claimAllDoneBonus(), ALL_DONE_BONUS)
  assert.equal(missions.claimAllDoneBonus(), 0)

  now = new Date(2026, 11, 10, 9)
  assert.ok(missions.dailyMissions().every((m) => m.progress === 0 && !m.claimed), 'new day resets')
})

test('daily reward once per day; a missed day does not reset the streak', () => {
  profile.createProfile('Tester')
  let now = new Date(2026, 11, 1, 12)
  missions.setClock(() => now)
  // setClock clears the cache but storage persists between tests: start clean.
  const first = missions.claimDaily()
  assert.ok(first > 0)
  assert.equal(missions.claimDaily(), 0, 'once per day')

  const dayAfterFirst = missions.dailyInfo().day
  now = new Date(2026, 11, 5, 12) // skipped three days
  assert.ok(missions.dailyAvailable())
  assert.equal(missions.dailyInfo().day, (dayAfterFirst % 7) + 1, 'continues, does not reset')
})
