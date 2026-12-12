/**
 * 4 dil: Türkçe, Azerbaycanca, Rusça, İngilizce.
 *
 * Metinler baştan buradan geçiyor — sonradan i18n eklemek, ekrana yazılmış
 * her dizeyi tek tek avlamak demek. Sözlük tipli: yeni anahtar eklediğinde
 * eksik çeviri derleme hatası verir.
 *
 * Not: combo anonsları ("Double!", "Triple!") bilerek çevrilmiyor —
 * tür konvansiyonu İngilizce, bkz. audio/Voice.ts
 */

import * as storage from '../storage'

export const LOCALES = ['tr', 'az', 'ru', 'en'] as const
export type Locale = (typeof LOCALES)[number]

type Dict = {
  // HUD
  score: string
  combo: string
  balls: string
  danger: string
  /** Top takası — HUD düğmesi ve dokunmatik ipucu. */
  swap: string
  // Oyun sonu
  gameOver: string
  levelClear: string
  newRecord: string
  retry: string
  menu: string
  /** Ödüllü reklam düğmesi — oyun sonu ekranında, tamamen isteğe bağlı. */
  watchAdContinue: string
  /** Bölüm KAZANILDIKTAN sonra: reklam izleyip toplanan coin'i ikiye katla. */
  doubleCoins: string
  /** Coin ikiye katlandığında çıkan bildirim. */
  coinsDoubled: string
  /** Bölüm başında: reklam izleyip bombayla başlama teklifi. */
  adBomb: string
  /**
   * Duraklatma ayarlarındaki ana ses anahtarı.
   *
   * Bilerek OLUMLU yazıldı ("Tüm ses: AÇIK"): "Sessiz: AÇIK" satırı diğer
   * satırlarla ters yöne bakıyor ve anahtarın hangi hâlinin ses verdiği
   * okunamıyordu.
   */
  masterSound: string
  // Duraklatma ve bölüm girişi
  paused: string
  resume: string
  restart: string
  /** "BÖLÜM 3" başlığındaki sözcük. */
  level: string
  /** Bölüm temalarının adı — bölüm girişinde alt başlık olarak çıkar. */
  themeTemple: string
  themeJungle: string
  themeIce: string
  themeVolcano: string
  themeDusk: string
  themeAbyss: string
  /** Bölüm kazanıldığında "tekrar oyna" düğmesinin etiketi. */
  nextLevel: string
  // Menü
  play: string
  settings: string
  about: string
  best: string
  back: string
  // Ayarlar
  music: string
  sound: string
  voice: string
  language: string
  on: string
  off: string
  // Erişilebilirlik
  /** Mermerlerin üstündeki renkten bağımsız işaretler. */
  symbols: string
  /** Renk körlüğü paleti seçimi. */
  colorVision: string
  cvNormal: string
  cvProtan: string
  cvDeutan: string
  cvTritan: string
  /** Arayüz metin ölçeği. */
  textSize: string
  // Hakkımızda
  aboutTitle: string
  aboutBody: string
  developedBy: string
  // Oyun içi bildirimler
  streak: string
  gapShot: string
  extraLife: string
  lifeLost: string
  lastBalls: string
  levelBonus: string
  lives: string
  powerBomb: string
  powerSlow: string
  powerBackwards: string
  powerAccuracy: string
  // Profil / kullanıcı adı
  welcome: string
  enterName: string
  namePlaceholder: string
  nameTooShort: string
  start: string
  save: string
  changeName: string
  profile: string
  joined: string
  resetStats: string
  confirm: string
  statBest: string
  statGames: string
  statCleared: string
  statTotalScore: string
  statBalls: string
  statCombo: string
  statStreak: string
  statPowers: string
  statCoins: string
  statTime: string
  // Mağaza ürünleri — anahtarlar src/core/shop.ts nameKey'leri
  boosterAimLine: string
  boosterAimLineDesc: string
  boosterStartBomb: string
  boosterStartBombDesc: string
  boosterExtraLife: string
  boosterExtraLifeDesc: string
  skinCoral: string
  skinAzure: string
  skinViolet: string
  skinGold: string
  skinFrost: string
  // Bölüm haritası ve mağaza
  levels: string
  levelLocked: string
  lap: string
  continueGame: string
  shop: string
  coins: string
  boosters: string
  frogSkins: string
  buy: string
  equip: string
  equipped: string
  owned: string
  notEnoughCoins: string
  shopAllOwned: string
  frogsTab: string
  marblesTab: string
  premium: string
  notEnoughGems: string
  classicMarbles: string
  frog_crystal: string
  frog_magma: string
  frog_cyber: string
  frog_galaxy: string
  frog_prism: string
  frog_king: string
  marbles_swirl: string
  marbles_pearl: string
  marbles_chrome: string
  marbles_neon: string
  marbles_gem: string
  marbles_galaxy: string
  gemsEarned: string
  playerId: string
  copy: string
  claimAll: string
  copied: string
  // Account: login code and switching accounts ({id} = player id)
  account: string
  loginCodeTitle: string
  loginCodeHint: string
  showLoginCode: string
  newLoginCode: string
  loginTitle: string
  loginCodePlaceholder: string
  logIn: string
  loginFailed: string
  loginBusy: string
  netError: string
  loginLeaveWarning: string
  newGuest: string
  newGuestConfirm: string
  newGuestLoseWarning: string
  /** The session ended while this device holds the account's progress ({id}). */
  sessionLost: string
  keepLocal: string
  /** Missions / daily reward roll over in {t}. */
  newDayIn: string
  loggedIn: string
  // Daily missions and login calendar ({n} = target)
  missions: string
  missionDone: string
  claim: string
  claimed: string
  dailyReward: string
  day: string
  allDoneBonus: string
  missionPop: string
  missionCombo: string
  missionClear: string
  missionStars3: string
  missionCoins: string
  missionPower: string
  missionGap: string
  missionStreak: string
  tutShoot: string
  tutSwap: string
  powerLightning: string
  allLevelsDone: string
  newColor: string
  achievements: string
  achievementUnlocked: string
  achStars: string
  achReach: string
  achAllLevels: string
}

