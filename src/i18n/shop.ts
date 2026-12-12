/**
 * Shop v2 strings: item names, hero powers and shop UI, in tr / az / ru / en.
 *
 * Kept apart from the main dictionary (index.ts) because the shelf is long
 * and data-driven: names are looked up by the catalog's `nameKey`, so a new
 * item only needs a row here. `shopT` falls back to the main dictionary for
 * the original items' keys.
 */
import { getLocale, t, type Locale } from './index'

type Row = readonly [tr: string, az: string, ru: string, en: string]

const ROWS: Record<string, Row> = {
  // --- heroes
  char_turtle: ['Kaplumbağa', 'Tısbağa', 'Черепаха', 'Turtle'],
  char_penguin: ['Penguen', 'Pinqvin', 'Пингвин', 'Penguin'],
  char_bunny: ['Tavşan', 'Dovşan', 'Зайка', 'Bunny'],
  char_owl: ['Baykuş', 'Bayquş', 'Сова', 'Owl'],
  char_axolotl: ['Aksolotl', 'Aksolotl', 'Аксолотль', 'Axolotl'],
  char_fox: ['Tilki', 'Tülkü', 'Лиса', 'Fox'],
  char_cat: ['Kedi', 'Pişik', 'Кот', 'Cat'],
  char_panda: ['Panda', 'Panda', 'Панда', 'Panda'],
  char_chameleon: ['Bukalemun', 'Buqələmun', 'Хамелеон', 'Chameleon'],
  char_cobra: ['Kobra', 'Kobra', 'Кобра', 'Cobra'],
  char_scarab: ['Skarabe', 'Skarabey', 'Скарабей', 'Scarab'],
  char_octopus: ['Ahtapot', 'Səkkizayaq', 'Осьминог', 'Octopus'],
  char_sobek: ['Sobek Timsahı', 'Sobek Timsahı', 'Крокодил Себек', 'Sobek Crocodile'],
  char_lion: ['Aslan', 'Şir', 'Лев', 'Lion'],
  char_unicorn: ['Tek Boynuzlu At', 'Təkbuynuz', 'Единорог', 'Unicorn'],
  char_robot: ['Meka Robot', 'Meka Robot', 'Меха-робот', 'Mecha Robot'],
  char_kitsune: ['Kitsune', 'Kitsune', 'Кицунэ', 'Kitsune'],
  char_dragon: ['Ejderha', 'Əjdaha', 'Дракон', 'Dragon'],
  char_phoenix: ['Anka Kuşu', 'Simurq', 'Феникс', 'Phoenix'],
  char_anubis: ['Anubis Çakalı', 'Anubis Çaqqalı', 'Шакал Анубис', 'Anubis Jackal'],
  char_sphinx: ['Sfenks Kedisi', 'Sfinks Pişiyi', 'Кот-сфинкс', 'Sphinx Cat'],
  char_pharaoh: ['Altın Firavun Kurbağa', 'Qızıl Firon Qurbağa', 'Золотая лягушка-фараон', 'Golden Pharaoh Frog'],
  // --- frogs
  frog_moss: ['Yosun', 'Mamır', 'Мох', 'Moss'],
  frog_tree: ['Kırmızı Gözlü', 'Qırmızıgöz', 'Красноглазая', 'Red-Eyed'],
  frog_tiger: ['Kaplan', 'Pələng', 'Тигровая', 'Tiger'],
  frog_candy: ['Şeker', 'Konfet', 'Конфетная', 'Candy'],
  // --- marble sets
  marbles_candy: ['Akide Şekeri', 'Konfet', 'Леденцы', 'Hard Candy'],
  marbles_stone: ['Mermer Taş', 'Mərmər Daş', 'Мрамор', 'Marble Stone'],
  marbles_toon: ['Çizgi Film', 'Cizgi Film', 'Мультяшные', 'Toon'],
  marbles_bubble: ['Kabarcıklı Cam', 'Qabarcıqlı Şüşə', 'Стекло с пузырьками', 'Bubble Glass'],
  marbles_ribbon: ['Kurdele Cam', 'Lent Şüşə', 'Ленточное стекло', 'Ribbon Glass'],
  marbles_frost: ['Kırağı', 'Şaxta', 'Иней', 'Frost'],
  marbles_lapis: ['Lapis Lazuli', 'Lacivərd', 'Лазурит', 'Lapis Lazuli'],
  marbles_cabochon: ['Yıldız Taşı', 'Ulduz Daşı', 'Звёздный кабошон', 'Star Cabochon'],
  marbles_silver: ['Gümüş Süs', 'Gümüş Bəzək', 'Серебро', 'Silver Ornament'],
  marbles_emerald: ['Zümrüt Kesim', 'Zümrüd Kəsim', 'Изумрудная огранка', 'Emerald Cut'],
  marbles_gilded: ['Altın Telkari', 'Qızıl Filigran', 'Золотая филигрань', 'Gilded Filigree'],
  marbles_rosegold: ['Pembe Altın', 'Çəhrayı Qızıl', 'Розовое золото', 'Rose Gold'],
  marbles_scarab: ['Skarabe Fayans', 'Skarabey Fayans', 'Фаянс-скарабей', 'Scarab Faience'],
  marbles_lava: ['Lav', 'Lava', 'Лава', 'Lava'],
  marbles_poison: ['Zehir', 'Zəhər', 'Яд', 'Poison'],
  marbles_lightning: ['Yıldırım', 'İldırım', 'Молния', 'Lightning'],
  marbles_horus: ['Horus’un Gözü', 'Horun Gözü', 'Око Гора', 'Eye of Horus'],
  marbles_opal: ['Opal', 'Opal', 'Опал', 'Opal'],
  marbles_nebula: ['Bulutsu', 'Dumanlıq', 'Туманность', 'Nebula'],
  marbles_vortex: ['Girdap', 'Burulğan', 'Вихрь', 'Vortex'],
  marbles_plasma: ['Plazma', 'Plazma', 'Плазма', 'Plasma'],
  marbles_diamond: ['Pırlanta', 'Brilyant', 'Бриллиант', 'Diamond'],
  // --- event-only marble sets
  marbles_ev_lantern: ['Akşam Feneri', 'Axşam Fənəri', 'Вечерний фонарь', 'Evening Lantern'],
  marbles_ev_buta: ['Buta', 'Buta', 'Бута', 'Buta'],
  marbles_ev_tulip: ['Lale Çini', 'Lalə Kaşı', 'Тюльпан-изразец', 'Tulip Tile'],
  marbles_ev_flame: ['Zafer Alevi', 'Zəfər Alovu', 'Пламя Победы', 'Victory Flame'],
  marbles_ev_snowglobe: ['Kar Küresi', 'Qar Kürəsi', 'Снежный шар', 'Snow Globe'],
  // --- trails
  trail_sparkle: ['Parıltı', 'Parıltı', 'Искры', 'Sparkle'],
  trail_bubbles: ['Baloncuk', 'Köpük', 'Пузыри', 'Bubbles'],
  trail_hearts: ['Kalpler', 'Ürəklər', 'Сердечки', 'Hearts'],
  trail_flame: ['Alev', 'Alov', 'Пламя', 'Flame'],
  trail_stardust: ['Yıldız Tozu', 'Ulduz Tozu', 'Звёздная пыль', 'Stardust'],
  trail_rainbow: ['Gökkuşağı', 'Göy Qurşağı', 'Радуга', 'Rainbow'],
  trail_lightning: ['Şimşek', 'Şimşək', 'Разряд', 'Thunder'],
  trail_ankh: ['Altın Ankh', 'Qızıl Ankh', 'Золотой анх', 'Golden Ankh'],
  // --- aim lines
  aim_dotted: ['Noktalı', 'Nöqtəli', 'Пунктир', 'Dotted'],
  aim_neon: ['Neon Işın', 'Neon Şüa', 'Неоновый луч', 'Neon Beam'],
  aim_golden: ['Altın Yol', 'Qızıl Yol', 'Золотой путь', 'Golden Path'],
  aim_rainbow: ['Gökkuşağı', 'Göy Qurşağı', 'Радуга', 'Rainbow'],
  aim_plasma: ['Plazma Sarmal', 'Plazma Spiral', 'Плазменная спираль', 'Plasma Helix'],
  // --- bundles and chests
  bundle_starter: ['Başlangıç Paketi', 'Başlanğıc Paketi', 'Набор новичка', 'Starter Pack'],
  bundle_big: ['Büyük Paket', 'Böyük Paket', 'Большой набор', 'Big Pack'],
  bundle_hoard: ['Firavun Hazinesi', 'Firon Xəzinəsi', 'Сокровища фараона', "Pharaoh's Hoard"],
  chest_scarab: ['Skarabe Sandığı', 'Skarabey Sandığı', 'Сундук скарабея', 'Scarab Chest'],
  chest_pharaoh: ['Firavun Sandığı', 'Firon Sandığı', 'Сундук фараона', 'Pharaoh Chest'],

  // --- hero powers (name, then a one-line description)
  power_colorPick: ['Renk Seçimi', 'Rəng Seçimi', 'Выбор цвета', 'Colour Pick'],
  power_colorPick_desc: ['Sıradaki bilye dokunduğun renge döner', 'Növbəti kürə toxunduğun rəngə çevrilir', 'Следующий шар станет цвета, который ты выберешь', 'The next marble turns the colour you tap'],
  power_slowdown: ['Yavaşlat', 'Yavaşlat', 'Замедление', 'Slowdown'],
  power_slowdown_desc: ['Zincir 6 sn yarı hızda ilerler', 'Zəncir 6 san yarı sürətlə gedir', 'Цепь 6 с идёт вдвое медленнее', 'The chain moves at half speed for 6 s'],
  power_bankShot: ['Bant Atışı', 'Bant Atışı', 'Рикошет', 'Bank Shot'],
  power_bankShot_desc: ['15 sn duvardan seken nişan çizgisi', '15 san divardan sıçrayan nişan xətti', 'Линия прицела с отскоком от стен на 15 с', 'A wall-bouncing aim line for 15 s'],
  power_rapidFire: ['Seri Atış', 'Sürətli Atış', 'Скорострельность', 'Rapid Fire'],
  power_rapidFire_desc: ['6 sn iki kat hızlı atış ve dolum', '6 san iki dəfə sürətli atış', 'Двойная скорость стрельбы на 6 с', 'Double shot speed and reload for 6 s'],
  power_foresight: ['Öngörü', 'Uzaqgörənlik', 'Предвидение', 'Foresight'],
  power_foresight_desc: ['Sıradaki 3 bilyeyi 20 sn gösterir', 'Növbəti 3 kürəni 20 san göstərir', 'Показывает 3 следующих шара 20 с', 'Shows the next 3 marbles for 20 s'],
  power_stash: ['Saklama', 'Gizlətmə', 'Тайник', 'Stash'],
  power_stash_desc: ['Bir bilyeyi saklayıp sonra kullan', 'Bir kürəni saxla, sonra istifadə et', 'Спрячь шар и используй позже', 'Keep one marble and swap it in later'],
  power_pickpocket: ['Yankesici', 'Cibgir', 'Карманник', 'Pickpocket'],
  power_pickpocket_desc: ['Yoldaki tüm paraları kapar, +%25 coin', 'Yoldakı bütün pulları götürür, +25% coin', 'Собирает все монеты, +25% монет', 'Grabs every path coin, +25% level coins'],
  power_wildcard: ['Joker', 'Joker', 'Джокер', 'Wildcard'],
  power_wildcard_desc: ['Sıradaki atış her renkle eşleşir', 'Növbəti atış hər rənglə uyğunlaşır', 'Следующий шар подходит к любому цвету', 'The next shot matches any colour'],
  power_bombMarble: ['Bomba Bilye', 'Bomba Kürə', 'Шар-бомба', 'Bomb Marble'],
  power_bombMarble_desc: ['Çarptığı yerde 2 bilyelik patlama', 'Dəydiyi yerdə 2 kürəlik partlayış', 'Взрыв радиусом 2 шара', 'A radius-2 explosion where it lands'],
  power_venom: ['Zehir', 'Zəhər', 'Яд', 'Venom'],
  power_venom_desc: ['Vurduğu renk grubunu eritir', 'Vurduğu rəng qrupunu əridir', 'Растворяет весь цветной отрезок', 'Dissolves the whole colour run it hits'],
  power_dam: ['Baraj', 'Bənd', 'Плотина', 'Dam'],
  power_dam_desc: ['Zincir 4 sn tamamen durur', 'Zəncir 4 san tam dayanır', 'Цепь полностью стоит 4 с', 'The chain stops completely for 4 s'],
  power_pounce: ['Sıçrayış', 'Sıçrayış', 'Прыжок', 'Pounce'],
  power_pounce_desc: ['Atış ilk bilyenin içinden geçer', 'Atış ilk kürədən keçir', 'Шар пролетает сквозь первый', 'The shot passes through the first marble'],
  power_doubleShot: ['Çift Atış', 'Cüt Atış', 'Двойной выстрел', 'Double Shot'],
  power_doubleShot_desc: ['3 atış boyunca iki bilye birden', '3 atış boyu iki kürə birdən', '3 выстрела по два шара', 'Fires two marbles at once for 3 shots'],
  power_chomp: ['Isırık', 'Dişləmə', 'Укус', 'Chomp'],
  power_chomp_desc: ['Kafatasına en yakın 6 bilyeyi yer', 'Kəlləyə ən yaxın 6 kürəni yeyir', 'Съедает 6 шаров у черепа', 'Eats the 6 marbles nearest the skull'],
  power_roar: ['Kükreme', 'Nərilti', 'Рык', 'Roar'],
  power_roar_desc: ['Zinciri 6 bilye geri iter', 'Zənciri 6 kürə geri itələyir', 'Отталкивает цепь на 6 шаров', 'Pushes the chain back 6 marbles'],
  power_colorPurge: ['Renk Temizliği', 'Rəng Təmizliyi', 'Чистка цвета', 'Colour Purge'],
  power_colorPurge_desc: ['Öndeki 15 bilyede seçilen rengi patlatır', 'Öndəki 15 kürədə seçilən rəngi partladır', 'Взрывает выбранный цвет в 15 первых шарах', 'Pops the tapped colour within 15 of the front'],
  power_lockOn: ['Kilitlen', 'Hədəfə Kilid', 'Захват цели', 'Lock-On'],
  power_lockOn_desc: ['3 atış eşleşen gruba yönelir', '3 atış uyğun qrupa yönəlir', '3 выстрела летят к своей группе', 'The next 3 shots home in on a match'],
  power_foxFire: ['Tilki Ateşi', 'Tülkü Odu', 'Лисий огонь', 'Fox Fire'],
  power_foxFire_desc: ['3 ruh ateşi küçük grupları patlatır', '3 ruh alovu kiçik qrupları partladır', '3 огонька взрывают малые группы', '3 spirit flames pop small groups'],
  power_fireBreath: ['Ateş Nefesi', 'Od Nəfəsi', 'Огненное дыхание', 'Fire Breath'],
  power_fireBreath_desc: ['Nişan çizgisinde 12 bilyeyi yakar', 'Nişan xəttində 12 kürəni yandırır', 'Сжигает 12 шаров вдоль прицела', 'Burns up to 12 marbles along the aim line'],
  power_fireShot: ['Ateş Atışı', 'Od Atışı', 'Огненный выстрел', 'Fire Shot'],
  power_fireShot_desc: ['3 bilye yakar, ateş aynı renge yayılır', '3 kürə yandırır, od eyni rəngə yayılır', 'Сжигает 3 шара, огонь идёт по цвету', 'Burns 3 marbles; fire spreads to the same colour'],
  power_judgement: ['Yargı', 'Hökm', 'Суд', 'Judgement'],
  power_judgement_desc: ['Tüm zinciri yolun %25’i kadar geri çeker', 'Bütün zənciri yolun 25%-i qədər geri çəkir', 'Отбрасывает цепь на 25% пути', 'Pulls the whole chain back 25% of the track'],
  power_riddle: ['Bilmece', 'Tapmaca', 'Загадка', 'Riddle'],
  power_riddle_desc: ['Sıradaki 5 bilye nişanın değdiği renge döner', 'Növbəti 5 kürə nişanın toxunduğu rəngə çevrilir', '5 шаров станут цвета цели', 'The next 5 marbles match what the aim touches'],
  power_sandstorm: ['Kum Fırtınası', 'Qum Fırtınası', 'Песчаная буря', 'Sandstorm'],
  power_sandstorm_desc: ['Zincir 3 sn durur, 10 bilye aynı renge döner', 'Zəncir 3 san dayanır, 10 kürə eyni rəngə çevrilir', 'Цепь стоит 3 с, 10 шаров одного цвета', 'Stops the chain 3 s and unifies 10 marbles'],

  // --- shop UI
  tabHeroes: ['KAHRAMANLAR', 'QƏHRƏMANLAR', 'ГЕРОИ', 'HEROES'],
  tabEffects: ['EFEKTLER', 'EFFEKTLƏR', 'ЭФФЕКТЫ', 'EFFECTS'],
  tabChests: ['SANDIKLAR', 'SANDIQLAR', 'СУНДУКИ', 'CHESTS'],
  rarity_common: ['SIRADAN', 'ADİ', 'ОБЫЧНЫЙ', 'COMMON'],
  rarity_rare: ['NADİR', 'NADİR', 'РЕДКИЙ', 'RARE'],
  rarity_epic: ['EFSANEVİ', 'EPİK', 'ЭПИК', 'EPIC'],
  rarity_legendary: ['DESTANSI', 'ƏFSANƏVİ', 'ЛЕГЕНДА', 'LEGENDARY'],
  sortDefault: ['Sırala: Önerilen', 'Sırala: Tövsiyə', 'Порядок: обычный', 'Sort: Featured'],
  sortPriceUp: ['Sırala: Fiyat ↑', 'Sırala: Qiymət ↑', 'Цена ↑', 'Sort: Price ↑'],
  sortPriceDown: ['Sırala: Fiyat ↓', 'Sırala: Qiymət ↓', 'Цена ↓', 'Sort: Price ↓'],
  tryOn: ['DENE', 'SINA', 'ПРИМЕРИТЬ', 'TRY ON'],
  close: ['KAPAT', 'BAĞLA', 'ЗАКРЫТЬ', 'CLOSE'],
  power: ['Güç', 'Güc', 'Сила', 'Power'],
  powerHow: ['Bilye patlattıkça dolar; dolunca rozete dokun ya da E', 'Kürə partlatdıqca dolur; dolanda nişana toxun və ya E', 'Заряжается от взрывов; когда полон — нажми значок или E', 'Fills as you pop; when full, tap the badge or press E'],
  powerTap: ['DOKUN · E', 'TOXUN · E', 'ЖМИ · E', 'TAP · E'],
  powerReady: ['GÜÇ HAZIR!', 'GÜC HAZIRDIR!', 'СИЛА ГОТОВА!', 'POWER READY!'],
  powerStashed: ['Saklandı — geri almak için tekrar dokun', 'Saxlandı — geri almaq üçün yenə toxun', 'Спрятано — нажми ещё раз, чтобы вернуть', 'Stashed — tap again to bring it back'],
  powerArmed: ['Sıradaki atış güçlü!', 'Növbəti atış güclüdür!', 'Следующий выстрел усилен!', 'Next shot is powered!'],
  chargeMarbles: ['{n} bilye ile dolar', '{n} kürə ilə dolur', 'заряд: {n} шаров', 'charges in {n} pops'],
  chargeOnLevel: ['senin bölümünde ≈{n} bilye ile dolar', 'sənin mərhələndə ≈{n} kürə ilə dolur', 'на твоём уровне заряд ≈{n} шаров', 'charges in ≈{n} pops on your level'],
  odds: ['Şanslar', 'Şanslar', 'Шансы', 'Odds'],
  oddsNote: ['Sahip olduğun eşya asla tekrar çıkmaz', 'Sahib olduğun əşya heç vaxt təkrar düşmür', 'Повторов не бывает', 'Never a duplicate of anything you own'],
  chestHeroesNote: ['Kahraman çıkmaz — kahramanları sen seçersin', 'Qəhrəman düşmür — onları sən seçirsən', 'Героев нет — их выбираешь ты', 'No heroes inside — heroes are always your pick'],
  openChest: ['AÇ', 'AÇ', 'ОТКРЫТЬ', 'OPEN'],
  youGot: ['KAZANDIN!', 'QAZANDIN!', 'ТВОЯ НАГРАДА!', 'YOU GOT!'],
  collectionComplete: ['Hepsi sende!', 'Hamısı səndədir!', 'Всё собрано!', 'All collected!'],
  aimNote: ['Nişan Çizgisi booster’ı ve nişan gücüyle görünür', 'Nişan Xətti booster-i ilə görünür', 'Видна с бустером «Прицел»', 'Shows with the Aim Line booster and power-up'],
  trailsTitle: ['ATIŞ İZLERİ', 'ATIŞ İZLƏRİ', 'СЛЕДЫ ВЫСТРЕЛА', 'SHOT TRAILS'],
  aimTitle: ['NİŞAN ÇİZGİLERİ', 'NİŞAN XƏTLƏRİ', 'ЛИНИИ ПРИЦЕЛА', 'AIM LINES'],
  bundlesTitle: ['PAKETLER', 'PAKETLƏR', 'НАБОРЫ', 'BUNDLES'],
  save: ['%{n} tasarruf', '%{n} qənaət', 'экономия {n}%', 'save {n}%'],
  unequip: ['ÇIKAR', 'ÇIXART', 'СНЯТЬ', 'REMOVE'],
  livingSet: ['CANLI', 'CANLI', 'ЖИВОЙ', 'LIVING'],
  defaultFrog: ['Klasik Kurbağa', 'Klassik Qurbağa', 'Классическая лягушка', 'Classic Frog'],
  none: ['Yok', 'Yoxdur', 'Нет', 'None'],
}

const INDEX: Record<Locale, number> = { tr: 0, az: 1, ru: 2, en: 3 }

export function hasShopText(key: string): boolean {
  return key in ROWS
}

/** Shop string by key; falls back to the main dictionary. `{n}` → n. */
export function shopT(key: string, n?: number | string): string {
  const row = ROWS[key]
  const text = row ? row[INDEX[getLocale()]] : t(key as Parameters<typeof t>[0]) ?? key
  return n === undefined ? text : text.replace('{n}', String(n))
}

/** Every key, for the completeness test. */
export const SHOP_TEXT_KEYS: readonly string[] = Object.keys(ROWS)
