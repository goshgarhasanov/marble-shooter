/**
 * Plausibility checks for a submitted level result.
 *
 * The client is never trusted for rewards: coins, stars and unlocks are
 * computed on the server from the submitted counters, and the counters
 * themselves must fit what the game's rules make physically possible within
 * the SERVER-measured time between run start and finish. A result outside
 * the bounds is rejected and the account's suspicion score goes up.
 *
 * The bounds are deliberately generous: a false positive punishes an honest
 * player, a false negative only lets someone cheat inside the rules' limits.
 */
import { BALANCE, FROG_POWER, GOLDEN_BONUS, POWER_CONFIG, RULES, levelSpec, peakSpeedFactor, tracksOf, type CharacterPower } from '../src/core'
import { powerBounds } from '../src/core/powers'

/** Counters of a finished run as the replay (not the client) reports them. */
export interface RunSubmission {
  cleared: boolean
  levelScore: number
  shots: number
  ballsPopped: number
  longestCombo: number
  longestStreak: number
  powerUpsUsed: number
  coinsCollected: number
  gapShots: number
  /**
   * Hero power casts that spent the meter. Optional: older clients do not
   * send it (= 0). A power may remove many marbles at once, so each cast
   * widens the per-shot and per-second bounds by what that power can do.
   */
  heroPowers?: number
  /** Client-measured play time (ms), informational. */
  durationMs: number
}

/** Result of the plausibility checks: ok, or the reason it was refused. */
export interface Verdict {
  ok: boolean
  /** Reasons for rejection (empty when ok). */
  reasons: string[]
}

/** Fastest possible fire rate (accuracy power-up interval is 110 ms). */
const MAX_SHOTS_PER_SECOND = 1000 / 110
/** Seconds of play the fastest legitimate clear needs per marble in the level. */
const MIN_SECONDS_PER_BALL = 0.1
/** Minimum seconds between coin spawns (GameScene spawns every 9-15 s). */
const COIN_INTERVAL = 9
/** The first coin appears 6.5 s into a level. */
const FIRST_COIN_AT = 6.5
/** Longest chain reaction the bound accepts (sim bots: 23 in a long Anubis level-14 game). */
const MAX_COMBO = 30
/**
 * Points one lucky opening chain reaction can score at once (sim bots: 5500
 * in 2.5 s on level 11, 8200 in 4.2 s on level 45). Both time bounds below
 * allow one such burst on top of the steady rate.
 */
const OPENING_BURST = 9000
/** Most gaps a single shot can cross in practice. */
const MAX_GAPS_PER_SHOT = 4
/** Track length in marbles is ~90; the distance bonus is 25 per marble of room left. */
const MAX_DISTANCE_BONUS = 120 * 25
/**
 * Ceiling on points per second from pops, combos and streaks (coins, gap
 * shots and the distance bonus are bounded separately). A perfect-aim bot
 * peaks at ~275/s including coins (L100: 16710 in 61 s); 600 leaves >2x
 * headroom for honest outliers.
 */
const SCORE_PER_SECOND = 600
/**
 * Most marbles one shot can remove on average over a level (chain reactions,
 * bombs, lightning). Playtests peak at ~3.4 per shot; 12 is a loose ceiling
 * that stops "cleared in 1 shot" forgeries aimed at 3-star ratings.
 */
const MAX_POPS_PER_SHOT = 12
/** Safety margin on the feed-time bound (frame timing, rounding). */
const FEED_SLACK = 0.85
/**
 * Boss levels: the guardian falls after `bossHp` pops. Pops per second a
 * clear can average while bringing it down (bombs and lightning included);
 * real play stays near 1-2/s, the bound is loose on purpose. Recalibrated
 * on the canonical board (SIM_VERSION 2) with the sim bots and hero powers:
 * a perfect bot with Anubis/Pickpocket peaks at ~5.6/s on level 50.
 */
const BOSS_POPS_PER_SECOND = 7

/**
 * Seconds the chain needs to push every marble onto the track. The tail
 * segment is the only one that feeds, and it never moves faster than
 * `marchSpeed * spec.speed` (power-ups and the failure assist only slow it).
 * A level clears either after this, or earlier when the score meter fills.
 */