const STRINGS: Record<Locale, Dict> = {
  tr: {
    score: 'PUAN',
    combo: 'KOMBO',
    balls: 'TOP',
    danger: 'TEHLİKE',
    swap: 'TAKAS',
    gameOver: 'OYUN BİTTİ',
    levelClear: 'BÖLÜM TAMAM',
    newRecord: 'YENİ REKOR!',
    retry: 'TEKRAR OYNA',
    menu: 'ANA MENÜ',
    watchAdContinue: 'REKLAM İZLE, DEVAM ET',
    doubleCoins: 'REKLAM İZLE, COIN ×2',
    coinsDoubled: 'COIN İKİYE KATLANDI!',
    adBomb: 'REKLAM İZLE, BOMBAYLA BAŞLA',
    masterSound: 'Tüm ses',
    paused: 'DURAKLATILDI',
    resume: 'DEVAM ET',
    restart: 'YENİDEN BAŞLAT',
    level: 'BÖLÜM',
    themeTemple: 'TAPINAK',
    themeJungle: 'ORMAN',
    themeIce: 'BUZ SARAYI',
    themeVolcano: 'YANARDAĞ',
    themeDusk: 'ALACAKARANLIK',
    themeAbyss: 'DERİNLİK',
    nextLevel: 'SONRAKİ BÖLÜM',
    play: 'OYNA',
    settings: 'AYARLAR',
    about: 'HAKKIMIZDA',
    best: 'EN İYİ',
    back: 'GERİ',
    music: 'Müzik',
    sound: 'Ses efektleri',
    voice: 'Anons sesi',
    language: 'Dil',
    on: 'AÇIK',
    off: 'KAPALI',
    symbols: 'Toplarda şekil',
    colorVision: 'Renk körlüğü modu',
    cvNormal: 'NORMAL',
    cvProtan: 'PROTAN',
    cvDeutan: 'DÖTERAN',
    cvTritan: 'TRİTAN',
    textSize: 'Yazı boyutu',
    aboutTitle: 'HAKKIMIZDA',
    aboutBody:
      'Marble Shooter, klasik zincir kırma oyunlarından\nilham alan bir bulmaca-aksiyon oyunudur.\n\nTüm grafikler ve sesler oyun çalışırken\nkodla üretilir — tek bir hazır dosya yoktur.\n\nWeb ve mobil için TypeScript ve Phaser ile geliştirildi.',
    developedBy: 'Geliştiren: Goshgar Hasanzade',
    streak: 'SERİ',
    gapShot: 'BOŞLUK',
    extraLife: 'EKSTRA CAN!',
    lifeLost: 'CAN KAYBEDİLDİ',
    lastBalls: 'SON TOPLAR!',
    levelBonus: 'BÖLÜM BONUSU',
    lives: 'CAN',
    powerBomb: 'BOMBA!',
    powerSlow: 'YAVAŞLAMA!',
    powerBackwards: 'GERİ!',
    powerAccuracy: 'NİŞAN!',
    welcome: 'HOŞ GELDİN!',
    enterName: 'Sana nasıl hitap edelim?',
    namePlaceholder: 'Adın',
    nameTooShort: 'En az 2 karakter girmelisin',
    start: 'BAŞLA',
    save: 'KAYDET',
    changeName: 'ADI DEĞİŞTİR',
    profile: 'PROFİL',
    joined: 'Katılım',
    resetStats: 'SIFIRLA',
    confirm: 'EMİN MİSİN?',
    statBest: 'En yüksek puan',
    statGames: 'Oynanan oyun',
    statCleared: 'Bitirilen bölüm',
    statTotalScore: 'Toplam puan',
    statBalls: 'Patlatılan top',
    statCombo: 'En uzun kombo',
    statStreak: 'En uzun seri',
    statPowers: 'Kullanılan güç',
    statCoins: 'Toplanan para',
    statTime: 'Oyun süresi',
    boosterAimLine: 'Nişan Çizgisi',
    boosterAimLineDesc: 'Bölüm boyunca lazer nişangâh açık kalır.',
    boosterStartBomb: 'Açılış Bombası',
    boosterStartBombDesc: 'Bölüme hazır bir bomba topuyla başlarsın.',
    boosterExtraLife: 'Ekstra Can',
    boosterExtraLifeDesc: 'Bu bölümde bir hakkın daha olur.',
    skinCoral: 'Mercan',
    skinAzure: 'Gök Mavisi',
    skinViolet: 'Menekşe',
    skinGold: 'Altın',
    skinFrost: 'Kırağı',
    levels: 'BÖLÜMLER',
    levelLocked: 'Önce önceki bölümü bitir',
    lap: 'TUR',
    continueGame: 'DEVAM ET',
    shop: 'MAĞAZA',
    coins: 'PARA',
    boosters: 'GÜÇLENDİRMELER',
    frogSkins: 'KURBAĞA DERİLERİ',
    buy: 'SATIN AL',
    equip: 'KUŞAN',
    equipped: 'KUŞANILDI',
    owned: 'Elinde',
    notEnoughCoins: 'Yetersiz para',
    shopAllOwned: 'Hepsi senin!',
    frogsTab: 'KURBAĞALAR',
    marblesTab: 'TOPLAR',
    premium: 'PREMIUM',
    notEnoughGems: 'Yetersiz elmas',
    classicMarbles: 'Klasik Cam',
    frog_crystal: 'Kristal',
    frog_magma: 'Magma',
    frog_cyber: 'Siber',
    frog_galaxy: 'Galaksi',
    frog_prism: 'Prizma',
    frog_king: 'Kral',
    marbles_swirl: 'Kedi Gözü',
    marbles_pearl: 'İnci',
    marbles_chrome: 'Krom',
    marbles_neon: 'Neon',
    marbles_gem: 'Mücevher',
    marbles_galaxy: 'Galaksi',
    gemsEarned: '+{n} elmas!',
    playerId: 'Oyuncu kimliği',
    copy: 'Kopyala',
    copied: 'Kopyalandı!',
    account: 'Hesap',
    loginCodeTitle: 'Giriş kodun',
    loginCodeHint: 'Başka bir cihazda oyuncu kimliğin ve bu kodla giriş yap. Yeni kod eskisini iptal eder.',
    showLoginCode: 'KOD AL',
    newLoginCode: 'YENİ KOD',
    loginTitle: 'Başka hesaba giriş',
    loginCodePlaceholder: 'Giriş kodu',
    logIn: 'GİRİŞ YAP',
    loginFailed: 'Kimlik veya kod yanlış',
    loginBusy: 'Çok fazla deneme, sonra tekrar dene',
    netError: 'Sunucuya ulaşılamadı',
    loginLeaveWarning: 'Bu cihazdaki ilerleme {id} hesabında kalır. Geri dönmek için önce onun kodunu al.',
    newGuest: 'Yeni misafir hesabı',
    newGuestConfirm: 'Tekrar dokun: bu cihaz yeni bir misafir hesabı açar. {id} hesabına kimliği ve koduyla dönebilirsin.',
    newGuestLoseWarning: 'Dikkat: {id} hesabının kodu yok, ona geri dönemezsin. Yine de geçmek için tekrar dokun.',
    sessionLost: '{id} hesabından çıkış yapıldı. Her şeyi geri almak için oyuncu kimliği ve giriş koduyla gir ya da bu cihazdaki ilerlemeyle yeni bir hesapla devam et (bölümler 20\'ye kadar, yıldızlar ve biraz altın).',
    keepLocal: 'Bu cihazdaki ilerlemeyle devam et',
    newDayIn: 'Yeni gün: {t}',
    loggedIn: 'Giriş yapıldı: {id}',
    claimAll: 'HEPSİNİ AL',
    missions: 'GÖREVLER',
    missionDone: 'GÖREV TAMAM',
    claim: 'AL',
    claimed: 'ALINDI',
    dailyReward: 'GÜNLÜK ÖDÜL',
    day: 'GÜN',
    allDoneBonus: 'Hepsini bitir bonusu',
    missionPop: '{n} top patlat',
    missionCombo: '{n}x kombo yap',
    missionClear: '{n} bölüm geç',
    missionStars3: '{n} bölümü 3 yıldızla geç',
    missionCoins: 'Yoldan {n} para topla',
    missionPower: '{n} güç topu kullan',
    missionGap: '{n} boşluk atışı yap',
    missionStreak: '{n} isabetli atış serisi yap',
    tutShoot: 'Dokun ve ateş et — aynı renkten 3 top patlar',
    tutSwap: 'Kurbağaya dokun: sıradaki topla değiştir',
    powerLightning: 'ŞİMŞEK!',
    allLevelsDone: 'TÜM BÖLÜMLER BİTTİ!',
    newColor: 'YENİ RENK!',
    achievements: 'BAŞARIMLAR',
    achievementUnlocked: 'BAŞARIM AÇILDI',
    achStars: '{n} yıldız topla',
    achReach: '{n}. bölüme ulaş',
    achAllLevels: '100 bölümün hepsini bitir',
  },
  az: {
    score: 'XAL',
    combo: 'KOMBO',
    balls: 'TOP',
    danger: 'TƏHLÜKƏ',
    swap: 'DƏYİŞ',
    gameOver: 'OYUN BİTDİ',
    levelClear: 'MƏRHƏLƏ BİTDİ',
    newRecord: 'YENİ REKORD!',
    retry: 'YENİDƏN OYNA',
    menu: 'ANA MENYU',
    watchAdContinue: 'REKLAMA BAX, DAVAM ET',
    doubleCoins: 'REKLAMA BAX, PUL ×2',
    coinsDoubled: 'PUL İKİQAT OLDU!',
    adBomb: 'REKLAMA BAX, BOMBA İLƏ BAŞLA',
    masterSound: 'Ümumi səs',
    paused: 'FASİLƏ',
    resume: 'DAVAM ET',
    restart: 'YENİDƏN BAŞLA',
    level: 'MƏRHƏLƏ',
    themeTemple: 'MƏBƏD',
    themeJungle: 'CƏNGƏLLİK',
    themeIce: 'BUZ SARAYI',
    themeVolcano: 'VULKAN',
    themeDusk: 'ALATORANLIQ',
    themeAbyss: 'DƏRİNLİK',
    nextLevel: 'NÖVBƏTİ MƏRHƏLƏ',
    play: 'OYNA',
    settings: 'TƏNZİMLƏMƏLƏR',
    about: 'HAQQIMIZDA',
    best: 'ƏN YAXŞI',
    back: 'GERİ',
    music: 'Musiqi',
    sound: 'Səs effektləri',
    voice: 'Anons səsi',
    language: 'Dil',
    on: 'AÇIQ',
    off: 'BAĞLI',
    symbols: 'Toplarda şəkil',
    colorVision: 'Rəng korluğu rejimi',
    cvNormal: 'NORMAL',
    cvProtan: 'PROTAN',
    cvDeutan: 'DEYTERAN',
    cvTritan: 'TRİTAN',
    textSize: 'Yazı ölçüsü',
    aboutTitle: 'HAQQIMIZDA',
    aboutBody:
      'Marble Shooter klassik zəncir qırma oyunlarından\nilhamlanan bulmaca-aksiyon oyunudur.\n\nBütün qrafika və səslər oyun işlədiyi zaman\nkodla yaradılır — heç bir hazır fayl yoxdur.\n\nWeb və mobil üçün TypeScript və Phaser ilə hazırlanıb.',
    developedBy: 'Hazırlayan: Goshgar Hasanzade',
    streak: 'SERİYA',
    gapShot: 'BOŞLUQ',
    extraLife: 'ƏLAVƏ CAN!',
    lifeLost: 'CAN İTİRİLDİ',
    lastBalls: 'SON TOPLAR!',
    levelBonus: 'MƏRHƏLƏ BONUSU',
    lives: 'CAN',
    powerBomb: 'BOMBA!',
    powerSlow: 'YAVAŞLAMA!',
    powerBackwards: 'GERİ!',
    powerAccuracy: 'NİŞAN!',
    welcome: 'XOŞ GƏLDİN!',
    enterName: 'Sənə necə müraciət edək?',
    namePlaceholder: 'Adın',
    nameTooShort: 'Ən azı 2 simvol daxil et',
    start: 'BAŞLA',
    save: 'YADDA SAXLA',
    changeName: 'ADI DƏYİŞ',
    profile: 'PROFİL',
    joined: 'Qoşulma',
    resetStats: 'SIFIRLA',
    confirm: 'ƏMİNSƏN?',
    statBest: 'Ən yüksək xal',
    statGames: 'Oynanan oyun',
    statCleared: 'Bitən mərhələ',
    statTotalScore: 'Ümumi xal',
    statBalls: 'Partladılan top',
    statCombo: 'Ən uzun kombo',
    statStreak: 'Ən uzun seriya',
    statPowers: 'İstifadə olunan güc',
    statCoins: 'Yığılan pul',
    statTime: 'Oyun vaxtı',
    boosterAimLine: 'Nişan Xətti',
    boosterAimLineDesc: 'Mərhələ boyu lazer nişangahı açıq qalır.',
    boosterStartBomb: 'Başlanğıc Bombası',
    boosterStartBombDesc: 'Mərhələyə hazır bomba topu ilə başlayırsan.',
    boosterExtraLife: 'Əlavə Can',
    boosterExtraLifeDesc: 'Bu mərhələdə bir şansın da olur.',
    skinCoral: 'Mərcan',
    skinAzure: 'Göy Mavi',
    skinViolet: 'Bənövşə',
    skinGold: 'Qızıl',
    skinFrost: 'Şaxta',
    levels: 'MƏRHƏLƏLƏR',
    levelLocked: 'Əvvəlcə əvvəlki mərhələni bitir',
    lap: 'DÖVRƏ',
    continueGame: 'DAVAM ET',
    shop: 'MAĞAZA',
    coins: 'PUL',
    boosters: 'GÜCLƏNDİRMƏLƏR',
    frogSkins: 'QURBAĞA DƏRİLƏRİ',
    buy: 'AL',
    equip: 'GEYİN',
    equipped: 'GEYİLİB',
    owned: 'Əlində',
    notEnoughCoins: 'Pul çatmır',
    shopAllOwned: 'Hamısı sənindir!',
    frogsTab: 'QURBAĞALAR',
    marblesTab: 'TOPLAR',
    premium: 'PREMİUM',
    notEnoughGems: 'Almaz çatmır',
    classicMarbles: 'Klassik Şüşə',
    frog_crystal: 'Kristal',
    frog_magma: 'Maqma',
    frog_cyber: 'Kiber',
    frog_galaxy: 'Qalaktika',
    frog_prism: 'Prizma',
    frog_king: 'Kral',
    marbles_swirl: 'Pişik Gözü',
    marbles_pearl: 'İnci',
    marbles_chrome: 'Xrom',
    marbles_neon: 'Neon',
    marbles_gem: 'Cəvahir',
    marbles_galaxy: 'Qalaktika',
    gemsEarned: '+{n} almaz!',
    playerId: 'Oyunçu ID',
    copy: 'Kopyala',
    copied: 'Kopyalandı!',
    account: 'Hesab',
    loginCodeTitle: 'Giriş kodun',
    loginCodeHint: 'Başqa cihazda oyunçu ID-n və bu kodla daxil ol. Yeni kod köhnəni ləğv edir.',
    showLoginCode: 'KOD AL',
    newLoginCode: 'YENİ KOD',
    loginTitle: 'Başqa hesaba giriş',
    loginCodePlaceholder: 'Giriş kodu',
    logIn: 'DAXİL OL',
    loginFailed: 'ID və ya kod səhvdir',
    loginBusy: 'Çox cəhd, sonra yenə yoxla',
    netError: 'Serverə qoşulmaq olmadı',
    loginLeaveWarning: 'Bu cihazdakı irəliləyiş {id} hesabında qalır. Geri qayıtmaq üçün əvvəlcə onun kodunu al.',
    newGuest: 'Yeni qonaq hesabı',
    newGuestConfirm: 'Yenə toxun: bu cihaz yeni qonaq hesabı açır. {id} hesabına ID və kodu ilə qayıda bilərsən.',
    newGuestLoseWarning: 'Diqqət: {id} hesabının kodu yoxdur, ona qayıda bilməzsən. Yenə də keçmək üçün yenə toxun.',
    sessionLost: '{id} hesabından çıxış edildi. Hər şeyi qaytarmaq üçün oyunçu ID-si və giriş kodu ilə daxil ol, ya da bu cihazdakı irəliləyişlə yeni hesabla davam et (20-ci səviyyəyədək, ulduzlar və bir az qızıl).',
    keepLocal: 'Bu cihazdakı irəliləyişlə davam et',
    newDayIn: 'Yeni gün: {t}',
    loggedIn: 'Daxil olundu: {id}',
    claimAll: 'HAMISINI AL',
    missions: 'TAPŞIRIQLAR',
    missionDone: 'TAPŞIRIQ TAMAM',
    claim: 'AL',
    claimed: 'ALINDI',
    dailyReward: 'GÜNDƏLİK HƏDİYYƏ',
    day: 'GÜN',
    allDoneBonus: 'Hamısını bitir bonusu',
    missionPop: '{n} top partlat',
    missionCombo: '{n}x kombo et',
    missionClear: '{n} mərhələ keç',
    missionStars3: '{n} mərhələni 3 ulduzla keç',
    missionCoins: 'Yoldan {n} pul topla',
    missionPower: '{n} güc topu işlət',
    missionGap: '{n} boşluq atışı et',
    missionStreak: '{n} dəqiq atış seriyası et',
    tutShoot: 'Toxun və at — eyni rəngdən 3 top partlayır',
    tutSwap: 'Qurbağaya toxun: növbəti topla dəyiş',
    powerLightning: 'İLDIRIM!',
    allLevelsDone: 'BÜTÜN MƏRHƏLƏLƏR BİTDİ!',
    newColor: 'YENİ RƏNG!',
    achievements: 'NAİLİYYƏTLƏR',
    achievementUnlocked: 'NAİLİYYƏT AÇILDI',
    achStars: '{n} ulduz topla',
    achReach: '{n}. mərhələyə çat',
    achAllLevels: '100 mərhələnin hamısını bitir',
  },
  ru: {
    score: 'ОЧКИ',
    combo: 'КОМБО',
    balls: 'ШАРЫ',
    danger: 'ОПАСНОСТЬ',
    swap: 'ОБМЕН',
    gameOver: 'ИГРА ОКОНЧЕНА',
    levelClear: 'УРОВЕНЬ ПРОЙДЕН',
    newRecord: 'НОВЫЙ РЕКОРД!',
    retry: 'ИГРАТЬ СНОВА',
    menu: 'ГЛАВНОЕ МЕНЮ',
    watchAdContinue: 'РЕКЛАМА И ПРОДОЛЖИТЬ',
    doubleCoins: 'РЕКЛАМА · МОНЕТЫ ×2',
    coinsDoubled: 'МОНЕТЫ УДВОЕНЫ!',
    adBomb: 'РЕКЛАМА: НАЧАТЬ С БОМБОЙ',
    masterSound: 'Общий звук',
    paused: 'ПАУЗА',
    resume: 'ПРОДОЛЖИТЬ',
    restart: 'НАЧАТЬ ЗАНОВО',
    level: 'УРОВЕНЬ',
    themeTemple: 'ХРАМ',
    themeJungle: 'ДЖУНГЛИ',
    themeIce: 'ЛЕДЯНОЙ ЗАЛ',
    themeVolcano: 'ВУЛКАН',
    themeDusk: 'СУМЕРКИ',
    themeAbyss: 'БЕЗДНА',
    nextLevel: 'СЛЕДУЮЩИЙ УРОВЕНЬ',
    play: 'ИГРАТЬ',
    settings: 'НАСТРОЙКИ',
    about: 'О НАС',
    best: 'РЕКОРД',
    back: 'НАЗАД',
    music: 'Музыка',
    sound: 'Звуковые эффекты',
    voice: 'Голос диктора',
    language: 'Язык',
    on: 'ВКЛ',
    off: 'ВЫКЛ',
    symbols: 'Символы на шарах',
    colorVision: 'Режим дальтонизма',
    cvNormal: 'ОБЫЧНЫЙ',
    cvProtan: 'ПРОТАН',
    cvDeutan: 'ДЕЙТЕРАН',
    cvTritan: 'ТРИТАН',
    textSize: 'Размер текста',
    aboutTitle: 'О НАС',
    aboutBody:
      'Marble Shooter — головоломка-экшен, вдохновлённая\nклассическими играми с цепочкой шаров.\n\nВся графика и звук создаются кодом\nво время игры — ни одного готового файла.\n\nСоздано на TypeScript и Phaser для веба и мобильных.',
    developedBy: 'Разработчик: Goshgar Hasanzade',
    streak: 'СЕРИЯ',
    gapShot: 'В ПРОСВЕТ',
    extraLife: 'ДОП. ЖИЗНЬ!',
    lifeLost: 'ЖИЗНЬ ПОТЕРЯНА',
    lastBalls: 'ПОСЛЕДНИЕ ШАРЫ!',
    levelBonus: 'БОНУС УРОВНЯ',
    lives: 'ЖИЗНИ',
    powerBomb: 'БОМБА!',
    powerSlow: 'ЗАМЕДЛЕНИЕ!',
    powerBackwards: 'НАЗАД!',
    powerAccuracy: 'ПРИЦЕЛ!',
    welcome: 'ДОБРО ПОЖАЛОВАТЬ!',
    enterName: 'Как к вам обращаться?',
    namePlaceholder: 'Имя',
    nameTooShort: 'Введите минимум 2 символа',
    start: 'НАЧАТЬ',
    save: 'СОХРАНИТЬ',
    changeName: 'СМЕНИТЬ ИМЯ',
    profile: 'ПРОФИЛЬ',
    joined: 'Регистрация',
    resetStats: 'СБРОС',
    confirm: 'ТОЧНО?',
    statBest: 'Лучший счёт',
    statGames: 'Сыграно игр',
    statCleared: 'Пройдено уровней',
    statTotalScore: 'Всего очков',
    statBalls: 'Взорвано шаров',
    statCombo: 'Лучшее комбо',
    statStreak: 'Лучшая серия',
    statPowers: 'Использовано бонусов',
    statCoins: 'Собрано монет',
    statTime: 'Время в игре',
    boosterAimLine: 'Линия прицела',
    boosterAimLineDesc: 'Лазерный прицел горит весь уровень.',
    boosterStartBomb: 'Стартовая бомба',
    boosterStartBombDesc: 'Начинаешь уровень с готовой бомбой.',
    boosterExtraLife: 'Доп. жизнь',
    boosterExtraLifeDesc: 'Ещё одна попытка на этом уровне.',
    skinCoral: 'Коралл',
    skinAzure: 'Лазурь',
    skinViolet: 'Фиалка',
    skinGold: 'Золото',
    skinFrost: 'Иней',
    levels: 'УРОВНИ',
    levelLocked: 'Сначала пройди предыдущий уровень',
    lap: 'КРУГ',
    continueGame: 'ПРОДОЛЖИТЬ',
    shop: 'МАГАЗИН',
    coins: 'МОНЕТЫ',
    boosters: 'УСИЛЕНИЯ',
    frogSkins: 'СКИНЫ ЛЯГУШКИ',
    buy: 'КУПИТЬ',
    equip: 'НАДЕТЬ',
    equipped: 'НАДЕТО',
    owned: 'В наличии',
    notEnoughCoins: 'Не хватает монет',
    shopAllOwned: 'Всё уже твоё!',
    frogsTab: 'ЛЯГУШКИ',
    marblesTab: 'ШАРИКИ',
    premium: 'ПРЕМИУМ',
    notEnoughGems: 'Не хватает кристаллов',
    classicMarbles: 'Классика',
    frog_crystal: 'Кристалл',
    frog_magma: 'Магма',
    frog_cyber: 'Кибер',
    frog_galaxy: 'Галактика',
    frog_prism: 'Призма',
    frog_king: 'Король',
    marbles_swirl: 'Кошачий глаз',
    marbles_pearl: 'Жемчуг',
    marbles_chrome: 'Хром',
    marbles_neon: 'Неон',
    marbles_gem: 'Самоцвет',
    marbles_galaxy: 'Галактика',
    gemsEarned: '+{n} кристаллов!',
    playerId: 'ID игрока',
    copy: 'Копировать',
    copied: 'Скопировано!',
    account: 'Аккаунт',
    loginCodeTitle: 'Ваш код входа',
    loginCodeHint: 'Войдите на другом устройстве по ID игрока и этому коду. Новый код отменяет старый.',
    showLoginCode: 'ПОЛУЧИТЬ КОД',
    newLoginCode: 'НОВЫЙ КОД',
    loginTitle: 'Войти в другой аккаунт',
    loginCodePlaceholder: 'Код входа',
    logIn: 'ВОЙТИ',
    loginFailed: 'Неверный ID или код',
    loginBusy: 'Слишком много попыток, попробуйте позже',
    netError: 'Нет связи с сервером',
    loginLeaveWarning: 'Прогресс на этом устройстве останется в аккаунте {id}. Чтобы вернуться, сначала получите его код.',
    newGuest: 'Новый гостевой аккаунт',
    newGuestConfirm: 'Нажмите ещё раз: на этом устройстве откроется новый гостевой аккаунт. В {id} можно вернуться по ID и коду.',
    newGuestLoseWarning: 'Внимание: у аккаунта {id} нет кода, вернуться в него будет нельзя. Нажмите ещё раз, чтобы всё равно перейти.',
    sessionLost: 'Вы вышли из аккаунта {id}. Войдите по ID игрока и коду, чтобы вернуть всё, или продолжите с прогрессом этого устройства в новом аккаунте (уровни до 20, звёзды и немного монет).',
    keepLocal: 'Продолжить с прогрессом устройства',
    newDayIn: 'Новый день через {t}',
    loggedIn: 'Вход выполнен: {id}',
    claimAll: 'ЗАБРАТЬ ВСЁ',
    missions: 'ЗАДАНИЯ',
    missionDone: 'ЗАДАНИЕ ВЫПОЛНЕНО',
    claim: 'ЗАБРАТЬ',
    claimed: 'ПОЛУЧЕНО',
    dailyReward: 'ЕЖЕДНЕВНАЯ НАГРАДА',
    day: 'ДЕНЬ',
    allDoneBonus: 'Бонус за все задания',
    missionPop: 'Лопни {n} шаров',
    missionCombo: 'Сделай комбо x{n}',
    missionClear: 'Пройди {n} уровн.',
    missionStars3: 'Пройди {n} уровн. на 3 звезды',
    missionCoins: 'Собери {n} монет на дорожке',
    missionPower: 'Используй {n} бонус-шаров',
    missionGap: 'Сделай {n} выстрел. через просвет',
    missionStreak: 'Серия из {n} точных выстрелов',
    tutShoot: 'Нажми, чтобы стрелять — 3 шара одного цвета лопаются',
    tutSwap: 'Нажми на лягушку: смена шара',
    powerLightning: 'МОЛНИЯ!',
    allLevelsDone: 'ВСЕ УРОВНИ ПРОЙДЕНЫ!',
    newColor: 'НОВЫЙ ЦВЕТ!',
    achievements: 'ДОСТИЖЕНИЯ',
    achievementUnlocked: 'ДОСТИЖЕНИЕ ОТКРЫТО',
    achStars: 'Собери {n} звёзд',
    achReach: 'Дойди до уровня {n}',
    achAllLevels: 'Пройди все 100 уровней',
  },
  en: {
    score: 'SCORE',
    combo: 'COMBO',
    balls: 'BALLS',
    danger: 'DANGER',
    swap: 'SWAP',
    gameOver: 'GAME OVER',
    levelClear: 'LEVEL CLEAR',
    newRecord: 'NEW RECORD!',
    retry: 'PLAY AGAIN',
    menu: 'MAIN MENU',
    watchAdContinue: 'WATCH AD & CONTINUE',
    doubleCoins: 'WATCH AD · COINS ×2',
    coinsDoubled: 'COINS DOUBLED!',
    adBomb: 'WATCH AD: START WITH A BOMB',
    masterSound: 'All sound',
    paused: 'PAUSED',
    resume: 'RESUME',
    restart: 'RESTART',
    level: 'LEVEL',
    themeTemple: 'TEMPLE',
    themeJungle: 'JUNGLE',
    themeIce: 'ICE HALL',
    themeVolcano: 'VOLCANO',
    themeDusk: 'DUSK',
    themeAbyss: 'ABYSS',
    nextLevel: 'NEXT LEVEL',
    play: 'PLAY',
    settings: 'SETTINGS',
    about: 'ABOUT',
    best: 'BEST',
    back: 'BACK',
    music: 'Music',
    sound: 'Sound effects',
    voice: 'Announcer voice',
    language: 'Language',
    on: 'ON',
    off: 'OFF',
    symbols: 'Symbols on marbles',
    colorVision: 'Color blindness mode',
    cvNormal: 'NORMAL',
    cvProtan: 'PROTAN',
    cvDeutan: 'DEUTAN',
    cvTritan: 'TRITAN',
    textSize: 'Text size',
    aboutTitle: 'ABOUT',
    aboutBody:
      'Marble Shooter is a puzzle-action game inspired by\nclassic chain-matching arcade games.\n\nEvery graphic and sound is generated by code\nat runtime — there is not a single asset file.\n\nBuilt with TypeScript and Phaser for web and mobile.',
    developedBy: 'Developed by Goshgar Hasanzade',
    streak: 'STREAK',
    gapShot: 'GAP SHOT',
    extraLife: 'EXTRA LIFE!',
    lifeLost: 'LIFE LOST',
    lastBalls: 'LAST BALLS!',
    levelBonus: 'LEVEL BONUS',
    lives: 'LIVES',
    powerBomb: 'BOMB!',
    powerSlow: 'SLOW!',
    powerBackwards: 'BACKWARDS!',
    powerAccuracy: 'ACCURACY!',
    welcome: 'WELCOME!',
    enterName: 'What should we call you?',
    namePlaceholder: 'Your name',
    nameTooShort: 'Enter at least 2 characters',
    start: 'START',
    save: 'SAVE',
    changeName: 'CHANGE NAME',
    profile: 'PROFILE',
    joined: 'Joined',
    resetStats: 'RESET',
    confirm: 'ARE YOU SURE?',
    statBest: 'Best score',
    statGames: 'Games played',
    statCleared: 'Levels cleared',
    statTotalScore: 'Total score',
    statBalls: 'Balls popped',
    statCombo: 'Longest combo',
    statStreak: 'Longest streak',
    statPowers: 'Power-ups used',
    statCoins: 'Coins collected',
    statTime: 'Time played',
    boosterAimLine: 'Aim Line',
    boosterAimLineDesc: 'Laser sight stays on all level.',
    boosterStartBomb: 'Starting Bomb',
    boosterStartBombDesc: 'Start the level with a bomb ball ready.',
    boosterExtraLife: 'Extra Life',
    boosterExtraLifeDesc: 'One more try on this level.',
    skinCoral: 'Coral',
    skinAzure: 'Azure',
    skinViolet: 'Violet',
    skinGold: 'Gold',
    skinFrost: 'Frost',
    levels: 'LEVELS',
    levelLocked: 'Finish the previous level first',
    lap: 'LAP',
    continueGame: 'CONTINUE',
    shop: 'SHOP',
    coins: 'COINS',
    boosters: 'BOOSTERS',
    frogSkins: 'FROG SKINS',
    buy: 'BUY',
    equip: 'EQUIP',
    equipped: 'EQUIPPED',
    owned: 'Owned',
    notEnoughCoins: 'Not enough coins',
    shopAllOwned: 'Everything is yours!',
    frogsTab: 'FROGS',
    marblesTab: 'MARBLES',
    premium: 'PREMIUM',
    notEnoughGems: 'Not enough gems',
    classicMarbles: 'Classic Glass',
    frog_crystal: 'Crystal',
    frog_magma: 'Magma',
    frog_cyber: 'Cyber',
    frog_galaxy: 'Galaxy',
    frog_prism: 'Prism',
    frog_king: 'King',
    marbles_swirl: "Cat's Eye",
    marbles_pearl: 'Pearl',
    marbles_chrome: 'Chrome',
    marbles_neon: 'Neon',
    marbles_gem: 'Jewel',
    marbles_galaxy: 'Galaxy',
    gemsEarned: '+{n} gems!',
    playerId: 'Player ID',
    copy: 'Copy',
    copied: 'Copied!',
    account: 'Account',
    loginCodeTitle: 'Your login code',
    loginCodeHint: 'Log in on another device with your player ID and this code. A new code cancels the old one.',
    showLoginCode: 'GET CODE',
    newLoginCode: 'NEW CODE',
    loginTitle: 'Log in to an account',
    loginCodePlaceholder: 'Login code',
    logIn: 'LOG IN',
    loginFailed: 'Wrong ID or code',
    loginBusy: 'Too many tries, try again later',
    netError: 'Server unreachable',
    loginLeaveWarning: 'This device\'s progress stays on {id}. Get its code first to come back.',
    newGuest: 'Switch to a new guest',
    newGuestConfirm: 'Tap again: this device opens a new guest account. You can come back to {id} with its id and code.',
    newGuestLoseWarning: 'Careful: {id} has no login code, so you could never come back to it. Tap again to switch anyway.',
    sessionLost: 'Signed out of {id}. Log in with its player id and login code to get everything back, or carry on with this device\'s progress in a new account (levels up to 20, stars and some coins).',
    keepLocal: 'Keep this device\'s progress',
    newDayIn: 'New day in {t}',
    loggedIn: 'Logged in: {id}',
    claimAll: 'CLAIM ALL',
    missions: 'MISSIONS',
    missionDone: 'MISSION DONE',
    claim: 'CLAIM',
    claimed: 'CLAIMED',
    dailyReward: 'DAILY REWARD',
    day: 'DAY',
    allDoneBonus: 'All-done bonus',
    missionPop: 'Pop {n} marbles',
    missionCombo: 'Make a {n}x combo',
    missionClear: 'Clear {n} levels',
    missionStars3: 'Clear {n} levels with 3 stars',
    missionCoins: 'Collect {n} coins on the track',
    missionPower: 'Use {n} power-ups',
    missionGap: 'Make {n} gap shots',
    missionStreak: 'Make a streak of {n} hits',
    tutShoot: 'Tap to shoot — 3 of a colour pop',
    tutSwap: 'Tap the frog to swap marbles',
    powerLightning: 'LIGHTNING!',
    allLevelsDone: 'ALL LEVELS CLEARED!',
    newColor: 'NEW COLOUR!',
    achievements: 'ACHIEVEMENTS',
    achievementUnlocked: 'ACHIEVEMENT UNLOCKED',
    achStars: 'Collect {n} stars',
    achReach: 'Reach level {n}',
    achAllLevels: 'Finish all 100 levels',
  },
}

