import type { AdProvider, Placement } from './AdProvider'
import { loadScript } from './loadScript'

/**
 * CrazyGames SDK v3.
 *
 * Basic Launch aşamasında SDK zorunlu değil ve reklamlar kapalı; o dönemde
 * `requestAd` "adsDisabledBasicLaunch" hatası döner. Bunu bir kez görünce
 * ödüllü düğmesini kapatıyoruz — basıldığında hiçbir şey olmayan bir düğme,
 * hiç olmayan düğmeden kötüdür.
 *
 * https://docs.crazygames.com/sdk/intro/
 */
const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'

interface AdCallbacks {
  adStarted?: () => void
  adFinished?: () => void
  adError?: (error: { code?: string; message?: string }) => void
}

interface CrazySdk {
  init(): Promise<void>
  environment: 'local' | 'crazygames' | 'disabled'
  ad: { requestAd(type: 'midgame' | 'rewarded', callbacks: AdCallbacks): void }
  game: {
    gameplayStart(): void
    gameplayStop(): void
    loadingStart(): void
    loadingStop(): void
  }
}

export class CrazyGamesAdProvider implements AdProvider {
  readonly name = 'crazygames'

  private sdk: CrazySdk | null = null
  private rewardedDisabled = false

  async init(): Promise<void> {
    try {
      await loadScript(SDK_URL)
      const sdk = (window as unknown as { CrazyGames?: { SDK?: CrazySdk } }).CrazyGames?.SDK
      if (!sdk) throw new Error('CrazyGames SDK bulunamadı')

      await sdk.init()
      this.sdk = sdk
      // 'disabled' ortamı: oyun portal dışında açılmış, reklam gelmeyecek.
      if (sdk.environment === 'disabled') this.rewardedDisabled = true

      this.sdk.game.loadingStart()
    } catch (err) {
      // SDK yoksa oyun yine tam çalışmalı — sadece reklamsız.
      console.warn('[ads] CrazyGames SDK başlatılamadı, reklamsız devam ediliyor', err)
      this.sdk = null
    }
  }

  rewardedAvailable(): boolean {
    return this.sdk !== null && !this.rewardedDisabled
  }

  /**
   * Reklam çağrısı hiçbir zaman reddedilmez: hata da "reklam gösterilemedi"
   * anlamına gelir ve oyun akışı bundan etkilenmemeli.
   */
  private request(type: 'midgame' | 'rewarded'): Promise<boolean> {
    const sdk = this.sdk
    if (!sdk) return Promise.resolve(false)

    return new Promise((resolve) => {
      let settled = false
      const done = (value: boolean): void => {
        if (settled) return
        settled = true
        resolve(value)
      }

      sdk.ad.requestAd(type, {
        adFinished: () => done(true),
        adError: (error) => {
          if (error?.code === 'adsDisabledBasicLaunch') this.rewardedDisabled = true
          done(false)
        },
      })
    })
  }

  rewarded(placement: Placement): Promise<boolean> {
    void placement
    return this.request('rewarded')
  }

  async interstitial(placement: Placement): Promise<void> {
    void placement
    await this.request('midgame')
  }

  gameplayStart(): void {
    this.sdk?.game.gameplayStart()
  }

  gameplayStop(): void {
    this.sdk?.game.gameplayStop()
  }

  loadingFinished(): void {
    this.sdk?.game.loadingStop()
  }
}
