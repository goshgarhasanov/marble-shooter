/**
 * Ad cadence rules, in one pure class (no SDK, no clock of its own).
 *
 * - never an interstitial after a failed level: losing is bad enough;
 * - never after every level: at least `minLevelsBetween` finished levels
 *   between two interstitials, none in the first `skipLevels`;
 * - at least `minGapSec` seconds apart, at most `maxPerSession`;
 * - a rewarded ad the player just watched counts as an ad shown (gap);
 * - rewarded ads only on the player's own tap, never auto-played;
 * - no ads of any kind in ranked modes (Daily Tomb ranked try, duels):
 *   the run must be the same for everyone.
 */
export interface AdRules {
  skipLevels: number
  minLevelsBetween: number
  minGapSec: number
  maxPerSession: number
}

export interface AdContext {
  /** The level just finished was won. */
  won: boolean
  /** A ranked run (equal conditions for every player). */
  ranked: boolean
}

export class AdPolicy {
  private shown = 0
  private lastAdAt = 0
  private levels = 0
  private levelsAtLastAd = 0

  constructor(private readonly rules: AdRules) {}

  /** A level ended (won or lost), in any mode. */
  levelFinished(): void {
    this.levels++
  }

  interstitialAllowed(nowMs: number, ctx: AdContext): boolean {
    if (ctx.ranked || !ctx.won) return false
    if (this.levels <= this.rules.skipLevels) return false
    if (this.shown >= this.rules.maxPerSession) return false
    if (this.shown > 0 && this.levels - this.levelsAtLastAd < Math.max(2, this.rules.minLevelsBetween)) return false
    if (this.lastAdAt > 0 && nowMs - this.lastAdAt < this.rules.minGapSec * 1000) return false
    return true
  }

  interstitialShown(nowMs: number): void {
    this.shown++
    this.lastAdAt = nowMs
    this.levelsAtLastAd = this.levels
  }

  /** Rewarded: only what the player chose, never in ranked runs. */
  rewardedAllowed(trigger: 'user' | 'auto', ranked: boolean): boolean {
    return trigger === 'user' && !ranked
  }

  /** A rewarded ad played: the next interstitial waits the full gap. */
  rewardedShown(nowMs: number): void {
    this.lastAdAt = nowMs
  }

  // Back-compat with the old InterstitialGate call sites.
  shouldShow(nowMs: number): boolean {
    return this.interstitialAllowed(nowMs, { won: true, ranked: false })
  }
  markShown(nowMs: number): void {
    this.interstitialShown(nowMs)
  }
}
