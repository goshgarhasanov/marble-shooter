import { BALANCE } from '../core/balance'
import { NullAdProvider, PLACEMENT, type AdProvider, type Placement } from './AdProvider'
import { InterstitialGate } from './gate'
import { AdPolicy } from '../platform/adPolicy'
import { GameplaySession } from './session'

export type { AdProvider, Placement }
export { NullAdProvider, GameplaySession, InterstitialGate, PLACEMENT }

/**
 * Geçiş reklamı sıklığı oturum boyunca hatırlanmalı: sahne her bölümde
 * yeniden kuruluyor, sayaç orada tutulsa her bölümde sıfırlanırdı.
 */
export const interstitials = new AdPolicy({
  skipLevels: BALANCE.ads.interstitialSkipLevels,
  minLevelsBetween: 2,
  minGapSec: BALANCE.ads.interstitialMinGap,
  maxPerSession: BALANCE.ads.interstitialMaxPerSession,
})

/**
 * Etkin sağlayıcı ve oynanış oturumu.
 *
 * Sahnelere sağlayıcıyı tek tek geçirmek yerine modül düzeyinde tutuluyor:
 * reklam, oyunun her yerinden erişilen ama akışını değiştirmemesi gereken bir
 * yan servis. `boot()` tamamlanana kadar `NullAdProvider` geçerli — bu sayede
 * SDK yüklenmese bile oyun tam çalışır.
 */
let provider: AdProvider = new NullAdProvider()
let session = new GameplaySession(provider)

export function setAdProvider(next: AdProvider): void {
  session.stop()
  provider = next
  session = new GameplaySession(next)
}

export function ads(): AdProvider {
  return provider
}

export function gameplay(): GameplaySession {
  return session
}

/**
 * Hedef platformu build zamanında seç:
 *   VITE_TARGET=poki | crazygames | none
 *
 * SDK'lar dinamik import ile yükleniyor: kendi barındırdığımız sürümün
 * paketine portal kodu girmesin.
 *
 * Henüz yazılmadı: GameDistribution (npm run build:gd) — hesap açıldığında
 * aynı arayüzü uygulayan bir sağlayıcı eklenecek.
 */
export async function createAdProvider(): Promise<AdProvider> {
  const target = import.meta.env.VITE_TARGET ?? 'none'

  switch (target) {
    case 'crazygames': {
      const { CrazyGamesAdProvider } = await import('./CrazyGamesAdProvider')
      return new CrazyGamesAdProvider()
    }
    case 'poki': {
      const { PokiAdProvider } = await import('./PokiAdProvider')
      return new PokiAdProvider()
    }
    case 'gd':
      console.warn('[ads] GameDistribution sağlayıcısı henüz yazılmadı, reklamsız devam ediliyor')
      return new NullAdProvider()
    default:
      return new NullAdProvider()
  }
}
