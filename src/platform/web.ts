import { NullAdProvider, type AdProvider } from '../ads/AdProvider'
import type { Platform, PlatformCaps, PlatformId } from './types'

/** Our own site (and the fallback for every portal whose SDK fails). */
export class WebPlatform implements Platform {
  readonly id: PlatformId = 'web'
  readonly caps: PlatformCaps = { ads: false, cloudSave: false, login: false, singleCurrency: false, iap: false }
  readonly ads: AdProvider = new NullAdProvider()

  async init(): Promise<void> {}
  loadingProgress(p: number): void {
    void p
  }
  loadingFinished(): void {
    this.ads.loadingFinished()
  }
  gameplayStart(): void {
    this.ads.gameplayStart()
  }
  gameplayStop(): void {
    this.ads.gameplayStop()
  }
  language(): string | null {
    return null
  }
  serverTime(): number | null {
    return null
  }
  async cloudLoad(): Promise<Record<string, string> | null> {
    return null
  }
  async cloudSave(data: Record<string, string>): Promise<boolean> {
    void data
    return false
  }
  async share(url: string, text: string): Promise<boolean> {
    return webShare(url, text)
  }
  async login(): Promise<boolean> {
    return false
  }
}

/** Native share sheet when there is one, else the clipboard. */
export async function webShare(url: string, text: string): Promise<boolean> {
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ text, url })
      return true
    }
  } catch {
    return false // dismissed
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`.trim())
    return true
  } catch {
    return false
  }
}