export function feedSeconds(level: number): number {
  const spec = levelSpec(level)
  // Twin tracks feed side by side; tide and boss surges speed the march up.
  const fed = Math.max(0, spec.balls - spec.preFill) / tracksOf(spec)
  return ((fed * BALANCE.spacing) / (BALANCE.marchSpeed * spec.speed * peakSpeedFactor(spec))) * FEED_SLACK
}

/** Score reachable in `seconds` of play, whatever the counters claim. */
export function maxScoreForTime(r: RunSubmission, seconds: number, powerPops = 0): number {
  return Math.ceil(
    seconds * SCORE_PER_SECOND +
      OPENING_BURST +
      // Hero power pops land in a burst (scored like a bomb, x2).
      powerPops * BALANCE.scorePerBall * 2 +
      r.coinsCollected * BALANCE.coinValue +
      r.gapShots * BALANCE.gapBonus * MAX_GAPS_PER_SHOT +
      MAX_DISTANCE_BONUS +
      GOLDEN_BONUS,
  )
}

/** Coins that can have spawned in `seconds` of play. */
export function maxCoins(seconds: number): number {
  return seconds < FIRST_COIN_AT ? 0 : Math.floor((seconds - FIRST_COIN_AT) / COIN_INTERVAL) + 1
}

/**
 * Shortest acceptable clear while the feed never stopped (the meter was not
 * filled): the whole chain had to come out, so half the feed time can only
 * be undercut by a forged result. A clear through a full meter ends early by
 * design (seconds, with a lucky opening chain reaction) and is bounded by
 * `meterSeconds` instead; boss levels by the boss's hit points.
 */
export function minDurationSeconds(level: number): number {
  const spec = levelSpec(level)
  // A boss level ends when the boss falls, not when the chain runs out.
  if (spec.rules.bossHp > 0) return Math.max(6, spec.rules.bossHp / BOSS_POPS_PER_SECOND)
  return Math.max(6, spec.balls * MIN_SECONDS_PER_BALL, feedSeconds(level) * 0.5)
}

/** Seconds needed to fill the score meter from pops alone (coins and gap shots count as instant). */
export function meterSeconds(level: number, r: RunSubmission, powerPops = 0): number {
  const instant =
    r.coinsCollected * BALANCE.coinValue + r.gapShots * BALANCE.gapBonus * MAX_GAPS_PER_SHOT + powerPops * BALANCE.scorePerBall * 2 + OPENING_BURST
  return Math.max(0, levelSpec(level).meterTarget - instant) / SCORE_PER_SECOND
}

/**
 * Upper bound on the level score for the submitted counters. Mirrors the
 * scoring in GameScene: per match `n * 10 * combo + 100 * (combo - 1)`,
 * bombs/lightning `n * 20`, gap shots `250 * gaps`, coins `500`, streak bonus
 * `streak * 10` per hit after the fifth, plus the end-of-level distance bonus.
 */
export function maxScore(r: RunSubmission): number {
  const c = Math.max(1, r.longestCombo)
  const matches = Math.ceil(r.ballsPopped / BALANCE.minMatch)
  const pops = r.ballsPopped * BALANCE.scorePerBall * Math.max(c, 2) + matches * BALANCE.comboBonus * (c - 1)
  const gaps = r.gapShots * BALANCE.gapBonus * MAX_GAPS_PER_SHOT
  const coins = r.coinsCollected * BALANCE.coinValue
  const streak = (BALANCE.chainScorePerShot * r.longestStreak * (r.longestStreak + 1)) / 2 + r.shots * BALANCE.chainScorePerShot * r.longestStreak
  // At most one golden marble per level.
  return Math.ceil(pops + gaps + coins + streak + MAX_DISTANCE_BONUS + GOLDEN_BONUS)
}

/**
 * @param power The hero power of the attempt (the server reads it from the
 *   hero equipped when the run ticket was opened).
 */
