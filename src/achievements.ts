/**
 * Achievements: unlocked set persistence and payout. Rules live in
 * `src/core/achievements.ts`. Rewards are paid automatically on unlock —
 * a lifetime goal should feel like a surprise, not a chore to claim.
 */
import { ACHIEVEMENTS, newlyUnlocked, type Achievement, type AchievementStats } from './core/achievements'
import { BALANCE } from './core/balance'
import { creditGems, getLevelReached, getProfile, getTotalStars } from './profile'
import * as storage from './storage'
import { addCoins } from './wallet'

const KEY = 'ms.achievements'

function load(): Set<string> {
  try {
    const raw = storage.getItem(KEY)
    const list = raw ? (JSON.parse(raw) as unknown) : []
    return new Set(Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

export function unlockedIds(): Set<string> {
  return load()
}

export function currentStats(): AchievementStats {
  const s = getProfile().stats
  return {
    levelsCleared: s.levelsCleared,
    ballsPopped: s.ballsPopped,
    longestCombo: s.longestCombo,
    longestStreak: s.longestStreak,
    powerUpsUsed: s.powerUpsUsed,
    coinsCollected: s.coinsCollected,
    totalStars: getTotalStars(),
    levelReached: getLevelReached(),
  }
}

/** Server mode: adopt the server's unlock list. */
export function replaceAchievements(ids: unknown): void {
  if (!Array.isArray(ids)) return
  storage.setItem(KEY, JSON.stringify(ids.filter((x) => typeof x === 'string')))
}

/** Unlocks and pays everything newly reached. Returns what was unlocked. */
export function checkAchievements(): Achievement[] {
  const unlocked = load()
  const fresh = newlyUnlocked(currentStats(), unlocked)
  if (fresh.length === 0) return []
  for (const a of fresh) {
    unlocked.add(a.id)
    addCoins(a.reward)
    creditGems(BALANCE.economy.gems.perAchievement)
  }
  storage.setItem(KEY, JSON.stringify([...unlocked]))
  return fresh
}

export { ACHIEVEMENTS }