const STORAGE_KEY = 'ms.locale'

function detect(platformLang?: string | null): Locale {
  const saved = storage.getItem(STORAGE_KEY)
  if (saved && (LOCALES as readonly string[]).includes(saved)) return saved as Locale
  // The portal's own language (Yandex, CrazyGames, Telegram) beats the browser's.
  const fromPlatform = platformLang?.slice(0, 2).toLowerCase()
  if (fromPlatform && (LOCALES as readonly string[]).includes(fromPlatform)) return fromPlatform as Locale

  const nav = navigator.language.slice(0, 2).toLowerCase()
  return (LOCALES as readonly string[]).includes(nav) ? (nav as Locale) : 'en'
}

let current: Locale = 'en'

export function initLocale(platformLang?: string | null): Locale {
  current = detect(platformLang)
  return current
}

export function getLocale(): Locale {
  return current
}

export function setLocale(locale: Locale): void {
  current = locale
  storage.setItem(STORAGE_KEY, locale)
}

export function t(key: keyof Dict): string {
  return STRINGS[current][key]
}

// ------------------------------------------------------------ scene names

import type { ArchetypeId } from '../core/scenes'

/** Level scene names, shown under "LEVEL n" in the level intro. */
const SCENE_NAMES: Record<Locale, Record<ArchetypeId, string>> = {
  tr: {
    graveyard: 'MEZARLIK',
    ruins: 'HARABELER',
    underwater: 'DENİZ ALTI',
    volcano: 'YANARDAĞ',
    castle: 'LANETLİ ŞATO',
    jungle: 'ORMAN TAPINAĞI',
    desert: 'PİRAMİTLER',
    iceCave: 'BUZ MAĞARASI',
    city: 'GECE ŞEHRİ',
    mushroom: 'MANTAR ORMANI',
    skyIslands: 'GÖK ADALARI',
    reef: 'MERCAN RESİFİ',
    crystal: 'KRİSTAL MAĞARA',
    steampunk: 'BUHAR FABRİKASI',
    sakura: 'KİRAZ BAHÇESİ',
    tundra: 'KUTUP IŞIKLARI',
    swamp: 'BATAKLIK',
    space: 'UZAY İSTASYONU',
    candy: 'ŞEKER DİYARI',
    pirate: 'KORSAN KOYU',
  },
  az: {
    graveyard: 'QƏBİRSTANLIQ',
    ruins: 'XARABALIQLAR',
    underwater: 'SUALTI',
    volcano: 'VULKAN',
    castle: 'LƏNƏTLİ QALA',
    jungle: 'CƏNGƏLLİK MƏBƏDİ',
    desert: 'PİRAMİDALAR',
    iceCave: 'BUZ MAĞARASI',
    city: 'GECƏ ŞƏHƏRİ',
    mushroom: 'GÖBƏLƏK MEŞƏSİ',
    skyIslands: 'SƏMA ADALARI',
    reef: 'MƏRCAN RİFİ',
    crystal: 'KRİSTAL MAĞARA',
    steampunk: 'BUXAR FABRİKİ',
    sakura: 'ALBALI BAĞI',
    tundra: 'QÜTB İŞIQLARI',
    swamp: 'BATAQLIQ',
    space: 'KOSMİK STANSİYA',
    candy: 'KONFET DİYARI',
    pirate: 'PİRAT KÖRFƏZİ',
  },
  ru: {
    graveyard: 'КЛАДБИЩЕ',
    ruins: 'РУИНЫ',
    underwater: 'ПОД ВОДОЙ',
    volcano: 'ВУЛКАН',
    castle: 'ПРОКЛЯТЫЙ ЗАМОК',
    jungle: 'ХРАМ В ДЖУНГЛЯХ',
    desert: 'ПИРАМИДЫ',
    iceCave: 'ЛЕДЯНАЯ ПЕЩЕРА',
    city: 'НОЧНОЙ ГОРОД',
    mushroom: 'ГРИБНОЙ ЛЕС',
    skyIslands: 'НЕБЕСНЫЕ ОСТРОВА',
    reef: 'КОРАЛЛОВЫЙ РИФ',
    crystal: 'ХРУСТАЛЬНАЯ ПЕЩЕРА',
    steampunk: 'ПАРОВАЯ ФАБРИКА',
    sakura: 'САД САКУРЫ',
    tundra: 'СЕВЕРНОЕ СИЯНИЕ',
    swamp: 'БОЛОТО',
    space: 'КОСМИЧЕСКАЯ СТАНЦИЯ',
    candy: 'КОНФЕТНАЯ СТРАНА',
    pirate: 'ПИРАТСКАЯ БУХТА',
  },
  en: {
    graveyard: 'GRAVEYARD',
    ruins: 'RUINS',
    underwater: 'UNDER THE SEA',
    volcano: 'VOLCANO',
    castle: 'HAUNTED CASTLE',
    jungle: 'JUNGLE TEMPLE',
    desert: 'PYRAMIDS',
    iceCave: 'ICE CAVE',
    city: 'NIGHT CITY',
    mushroom: 'MUSHROOM FOREST',
    skyIslands: 'SKY ISLANDS',
    reef: 'CORAL REEF',
    crystal: 'CRYSTAL CAVE',
    steampunk: 'STEAM FACTORY',
    sakura: 'CHERRY GARDEN',
    tundra: 'NORTHERN LIGHTS',
    swamp: 'SWAMP',
    space: 'SPACE STATION',
    candy: 'CANDY LAND',
    pirate: 'PIRATE COVE',
  },
}

export function sceneName(id: ArchetypeId): string {
  return SCENE_NAMES[current][id]
}
