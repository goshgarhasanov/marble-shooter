/**
 * Module-level ad service: the active `AdProvider`, the gameplay session
 * (start/stop events) and the interstitial cadence (`AdPolicy`). Scenes call
 * `ads()` / `gameplay()`; main.ts installs the platform's provider.
 */
import { BALANCE } from '../core/balance'
import { NullAdProvider, type AdProvider } from './AdProvider'
import { AdPolicy } from '../platform/adPolicy'
import { GameplaySession } from './session'

export type { AdProvider }

/**
 * Interstitial cadence must be remembered for the whole session: the game
 * scene is rebuilt every level, so a counter kept there would reset every level.
 */
export const interstitials = new AdPolicy({
  skipLevels: BALANCE.ads.interstitialSkipLevels,
  minLevelsBetween: 2,
  minGapSec: BALANCE.ads.interstitialMinGap,
  maxPerSession: BALANCE.ads.interstitialMaxPerSession,
})

/**
 * The active provider and gameplay session.
 *
 * Kept at module level instead of passing the provider to every scene: ads
 * are a side service reachable from anywhere that must not change the game
 * flow. Until `boot()` finishes, `NullAdProvider` is active, so the game
 * works fully even if the SDK never loads.
 */
let provider: AdProvider = new NullAdProvider()
let session = new GameplaySession(provider)

/** Swaps the provider (boot); stops any running gameplay session first. */
export function setAdProvider(next: AdProvider): void {
  session.stop()
  provider = next
  session = new GameplaySession(next)
}

/** The active ad provider. */
export function ads(): AdProvider {
  return provider
}

/** The gameplay start/stop session (portal event contract). */
export function gameplay(): GameplaySession {
  return session
}
