/**
 * Poki: ads through PokiAdProvider (src/ads). Poki asks for a single soft
 * currency and no external purchases, so the build hides gems (they are
 * paid out as coins, see src/platform/currency.ts) and the shop sells for
 * coins only. Share uses Poki's shareable URL so the link opens on Poki.
 */
import { PokiAdProvider } from '../ads/PokiAdProvider'
import { WebPlatform } from './web'
import type { PlatformCaps, PlatformId } from './types'

interface PokiExtras {
  shareableURL?(params: Record<string, string>): Promise<string>
}

export class PokiPlatform extends WebPlatform {
  override readonly id: PlatformId = 'poki'
  override readonly caps: PlatformCaps = { ads: true, cloudSave: false, login: false, singleCurrency: true, iap: false }
  override readonly ads = new PokiAdProvider()

  override async init(): Promise<void> {
    await this.ads.init()
  }
  override async share(url: string, text: string): Promise<boolean> {
    const sdk = (window as unknown as { PokiSDK?: PokiExtras }).PokiSDK
    const params = Object.fromEntries(new URL(url, location.href).searchParams)
    const link = sdk?.shareableURL ? await sdk.shareableURL(params).catch(() => url) : url
    return super.share(link, text)
  }
}
