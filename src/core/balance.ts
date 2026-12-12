/**
 * Tüm ayarlanabilir sayılar burada. Kod içine sabit gömme.
 *
 * İlerisi için: bu nesneyi JSON'dan yükle ve sunucudan (remote config)
 * güncelle. Böylece dengeyi mağaza güncellemesi beklemeden değiştirebilirsin.
 */
export const BALANCE = {
  /** Top yarıçapı (piksel). */
  ballRadius: 17,
  /** Zincirdeki iki top merkezi arası mesafe. Temas için ballRadius * 2 olmalı. */
  spacing: 34,
  /** Patlamak için gereken en az aynı renk sayısı. */
  minMatch: 3,

  /** Öndeki segmentin sona doğru sabit yürüyüş hızı (px/sn). */
  marchSpeed: 46,
  /**
   * Patlamadan sonra ÖNDEKİ parçanın geri çekilme hızı (px/sn).
   *
   * Zuma'nın can damarı bu: eşleşme patlayınca deliğe yakın olan parça geriye
   * doğru kayıp boşluğu kapatır. Zincir her patlamada delikten uzaklaşır —
   * combo yapmanın ödülü de, oyunun nefes alma anı da buradan gelir.
   * marchSpeed'ten belirgin şekilde büyük olmalı.
   */
  pullbackSpeed: 440,
  /** Bu süre içinde gerçekleşen ardışık patlamalar combo sayılır (saniye). */
  comboWindow: 0.9,

  /** Bölüm başlarken yola hazır çıkmış top sayısı. */
  preFillBalls: 26,

  /** Merminin uçuş hızı (px/sn). */
  projectileSpeed: 950,

  /** Palet. İndeks değil, değerin kendisi renk kimliği olarak kullanılır. */
  colors: [0xe5484d, 0x3e63dd, 0x30a46c, 0xf5d90a, 0x8e4ec6, 0xf76b15],

  /** Patlayan top başına temel puan; combo ile çarpılır. */
  scorePerBall: 10,
  /** Zincirleme combo'nun sabit ödülü (Zuma'da +100). */
  comboBonus: 100,
  /** Boşluktan atış bonusu: taban puan, geçilen boşluk sayısıyla çarpılır. */
  gapBonus: 250,
  /** Madeni para değeri. */
  coinValue: 500,
  /** Seri bonusu bu kadar ardışık isabetli atıştan sonra başlar. */
  chainBonusFrom: 5,
  /** Seri bonusu = chainScorePerShot * seri uzunluğu. */
  chainScorePerShot: 10,

  /**
   * Patlama sonrası geri tepme. Zuma'da bu momentum her combo'da güçlenir;
   * üçlü/dörtlü combo'dan sonra zincir gözle görülür şekilde geri savrulur
   * ve birkaç saniye durup öyle yeniden yürümeye başlar.
   */
  knockbackPerCombo: 26,
  knockbackSpeed: 620,
  /** Combo başına duraklama süresi (sn) — oyuncuya nefes aldırır. */
  pausePerCombo: 0.32,

  /** Başlangıç can sayısı. */
  startingLives: 3,
  /** Bu puanın her katında bir can kazanılır. */
  extraLifeEvery: 12000,

  /**
   * Cüzdan ekonomisi.
   *
   * İki ayrı "para" var ve karıştırılmamalı: `coinValue` YOLDAKİ paranın
   * SKOR karşılığı (Zuma'daki gibi, sadece puan), `coinPerPickup` ise aynı
   * paranın CÜZDANA düşen karşılığı. Skor bir turun performansı, coin ise
   * turlar arası kalıcı kazanç — biri şişerse diğerinin anlamı kaybolur.
   *
   * Fiyatlar rakip taramasıyla belirlendi: booster'lar tekrar tekrar
   * tüketildiği için asıl gider kalemi onlar (bir oturumun kazancının
   * yarısı kadar); deriler ise hedef — ilki iki oturumda, prestijlisi
   * haftalarca oynayınca alınacak şekilde konumlandı.
   */
  economy: {
    /** Yoldan toplanan her para cüzdana bu kadar coin yazar. */
    coinPerPickup: 1,
    /** Bölüm bitirme ödülü: clearBase + clearPerLevel * bölüm. */
    clearBase: 10,
    clearPerLevel: 2,
    /** Ödüllü reklam "coin'i ikiye katla": kazancın bu katı kadar olur. */
    rewardedMultiplier: 2,
    /** Coins for popping the golden marble (on top of its score bonus). */
    goldenCoins: 20,

    /**
     * Gems 💎 — the rare currency. Earned only by achieving things, never by
     * grinding: first 3-star clear of a level, the all-missions bonus, the
     * 7th login day and every achievement. ~300+ reachable over 100 levels,
     * so the whole premium shelf is a long-term collection goal.
     */
    gems: {
      firstThreeStars: 1,
      allMissionsBonus: 1,
      dailyDay7: 5,
      perAchievement: 1,
    },
    /** Premium prices in gems. */
    gemPrices: {
      frogCrystal: 15,
      frogMagma: 20,
      frogCyber: 25,
      frogGalaxy: 30,
      frogPrism: 40,
      frogKing: 60,
      marblesSwirl: 10,
      marblesPearl: 12,
      marblesChrome: 15,
      marblesNeon: 20,
      marblesGem: 25,
      marblesGalaxy: 30,
    },

    /** Mağaza fiyatları — anahtarlar `src/core/shop.ts` ürün kimlikleri. */
    prices: {
      aimLine: 40,
      startBomb: 60,
      extraLife: 80,
      skinCoral: 200,
      skinAzure: 500,
      skinViolet: 800,
      skinGold: 2000,
      skinFrost: 3000,
    },
  },

  /**
   * Yıldız ölçütü: SÜRE DEĞİL, ATIŞ VERİMLİLİĞİ.
   *
   * Süreye bağlamak oyuncuyu acele ettirir ve Zuma'nın nişan alma anını
   * cezalandırır; rakiplerin hepsi bu yüzden atış sayısına bakıyor. Par,
   * bölümün top sayısından türetiliyor: bir atış zincirden ortalama
   * `ballsPerShot` top eksiltir (üçlü patlama bir top ekleyip üç götürür),
   * `parSlack` de ustalık payı — par teorik minimumun altına inemez, yoksa
   * 3 yıldız matematiksel olarak imkânsız olurdu.
   */
  stars: {
    /** Bir atışın zincirden net eksilttiği ortalama top. */
    ballsPerShot: 2,
    /** Par = teorik minimum * bu kat. 1'in altına ASLA inmemeli. */
    parSlack: 1.15,
    /** Her ek renk parı bu oranda artırır — renk arttıkça eşleşme zorlaşır. */
    parPerColor: 0.06,
    /**
     * 2 yıldız eşiği: par * bu kat. Bunun ötesindeki her bitiriş 1 yıldız —
     * ayrı bir "1 yıldız eşiği" yok, çünkü bitirilen bölüm 0 alamıyor.
     */
    twoStar: 1.3,
  },

  /**
   * Reklam sıklığı ve ödülleri.
   *
   * Kural: reklam yalnızca oyunun ZATEN durduğu anlarda çıkar ve hiçbir zaman
   * oyun ekranının üstüne binmez — banner yok, HUD'ın önünde hiçbir şey yok.
   * Geçiş reklamı sadece bölüm KAZANILDIKTAN sonra; kaybettikten sonra asla,
   * çünkü kaybetmenin üstüne zorunlu reklam oyunu kapattıran şeydir.
   */
  ads: {
    /** İlk bu kadar bölüm boyunca hiç geçiş reklamı gösterilmez. */
    interstitialSkipLevels: 2,
    /** İki geçiş reklamı arasındaki en az süre (sn). */
    interstitialMinGap: 180,
    /** Bir oturumda en fazla geçiş reklamı. */
    interstitialMaxPerSession: 4,
    /** Ödüllü "devam et": zincir kaç top boyu geri itilir. */
    continuePullbackBalls: 9,
    /** Devam sonrası zincirin durduğu süre (sn) — oyuncu toparlansın. */
    continuePauseSeconds: 1.6,
  },
} as const
