/**
 * Live-ops events: a calendar generated from the date alone.
 *
 * Nothing here needs an operator. Every event (its window, world, stages,
 * reward track) follows from the calendar below, so the client, the server
 * and a test agree without any data being pushed. The server validates
 * every token and claim against the same functions using ITS clock
 * (server/app.ts, `/api/events`); the client only shows what they say.
 *
 * Two kinds:
 * - festivals: Ramadan evenings, Novruz, Kurban Bayramı, Victory Day (AZ)
 *   and the New Year season, each a themed world with seven stages and a
 *   progress track that ends in an event-only cosmetic;
 * - weekends: Saturday and Sunday outside festivals, three stages and a
 *   coin track. During a festival the weekend doubles its tokens instead.
 *
 * Tokens are a progress track, not a currency: nothing is bought with them,
 * they only reach tiers (Poki: no second currency). No randomness anywhere.
 *
 * Day boundaries are local time at UTC+3 (Istanbul and Moscow; Baku is one
 * hour ahead), the core markets' evening.
 *
 * Engine-free: tests and the server import this file directly.
 */
import { LEVEL_COUNT } from './levels'
import { defaultParams, type SimParams } from './sim/LevelSim'

/** Regional bonus worlds (scenery + music), outside the 100-level campaign. */
export const WORLDS = ['istanbul', 'baku', 'moscow'] as const
export type WorldId = (typeof WORLDS)[number]
/** Moods painted per regional world. */
export const WORLD_VARIANTS = 3

export type FestivalTheme = 'ramadan' | 'novruz' | 'kurban' | 'zafer' | 'newyear'
export type EventTheme = FestivalTheme | 'weekend'
/** What the event's tokens look like (a word in the copy, an icon in the UI). */
export type TokenKind = 'lantern' | 'flame' | 'tulip' | 'star' | 'snowflake' | 'medal'

/** Event days start at midnight UTC+3. */
export const EVENT_TZ_OFFSET_MIN = 180
const DAY_MS = 86_400_000
/** Rewards reached during an event can still be claimed this long after it. */
export const CLAIM_GRACE_MS = 3 * DAY_MS
/** Coins paid instead of an event item the player already owns. */
export const OWNED_ITEM_FALLBACK_COINS = 600

export interface EventReward {
  coins?: number
  /** An event-only shop item (src/core/shop.ts `EVENT_ITEMS`). */
  item?: string
}

export interface EventTier {
  /** Tokens needed. */
  points: number
  reward: EventReward
}

export interface GameEvent {
  /** `ramadan-2027`, `weekend-2027-02-13`, ... (also the server key). */
  id: string
  kind: 'festival' | 'weekend'
  theme: EventTheme
  world: WorldId
  variant: number
  token: TokenKind
  /** [start, end) in ms since the epoch. */
  start: number
  end: number
  /** Campaign level whose rules each stage plays (stage 1 first). */
  stages: number[]
  tiers: EventTier[]
}

interface Festival {
  theme: FestivalTheme
  world: WorldId
  variant: number
  token: TokenKind
  item: string
}

export const FESTIVALS: Readonly<Record<FestivalTheme, Festival>> = {
  // Evening lanterns over the Bosphorus: playing together after iftar.
  ramadan: { theme: 'ramadan', world: 'istanbul', variant: 0, token: 'lantern', item: 'marbles_ev_lantern' },
  // Spring bonfires and the buta flame of Baku.
  novruz: { theme: 'novruz', world: 'baku', variant: 0, token: 'flame', item: 'marbles_ev_buta' },
  // A bright holiday morning on the ferries: sharing and visiting family.
  kurban: { theme: 'kurban', world: 'istanbul', variant: 1, token: 'tulip', item: 'marbles_ev_tulip' },
  // 8 November: the Flame Towers lit in the flag's colours.
  zafer: { theme: 'zafer', world: 'baku', variant: 1, token: 'star', item: 'marbles_ev_flame' },
  // Late December to early January: snow, lights and the aurora.
  newyear: { theme: 'newyear', world: 'moscow', variant: 0, token: 'snowflake', item: 'marbles_ev_snowglobe' },
}

/** Every event-only item a track can grant. */
export const EVENT_ITEM_IDS: readonly string[] = Object.values(FESTIVALS).map((f) => f.item)

/**
 * Lunar-calendar festivals, [first day, day after the last] in local dates.
 * These are published forecasts (Diyanet / astronomical tables); the exact
 * start depends on the moon sighting, so check them each autumn. Years not
 * listed simply have no Ramadan / Kurban event (weekends still run).
 */
