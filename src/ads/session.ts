import type { AdProvider } from './AdProvider'

/**
 * Manages the `gameplayStart` / `gameplayStop` pair in one place.
 *
 * Portal SDKs require the two events to ALTERNATE: sending two starts or
 * two stops in a row is a direct rejection reason in Poki QA. Instead of
 * hoping every scene gets it right on its own, the flag lives here and a
 * duplicate call is silently swallowed (test/ads.test.ts).
 *
 * The same channel also tells the portal the game is stopped while an ad
 * shows: stop before the ad, start after it.
 */
export class GameplaySession {
  private active = false

  constructor(private readonly ads: AdProvider) {}

  /** Called on the player's first real input, NOT when the scene opens. */
  start(): void {
    if (this.active) return
    this.active = true
    this.ads.gameplayStart()
  }

  /** Menu, level end, pause, ad: every moment gameplay is interrupted. */
  stop(): void {
    if (!this.active) return
    this.active = false
    this.ads.gameplayStop()
  }

  get isActive(): boolean {
    return this.active
  }
}
