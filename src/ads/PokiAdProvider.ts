import type { AdProvider, Placement } from './AdProvider'
import { loadScript } from './loadScript'

/**
 * Poki SDK v2.
 *
 * Poki's event contract is strict: `gameplayStart` on the first player
 * input, `gameplayStop` on every interruption, and neither may repeat
 * back to back. `GameplaySession` (src/ads/session.ts) guarantees the rule;
 * the provider only forwards.
 *
 * https://developers.poki.com/guide/sdk-html5
 */
const SDK_URL = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js'

interface PokiSdk {
  init(): Promise<void>
  gameLoadingFinished(): void
  gameplayStart(): void
  gameplayStop(): void
  commercialBreak(beforeAd?: () => void): Promise<void>
  rewardedBreak(beforeAd?: () => void): Promise<boolean>
}

export class PokiAdProvider implements AdProvider {
  readonly name = 'poki'

  private sdk: PokiSdk | null = null

  async init(): Promise<void> {
    try {
      await loadScript(SDK_URL)
      const sdk = (window as unknown as { PokiSDK?: PokiSdk }).PokiSDK
      if (!sdk) throw new Error('Poki SDK bulunamadı')

      // Poki's own advice: load the game even if init fails.
      await sdk.init().catch(() => undefined)
      this.sdk = sdk
    } catch (err) {
      console.warn('[ads] Poki SDK başlatılamadı, reklamsız devam ediliyor', err)
      this.sdk = null
    }
  }

  rewardedAvailable(): boolean {
    return this.sdk !== null
  }

  async rewarded(placement: Placement): Promise<boolean> {
    void placement
    if (!this.sdk) return false
    // Audio ducking is done at the call site (GameScene -> Audio.duck); no
    // need to do it a second time here.
    return this.sdk.rewardedBreak().catch(() => false)
  }

  async interstitial(placement: Placement): Promise<void> {
    void placement
    if (!this.sdk) return
    await this.sdk.commercialBreak().catch(() => undefined)
  }

  gameplayStart(): void {
    this.sdk?.gameplayStart()
  }

  gameplayStop(): void {
    this.sdk?.gameplayStop()
  }

  loadingFinished(): void {
    this.sdk?.gameLoadingFinished()
  }
}
