/**
 * Verdict on a replayed run. The server's replay is the result: the
 * client's claims (its final hash, its score) are only compared for
 * diagnostics. What can still be wrong with an honest-looking log is time:
 * a log precomputed offline and posted early claims more simulated time
 * than the ticket has existed.
 */
import type { SimSummary } from '../src/core/sim'
import { TICK_HZ } from '../src/core/sim'
import type { ReplayOutcome } from './replay/job'
import { validateRun, type RunSubmission } from './validate'
import { heroPower } from '../src/core/powers'

/** Simulated time may exceed the ticket's wall time by this much (clock skew, latency). */
export const SIM_TIME_SLACK_S = 3
/** Simulated time may exceed the ticket's wall-clock age by at most 3 % (clock jitter). */
export const SIM_TIME_SLACK_RATIO = 1.03
/** Unpaused wall time more than this × simulated time (+ slack) looks like slow motion. */
export const SLOW_MOTION_RATIO = 3
export const SLOW_MOTION_SLACK_S = 60

/** What the server does with a replayed run. */
export interface Verdict {
  /** paid: the replayed result counts. rejected: nothing is paid. */
  status: 'paid' | 'rejected'
  /** Raise the account's suspicion (forgery, not bad luck). */
  suspicious: boolean
  summary: SimSummary | null
  flags: string[]
  desync: boolean
}

/** The counters the reward code reads, taken from the server's own replay. */
export function submissionOf(s: SimSummary): RunSubmission {
  return {
    cleared: s.cleared,
    levelScore: s.levelScore,
    shots: s.shots,
    ballsPopped: s.ballsPopped,
    longestCombo: s.longestCombo,
    longestStreak: s.longestStreak,
    powerUpsUsed: s.powerUpsUsed,
    coinsCollected: s.coinsCollected,
    gapShots: s.gapShots,
    heroPowers: s.heroPowers,
    durationMs: Math.round((s.attemptTicks * 1000) / TICK_HZ),
  }
}

/**
 * Turns a replay outcome into paid / rejected plus flags: early logs,
 * slow motion, implausible counters (server/validate.ts). Tests:
 * test/replay.test.ts, test/validate.test.ts.
 */
export function judge(level: number, outcome: ReplayOutcome, wallMs: number, pausedMs = 0, hero: string | null = null): Verdict {
  if (!outcome.ok && outcome.error === 'early') {
    // More ticks than the ticket's age allows: refused before simulating.
    return { status: 'rejected', suspicious: true, summary: null, flags: ['sim_faster_than_wall'], desync: false }
  }
  if (!outcome.ok) {
    // A malformed log is forged or broken on purpose; a timeout or a crash is ours.
    const suspicious = outcome.error === 'format'
    return { status: 'rejected', suspicious, summary: null, flags: [`replay_${outcome.error}`], desync: false }
  }
  const s = outcome.summary
  const flags: string[] = []
  const simS = outcome.endTick / TICK_HZ
  const wallS = wallMs / 1000
  if (simS > wallS * SIM_TIME_SLACK_RATIO + SIM_TIME_SLACK_S) {
    return { status: 'rejected', suspicious: true, summary: s, flags: ['sim_faster_than_wall'], desync: false }
  }
  const desync = outcome.firstDesync >= 0 || outcome.claimedHash !== s.hash
  if (s.illegalInputs > 0) {
    // In sync, the real client never sends an input the simulation refuses:
    // that log was written by hand. After a desync the client's view of the
    // game differs, so refused inputs are expected (and gain nothing).
    if (!desync) return { status: 'rejected', suspicious: true, summary: s, flags: ['illegal_inputs'], desync }
    flags.push('illegal_inputs')
  }
  if (desync) flags.push('desync')
  const unpaused = Math.max(0, wallS - Math.min(pausedMs / 1000, wallS))
  if (unpaused > simS * SLOW_MOTION_RATIO + SLOW_MOTION_SLACK_S) flags.push('slow_motion')
  // Sanity layer: the old plausibility bounds, now only a tripwire on the
  // simulation itself (a hit means the bounds or the rules drifted).
  const sanity = validateRun(level, submissionOf(s), Math.max(wallS, simS), heroPower(hero))
  for (const r of sanity.reasons) flags.push(`sanity:${r}`)
  return { status: 'paid', suspicious: false, summary: s, flags, desync }
}
