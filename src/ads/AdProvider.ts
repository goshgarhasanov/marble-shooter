/**
 * Ad layer abstraction.
 *
 * The same game code runs on several revenue channels:
 *   - web / Poki        -> Poki SDK
 *   - web / CrazyGames  -> CrazyGames SDK
 *   - Yandex, Telegram  -> their platform back-ends (src/platform/)
 *   - mobile / Capacitor -> LevelPlay mediation (planned)
 *
 * The game must not know which one it runs on. Putting this interface in
 * on day one is far cheaper than sprinkling several SDKs through gameplay
 * code later. WHEN an ad may show is decided by `AdPolicy`
 * (src/platform/adPolicy.ts), not by providers.
 */
/**
 * Placement names. Portal dashboards split revenue by these names, so they
 * live in one list instead of free strings: sending the same placement with
 * two spellings silently splits the report in two.
 *
 * ALL ARE OPTIONAL. None stands in the way of progress: making a rewarded
 * ad a progress gate is a direct rejection reason on Poki.
 */
export const PLACEMENT = {
  /** Revive in a lost level. */
  continue: 'continue',
  /** Double the coins collected AFTER a level is won. */
  doubleCoins: 'double-coins',
  /** "Start with a bomb" offer at the start of a level. */
  levelBooster: 'level-booster',
  /** Interstitial between levels (not rewarded). */
  levelEnd: 'level-end',
} as const

/** One of the `PLACEMENT` values. */
export type Placement = (typeof PLACEMENT)[keyof typeof PLACEMENT]

/** What every ad back-end implements. Calls never throw; a failure means "no ad". */
export interface AdProvider {
  readonly name: string

  init(): Promise<void>

  /**
   * Can a rewarded ad really be shown?
   *
   * The UI decides by this: without inventory the "Watch ad" button is not
   * drawn at all. A button that does nothing when pressed is far worse than
   * no button.
   */
  rewardedAvailable(): boolean

  /**
   * Rewarded ad. Returns true if the user watched to the end.
   *
   * `placement` is for reporting; it does not change the flow. Use the
   * `PLACEMENT` constant for known names.
   */
  rewarded(placement: Placement): Promise<boolean>

  /** Interstitial. Between levels; do not overuse, it lowers D1 retention. */
  interstitial(placement: Placement): Promise<void>

  /**
   * Portal SDKs want to know when gameplay starts and stops (to show ads at
   * the right moment). Poki requires it.
   */
  gameplayStart(): void
  gameplayStop(): void
  loadingFinished(): void
}

/** For development: shows nothing, always counts the rewarded ad as watched. */
export class NullAdProvider implements AdProvider {
  readonly name = 'null'

  async init(): Promise<void> {}

  /**
   * True in development so the rewarded flow can be tried without an SDK.
   * False in production, because a free "continue" without a real ad would
   * break the balance.
   */
  rewardedAvailable(): boolean {
    return import.meta.env.DEV
  }

  async rewarded(placement: Placement): Promise<boolean> {
    console.info(`[ads] ödüllü reklam atlandı: ${placement}`)
    return true
  }

  async interstitial(placement: Placement): Promise<void> {
    console.info(`[ads] geçiş reklamı atlandı: ${placement}`)
  }

  // Logged in development so portal events can be checked from the console:
  // only this way can you see that `gameplayStop` really goes out when the
  // tab is hidden.
  gameplayStart(): void {
    console.info('[ads] gameplayStart')
  }

  gameplayStop(): void {
    console.info('[ads] gameplayStop')
  }
  loadingFinished(): void {}
}
