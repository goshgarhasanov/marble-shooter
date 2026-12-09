/**
 * Daily missions and the daily login reward — pure rules, no storage.
 *
 * Research behind the design (see docs/RESEARCH.md): explicit daily missions
 * engage players more than a bare login gift, and missions work best when
 * they push the player to try the game's other mechanics (combos, gap shots,
 * power-ups) rather than only "play more". Streak rewards stay small early
 * and grow towards day 7, and the streak is FORGIVING: a missed day does not
 * reset it, the calendar simply continues on the next visit.
 */

export type MissionKind =
  | 'pop'
  | 'combo'
  | 'clear'
  | 'stars3'
  | 'coins'
  | 'power'
  | 'gap'
  | 'streak'

export interface MissionDef {
  kind: MissionKind
  /** Target to reach. Cumulative kinds sum over the day, `best` kinds take the max. */
  target: number
  reward: number
}

/** How a kind accumulates: summed across runs, or the best single run. */
export const MISSION_MODE: Record<MissionKind, 'sum' | 'best'> = {
  pop: 'sum',
  combo: 'best',
  clear: 'sum',
  stars3: 'sum',
  coins: 'sum',
  power: 'sum',
  gap: 'sum',
  streak: 'best',
}

/** Candidate targets per kind; the day's seed picks one. Rewards scale with the target. */
const POOL: Record<MissionKind, ReadonlyArray<[target: number, reward: number]>> = {
  pop: [
    [120, 25],
    [250, 40],
    [400, 60],
  ],
  combo: [
    [3, 30],
    [4, 45],
    [5, 70],
  ],
  clear: [
    [2, 30],
    [3, 45],
    [5, 70],
  ],
  stars3: [
    [1, 30],
    [2, 50],
  ],
  coins: [
    [3, 25],
    [6, 45],
  ],
  power: [
    [3, 25],
    [6, 45],
  ],
  gap: [
    [1, 30],
    [3, 55],
  ],
  streak: [
    [8, 30],
    [12, 50],
  ],
}

export const MISSIONS_PER_DAY = 3
/** Extra coins for finishing all of the day's missions. */
export const ALL_DONE_BONUS = 50
/** Login calendar: reward for day 1..7, then it starts over. */
export const DAILY_REWARDS: readonly number[] = [15, 20, 25, 30, 40, 50, 100]

/** Local calendar day as YYYY-MM-DD (missions roll over at local midnight). */
export function dayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Small deterministic PRNG (mulberry32) seeded from a string. */
function rng(seed: string): () => number {
  let h = 1779033703
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
  let a = (h ^ (h >>> 13)) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The day's missions: three DIFFERENT kinds, chosen deterministically from
 * the date so every reload of the same day shows the same set.
 *
 * `levelReached` lifts the targets for players further in: a fresh player
 * gets the easiest tier, an experienced one the harder tiers.
 */
export function missionsFor(day: string, levelReached = 1): MissionDef[] {
  const rand = rng(`missions:${day}`)
  const kinds = Object.keys(POOL) as MissionKind[]
  const picked: MissionDef[] = []
  const tierCap = levelReached < 8 ? 1 : levelReached < 30 ? 2 : 3

  while (picked.length < MISSIONS_PER_DAY && kinds.length > 0) {
    const kind = kinds.splice(Math.floor(rand() * kinds.length), 1)[0]
    // Stars and gap shots are not fair asks before the player knows the game.
    if (levelReached < 3 && (kind === 'stars3' || kind === 'gap')) continue
    const options = POOL[kind]
    const tier = Math.min(options.length, tierCap)
    const [target, reward] = options[Math.floor(rand() * tier)]
    picked.push({ kind, target, reward })
  }
  return picked
}

/** What one finished level contributes to the missions. */
export interface RunTally {
  ballsPopped: number
  longestCombo: number
  cleared: boolean
  stars: number
  coinsCollected: number
  powerUpsUsed: number
  gapShots: number
  longestStreak: number
}

export function contribution(kind: MissionKind, run: RunTally): number {
  switch (kind) {
    case 'pop':
      return run.ballsPopped
    case 'combo':
      return run.longestCombo
    case 'clear':
      return run.cleared ? 1 : 0
    case 'stars3':
      return run.cleared && run.stars >= 3 ? 1 : 0
    case 'coins':
      return run.coinsCollected
    case 'power':
      return run.powerUpsUsed
    case 'gap':
      return run.gapShots
    case 'streak':
      return run.longestStreak
  }
}

/** New progress value after a run. */
export function advance(kind: MissionKind, progress: number, run: RunTally): number {
  const add = Math.max(0, Math.floor(contribution(kind, run)))
  return MISSION_MODE[kind] === 'sum' ? progress + add : Math.max(progress, add)
}

/** Reward for the n-th claimed day (0-based claim count). */
export function dailyReward(claimsSoFar: number): { day: number; coins: number } {
  const i = Math.max(0, Math.floor(claimsSoFar)) % DAILY_REWARDS.length
  return { day: i + 1, coins: DAILY_REWARDS[i] }
}
