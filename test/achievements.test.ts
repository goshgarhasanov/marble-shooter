import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACHIEVEMENTS, newlyUnlocked, type AchievementStats } from '../src/core/achievements'

const zero: AchievementStats = {
  levelsCleared: 0,
  ballsPopped: 0,
  longestCombo: 0,
  longestStreak: 0,
  powerUpsUsed: 0,
  coinsCollected: 0,
  totalStars: 0,
  levelReached: 1,
}

test('achievement ids are unique and rewards grow within a family', () => {
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length)
  const byFamily = new Map<string, number[]>()
  for (const a of ACHIEVEMENTS) byFamily.set(a.family, [...(byFamily.get(a.family) ?? []), a.reward])
  for (const [family, rewards] of byFamily) {
    for (let i = 1; i < rewards.length; i++) assert.ok(rewards[i] > rewards[i - 1], family)
  }
})

test('nothing unlocks at zero, tiers unlock in order, unlocked ones are skipped', () => {
  assert.equal(newlyUnlocked(zero, new Set()).length, 0)
  const s = { ...zero, longestCombo: 5 }
  const got = newlyUnlocked(s, new Set()).map((a) => a.id)
  assert.deepEqual(got.sort(), ['combo_3', 'combo_5'])
  assert.deepEqual(
    newlyUnlocked(s, new Set(['combo_3'])).map((a) => a.id),
    ['combo_5'],
  )
})

test('clearing all 100 levels unlocks the final reach goal', () => {
  const ids = newlyUnlocked({ ...zero, levelReached: 101 }, new Set()).map((a) => a.id)
  assert.ok(ids.includes('reach_101'))
})
