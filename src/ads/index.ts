import { BALANCE } from '../core/balance'
import { NullAdProvider, type AdProvider } from './AdProvider'
import { AdPolicy } from '../platform/adPolicy'
import { GameplaySession } from './session'

export type { AdProvider }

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
