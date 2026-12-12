/**
 * Live-ops event strings in tr / az / ru / en (own file, same typed rule as
 * ./tomb.ts). Copy guidelines for the festivals:
 * - warm and about people: evenings together, family, spring, the city's
 *   lights; never religious instruction, never fasting jokes or pressure;
 * - nothing gambling-like: tokens are a progress track, every reward is
 *   shown up front, nothing is random;
 * - landmarks are named as places, not as objects of the game.
 *
 * `{n}`-style placeholders are filled by `et(key, { n: 3 })`.
 */
import type { EventTheme, TokenKind, WorldId } from '../core/events'
import { getLocale, type Locale } from './index'

const en = {
  // Event names and one-line stories.
  name_ramadan: 'Lantern Evenings',
  story_ramadan: 'As the sun sets over the Bosphorus, lanterns light up one by one. Gather with friends after the evening meal and light the whole shore together.',
  name_novruz: 'Novruz Fires',
  story_novruz: 'Spring comes to Baku: bonfires on the boulevard, semeni on the table, the Flame Towers glowing over the Caspian. Jump into the new season!',
  name_kurban: 'Bayram Morning',
  story_kurban: 'A bright holiday morning on the ferries. Visit, share, and fill the city with tulips.',
  name_zafer: 'Victory Day Lights',
  story_zafer: '8 November: the Flame Towers shine in the colours of the flag and the sky over Baku fills with light.',
  name_newyear: 'New Year Frost',
  story_newyear: 'Snow on the onion domes, a troika in the night and the aurora overhead. Collect snowflakes before the holidays end!',
  name_weekend: 'Weekend Fair',
  story_weekend: 'Three quick stages in a city of the season. A small prize for every step.',
  // Worlds.
  world_istanbul: 'ISTANBUL',
  world_baku: 'BAKU',
  world_moscow: 'WINTER CITY',
  // Tokens (plural forms kept simple: "{n} lanterns").
  token_lantern: 'lanterns',
  token_flame: 'flames',
  token_tulip: 'tulips',
  token_star: 'stars',
  token_snowflake: 'snowflakes',
  token_medal: 'medals',
  // UI.
  event: 'Event',
  endsIn: 'Ends in {t}',
  startsIn: 'Starts in {t}',
  claimUntil: 'Rewards can be collected for {t}',
  days: '{n}d {h}h',
  hours: '{h}h {m}m',
  stage: 'Stage {n}',
  stageLocked: 'Clear stage {n} first',
  play: 'Play',
  claim: 'Collect',
  claimed: 'Collected',
  reached: '{n} / {max}',
  track: 'Event rewards',
  trackNote: 'Clear stages to earn {token}: more stars, more {token}. Every reward is listed here.',
  doubleWeekend: 'Weekend: double {token}!',
  earned: '+{n} {token}',
  noTokens: 'Clear the stage to earn {token}',
  eventItem: 'Event-only marble set',
  toEvent: 'Event',
  offlineNote: 'Progress is saved on this device',
  comingSoon: 'Coming soon',
  closed: 'This event has ended',
} as const

type Keys = keyof typeof en

