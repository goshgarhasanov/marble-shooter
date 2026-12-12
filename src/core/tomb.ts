/**
 * Daily Tomb: one tomb per UTC day, the same for everyone.
 *
 * The level, the Hero of the Day and the rewards follow from the date alone,
 * so every client, the server and tomorrow's preview agree. The SEED does
 * not: the server derives the ranked seed from a secret (see server/tomb.ts)
 * and sends it only in the answer that opens the ranked attempt, so nobody
 * can rehearse the ranked board, today's or a future one. Practice (and
 * every offline build) plays `publicTombSeed`: same chamber and hero,
 * different marbles, never ranked.
 */
import { CHARACTER_POWERS } from './catalog'
import { LEVEL_COUNT } from './levels'
import { defaultParams, type SimParams } from './sim/LevelSim'
import { splitmix32 } from './sim/rng'

/** Tomb #1. */
export const TOMB_EPOCH = '2026-12-01'
/** Every hero plays the tomb at this level, whatever the player owns. */
export const TOMB_HERO_LEVEL = 3
/** Lives in a tomb run (no extra lives from boosters, no continues). */
export const TOMB_LIVES = 3
/**
 * Ranked entry (online): the account must be this old and have cleared
 * this many campaign levels. A brand-new throwaway account could otherwise
 * start the ranked attempt just to learn the day's secret seed for another
 * account (server/tomb.ts, tombEligibility).
 */
export const TOMB_MIN_ACCOUNT_HOURS = 24
/** Campaign clears an account needs before it may play the ranked tomb. */
export const TOMB_MIN_CLEARS = 3

/** One step of the 7-step Daily Tomb reward row. */
export interface TombReward {
  coins: number
  gems: number
}

/**
 * The 7-step reward row. Every ranked tomb you finish moves you one step;
 * missing days never move you back. Step 7 is the big one, then it loops.
 */
export const TOMB_ROW: readonly TombReward[] = [
  { coins: 100, gems: 0 },
  { coins: 150, gems: 0 },
  { coins: 200, gems: 0 },
  { coins: 250, gems: 1 },
  { coins: 300, gems: 0 },
  { coins: 400, gems: 0 },
  { coins: 500, gems: 5 },
]

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

/** Validates a `YYYY-MM-DD` day string. */
export function isTombDay(day: string): boolean {
  return DAY_RE.test(day) && !Number.isNaN(Date.parse(day + 'T00:00:00Z'))
}

/** UTC day of a moment, YYYY-MM-DD. */
export function tombDayOf(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** The UTC day `by` days after `day` (negative goes back). */
export function shiftDay(day: string, by: number): string {
  return tombDayOf(new Date(Date.parse(day + 'T00:00:00Z') + by * DAY_MS))
}

/** Tomb number (#1 on the epoch day). */
export function tombNumber(day: string): number {
  return Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(TOMB_EPOCH + 'T00:00:00Z')) / DAY_MS) + 1
}

function dayHash(day: string, salt: number): number {
  let h = 2166136261 ^ salt
  for (let i = 0; i < day.length; i++) h = Math.imul(h ^ day.charCodeAt(i), 16777619)
  return splitmix32(h >>> 0)
}

/** Heroes that can be Hero of the Day (every character in the catalogue). */
export const TOMB_HEROES: readonly string[] = Object.keys(CHARACTER_POWERS).sort()

/** The day's level: mid and late levels, with the mechanics that make a tomb interesting. */
export function tombLevel(day: string): number {
  const lo = 8
  return lo + (dayHash(day, 0x701b) % (LEVEL_COUNT - lo + 1))
}

/** Hero of the Day. Consecutive days never repeat a hero. */
export function tombHero(day: string): string {
  const pick = (d: string): number => dayHash(d, 0x4e70) % TOMB_HEROES.length
  let i = pick(day)
  if (i === pick(shiftDay(day, -1))) i = (i + 1) % TOMB_HEROES.length
  return TOMB_HEROES[i]
}

/** Reward for finishing the ranked attempt, by the player's step in the row (0-based count of tombs done). */
export function tombRowReward(stepsDone: number): TombReward {
  return TOMB_ROW[((stepsDone % TOMB_ROW.length) + TOMB_ROW.length) % TOMB_ROW.length]
}

/** Seed for offline play (anyone can compute it: never ranked). */
export function publicTombSeed(day: string): number {
  return dayHash(day, 0x5eed)
}

/**
 * Simulation parameters of a tomb run: the same for every player. No
 * boosters, no continue, no rewarded bomb, no hidden assist, no golden
 * marble, no win-streak bomb, three lives.
 */
export function tombParams(day: string, seed: number): SimParams {
  const p = defaultParams(tombLevel(day), seed)
  p.lives = TOMB_LIVES
  p.continues = 0
  p.adBomb = false
  p.hero = tombHero(day)
  p.heroLevel = TOMB_HERO_LEVEL
  return p
}

// ------------------------------------------------------------ share card

const SQUARES = ['⬛', '🟫', '🟨', '🟧', '🟩'] as const

/**
 * Spoiler-free grid: one square per tenth of the run, coloured by how fast
 * the score grew in it (relative to the run's own best stretch). Shows the
 * rhythm of a run, never the layout, the colours or the moves.
 */
export function scoreGrid(timeline: readonly number[], cells = 10): string {
  if (timeline.length < 2) return SQUARES[0].repeat(cells)
  const gains: number[] = []
  for (let c = 0; c < cells; c++) {
    const a = Math.floor((c * (timeline.length - 1)) / cells)
    const b = Math.floor(((c + 1) * (timeline.length - 1)) / cells)
    gains.push(Math.max(0, timeline[b] - timeline[a]))
  }
  const best = Math.max(1, ...gains)
  return gains.map((g) => SQUARES[g <= 0 ? 0 : Math.min(4, 1 + Math.floor((g / best) * 3.999))]).join('')
}

/** What the spoiler-free share card needs (no layout, no moves). */
export interface ShareInput {
  day: string
  score: number
  cleared: boolean
  rank?: number | null
  players?: number | null
  timeline: readonly number[]
  /** Localised words: title, cleared / fallen, rank label. */
  words: { title: string; cleared: string; fallen: string; rank: string }
  url?: string
}

/** The emoji share card text for a finished tomb attempt. */
export function shareCard(s: ShareInput): string {
  const head = `${s.words.title} #${tombNumber(s.day)} ${s.cleared ? '🏺' : '💀'} ${s.cleared ? s.words.cleared : s.words.fallen}`
  const score = `⭐ ${s.score.toLocaleString('en-US')}` + (s.rank ? `  ·  ${s.words.rank} ${s.rank}${s.players ? `/${s.players}` : ''}` : '')
  return [head, score, scoreGrid(s.timeline), ...(s.url ? [s.url] : [])].join('\n')
}
