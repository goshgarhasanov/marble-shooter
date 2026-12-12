/**
 * Simulation parameters for a new run, decided by the server.
 *
 * The seed is the server's. Everything that changes the run's outcome and
 * that the server can know comes from its own records (boosters actually
 * consumed, failure assist, win streak, golden marble); session values the
 * client carries between levels (lives, running score) are only accepted
 * inside the bounds an honest session can reach. The client builds the very
 * same LevelSim from these parameters, so the replay matches what was played.
 */
import { BALANCE, LEVEL_COUNT, hasGoldenMarble, nextWinStreak } from '../src/core'
import { defaultParams, type SimParams } from '../src/core/sim'

/** Most lives a session can hold (3 to start, extra lives every 12 000 points). */
export const MAX_LIVES = 9
/** Failed attempts the hidden assist counts (6% each, capped at 18%). */
export const MAX_ASSIST_FAILS = 3
/** Window that counts as "this session" for the win streak and the assist. */
export const SESSION_WINDOW_MS = 2 * 3600_000

/** What the client may say about its session (only cosmetic/ignored fields). */
export interface ClientSession {
  squash32?: number
  lives?: number
  scoreBefore?: number
  nextLifeAt?: number
}

/** A recent run of the account, used for the failure assist and the win streak. */
export interface PastRun {
  level: number
  cleared: boolean
  /** Lost lives in that run (attempts - 1, +1 when it ended in game over). */
  fails: number
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, Math.round(v)))

/** Assist failures on `level`: consecutive failed runs of this level, newest first. */
export function assistFailsFrom(recent: PastRun[], level: number): number {
  let fails = 0
  for (const r of recent) {
    if (r.level !== level || r.cleared) break
    fails += Math.max(1, r.fails)
  }
  return Math.min(MAX_ASSIST_FAILS, fails)
}

/** Win streak from this session's finished runs, newest first. */
export function winStreakFrom(recent: PastRun[]): number {
  let streak = 0
  for (const r of [...recent].reverse()) streak = nextWinStreak(streak, r.cleared)
  return streak
}

/** Stable per-account salt for the golden marble. */
export function accountSalt(userId: string): number {
  let h = 2166136261
  for (let i = 0; i < userId.length; i++) h = Math.imul(h ^ userId.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Builds a campaign run's `SimParams` from the server's own records (tests: test/replay.test.ts, test/server.test.ts). */
export function campaignParams(input: {
  level: number
  seed: number
  userId: string
  boosters: readonly string[]
  /** Equipped shop item for the shooter slot (a character brings its power). */
  equipped: string | null
  session: ClientSession
  recent: PastRun[]
}): SimParams {
  const { level, session } = input
  const p = defaultParams(level, input.seed)
  p.lives = clamp(session.lives ?? BALANCE.startingLives, 1, MAX_LIVES)
  p.scoreBefore = clamp(session.scoreBefore ?? 0, 0, 50_000_000)
  const every = BALANCE.extraLifeEvery
  // The next extra life is always ahead of the running score, at most one step.
  p.nextLifeAt = clamp(session.nextLifeAt ?? every, p.scoreBefore + 1, p.scoreBefore + every)
  p.assistFails = assistFailsFrom(input.recent, level)
  p.winStreak = winStreakFrom(input.recent)
  p.golden = level <= LEVEL_COUNT && hasGoldenMarble(level, accountSalt(input.userId))
  const granted = new Set(input.boosters)
  p.boosters = { startBomb: granted.has('startBomb'), aimLine: granted.has('aimLine'), extraLife: granted.has('extraLife') }
  p.hero = input.equipped?.startsWith('char_') ? input.equipped.slice(5) : null
  return p
}