const STRINGS: Record<Locale, Record<Keys, string>> = {
  en,
  tr: {
    name_ramadan: 'Fener Akşamları',
    story_ramadan: 'Güneş Boğaz’ın üzerinde batarken fenerler tek tek yanıyor. İftardan sonra sevdiklerinle buluş, sahili birlikte aydınlatın.',
    name_novruz: 'Nevruz Ateşleri',
    story_novruz: 'Bakü’ye bahar geliyor: bulvarda ateşler, sofrada semeni, Hazar’ın üstünde parlayan Alev Kuleleri. Yeni mevsime adım at!',
    name_kurban: 'Bayram Sabahı',
    story_kurban: 'Vapurlarda pırıl pırıl bir bayram sabahı. Ziyaret et, paylaş, şehri lalelerle doldur.',
    name_zafer: 'Zafer Günü Işıkları',
    story_zafer: '8 Kasım: Alev Kuleleri bayrağın renkleriyle parlıyor, Bakü’nün gökyüzü ışıkla doluyor.',
    name_newyear: 'Yeni Yıl Ayazı',
    story_newyear: 'Soğan kubbelerde kar, gecede bir troyka, tepede kutup ışıkları. Tatil bitmeden kar tanelerini topla!',
    name_weekend: 'Hafta Sonu Panayırı',
    story_weekend: 'Mevsimin şehrinde üç kısa bölüm. Her adımda küçük bir ödül.',
    world_istanbul: 'İSTANBUL',
    world_baku: 'BAKÜ',
    world_moscow: 'KIŞ ŞEHRİ',
    token_lantern: 'fener',
    token_flame: 'alev',
    token_tulip: 'lale',
    token_star: 'yıldız',
    token_snowflake: 'kar tanesi',
    token_medal: 'madalya',
    event: 'Etkinlik',
    endsIn: 'Bitişe {t}',
    startsIn: 'Başlamasına {t}',
    claimUntil: 'Ödüller {t} daha alınabilir',
    days: '{n}g {h}sa',
    hours: '{h}sa {m}dk',
    stage: 'Aşama {n}',
    stageLocked: 'Önce {n}. aşamayı geç',
    play: 'Oyna',
    claim: 'Al',
    claimed: 'Alındı',
    reached: '{n} / {max}',
    track: 'Etkinlik ödülleri',
    trackNote: 'Aşamaları geçerek {token} kazan: yıldız arttıkça {token} artar. Bütün ödüller burada yazılı.',
    doubleWeekend: 'Hafta sonu: çifte {token}!',
    earned: '+{n} {token}',
    noTokens: '{token} kazanmak için aşamayı geç',
    eventItem: 'Etkinliğe özel bilye seti',
    toEvent: 'Etkinlik',
    offlineNote: 'İlerleme bu cihazda saklanır',
    comingSoon: 'Yakında',
    closed: 'Bu etkinlik sona erdi',
  },
  az: {
    name_ramadan: 'Fənər Axşamları',
    story_ramadan: 'Günəş Bosforun üzərində batarkən fənərlər bir-bir yanır. İftardan sonra yaxınlarınla görüş, sahili birlikdə işıqlandırın.',
    name_novruz: 'Novruz Tonqalları',
    story_novruz: 'Bakıya bahar gəlir: bulvarda tonqallar, süfrədə səməni, Xəzərin üstündə parlayan Alov Qüllələri. Yeni fəslə addım at!',
    name_kurban: 'Bayram Səhəri',
    story_kurban: 'Bərələrdə günəşli bir bayram səhəri. Qonaq get, paylaş, şəhəri lalələrlə doldur.',
    name_zafer: 'Zəfər Günü İşıqları',
    story_zafer: '8 Noyabr: Alov Qüllələri bayrağın rənglərində yanır, Bakının səması işıqla dolur.',
    name_newyear: 'Yeni İl Şaxtası',
    story_newyear: 'Soğanvari günbəzlərdə qar, gecədə troyka, səmada qütb parıltısı. Bayramlar bitmədən qar dənələrini topla!',
    name_weekend: 'Həftəsonu Yarmarkası',
    story_weekend: 'Mövsümün şəhərində üç qısa mərhələ. Hər addımda kiçik bir hədiyyə.',
    world_istanbul: 'İSTANBUL',
    world_baku: 'BAKI',
    world_moscow: 'QIŞ ŞƏHƏRİ',
    token_lantern: 'fənər',
    token_flame: 'alov',
    token_tulip: 'lalə',
    token_star: 'ulduz',
    token_snowflake: 'qar dənəsi',
    token_medal: 'medal',
    event: 'Tədbir',
    endsIn: 'Bitməsinə {t}',
    startsIn: 'Başlamasına {t}',
    claimUntil: 'Hədiyyələri daha {t} götürmək olar',
    days: '{n}g {h}s',
    hours: '{h}s {m}d',
    stage: 'Mərhələ {n}',
    stageLocked: 'Əvvəlcə {n}. mərhələni keç',
    play: 'Oyna',
    claim: 'Götür',
    claimed: 'Götürüldü',
    reached: '{n} / {max}',
    track: 'Tədbir hədiyyələri',
    trackNote: 'Mərhələləri keçib {token} qazan: ulduz çox olduqca {token} də çox olur. Bütün hədiyyələr burada yazılıb.',
    doubleWeekend: 'Həftəsonu: ikiqat {token}!',
    earned: '+{n} {token}',
    noTokens: '{token} qazanmaq üçün mərhələni keç',
    eventItem: 'Tədbirə xas mərmər dəsti',
    toEvent: 'Tədbir',
    offlineNote: 'İrəliləyiş bu cihazda saxlanılır',
    comingSoon: 'Tezliklə',
    closed: 'Bu tədbir bitib',
  },
  ru: {
    name_ramadan: 'Вечера фонарей',
    story_ramadan: 'Солнце садится над Босфором, и фонари загораются один за другим. Соберитесь с близкими после вечерней трапезы и осветите весь берег вместе.',
    name_novruz: 'Огни Новруза',
    story_novruz: 'В Баку приходит весна: костры на бульваре, сэмэни на столе, Пламенные башни над Каспием. Шагни в новый сезон!',
    name_kurban: 'Праздничное утро',
    story_kurban: 'Светлое праздничное утро на паромах. Ходите в гости, делитесь и наполните город тюльпанами.',
    name_zafer: 'Огни Дня Победы',
    story_zafer: '8 ноября: Пламенные башни сияют цветами флага, а небо над Баку наполняется светом.',
    name_newyear: 'Новогодний мороз',
    story_newyear: 'Снег на луковичных куполах, тройка в ночи и северное сияние. Собери снежинки, пока не кончились праздники!',
    name_weekend: 'Ярмарка выходных',
    story_weekend: 'Три коротких этапа в городе сезона. Маленький приз за каждый шаг.',
    world_istanbul: 'СТАМБУЛ',
    world_baku: 'БАКУ',
    world_moscow: 'ЗИМНИЙ ГОРОД',
    token_lantern: 'фонарей',
    token_flame: 'огоньков',
    token_tulip: 'тюльпанов',
    token_star: 'звёзд',
    token_snowflake: 'снежинок',
    token_medal: 'медалей',
    event: 'Событие',
    endsIn: 'До конца {t}',
    startsIn: 'До начала {t}',
    claimUntil: 'Награды можно забрать ещё {t}',
    days: '{n}д {h}ч',
    hours: '{h}ч {m}м',
    stage: 'Этап {n}',
    stageLocked: 'Сначала пройди этап {n}',
    play: 'Играть',
    claim: 'Забрать',
    claimed: 'Получено',
    reached: '{n} / {max}',
    track: 'Награды события',
    trackNote: 'Проходи этапы и собирай {token}: больше звёзд — больше {token}. Все награды указаны здесь.',
    doubleWeekend: 'Выходные: вдвое больше {token}!',
    earned: '+{n} {token}',
    noTokens: 'Пройди этап, чтобы получить {token}',
    eventItem: 'Набор шаров только для события',
    toEvent: 'Событие',
    offlineNote: 'Прогресс хранится на этом устройстве',
    comingSoon: 'Скоро',
    closed: 'Событие завершилось',
  },
}

export function et(key: Keys, vars: Record<string, string | number> = {}): string {
  const raw = STRINGS[getLocale()][key] ?? STRINGS.en[key]
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`))
}

export const eventName = (theme: EventTheme): string => et(`name_${theme}` as Keys)
export const eventStory = (theme: EventTheme): string => et(`story_${theme}` as Keys)
export const worldName = (id: WorldId): string => et(`world_${id}` as Keys)
export const tokenName = (k: TokenKind): string => et(`token_${k}` as Keys)

/** Every locale has every key (the typed record enforces it; tests read this). */
export const EVENT_STRINGS = STRINGS

/** "3d 4h" / "5h 12m" in the current language. */
export function formatLeft(c: { days: number; hours: number; minutes: number }): string {
  return c.days > 0 ? et('days', { n: c.days, h: c.hours }) : et('hours', { h: c.hours, m: c.minutes })
}
