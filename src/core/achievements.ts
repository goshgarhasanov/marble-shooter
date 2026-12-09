/**
 * Achievements: lifetime goals read from the profile's stats. Pure rules —
 * persistence and payout live in `src/achievements.ts`.
 *
 * Each family has tiers so there is always a next goal in sight; rewards grow
 * with the tier. Goals cover different skills (clearing, combos, accuracy,
 * stars, power-ups) to nudge players across the game's mechanics.
 */

export interface AchievementStats {
  levelsCleared: number
  ballsPopped: number
  longestCombo: number
  longestStreak: number
  powerUpsUsed: number
  coinsCollected: number
  totalStars: number
  levelReached: number
}

export type AchievementFamily =
  | 'clear'
  | 'pop'
  | 'combo'
  | 'streak'
  | 'power'
  | 'coins'
  | 'stars'
  | 'reach'

export interface Achievement {
  id: string
  family: AchievementFamily
  target: number
  reward: number
}

const TIERS: Record<AchievementFamily, ReadonlyArray<[target: number, reward: number]>> = {
  clear: [
    [1, 10],
    [10, 40],
    [50, 150],
  ],
  reach: [
    [25, 60],
    [50, 120],
    [101, 500],
  ],
  pop: [
    [500, 30],
    [5000, 100],
    [20000, 300],
  ],
  combo: [
    [3, 20],
    [5, 60],
    [8, 150],
  ],
  streak: [
    [10, 25],
    [25, 80],
  ],
  power: [
    [10, 25],
    [50, 80],
  ],
  coins: [
    [25, 25],
    [150, 80],
  ],
  stars: [
    [30, 50],
    [150, 150],
    [300, 400],
  ],
}

export const ACHIEVEMENTS: readonly Achievement[] = (Object.keys(TIERS) as AchievementFamily[]).flatMap(
  (family) => TIERS[family].map(([target, reward]) => ({ id: `${family}_${target}`, family, target, reward })),
)

export function valueOf(family: AchievementFamily, s: AchievementStats): number {
  switch (family) {
    case 'clear':
      return s.levelsCleared
    case 'reach':
      return s.levelReached
    case 'pop':
      return s.ballsPopped
    case 'combo':
      return s.longestCombo
    case 'streak':
      return s.longestStreak
    case 'power':
      return s.powerUpsUsed
    case 'coins':
      return s.coinsCollected
    case 'stars':
      return s.totalStars
  }
}

/** Achievements reached by these stats that are not in `unlocked` yet. */
export function newlyUnlocked(s: AchievementStats, unlocked: ReadonlySet<string>): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !unlocked.has(a.id) && valueOf(a.family, s) >= a.target)
}
