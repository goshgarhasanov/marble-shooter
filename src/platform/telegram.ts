/**
 * Telegram Mini App (https://core.telegram.org/bots/webapps). The script
 * telegram-web-app.js comes from telegram.org. Language from the user's
 * Telegram client, save in CloudStorage (per user, per bot), share through
 * the t.me share sheet. Telegram has no ad network of its own; ads stay off
 * here until a network is chosen (any of them plugs in as an AdProvider).
 */
import { NullAdProvider, type AdProvider, type Placement } from '../ads/AdProvider'
import { loadScript } from '../ads/loadScript'
import { WebPlatform } from './web'
import type { PlatformCaps, PlatformId } from './types'

interface TgWebApp {
  ready(): void
  expand(): void
  initDataUnsafe?: { user?: { language_code?: string } }
  openTelegramLink?(url: string): void
  CloudStorage?: {
    getItem(k: string, cb: (err: unknown, v?: string) => void): void
    setItem(k: string, v: string, cb?: (err: unknown, ok?: boolean) => void): void
  }
  disableVerticalSwipes?(): void
}

const SAVE_KEY = 'save'
/** CloudStorage values are capped at 4096 characters. */
const MAX_VALUE = 4096

/** No ads in the Mini App build: nothing to show, nothing offered. */
class NoAds extends NullAdProvider {
  override rewardedAvailable(): boolean {
    return false
  }
  override async rewarded(placement: Placement): Promise<boolean> {
    void placement
    return false
  }
}

function tg(): TgWebApp | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp ?? null
}

export class TelegramPlatform extends WebPlatform {
  override readonly id: PlatformId = 'telegram'
  override readonly caps: PlatformCaps = { ads: false, cloudSave: true, login: false, singleCurrency: false, iap: false }
  override readonly ads: AdProvider = new NoAds()

  override async init(): Promise<void> {
    try {
      if (!tg()) await loadScript('https://telegram.org/js/telegram-web-app.js')
      const app = tg()
      app?.ready()
      app?.expand()
      app?.disableVerticalSwipes?.()
    } catch (err) {
      console.warn('[platform] Telegram WebApp unavailable', err)
    }
  }
  override language(): string | null {
    return tg()?.initDataUnsafe?.user?.language_code ?? null
  }
  override cloudLoad(): Promise<Record<string, string> | null> {
    const cs = tg()?.CloudStorage
    if (!cs) return Promise.resolve(null)
    return new Promise((resolve) => {
      cs.getItem(SAVE_KEY, (err, v) => {
        if (err || !v) return resolve(null)
        try {
          resolve(JSON.parse(v) as Record<string, string>)
        } catch {
          resolve(null)
        }
      })
    })
  }
  override cloudSave(data: Record<string, string>): Promise<boolean> {
    const cs = tg()?.CloudStorage
    const raw = JSON.stringify(data)
    if (!cs || raw.length > MAX_VALUE) return Promise.resolve(false)
    return new Promise((resolve) => cs.setItem(SAVE_KEY, raw, (err) => resolve(!err)))
  }
  override async share(url: string, text: string): Promise<boolean> {
    const app = tg()
    url = await this.linkFor(url)
    if (!app?.openTelegramLink) return super.share(url, text)
    app.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`)
    return true
  }
}
