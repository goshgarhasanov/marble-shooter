/**
 * Yandex Games SDK v2 (https://yandex.ru/dev/games/doc/en/sdk/sdk-about).
 * The SDK script is served by Yandex itself at /sdk.js next to the game.
 * Ads: fullscreen (interstitial) and rewarded video; LoadingAPI.ready and
 * GameplayAPI start/stop are required by moderation. Language comes from
 * environment.i18n.lang, the clock from serverTime(), the cloud save from
 * player data. No keys are needed: the game ID comes from the hosting.
 */
import type { AdProvider, Placement } from '../ads/AdProvider'
import { loadScript } from '../ads/loadScript'
import { WebPlatform } from './web'
import type { PlatformCaps, PlatformId } from './types'

interface AdvCallbacks {
  onOpen?: () => void
  onClose?: (wasShown?: boolean) => void
  onRewarded?: () => void
  onError?: (e: unknown) => void
}

interface YaPlayer {
  getData(keys?: string[]): Promise<Record<string, unknown>>
  setData(data: Record<string, unknown>, flush?: boolean): Promise<void>
  isAuthorized?(): boolean
}

interface YaSdk {
  environment: { i18n: { lang: string } }
  serverTime(): number
  adv: {
    showFullscreenAdv(o: { callbacks: AdvCallbacks }): void
    showRewardedVideo(o: { callbacks: AdvCallbacks }): void
  }
  features: {
    LoadingAPI?: { ready(): void }
    GameplayAPI?: { start(): void; stop(): void }
  }
  getPlayer(o?: { scopes?: boolean }): Promise<YaPlayer>
  auth?: { openAuthDialog(): Promise<void> }
  shortcut?: unknown
}

const SAVE_KEY = 'save'

export class YandexAdProvider implements AdProvider {
  readonly name = 'yandex'
  sdk: YaSdk | null = null

  async init(): Promise<void> {
    try {
      await loadScript('/sdk.js')
      const ya = (window as unknown as { YaGames?: { init(): Promise<YaSdk> } }).YaGames
      if (!ya) throw new Error('YaGames missing')
      this.sdk = await ya.init()
    } catch (err) {
      console.warn('[platform] Yandex SDK unavailable, playing without it', err)
      this.sdk = null
    }
  }
  rewardedAvailable(): boolean {
    return this.sdk !== null
  }
  rewarded(placement: Placement): Promise<boolean> {
    void placement
    const sdk = this.sdk
    if (!sdk) return Promise.resolve(false)
    return new Promise((resolve) => {
      let rewarded = false
      sdk.adv.showRewardedVideo({
        callbacks: {
          onRewarded: () => (rewarded = true),
          onClose: () => resolve(rewarded),
          onError: () => resolve(false),
        },
      })
    })
  }
  interstitial(placement: Placement): Promise<void> {
    void placement
    const sdk = this.sdk
    if (!sdk) return Promise.resolve()
    return new Promise((resolve) => {
      sdk.adv.showFullscreenAdv({ callbacks: { onClose: () => resolve(), onError: () => resolve() } })
    })
  }
  gameplayStart(): void {
    this.sdk?.features.GameplayAPI?.start()
  }
  gameplayStop(): void {
    this.sdk?.features.GameplayAPI?.stop()
  }
  loadingFinished(): void {
    this.sdk?.features.LoadingAPI?.ready()
  }
}

export class YandexPlatform extends WebPlatform {
  override readonly id: PlatformId = 'yandex'
  override readonly caps: PlatformCaps = { ads: true, cloudSave: true, login: true, singleCurrency: false, iap: false }
  override readonly ads = new YandexAdProvider()
  private player: YaPlayer | null = null

  override async init(): Promise<void> {
    await this.ads.init()
    this.player = (await this.ads.sdk?.getPlayer({ scopes: false }).catch(() => null)) ?? null
  }
  override language(): string | null {
    return this.ads.sdk?.environment.i18n.lang ?? null
  }
  override serverTime(): number | null {
    try {
      return this.ads.sdk?.serverTime() ?? null
    } catch {
      return null
    }
  }
  override async cloudLoad(): Promise<Record<string, string> | null> {
    if (!this.player) return null
    const d = await this.player.getData([SAVE_KEY]).catch(() => null)
    const v = d?.[SAVE_KEY]
    return v && typeof v === 'object' ? (v as Record<string, string>) : null
  }
  override async cloudSave(data: Record<string, string>): Promise<boolean> {
    if (!this.player) return false
    return this.player.setData({ [SAVE_KEY]: data }).then(
      () => true,
      () => false,
    )
  }
  override async login(): Promise<boolean> {
    const auth = this.ads.sdk?.auth
    if (!auth) return false
    return auth.openAuthDialog().then(
      () => true,
      () => false,
    )
  }
}
