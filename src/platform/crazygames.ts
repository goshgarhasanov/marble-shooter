/**
 * CrazyGames SDK v3: ads through CrazyGamesAdProvider (src/ads), plus the
 * data module (cloud save for signed-in players), invite links and the
 * account prompt. https://docs.crazygames.com/sdk/intro/
 */
import { CrazyGamesAdProvider } from '../ads/CrazyGamesAdProvider'
import { WebPlatform } from './web'
import type { PlatformCaps, PlatformId } from './types'

interface CrazyExtras {
  data?: { getItem(k: string): string | null; setItem(k: string, v: string): void }
  game?: { inviteLink?(params: Record<string, string>): string }
  user?: { isUserAccountAvailable?: boolean; showAuthPrompt?(): Promise<unknown>; systemInfo?: { locale?: string } }
}

const SAVE_KEY = 'marble-save'

function sdk(): CrazyExtras | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { CrazyGames?: { SDK?: CrazyExtras } }).CrazyGames?.SDK ?? null
}

export class CrazyGamesPlatform extends WebPlatform {
  override readonly id: PlatformId = 'crazygames'
  override readonly caps: PlatformCaps = { ads: true, cloudSave: true, login: true, singleCurrency: false, iap: false }
  override readonly ads = new CrazyGamesAdProvider()

  override async init(): Promise<void> {
    await this.ads.init()
  }
  override language(): string | null {
    return sdk()?.user?.systemInfo?.locale ?? null
  }
  override async cloudLoad(): Promise<Record<string, string> | null> {
    try {
      const raw = sdk()?.data?.getItem(SAVE_KEY)
      return raw ? (JSON.parse(raw) as Record<string, string>) : null
    } catch {
      return null
    }
  }
  override async cloudSave(data: Record<string, string>): Promise<boolean> {
    const d = sdk()?.data
    if (!d) return false
    d.setItem(SAVE_KEY, JSON.stringify(data))
    return true
  }
  /** CrazyGames invite link, carrying the link's own params (a duel id, the tomb). */
  override async linkFor(url: string): Promise<string> {
    const params = Object.fromEntries(new URL(url, location.href).searchParams)
    return sdk()?.game?.inviteLink?.({ ...params, from: 'share' }) ?? url
  }
  override async login(): Promise<boolean> {
    const u = sdk()?.user
    if (!u?.isUserAccountAvailable || !u.showAuthPrompt) return false
    return u.showAuthPrompt().then(
      () => true,
      () => false,
    )
  }
}
