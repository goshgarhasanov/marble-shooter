/**
 * Strings of the level-variety features: mechanics, goals, the world map,
 * the tomb story and the next-level teaser. Kept in their own file so the
 * main dictionary does not become a merge hotspot; same four locales, same
 * typed-dictionary rule (a missing translation is a compile error).
 *
 * `{n}`-style placeholders are filled by `tv(key, { n: 3 })`.
 */
import type { Mechanic } from '../core'
import { getLocale, type Locale } from './index'

type MechanicKeys = `mech_${Mechanic}` | `mechInfo_${Mechanic}`
type ChapterNo = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
type ChapterKeys = `chapter${ChapterNo}` | `secret${ChapterNo}` | `story${ChapterNo}` | `whisper${ChapterNo}`

type Keys =
  | MechanicKeys
  | ChapterKeys
  | 'newMechanic'
  | 'gotIt'
  | 'shotsLeft'
  | 'timeLeft'
  | 'guardian'
  | 'outOfShots'
  | 'timesUp'
  | 'bossStrikes'
  | 'bossPetrify'
  | 'bossSurge'
  | 'bossDefeated'
  | 'tideTurns'
  | 'nearBalls'
  | 'nearMeter'
  | 'nearBoss'
  | 'winStreak'
  | 'streakBomb'
  | 'starGoal'
  | 'nextLevel'
  | 'teaseNew'
  | 'teaseBoss'
  | 'teaseClassic'
  | 'fragment'
  | 'chestIn'
  | 'chestReady'
  | 'chapterN'
  | 'worldMap'
  | 'openChest'
  | 'chestSealed'
  | 'chestOpened'
  | 'chestInside'
  | 'treasure'
  | 'tabletComplete'
  | 'lockedChapter'
  | 'somethingNew'
  | 'breakSeal'
  | 'greatTablet'
  | 'hookChestReady'
  | 'hookNovelty'
  | 'hookBoss'
  | 'hookChest'
  | 'hookStars'
  | 'story'
  | 'tapToContinue'
  | 'goldenMarble'
  | 'freeHelp'
  | 'almost'
  | 'guardianFragment'

type Dict = Record<Keys, string>