export const LUNAR_DATES: Readonly<Record<'ramadan' | 'kurban', Readonly<Record<number, readonly [string, string]>>>> = {
  ramadan: {
    2027: ['2027-02-08', '2027-03-10'],
    2028: ['2028-01-28', '2028-02-27'],
    2029: ['2029-01-16', '2029-02-15'],
    2030: ['2030-01-06', '2030-02-05'],
  },
  kurban: {
    2027: ['2027-05-15', '2027-05-20'],
    2028: ['2028-05-04', '2028-05-09'],
    2029: ['2029-04-23', '2029-04-28'],
    2030: ['2030-04-12', '2030-04-17'],
  },
}

// ------------------------------------------------------------ local dates

/** Midnight UTC+3 of a `yyyy-mm-dd` date, in ms. */
export function localMidnight(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) - EVENT_TZ_OFFSET_MIN * 60_000
}

/** The local (UTC+3) calendar date of an instant. */
export function localDate(ms: number): string {
  return new Date(ms + EVENT_TZ_OFFSET_MIN * 60_000).toISOString().slice(0, 10)
}

/** 0 = Sunday ... 6 = Saturday, local time. */
function localWeekday(ms: number): number {
  return new Date(ms + EVENT_TZ_OFFSET_MIN * 60_000).getUTCDay()
}



// ------------------------------------------------------------ tracks

/** Stage levels: easy-to-medium campaign rules, a different slice per festival. */
const FESTIVAL_STAGE_BASE = [6, 11, 16, 21, 26, 31, 36]
const THEME_INDEX: Record<FestivalTheme, number> = { ramadan: 0, novruz: 1, kurban: 2, zafer: 3, newyear: 4 }

function festivalTiers(days: number, item: string): EventTier[] {
  // Each clear pays stars + 1 tokens (2..4), double on weekends. A short
  // festival asks for fewer clears so nobody has to play every day.
  const top = days <= 10 ? 40 : 70
  return [
    { points: Math.round(top * 0.15), reward: { coins: 150 } },
    { points: Math.round(top * 0.35), reward: { coins: 300 } },
    { points: Math.round(top * 0.6), reward: { coins: 500 } },
    { points: top, reward: { item } },
  ]
}

function festival(theme: FestivalTheme, year: number, from: string, to: string): GameEvent {
  const f = FESTIVALS[theme]
  const start = localMidnight(from)
  const end = localMidnight(to)
  const k = THEME_INDEX[theme]
  return {
    id: `${theme}-${year}`,
    kind: 'festival',
    theme,
    world: f.world,
    variant: f.variant,
    token: f.token,
    start,
    end,
    stages: FESTIVAL_STAGE_BASE.map((lv) => Math.min(LEVEL_COUNT, lv + k)),
    tiers: festivalTiers(Math.round((end - start) / DAY_MS), f.item),
  }
}

/** The festivals whose id carries `year` (New Year starts on 24 Dec of it). */
export function festivalsOf(year: number): GameEvent[] {
  const out: GameEvent[] = []
  const lunar = (theme: 'ramadan' | 'kurban'): void => {
    const d = LUNAR_DATES[theme][year]
    if (d) out.push(festival(theme, year, d[0], d[1]))
  }
  lunar('ramadan')
  out.push(festival('novruz', year, `${year}-03-18`, `${year}-03-25`))
  lunar('kurban')
  out.push(festival('zafer', year, `${year}-11-06`, `${year}-11-11`))
  out.push(festival('newyear', year, `${year}-12-24`, `${year + 1}-01-09`))
  return out.sort((a, b) => a.start - b.start)
}

/** Festivals that may touch `ms` (this year's and last year's New Year). */
function festivalsNear(ms: number): GameEvent[] {
  const y = Number(localDate(ms).slice(0, 4))
  return [...festivalsOf(y - 1), ...festivalsOf(y), ...festivalsOf(y + 1)]
}

/** The weekend event starting on the local Saturday `saturday`. */
function weekend(saturday: string): GameEvent {
  const start = localMidnight(saturday)
  const week = Math.floor((start + EVENT_TZ_OFFSET_MIN * 60_000) / (7 * DAY_MS))
  const world = WORLDS[week % WORLDS.length]
  return {
    id: `weekend-${saturday}`,
    kind: 'weekend',
    theme: 'weekend',
    world,
    variant: 2,
    token: 'medal',
    start,
    end: start + 2 * DAY_MS,
    stages: [8, 14, 20].map((lv) => lv + (week % 5)),
    // Three stages pay 6..12 tokens in one pass: every tier is one honest
    // weekend away, the top one asks for stars (or a replay).
    tiers: [
      { points: 4, reward: { coins: 100 } },
      { points: 8, reward: { coins: 200 } },
      { points: 12, reward: { coins: 300 } },
    ],
  }
}

