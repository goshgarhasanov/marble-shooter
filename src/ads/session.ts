import type { AdProvider } from './AdProvider'

/**
 * `gameplayStart` / `gameplayStop` ikilisini tek yerden yönetir.
 *
 * Portal SDK'ları bu iki olayın SIRAYLA gelmesini şart koşuyor: art arda iki
 * start ya da iki stop göndermek Poki QA'sinde doğrudan reddedilme sebebi.
 * Her sahnenin bunu kendi başına doğru yapmasını ummak yerine bayrak burada
 * duruyor — çift çağrı sessizce yutuluyor.
 *
 * Ayrıca reklam gösterirken oyunun durduğunu portala bildirmek için de aynı
 * kanal kullanılır: reklam öncesi stop, reklam sonrası start.
 */
export class GameplaySession {
  private active = false

  constructor(private readonly ads: AdProvider) {}

  /** Oyuncunun ilk gerçek girdisinde çağrılır — sahne açılışında DEĞİL. */
  start(): void {
    if (this.active) return
    this.active = true
    this.ads.gameplayStart()
  }

  /** Menü, bölüm sonu, duraklat, reklam — oynanışın kesildiği her an. */
  stop(): void {
    if (!this.active) return
    this.active = false
    this.ads.gameplayStop()
  }

  get isActive(): boolean {
    return this.active
  }
}