const STRINGS: Record<Locale, Dict> = {
  en: {
    mech_ice: 'Frozen marbles',
    mech_stone: 'Stone marbles',
    mech_shots: 'Limited shots',
    mech_boss: 'Guardian',
    mech_timer: 'Beat the clock',
    mech_tide: 'The tide',
    mech_twin: 'Twin tracks',
    mech_chameleon: 'Chameleon marbles',
    mechInfo_ice: 'Frozen marbles never match. Hit one once — or pop a group right next to it — to thaw it.',
    mechInfo_stone: 'Stone is tougher than ice: two hits to break it free.',
    mechInfo_shots: 'You only have so many shots. The counter shows how many are left — make each one count!',
    mechInfo_boss: 'A guardian! Every marble you pop hurts it. Bring it down and the whole chain shatters. It strikes back!',
    mechInfo_timer: 'Clear the level before the clock runs out.',
    mechInfo_tide: 'The chain surges forward, then rolls back. Strike while it ebbs.',
    mechInfo_twin: 'Two tracks, two holes, one frog. Keep both chains away from the end!',
    mechInfo_chameleon: 'Chameleon marbles change colour every few seconds. Time your shot.',
    chapter1: 'The Sand Gate',
    chapter2: 'Hall of Scarabs',
    chapter3: 'River of Reeds',
    chapter4: 'The Sunken Library',
    chapter5: 'Crypt of Echoes',
    chapter6: 'Garden of the Jackal',
    chapter7: 'The Burning Stair',
    chapter8: 'Hall of Mirrors',
    chapter9: 'The Star Chamber',
    chapter10: "The Pharaoh's Heart",
    story1: 'Under the sand gate you find half a tablet. Carved on it: a frog wearing a crown.',
    secret1: 'Why would anyone carve a frog on a pharaoh\'s tomb?',
    whisper1: 'You hear sand trickling behind the wall...',
    story2: 'Held to the torch, the scratches on the tablet line up with the corridors.',
    secret2: 'The tablet is a map. But a map to what?',
    whisper2: 'Somewhere ahead, beetles click in rhythm.',
    story3: 'Fresh footprints in the reeds, and a dropped trowel, still warm.',
    secret3: 'Someone else is digging down here. Who?',
    whisper3: 'A lamp flickers far down the river. Not yours.',
    story4: 'The sunken scrolls describe the pharaoh: green skin, golden eyes, a voice like rain.',
    secret4: 'Was the pharaoh even human?',
    whisper4: 'Wet pages turn by themselves.',
    story5: 'Every echo in the crypt repeats one word: \'Return.\'',
    secret5: 'Return what? And to whom?',
    whisper5: 'Your own voice answers from the dark.',
    story6: 'The jackal statue has moved. Behind it: a second tunnel, and a stranger\'s lamp.',
    secret6: 'Why is the stranger racing you to the heart of the tomb?',
    whisper6: 'Claws scrape on stone. Then silence.',
    story7: 'Above the burning stair, a painting: a frog in the pharaoh\'s crown, holding a golden marble.',
    secret7: 'Is the golden marble the key?',
    whisper7: 'The air smells of smoke and old gold.',
    story8: 'In the mirrors your reflection lags a moment behind... and smiles.',
    secret8: 'Is someone watching from the other side?',
    whisper8: 'A shape moves in the glass when you don\'t.',
    story9: 'The stars on the ceiling form a door. Behind it, something beats like a heart.',
    secret9: 'What sleeps behind the last seal?',
    whisper9: 'The stars above are humming.',
    story10: 'The pharaoh\'s heart was a golden marble. The stranger bows: \'You came back, my king.\'',
    secret10: 'Who were you, before you forgot?',
    whisper10: 'A slow heartbeat shakes the floor.',
    newMechanic: 'NEW!',
    gotIt: 'GOT IT',
    shotsLeft: 'SHOTS',
    timeLeft: 'TIME',
    guardian: 'GUARDIAN',
    outOfShots: 'Out of shots!',
    timesUp: "Time's up!",
    bossStrikes: 'The guardian strikes!',
    bossPetrify: 'Turned to stone!',
    bossSurge: 'The chain surges!',
    bossDefeated: 'GUARDIAN DEFEATED!',
    tideTurns: 'The tide turns',
    nearBalls: 'So close! Only {n} marbles were left.',
    nearMeter: 'So close! The meter was {n}% full.',
    nearBoss: 'So close! The guardian was {n}% down.',
    winStreak: 'Win streak x{n}',
    streakBomb: 'Streak bonus: a bomb!',
    starGoal: '★★★ ≤ {n}',
    nextLevel: 'Next: level {n}',
    teaseNew: 'NEW: {m}',
    teaseBoss: 'A guardian waits in the dark...',
    teaseClassic: 'Ahead: {m}',
    fragment: 'Tablet fragment {n}/10',
    chestIn: 'Chest unseals in {n} levels',
    chestReady: 'The chapter chest is ready to open!',
    chapterN: 'CHAPTER {n}',
    worldMap: 'THE TOMB',
    openChest: 'OPEN',
    chestSealed: 'Sealed — clear the chapter to open',
    chestOpened: 'Opened',
    chestInside: 'Inside:',
    treasure: 'TREASURE!',
    tabletComplete: 'TABLET COMPLETE',
    lockedChapter: 'Sealed chapter',
    somethingNew: 'Something new is waiting here',
    breakSeal: 'Clear chapter {n} to break the seal',
    greatTablet: 'Great tablet {n}/{m}',
    hookChestReady: 'A chapter chest is waiting to be opened!',
    hookNovelty: 'Next level {n}: NEW {m}',
    hookBoss: 'Level {n}: a guardian holds the next tablet piece',
    hookChest: 'Chapter {c} chest: {n} levels left',
    hookStars: 'Level {n}: {s} more stars to win',
    story: 'STORY',
    tapToContinue: 'tap to continue',
    goldenMarble: 'GOLDEN MARBLE!',
    freeHelp: 'Free help: aim line',
    almost: 'Almost! {n}%',
    guardianFragment: 'The guardian drops a tablet piece!',
  },
  tr: {
    mech_ice: 'Donmuş toplar',
    mech_stone: 'Taş toplar',
    mech_shots: 'Sınırlı atış',
    mech_boss: 'Bekçi',
    mech_timer: 'Zamana karşı',
    mech_tide: 'Gelgit',
    mech_twin: 'Çift yol',
    mech_chameleon: 'Bukalemun toplar',
    mechInfo_ice: 'Donmuş toplar eşleşmez. Bir kez vur — ya da hemen yanındaki grubu patlat — buzu çözülsün.',
    mechInfo_stone: 'Taş buzdan serttir: kırmak için iki vuruş gerekir.',
    mechInfo_shots: 'Atış hakkın sınırlı. Sayaç kaç atış kaldığını gösterir — her atışı değerlendir!',
    mechInfo_boss: 'Bir bekçi! Patlattığın her top ona hasar verir. Onu yen, bütün zincir paramparça olsun. Dikkat: karşılık verir!',
    mechInfo_timer: 'Süre bitmeden bölümü temizle.',
    mechInfo_tide: 'Zincir önce hızla ilerler, sonra geri çekilir. Geri çekilirken vur.',
    mechInfo_twin: 'İki yol, iki delik, tek kurbağa. İki zinciri de sondan uzak tut!',
    mechInfo_chameleon: 'Bukalemun toplar birkaç saniyede bir renk değiştirir. Atışını iyi zamanla.',
    chapter1: 'Kum Kapısı',
    chapter2: 'Bok Böcekleri Salonu',
    chapter3: 'Sazlık Nehri',
    chapter4: 'Batık Kütüphane',
    chapter5: 'Yankılar Mahzeni',
    chapter6: 'Çakal Bahçesi',
    chapter7: 'Yanan Merdiven',
    chapter8: 'Aynalar Salonu',
    chapter9: 'Yıldız Odası',
    chapter10: 'Firavunun Kalbi',
    story1: 'Kum kapısının altında yarım bir tablet buluyorsun. Üzerine kazınmış: taç takmış bir kurbağa.',
    secret1: 'Biri neden bir firavunun mezarına kurbağa kazısın?',
    whisper1: 'Duvarın ardından kum süzüldüğünü duyuyorsun...',
    story2: 'Meşaleye tutunca tabletteki çizikler koridorlarla birebir örtüşüyor.',
    secret2: 'Tablet bir harita. Ama neyin haritası?',
    whisper2: 'İleride bir yerde böcekler ritimle tıkırdıyor.',
    story3: 'Sazlıkta taze ayak izleri ve hâlâ sıcak, düşürülmüş bir mala.',
    secret3: 'Burada başka biri de kazıyor. Kim?',
    whisper3: 'Nehrin ta aşağısında bir fener titriyor. Seninki değil.',
    story4: 'Batık parşömenler firavunu anlatıyor: yeşil deri, altın gözler, yağmur gibi bir ses.',
    secret4: 'Firavun gerçekten insan mıydı?',
    whisper4: 'Islak sayfalar kendi kendine çevriliyor.',
    story5: 'Mahzendeki her yankı aynı kelimeyi tekrarlıyor: \'Geri dön.\'',
    secret5: 'Neye geri dönmek? Kime?',
    whisper5: 'Karanlıktan kendi sesin cevap veriyor.',
    story6: 'Çakal heykeli yer değiştirmiş. Arkasında ikinci bir tünel ve bir yabancının feneri.',
    secret6: 'Yabancı neden seninle mezarın kalbine yarışıyor?',
    whisper6: 'Taşa pençe sürtünüyor. Sonra sessizlik.',
    story7: 'Yanan merdivenin üstünde bir resim: firavunun tacını takmış, elinde altın bir bilye tutan kurbağa.',
    secret7: 'Anahtar altın bilye mi?',
    whisper7: 'Havada duman ve eski altın kokusu var.',
    story8: 'Aynalarda yansıman bir an geriden geliyor... ve gülümsüyor.',
    secret8: 'Aynanın öbür tarafından biri mi izliyor?',
    whisper8: 'Sen kıpırdamazken camda bir gölge kıpırdıyor.',
    story9: 'Tavandaki yıldızlar bir kapı çiziyor. Arkasında kalp gibi atan bir şey var.',
    secret9: 'Son mührün ardında ne uyuyor?',
    whisper9: 'Tepedeki yıldızlar mırıldanıyor.',
    story10: 'Firavunun kalbi altın bir bilyeymiş. Yabancı eğiliyor: \'Geri döndün, kralım.\'',
    secret10: 'Unutmadan önce kimdin?',
    whisper10: 'Yavaş bir kalp atışı zemini sarsıyor.',
    newMechanic: 'YENİ!',
    gotIt: 'ANLADIM',
    shotsLeft: 'ATIŞ',
    timeLeft: 'SÜRE',
    guardian: 'BEKÇİ',
    outOfShots: 'Atış hakkın bitti!',
    timesUp: 'Süre doldu!',
    bossStrikes: 'Bekçi saldırıyor!',
    bossPetrify: 'Taşa döndü!',
    bossSurge: 'Zincir hızlandı!',
    bossDefeated: 'BEKÇİ YENİLDİ!',
    tideTurns: 'Gelgit döndü',
    nearBalls: 'Çok yaklaştın! Sadece {n} top kalmıştı.',
    nearMeter: 'Çok yaklaştın! Çubuk %{n} dolmuştu.',
    nearBoss: 'Çok yaklaştın! Bekçinin %{n} canı gitmişti.',
    winStreak: 'Galibiyet serisi x{n}',
    streakBomb: 'Seri ödülü: bomba!',
    starGoal: '★★★ ≤ {n}',
    nextLevel: 'Sıradaki: bölüm {n}',
    teaseNew: 'YENİ: {m}',
    teaseBoss: 'Karanlıkta bir bekçi bekliyor...',
    teaseClassic: 'İleride: {m}',
    fragment: 'Tablet parçası {n}/10',
    chestIn: 'Sandığın mührü {n} bölüm sonra açılıyor',
    chestReady: 'Bölüm sandığı açılmaya hazır!',
    chapterN: '{n}. KISIM',
    worldMap: 'MEZAR',
    openChest: 'AÇ',
    chestSealed: 'Mühürlü — açmak için kısmı bitir',
    chestOpened: 'Açıldı',
    chestInside: 'İçinden çıkan:',
    treasure: 'HAZİNE!',
    tabletComplete: 'TABLET TAMAMLANDI',
    lockedChapter: 'Mühürlü kısım',
    somethingNew: 'Burada yeni bir şey bekliyor',
    breakSeal: 'Mührü kırmak için {n}. kısmı bitir',
    greatTablet: 'Büyük tablet {n}/{m}',
    hookChestReady: 'Bir kısım sandığı açılmayı bekliyor!',
    hookNovelty: 'Sıradaki bölüm {n}: YENİ {m}',
    hookBoss: 'Bölüm {n}: bir bekçi sıradaki tablet parçasını tutuyor',
    hookChest: '{c}. kısım sandığı: {n} bölüm kaldı',
    hookStars: 'Bölüm {n}: kazanılacak {s} yıldız daha',
    story: 'HİKÂYE',
    tapToContinue: 'devam için dokun',
    goldenMarble: 'ALTIN BİLYE!',
    freeHelp: 'Ücretsiz yardım: nişan çizgisi',
    almost: 'Az kaldı! %{n}',
    guardianFragment: 'Bekçi bir tablet parçası düşürdü!',
  },
  az: {
    mech_ice: 'Donmuş toplar',
    mech_stone: 'Daş toplar',
    mech_shots: 'Məhdud atış',
    mech_boss: 'Keşikçi',
    mech_timer: 'Vaxta qarşı',
    mech_tide: 'Qabarma',
    mech_twin: 'Qoşa yol',
    mech_chameleon: 'Buqələmun toplar',
    mechInfo_ice: 'Donmuş toplar uyğunlaşmır. Bir dəfə vur — ya da yanındakı qrupu partlat — buzu əriyəcək.',
    mechInfo_stone: 'Daş buzdan möhkəmdir: sındırmaq üçün iki zərbə lazımdır.',
    mechInfo_shots: 'Atış sayın məhduddur. Sayğac neçə atış qaldığını göstərir — hər atışı dəyərləndir!',
    mechInfo_boss: 'Keşikçi! Partlatdığın hər top ona zərər vurur. Onu məğlub et, bütün zəncir parçalansın. Diqqət: cavab verir!',
    mechInfo_timer: 'Vaxt bitməmiş mərhələni təmizlə.',
    mechInfo_tide: 'Zəncir əvvəl sürətlə irəliləyir, sonra geri çəkilir. Geri çəkiləndə vur.',
    mechInfo_twin: 'İki yol, iki dəlik, bir qurbağa. Hər iki zənciri sondan uzaq saxla!',
    mechInfo_chameleon: 'Buqələmun toplar bir neçə saniyədən bir rəng dəyişir. Atışını yaxşı seç.',
    chapter1: 'Qum Qapısı',
    chapter2: 'Skarabeylər Zalı',
    chapter3: 'Qamışlıq Çayı',
    chapter4: 'Batmış Kitabxana',
    chapter5: 'Əks-səda Sərdabəsi',
    chapter6: 'Çaqqal Bağı',
    chapter7: 'Yanan Pilləkən',
    chapter8: 'Güzgülər Zalı',
    chapter9: 'Ulduz Otağı',
    chapter10: 'Fironun Ürəyi',
    story1: 'Qum qapısının altında yarım lövhə tapırsan. Üstündə həkk olunub: tac taxmış qurbağa.',
    secret1: 'Kim fironun sərdabəsinə qurbağa həkk edər?',
    whisper1: 'Divarın arxasından qum süzüldüyünü eşidirsən...',
    story2: 'Məşələ tutanda lövhədəki cızıqlar dəhlizlərlə tam üst-üstə düşür.',
    secret2: 'Lövhə xəritədir. Amma nəyin xəritəsi?',
    whisper2: 'Qabaqda haradasa böcəklər ritmlə taqqıldayır.',
    story3: 'Qamışlıqda təzə izlər və hələ isti, düşmüş bir mala.',
    secret3: 'Burada başqası da qazır. Kim?',
    whisper3: 'Çayın lap aşağısında bir fənər titrəyir. Səninki deyil.',
    story4: 'Batmış kağızlar fironu təsvir edir: yaşıl dəri, qızıl gözlər, yağış kimi səs.',
    secret4: 'Firon doğrudanmı insan idi?',
    whisper4: 'Yaş səhifələr öz-özünə çevrilir.',
    story5: 'Sərdabədəki hər əks-səda bir sözü təkrarlayır: \'Qayıt.\'',
    secret5: 'Nəyə qayıtmaq? Kimə?',
    whisper5: 'Qaranlıqdan öz səsin cavab verir.',
    story6: 'Çaqqal heykəli yerini dəyişib. Arxasında ikinci tunel və bir yadın fənəri.',
    secret6: 'Yad niyə səninlə sərdabənin ürəyinə yarışır?',
    whisper6: 'Daşa caynaq sürtülür. Sonra sükut.',
    story7: 'Yanan pilləkənin üstündə şəkil: fironun tacını taxmış, əlində qızıl muncuq tutan qurbağa.',
    secret7: 'Açar qızıl muncuqdurmu?',
    whisper7: 'Havada tüstü və köhnə qızıl iyi var.',
    story8: 'Güzgülərdə əksin bir an geridə qalır... və gülümsəyir.',
    secret8: 'Güzgünün o biri tərəfindən kimsə baxır?',
    whisper8: 'Sən tərpənmirsən, amma şüşədə bir kölgə tərpənir.',
    story9: 'Tavandakı ulduzlar bir qapı cızır. Arxasında ürək kimi döyünən nəsə var.',
    secret9: 'Son möhürün arxasında nə yatır?',
    whisper9: 'Yuxarıdakı ulduzlar zümzümə edir.',
    story10: 'Fironun ürəyi qızıl muncuq imiş. Yad baş əyir: \'Qayıtdın, hökmdarım.\'',
    secret10: 'Unutmazdan əvvəl kim idin?',
    whisper10: 'Yavaş ürək döyüntüsü döşəməni silkələyir.',
    newMechanic: 'YENİ!',
    gotIt: 'ANLADIM',
    shotsLeft: 'ATIŞ',
    timeLeft: 'VAXT',
    guardian: 'KEŞİKÇİ',
    outOfShots: 'Atışların bitdi!',
    timesUp: 'Vaxt bitdi!',
    bossStrikes: 'Keşikçi hücum edir!',
    bossPetrify: 'Daşa döndü!',
    bossSurge: 'Zəncir sürətləndi!',
    bossDefeated: 'KEŞİKÇİ MƏĞLUB OLDU!',
    tideTurns: 'Qabarma döndü',
    nearBalls: 'Çox yaxın idin! Cəmi {n} top qalmışdı.',
    nearMeter: 'Çox yaxın idin! Şkala %{n} dolmuşdu.',
    nearBoss: 'Çox yaxın idin! Keşikçinin %{n} canı getmişdi.',
    winStreak: 'Qələbə seriyası x{n}',
    streakBomb: 'Seriya mükafatı: bomba!',
    starGoal: '★★★ ≤ {n}',
    nextLevel: 'Növbəti: mərhələ {n}',
    teaseNew: 'YENİ: {m}',
    teaseBoss: 'Qaranlıqda bir keşikçi gözləyir...',
    teaseClassic: 'Qarşıda: {m}',
    fragment: 'Lövhə parçası {n}/10',
    chestIn: 'Sandığın möhürü {n} mərhələdən sonra açılır',
    chestReady: 'Fəsil sandığı açılmağa hazırdır!',
    chapterN: '{n}. FƏSİL',
    worldMap: 'SƏRDABƏ',
    openChest: 'AÇ',
    chestSealed: 'Möhürlü — açmaq üçün fəsli bitir',
    chestOpened: 'Açıldı',
    chestInside: 'İçindən çıxan:',
    treasure: 'XƏZİNƏ!',
    tabletComplete: 'LÖVHƏ TAMAMLANDI',
    lockedChapter: 'Möhürlü fəsil',
    somethingNew: 'Burada yeni bir şey gözləyir',
    breakSeal: 'Möhürü sındırmaq üçün {n}. fəsli bitir',
    greatTablet: 'Böyük lövhə {n}/{m}',
    hookChestReady: 'Bir fəsil sandığı açılmağı gözləyir!',
    hookNovelty: 'Növbəti mərhələ {n}: YENİ {m}',
    hookBoss: 'Mərhələ {n}: keşikçi növbəti lövhə parçasını saxlayır',
    hookChest: '{c}. fəsil sandığı: {n} mərhələ qaldı',
    hookStars: 'Mərhələ {n}: qazanılacaq daha {s} ulduz',
    story: 'HEKAYƏ',
    tapToContinue: 'davam üçün toxun',
    goldenMarble: 'QIZIL MUNCUQ!',
    freeHelp: 'Pulsuz kömək: nişan xətti',
    almost: 'Az qaldı! %{n}',
    guardianFragment: 'Keşikçi lövhə parçası düşürdü!',
  },
  ru: {
    mech_ice: 'Замёрзшие шары',
    mech_stone: 'Каменные шары',
    mech_shots: 'Мало выстрелов',
    mech_boss: 'Страж',
    mech_timer: 'На время',
    mech_tide: 'Прилив',
    mech_twin: 'Две дорожки',
    mech_chameleon: 'Шары-хамелеоны',
    mechInfo_ice: 'Замёрзшие шары не собираются в ряд. Попади в шар — или взорви группу рядом с ним — и лёд растает.',
    mechInfo_stone: 'Камень крепче льда: нужно два попадания.',
    mechInfo_shots: 'Выстрелов немного. Счётчик показывает, сколько осталось, — цени каждый!',
    mechInfo_boss: 'Страж! Каждый взорванный шар ранит его. Победи — и вся цепь рассыплется. Осторожно: он отвечает!',
    mechInfo_timer: 'Очисти уровень, пока не кончилось время.',
    mechInfo_tide: 'Цепь рвётся вперёд, а потом откатывается. Бей, пока она отступает.',
    mechInfo_twin: 'Две дорожки, две лунки, одна лягушка. Не подпускай ни одну цепь к концу!',
    mechInfo_chameleon: 'Шары-хамелеоны меняют цвет каждые несколько секунд. Выбери момент.',
    chapter1: 'Песчаные врата',
    chapter2: 'Зал скарабеев',
    chapter3: 'Река тростника',
    chapter4: 'Затонувшая библиотека',
    chapter5: 'Склеп эха',
    chapter6: 'Сад шакала',
    chapter7: 'Пылающая лестница',
    chapter8: 'Зеркальный зал',
    chapter9: 'Звёздный чертог',
    chapter10: 'Сердце фараона',
    story1: 'Под песчаными вратами ты находишь половину таблички. На ней вырезана лягушка в короне.',
    secret1: 'Кто станет вырезать лягушку на гробнице фараона?',
    whisper1: 'За стеной сыплется песок...',
    story2: 'Если поднести табличку к факелу, царапины совпадают с коридорами.',
    secret2: 'Табличка — это карта. Но карта чего?',
    whisper2: 'Где-то впереди в такт щёлкают жуки.',
    story3: 'Свежие следы в тростнике и брошенный совок, ещё тёплый.',
    secret3: 'Здесь копает кто-то ещё. Кто?',
    whisper3: 'Далеко внизу по реке мерцает лампа. Не твоя.',
    story4: 'Затонувшие свитки описывают фараона: зелёная кожа, золотые глаза, голос как дождь.',
    secret4: 'Был ли фараон человеком?',
    whisper4: 'Мокрые страницы листаются сами.',
    story5: 'Каждое эхо в склепе повторяет одно слово: «Вернись».',
    secret5: 'Вернуть что? И кому?',
    whisper5: 'Из темноты отвечает твой собственный голос.',
    story6: 'Статуя шакала сдвинута. За ней второй тоннель и чужая лампа.',
    secret6: 'Зачем незнакомец спешит к сердцу гробницы раньше тебя?',
    whisper6: 'Когти скребут по камню. Потом тишина.',
    story7: 'Над пылающей лестницей рисунок: лягушка в короне фараона держит золотой шар.',
    secret7: 'Золотой шар — это ключ?',
    whisper7: 'Пахнет дымом и старым золотом.',
    story8: 'В зеркалах твоё отражение запаздывает на миг... и улыбается.',
    secret8: 'Кто-то смотрит с той стороны?',
    whisper8: 'В стекле что-то движется, когда ты стоишь.',
    story9: 'Звёзды на потолке складываются в дверь. За ней что-то бьётся, как сердце.',
    secret9: 'Что спит за последней печатью?',
    whisper9: 'Звёзды над головой гудят.',
    story10: 'Сердце фараона было золотым шаром. Незнакомец кланяется: «Ты вернулся, мой царь».',
    secret10: 'Кем ты был, пока не забыл?',
    whisper10: 'Медленный стук сердца сотрясает пол.',
    newMechanic: 'НОВОЕ!',
    gotIt: 'ПОНЯТНО',
    shotsLeft: 'ВЫСТРЕЛЫ',
    timeLeft: 'ВРЕМЯ',
    guardian: 'СТРАЖ',
    outOfShots: 'Выстрелы кончились!',
    timesUp: 'Время вышло!',
    bossStrikes: 'Страж атакует!',
    bossPetrify: 'Окаменели!',
    bossSurge: 'Цепь ускорилась!',
    bossDefeated: 'СТРАЖ ПОВЕРЖЕН!',
    tideTurns: 'Прилив сменился',
    nearBalls: 'Почти! Оставалось всего {n} шаров.',
    nearMeter: 'Почти! Шкала была заполнена на {n}%.',
    nearBoss: 'Почти! Страж потерял {n}% сил.',
    winStreak: 'Серия побед x{n}',
    streakBomb: 'Бонус серии: бомба!',
    starGoal: '★★★ ≤ {n}',
    nextLevel: 'Дальше: уровень {n}',
    teaseNew: 'НОВОЕ: {m}',
    teaseBoss: 'Во тьме ждёт страж...',
    teaseClassic: 'Впереди: {m}',
    fragment: 'Обломок таблички {n}/10',
    chestIn: 'Сундук откроется через {n} ур.',
    chestReady: 'Сундук главы можно открыть!',
    chapterN: 'ГЛАВА {n}',
    worldMap: 'ГРОБНИЦА',
    openChest: 'ОТКРЫТЬ',
    chestSealed: 'Запечатан — пройди главу',
    chestOpened: 'Открыт',
    chestInside: 'Внутри:',
    treasure: 'СОКРОВИЩЕ!',
    tabletComplete: 'ТАБЛИЧКА СОБРАНА',
    lockedChapter: 'Запечатанная глава',
    somethingNew: 'Здесь ждёт что-то новое',
    breakSeal: 'Пройди главу {n}, чтобы сломать печать',
    greatTablet: 'Великая табличка {n}/{m}',
    hookChestReady: 'Сундук главы ждёт, когда его откроют!',
    hookNovelty: 'Следующий уровень {n}: НОВОЕ — {m}',
    hookBoss: 'Уровень {n}: страж хранит следующий обломок таблички',
    hookChest: 'Сундук главы {c}: осталось {n} ур.',
    hookStars: 'Уровень {n}: можно взять ещё {s} зв.',
    story: 'ИСТОРИЯ',
    tapToContinue: 'нажми, чтобы продолжить',
    goldenMarble: 'ЗОЛОТОЙ ШАР!',
    freeHelp: 'Бесплатная помощь: прицел',
    almost: 'Почти! {n}%',
    guardianFragment: 'Страж уронил обломок таблички!',
  },
}

/** Translated string with `{name}` placeholders filled in. */
export function tv(key: Keys, vars: Record<string, string | number> = {}): string {
  const raw = STRINGS[getLocale()][key] ?? STRINGS.en[key]
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`))
}

export function mechanicName(m: Mechanic): string {
  return tv(`mech_${m}`)
}

export function mechanicInfo(m: Mechanic): string {
  return tv(`mechInfo_${m}`)
}

export function chapterName(chapter: number): string {
  const c = Math.max(1, Math.min(10, Math.floor(chapter))) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
  return tv(`chapter${c}`)
}

function chapterNo(chapter: number): ChapterNo {
  return Math.max(1, Math.min(10, Math.floor(chapter))) as ChapterNo
}

/** The chapter's question: the last story panel, always a cliffhanger. */
export function chapterSecret(chapter: number): string {
  return tv(`secret${chapterNo(chapter)}`)
}

/** What the chapter's guardian was keeping: the first story panel. */
export function chapterStory(chapter: number): string {
  return tv(`story${chapterNo(chapter)}`)
}

/** Mid-chapter whisper (level 5 of each chapter). */
export function chapterWhisper(chapter: number): string {
  return tv(`whisper${chapterNo(chapter)}`)
}