/** The local Saturday on or before `ms`. */
function saturdayOf(ms: number): string {
  const back = (localWeekday(ms) + 1) % 7
  return localDate(ms - back * DAY_MS)
}

function overlapsFestival(ev: GameEvent): boolean {
  return festivalsNear(ev.start).some((f) => f.start < ev.end && ev.start < f.end)
}

// ------------------------------------------------------------ queries

const isWeekendDay = (ms: number): boolean => {
  const d = localWeekday(ms)
  return d === 0 || d === 6
}

/** Playable now: the festival if one runs, else the weekend event (if it is one). */
export function activeEvent(ms: number): GameEvent | null {
  const fest = festivalsNear(ms).find((f) => f.start <= ms && ms < f.end)
  if (fest) return fest
  if (!isWeekendDay(ms)) return null
  const w = weekend(saturdayOf(ms))
  return overlapsFestival(w) ? null : w
}

/** The next festival that has not started yet. */
export function nextFestival(ms: number): GameEvent | null {
  return festivalsNear(ms).find((f) => f.start > ms) ?? null
}

/** The next event of any kind that has not started yet (weekends included). */
export function nextEvent(ms: number): GameEvent | null {
  const fest = nextFestival(ms)
  let sat = saturdayOf(ms)
  for (let i = 0; i < 6; i++) {
    const w = weekend(sat)
    if (w.start > ms && !overlapsFestival(w)) return fest && fest.start < w.start ? fest : w
    sat = localDate(localMidnight(sat) + 7 * DAY_MS + 3_600_000)
  }
  return fest
}

/** Rebuilds an event from its id (null for anything the calendar never made). */
export function eventById(id: string): GameEvent | null {
  if (typeof id !== 'string' || id.length > 40) return null
  const w = /^weekend-(\d{4})-(\d{2})-(\d{2})$/.exec(id)
  if (w) {
    const sat = `${w[1]}-${w[2]}-${w[3]}`
    const start = localMidnight(sat)
    if (!Number.isFinite(start) || localDate(start) !== sat || localWeekday(start) !== 6) return null
    const ev = weekend(sat)
    return overlapsFestival(ev) ? null : ev
  }
  const f = /^([a-z]+)-(\d{4})$/.exec(id)
  if (!f) return null
  return festivalsOf(Number(f[2])).find((e) => e.id === id) ?? null
}

/** Stages can be played (and tokens earned) only while the event runs. */
export function isOpen(ev: GameEvent, ms: number): boolean {
  return ev.start <= ms && ms < ev.end
}

/** Reached tiers can be claimed during the event and a few days after. */
export function isClaimable(ev: GameEvent, ms: number): boolean {
  return ev.start <= ms && ms < ev.end + CLAIM_GRACE_MS
}

/** Tokens are doubled on weekend days of a festival. */
export function tokenMultiplier(ev: GameEvent, ms: number): number {
  return ev.kind === 'festival' && isWeekendDay(ms) ? 2 : 1
}

/** Tokens for one run: a cleared stage pays stars + 1; a loss pays nothing. */
export function runTokens(stars: number, cleared: boolean, multiplier: number): number {
  if (!cleared) return 0
  const s = Math.max(1, Math.min(3, Math.floor(stars)))
  return (s + 1) * Math.max(1, Math.min(2, Math.floor(multiplier)))
}

/** Campaign level whose rules stage `stage` (1-based) plays, or null. */
export function stageLevel(ev: GameEvent, stage: number): number | null {
  if (!Number.isInteger(stage) || stage < 1 || stage > ev.stages.length) return null
  return ev.stages[stage - 1]
}

/** A stage opens once the one before it is cleared. */
export function stageUnlocked(stage: number, stagesCleared: number): boolean {
  return stage >= 1 && stage <= stagesCleared + 1
}

/** Simulation input of an event stage: campaign rules, the player's hero, no boosters. */
export function eventParams(ev: GameEvent, stage: number, seed: number, squash32: number, hero: string | null): SimParams | null {
  const level = stageLevel(ev, stage)
  if (level === null) return null
  const p = defaultParams(level, seed, squash32)
  p.hero = hero
  return p
}

/** Milliseconds until `target`, split for a countdown. */
export function countdown(fromMs: number, toMs: number): { days: number; hours: number; minutes: number } {
  const left = Math.max(0, toMs - fromMs)
  return {
    days: Math.floor(left / DAY_MS),
    hours: Math.floor((left % DAY_MS) / 3_600_000),
    minutes: Math.floor((left % 3_600_000) / 60_000),
  }
}

/** `yyyy-mm-dd` of the event's first and last day (for the copy). */
export function eventDates(ev: GameEvent): { first: string; last: string } {
  return { first: localDate(ev.start), last: localDate(ev.end - 1) }
}

export const _internal = { saturdayOf, weekend }
