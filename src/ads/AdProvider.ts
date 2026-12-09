/**
 * Reklam katmanı soyutlaması.
 *
 * Aynı oyun kodu üç farklı gelir kanalında çalışacak:
 *   - web / Poki        → Poki SDK
 *   - web / CrazyGames  → CrazyGames SDK
 *   - mobil / Capacitor → LevelPlay mediation
 *
 * Oyun bunlardan hangisinde çalıştığını bilmemeli. Bu arayüzü 1. günden
 * koymak, sonradan üç ayrı SDK'yı oynanış koduna serpiştirmekten çok ucuz.
 */
/**
 * Yerleşim adları. Portal panellerinde gelir bu adlara göre ayrışıyor, o
 * yüzden serbest dize yerine tek listede duruyorlar: aynı yerleşimi iki
 * farklı yazımla göndermek raporu sessizce ikiye böler.
 *
 * HEPSİ İSTEĞE BAĞLI. Hiçbiri ilerlemenin önünde durmuyor — ödüllü reklamı
 * ilerleme kapısı yapmak Poki'de doğrudan ret sebebi.
 */
export const PLACEMENT = {
  /** Kaybedilen bölümde canlanma. */
  continue: 'continue',
  /** Bölüm KAZANILDIKTAN sonra toplanan coin'i ikiye katlama. */
  doubleCoins: 'double-coins',
  /** Bölüm başında "bombayla başla" denemesi. */
  levelBooster: 'level-booster',
  /** Bölüm araları geçiş reklamı (ödüllü değil). */
  levelEnd: 'level-end',
} as const

export type Placement = (typeof PLACEMENT)[keyof typeof PLACEMENT]

export interface AdProvider {
  readonly name: string

  init(): Promise<void>

  /**
   * Ödüllü reklam gerçekten gösterilebilir mi?
   *
   * Arayüz buna bakarak karar veriyor: envanter yoksa "Reklam izle" düğmesi
   * hiç çizilmiyor. Basıldığında hiçbir şey olmayan bir düğme, olmayan
   * düğmeden çok daha kötü.
   */
  rewardedAvailable(): boolean

  /**
   * Ödüllü reklam. Kullanıcı sonuna kadar izlediyse true döner.
   *
   * `placement` raporlama içindir; akışı değiştirmez. Bilinen adlar için
   * `PLACEMENT` sabitini kullan.
   */
  rewarded(placement: Placement): Promise<boolean>

  /** Geçiş reklamı. Bölüm aralarında; sık kullanma, D1 retention'ı düşürür. */
  interstitial(placement: Placement): Promise<void>

  /**
   * Portal SDK'ları oynanışın ne zaman başlayıp durduğunu bilmek ister
   * (reklamı doğru anda göstermek için). Poki bunu zorunlu tutuyor.
   */
  gameplayStart(): void
  gameplayStop(): void
  loadingFinished(): void
}

/** Geliştirme ortamı için: hiçbir şey göstermez, ödüllüyü hep başarılı sayar. */
export class NullAdProvider implements AdProvider {
  readonly name = 'null'

  async init(): Promise<void> {}

  /**
   * Geliştirmede true: ödüllü akış SDK olmadan denenebilsin. Üretimde false,
   * çünkü gerçek reklam yokken bedava "devam et" vermek dengeyi bozar.
   */
  rewardedAvailable(): boolean {
    return import.meta.env.DEV
  }

  async rewarded(placement: Placement): Promise<boolean> {
    console.info(`[ads] ödüllü reklam atlandı: ${placement}`)
    return true
  }

  async interstitial(placement: Placement): Promise<void> {
    console.info(`[ads] geçiş reklamı atlandı: ${placement}`)
  }

  // Geliştirmede portal olaylarını konsoldan doğrulayabilmek için yazılıyor:
  // sekme gizlendiğinde `gameplayStop`un gerçekten gittiği ancak böyle
  // görülebiliyor.
  gameplayStart(): void {
    console.info('[ads] gameplayStart')
  }

  gameplayStop(): void {
    console.info('[ads] gameplayStop')
  }
  loadingFinished(): void {}
}
