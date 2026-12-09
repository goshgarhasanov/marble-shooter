import type { AdProvider, Placement } from './AdProvider'
import { loadScript } from './loadScript'

/**
 * Poki SDK v2.
 *
 * Poki'nin olay sözleşmesi katı: `gameplayStart` ilk oyuncu girdisinde,
 * `gameplayStop` her kesintide ve ikisi art arda tekrarlanamaz. Bu kural
 * `GameplaySession` (src/ads/session.ts) tarafından garanti ediliyor,
 * sağlayıcı sadece iletiyor.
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

      // Poki'nin kendi tavsiyesi: init başarısız olsa bile oyunu yükle.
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
    // Ses kısma çağrı yerinde yapılıyor (GameScene → Audio.duck), burada
    // ikinci kez yapmaya gerek yok.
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
