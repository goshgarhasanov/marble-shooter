/**
 * The platform the build targets (VITE_TARGET: none | yandex | crazygames |
 * poki | telegram).
 */
import type { Platform, PlatformId } from './types'
import { WebPlatform } from './web'

export type { Platform, PlatformCaps, PlatformId } from './types'
export { AdPolicy, type AdContext, type AdRules } from './adPolicy'

let current: Platform = new WebPlatform()

export function platform(): Platform {
  return current
}

export function targetOf(env: string | undefined): PlatformId {
  switch (env) {
    case 'yandex':
    case 'crazygames':
    case 'poki':
    case 'telegram':
      return env
    default:
      return 'web'
  }
}

/** Any platform by id (tests, tools). The game itself boots `buildPlatform()`. */
export async function createPlatform(target: PlatformId): Promise<Platform> {
  switch (target) {
    case 'yandex':
      return new (await import('./yandex')).YandexPlatform()
    case 'crazygames':
      return new (await import('./crazygames')).CrazyGamesPlatform()
    case 'poki':
      return new (await import('./poki')).PokiPlatform()
    case 'telegram':
      return new (await import('./telegram')).TelegramPlatform()
    default:
      return new WebPlatform()
  }
}

/**
 * The platform of THIS build. The comparisons are against a constant Vite
 * substitutes at build time, so Rollup drops every other portal's branch
 * and its chunk: a Poki zip contains no Yandex code, and so on.
 */
export async function buildPlatform(): Promise<Platform> {
  if (import.meta.env.VITE_TARGET === 'yandex') return new (await import('./yandex')).YandexPlatform()
  if (import.meta.env.VITE_TARGET === 'crazygames') return new (await import('./crazygames')).CrazyGamesPlatform()
  if (import.meta.env.VITE_TARGET === 'poki') return new (await import('./poki')).PokiPlatform()
  if (import.meta.env.VITE_TARGET === 'telegram') return new (await import('./telegram')).TelegramPlatform()
  return new WebPlatform()
}

export function setPlatform(p: Platform): void {
  current = p
}

/** Poki-style builds: one currency, no gems anywhere. */
export function singleCurrency(): boolean {
  return current.caps.singleCurrency
}
