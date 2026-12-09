/**
 * Geçiş reklamı sıklık kapısı.
 *
 * Reklamı ne zaman göstermeyeceğine karar veren yer. Sıklık, gelirle elde
 * tutma arasındaki en hassas ayar: art arda geçiş reklamı gören oyuncu ertesi
 * gün geri gelmiyor, portal QA'si de bunu denetliyor. Kurallar tek yerde
 * dursun ki değiştirmek için oyun koduna dokunmak gerekmesin.
 *
 * Sayaçlar OTURUM boyunca yaşar (sahne yeniden başlasa da), bu yüzden nesne
 * modül düzeyinde tutuluyor.
 */
export interface InterstitialRules {
  /** İlk bu kadar bölüm bitene kadar hiç gösterme. */
  skipLevels: number
  /** İki reklam arasındaki en az süre (sn). */
  minGap: number
  /** Oturum başına üst sınır. */
  maxPerSession: number
}

export class InterstitialGate {
  private shown = 0
  private lastShownAt = 0
  private levelsFinished = 0

  constructor(private readonly rules: InterstitialRules) {}

  /** Bir bölüm bittiğinde çağrılır (kazanılmış olsun ya da olmasın). */
  levelFinished(): void {
    this.levelsFinished++
  }

  shouldShow(nowMs: number): boolean {
    if (this.levelsFinished <= this.rules.skipLevels) return false
    if (this.shown >= this.rules.maxPerSession) return false
    if (this.lastShownAt > 0 && nowMs - this.lastShownAt < this.rules.minGap * 1000) return false
    return true
  }

  markShown(nowMs: number): void {
    this.shown++
    this.lastShownAt = nowMs
  }
}