export function validateRun(level: number, r: RunSubmission, serverSeconds: number, power: CharacterPower = FROG_POWER): Verdict {
  const reasons: string[] = []
  const spec = levelSpec(level)
  const fail = (why: string): void => {
    reasons.push(why)
  }

  const ints: Array<keyof RunSubmission> = [
    'levelScore',
    'shots',
    'ballsPopped',
    'longestCombo',
    'longestStreak',
    'powerUpsUsed',
    'coinsCollected',
    'gapShots',
    'durationMs',
  ]
  for (const k of ints) {
    const v = r[k] as number
    if (!Number.isInteger(v) || v < 0) fail(`${k} not a non-negative integer`)
  }
  const uses = r.heroPowers ?? 0
  if (!Number.isInteger(uses) || uses < 0) fail('heroPowers not a non-negative integer')
  if (reasons.length) return { ok: false, reasons }

  // Hero powers: the meter fills only from pops (+1, +1.5 in a combo).
  const hero = powerBounds(power, uses, r.ballsPopped, spec.balls)
  if (uses > hero.maxUses) fail('more hero powers than pops can charge')

  // Time: the server's own clock is the authority.
  // Feed path only: a full meter (or a fallen boss) is bounded further down.
  if (r.cleared && spec.rules.bossHp === 0 && r.levelScore < spec.meterTarget && serverSeconds < minDurationSeconds(level)) {
    fail('cleared too fast')
  }
  if (r.durationMs / 1000 > serverSeconds + 5) fail('claimed duration exceeds server time')

  // Shots.
  if (r.shots > Math.ceil(serverSeconds * MAX_SHOTS_PER_SECOND) + 2) fail('too many shots for the time')
  if (r.cleared && r.shots < 1) fail('cleared without shooting')

  // Marbles: every popped marble is either part of the level or a fired one.
  const maxPopped = spec.balls + r.shots + hero.extraMarbles
  if (r.ballsPopped > maxPopped) fail('popped more marbles than exist')
  // No lower bound: when the Zuma meter fills, marbles still in the hole are
  // dropped, so a legitimate clear can pop fewer than `spec.balls`.

  // Counters bounded by other counters.
  if (r.longestStreak > r.shots) fail('streak longer than shots')
  if (r.gapShots > r.shots) fail('more gap shots than shots')
  if (r.longestCombo > Math.min(MAX_COMBO, Math.ceil(r.ballsPopped / BALANCE.minMatch))) fail('combo too long')
  if (r.powerUpsUsed > Math.floor(serverSeconds / POWER_CONFIG.spawnInterval) + 3) fail('too many power-ups')
  if (r.coinsCollected > maxCoins(serverSeconds)) fail('too many coins')

  // Score.
  if (r.levelScore > maxScore(r)) fail('score above the maximum possible')
  if (r.levelScore > maxScoreForTime(r, serverSeconds, hero.powerPops)) fail('score too high for the time')

  const shotPops = Math.max(0, r.ballsPopped - hero.powerPops)
  // Floor, not ceil: one opening shot can set off a chain reaction of 20+ (seen on level 8).
  if (r.cleared && r.shots < Math.floor(shotPops / MAX_POPS_PER_SHOT)) fail('too few shots for the marbles popped')
  // Shot-limited level: the frog stops firing at the limit.
  // (One rewarded continue per level adds RULES.continueShots.)
  if (spec.rules.shotLimit > 0 && r.shots > spec.rules.shotLimit + RULES.continueShots) fail('shots above the level limit')

  if (spec.rules.bossHp > 0) {
    // Boss level: cleared only by bringing the boss down, one hit point per pop.
    if (r.cleared && r.ballsPopped < spec.rules.bossHp) fail('boss not defeated')
    if (r.cleared && serverSeconds < Math.max(6, (spec.rules.bossHp - hero.powerPops) / BOSS_POPS_PER_SECOND)) fail('boss fell too fast')
    return { ok: reasons.length === 0, reasons }
  }

  // Without a full meter the feed never stopped, so the whole chain was popped.
  if (r.cleared && r.levelScore < spec.meterTarget && r.ballsPopped < spec.balls) fail('chain not fully popped')

  // Clearing: the meter must be full, or the whole chain must have had time to come out.
  if (r.cleared && serverSeconds < feedSeconds(level)) {
    // Early clear is only possible through the meter — which itself takes time to fill.
    if (r.levelScore < spec.meterTarget) fail('cleared before the chain could finish')
    else if (serverSeconds < meterSeconds(level, r, hero.powerPops)) fail('meter filled too fast')
  }

  return { ok: reasons.length === 0, reasons }
}
