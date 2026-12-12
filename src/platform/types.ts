/**
 * One interface for every place the game ships to: our own site, Yandex
 * Games, CrazyGames, Poki and Telegram Mini Apps.
 *
 * The game never talks to a portal SDK directly. It asks the platform for
 * ads (through src/ads, which the platform supplies), the player's
 * language, the server clock, a cloud copy of the save, a share link and a
 * login. Every call degrades: with no SDK (or an SDK that fails to load)
 * the web behaviour applies and the game runs in full.
 */
import type { AdProvider } from '../ads/AdProvider'

export type PlatformId = 'web' | 'yandex' | 'crazygames' | 'poki' | 'telegram'

export interface PlatformCaps {
  /** Portal ads exist at all (rewarded/interstitial may still be unfilled). */
  ads: boolean
  /** A cloud copy of the save survives a cleared browser. */
  cloudSave: boolean
  /** The portal offers its own sign-in. */
  login: boolean
  /** Single soft currency: gems hidden and converted to coins (Poki rule). */
  singleCurrency: boolean
  /** Real-money purchases may be shown. */
  iap: boolean
}

export interface Platform {
  readonly id: PlatformId
  readonly caps: PlatformCaps
  /** The ad back-end handed to src/ads (NullAdProvider when none). */
  readonly ads: AdProvider
  /** Load the SDK. Never throws: failure falls back to web behaviour. */
  init(): Promise<void>
  /** 0..1 while assets load (portals show their own bar). */
  loadingProgress(p: number): void
  /** Assets are in: the portal may hide its loader. */
  loadingFinished(): void
  gameplayStart(): void
  gameplayStop(): void
  /** The player's language as the portal knows it ('tr', 'ru', ...), or null. */
  language(): string | null
  /** The portal's clock (ms) when it has one; event dates trust it over the device. */
  serverTime(): number | null
  /** The cloud copy of the save, or null. Keys/values as in localStorage. */
  cloudLoad(): Promise<Record<string, string> | null>
  cloudSave(data: Record<string, string>): Promise<boolean>
  /** Share a link (native sheet, portal share, or copy). True if something happened. */
  share(url: string, text: string): Promise<boolean>
  /**
   * The link a friend should open for `url` (its query: `?duel=`, `?tomb`):
   * on a portal the portal's own page (Poki shareable URL, CrazyGames
   * invite link), else `url` itself.
   */
  linkFor(url: string): Promise<string>
  /**
   * Share a file (a highlight clip) with its link through the system share
   * sheet. 'unsupported' when the platform cannot take files: the caller
   * saves the file and shares the link with `share`.
   */
  shareFile(file: File, url: string, text: string): Promise<'shared' | 'cancelled' | 'unsupported'>
  /** Portal sign-in prompt; false when none or declined. */
  login(): Promise<boolean>
}
