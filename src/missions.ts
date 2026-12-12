/**
 * Daily missions and login calendar: persistence and payouts.
 * The rules live in `src/core/missions.ts`.
 */
import {
  ALL_DONE_BONUS,
  advance,
  dailyReward,
  dayKey,
  missionsFor,
  type MissionDef,
  type RunTally,
} from './core/missions'
import { BALANCE } from './core/balance'
import { creditGems, getLevelReached } from './profile'
import * as storage from './storage'
import { addCoins } from './wallet'

const KEY = 'ms.missions'

export interface MissionState extends MissionDef {
  progress: number
  claimed: boolean
}

interface Saved {
  day: string
  missions: MissionState[]
  bonusClaimed: boolean
  /** Login calendar. */
  dailyClaims: number
  lastDailyDay: string | null
}

let cache: Saved | null = null
let clock: () => Date = () => new Date()
/**
 * Online: the server's clock (ms). The server rolls missions, the login
 * calendar and its daily caps over at UTC midnight by its own clock, so the
 * device must too: a local-midnight rollover showed a claimable reward the
 * server refused for hours (UTC+3: until 03:00). Offline: null, the device's
 * local midnight.
 */
let serverClock: (() => number) | null = null

/** Tests only: freeze the clock. */
export function setClock(fn: () => Date): void {
  clock = fn
  cache = null
}

/** Online mode: count days in UTC by the server's clock (`serverNow`). */
export function followServerDay(now: (() => number) | null): void {
  if (serverClock === now) return
  serverClock = now
  cache = null
}

/** Today's key: the server's UTC day online, the local day offline. */
function today(): string {
  return serverClock ? new Date(serverClock()).toISOString().slice(0, 10) : dayKey(clock())
}

/** Milliseconds until missions and the daily reward roll over (by the same clock as `today`). */
export function msUntilNextDay(): number {
  if (serverClock) {
    const now = serverClock()
    return 86_400_000 - (((now % 86_400_000) + 86_400_000) % 86_400_000)
  }
  const now = clock()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return Math.max(0, next.getTime() - now.getTime())
}

function fresh(day: string, prev?: Saved): Saved {
  return {
    day,
    missions: missionsFor(day, getLevelReached()).map((m) => ({ ...m, progress: 0, claimed: false })),
    bonusClaimed: false,
    dailyClaims: prev?.dailyClaims ?? 0,
    lastDailyDay: prev?.lastDailyDay ?? null,
  }
}

function load(): Saved {
  const day = today()
  if (cache && cache.day === day) return cache

  let saved: Saved | null = null
  try {
    const raw = storage.getItem(KEY)
    if (raw) saved = JSON.parse(raw) as Saved
  } catch {
    saved = null
  }

  if (!saved || !Array.isArray(saved.missions)) saved = fresh(day)
  else if (saved.day !== day) saved = fresh(day, saved)

  saved.dailyClaims = Math.max(0, Math.floor(Number(saved.dailyClaims) || 0))
  cache = saved
  persist()
  return saved
}

function persist(): void {
  if (cache) storage.setItem(KEY, JSON.stringify(cache))
}

export function dailyMissions(): readonly MissionState[] {
  return load().missions
}

export function isDone(m: MissionState): boolean {
  return m.progress >= m.target
}

/**
 * Feed a finished level into the missions. Returns the missions that became
 * complete with this run, so the game can celebrate them.
 */
export function recordMissionRun(run: RunTally): MissionState[] {
  const s = load()
  const completed: MissionState[] = []
  for (const m of s.missions) {
    const before = isDone(m)
    m.progress = Math.min(m.target, advance(m.kind, m.progress, run))
    if (!before && isDone(m)) completed.push(m)
  }
  persist()
  return completed
}

/** Pays a finished mission's reward. Returns coins paid (0 if not claimable). */
export function claimMission(index: number): number {
  const s = load()
  const m = s.missions[index]
  if (!m || m.claimed || !isDone(m)) return 0
  m.claimed = true
  addCoins(m.reward)
  persist()
  return m.reward
}

export function allDoneBonusAvailable(): boolean {
  const s = load()
  return !s.bonusClaimed && s.missions.every((m) => m.claimed)
}

export function claimAllDoneBonus(): number {
  if (!allDoneBonusAvailable()) return 0
  const s = load()
  s.bonusClaimed = true
  addCoins(ALL_DONE_BONUS)
  creditGems(BALANCE.economy.gems.allMissionsBonus)
  persist()
  return ALL_DONE_BONUS
}

/** Missions waiting to be claimed (drives the menu badge). */
export function claimableCount(): number {
  const s = load()
  let n = s.missions.filter((m) => isDone(m) && !m.claimed).length
  if (allDoneBonusAvailable()) n++
  return n
}

// ------------------------------------------------------------ login calendar

export function dailyAvailable(): boolean {
  const s = load()
  return s.lastDailyDay !== s.day
}

/** Today's calendar slot, whether claimed yet or not. */
export function dailyInfo(): { day: number; coins: number; claimedToday: boolean } {
  const s = load()
  const claimedToday = s.lastDailyDay === s.day
  const r = dailyReward(claimedToday ? s.dailyClaims - 1 : s.dailyClaims)
  return { ...r, claimedToday }
}

/** Mission state as the server sends it. */
export interface ServerMissions {
  day: string
  list: MissionState[]
  bonusClaimed: boolean
}

/**
 * Server mode: adopt the server's missions and login calendar. Keyed to
 * `today()`, which online is the server's UTC day (the server's own
 * `missions.day`, unless the answer crossed midnight on its way: then the
 * next sync corrects it).
 */
export function replaceMissions(m: ServerMissions | undefined, daily: { day: number; claimedToday: boolean } | undefined): void {
  if (!m || !Array.isArray(m.list) || !daily) return
  const day = Math.max(1, Math.floor(Number(daily.day) || 1))
  cache = {
    day: today(),
    missions: m.list,
    bonusClaimed: Boolean(m.bonusClaimed),
    // `dailyInfo` reads slot `claims - 1` once claimed, slot `claims` before.
    dailyClaims: daily.claimedToday ? day : day - 1,
    lastDailyDay: daily.claimedToday ? today() : null,
  }
  persist()
}

export function claimDaily(): number {
  const s = load()
  if (s.lastDailyDay === s.day) return 0
  const { coins, day } = dailyReward(s.dailyClaims)
  s.dailyClaims++
  s.lastDailyDay = s.day
  addCoins(coins)
  if (day === 7) creditGems(BALANCE.economy.gems.dailyDay7)
  persist()
  return coins
}
