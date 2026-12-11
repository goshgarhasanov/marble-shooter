/**
 * Client side of the server-authoritative mode (`VITE_SERVER=1` builds).
 *
 * The game keeps running its local rules for instant feedback, but in this
 * mode every server answer carries the full profile and REPLACES the local
 * copy: coins, progress, stars, missions and achievements edited in
 * localStorage or DevTools are overwritten on the next sync. Portal/offline
 * builds leave this module inert.
 *
 * Requests are serialised (a finish never overtakes its start) and time out;
 * a failed request is dropped — the server state simply wins later.
 */
import { replaceAchievements } from '../achievements'
import { replaceMissions, type ServerMissions } from '../missions'
import { GUEST_NAME, replaceProfile, type Profile } from '../profile'

export const SERVER_MODE = import.meta.env.VITE_SERVER === '1'
const BASE = '/api'
const TIMEOUT_MS = 8000

export interface ServerProfile {
  id?: string
  name: string
  coins: number
  gems: number
  levelReached: number
  stats: Profile['stats']
  owned: string[]
  equipped: { frogSkin?: string; marbleSet?: string }
  inventory: Record<string, number>
  levelStars: Record<number, number>
  missions: ServerMissions
  daily: { day: number; coins: number; claimedToday: boolean }
  achievements: string[]
}

let queue: Promise<unknown> = Promise.resolve()
let sessionReady: Promise<void> | null = null
let openRun: { id: string; level: number; startedAt: number } | null = null
let lastRunId: string | null = null

function apply(p: ServerProfile | undefined): void {
  if (!p) return
  replaceProfile({
    id: p.id,
    name: p.name || GUEST_NAME,
    stats: p.stats,
    levelReached: p.levelReached,
    levelStars: p.levelStars,
    coins: p.coins,
    gems: p.gems,
    owned: p.owned,
    equipped: p.equipped,
    inventory: p.inventory,
  })
  replaceMissions(p.missions, p.daily)
  replaceAchievements(p.achievements)
}

async function raw(method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> {
  const res = await fetch(BASE + path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'marble' },
    body: body === undefined ? (method === 'GET' ? undefined : '{}') : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  let data: any = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  return { status: res.status, data }
}

/** Serialised call; re-creates the session once if it expired. */
function call<T = any>(method: string, path: string, body?: unknown): Promise<T | null> {
  const run = async (): Promise<T | null> => {
    if (!SERVER_MODE) return null
    try {
      await ensureSession()
      let res = await raw(method, path, body)
      if (res.status === 401) {
        sessionReady = null
        await ensureSession()
        res = await raw(method, path, body)
      }
      // Rate limited: wait out the window instead of dropping the action
      // (a dropped purchase made the server profile disagree with the screen).
      for (let attempt = 0; res.status === 429 && attempt < 4; attempt++) {
        const wait = Number(res.data?.retryAfterMs) || 1500 * 2 ** attempt
        await new Promise((resolve) => setTimeout(resolve, Math.min(wait, 20_000)))
        res = await raw(method, path, body)
      }
      apply(res.data?.profile)
      return res.status >= 200 && res.status < 300 ? (res.data as T) : null
    } catch {
      return null
    }
  }
  const p = queue.then(run, run)
  queue = p
  return p
}

function ensureSession(): Promise<void> {
  if (!sessionReady) {
    sessionReady = raw('POST', '/session')
      .then((res) => {
        if (res.status !== 200) throw new Error('session')
        apply(res.data?.profile)
      })
      .catch((err) => {
        sessionReady = null
        throw err
      })
  }
  return sessionReady
}

// ------------------------------------------------------------ public API

/** Called once at boot: sign in (or create the anonymous account) and pull the profile. */
export function boot(): void {
  if (SERVER_MODE) void call('GET', '/me')
}

/** A level attempt begins. Boosters consumed locally are consumed on the server too. */
export function startRun(level: number, boosters: string[]): void {
  if (!SERVER_MODE) return
  if (openRun && openRun.level === level) return
  void call<{ runId: string }>('POST', '/runs', { level, boosters }).then((r) => {
    openRun = r ? { id: r.runId, level, startedAt: performance.now() } : null
  })
}

export interface RunReport {
  cleared: boolean
  levelScore: number
  shots: number
  ballsPopped: number
  longestCombo: number
  longestStreak: number
  powerUpsUsed: number
  coinsCollected: number
  gapShots: number
  durationMs: number
}

export function finishRun(report: RunReport): void {
  if (!SERVER_MODE) return
  // Queued behind startRun, so `openRun` is read only once the start has answered.
  void call('GET', '/health').then(() => {
    const run = openRun
    openRun = null
    if (!run) return
    lastRunId = run.id
    // The level may have started before the server registered the run (the
    // request queue was busy). Never claim more time than the server saw.
    const capped = { ...report, durationMs: Math.min(report.durationMs, performance.now() - run.startedAt) }
    const clean = Object.fromEntries(
      Object.entries(capped).map(([k, v]) => [k, typeof v === 'number' ? Math.max(0, Math.round(v)) : v]),
    )
    void call('POST', `/runs/${run.id}/finish`, clean)
  })
}

export function doubleLastRun(): void {
  if (!SERVER_MODE) return
  void call('GET', '/health').then(() => {
    if (lastRunId) void call('POST', `/runs/${lastRunId}/double`)
  })
}

export const buy = (itemId: string): void => void (SERVER_MODE && call('POST', '/shop/buy', { itemId }))
export const equip = (itemId: string | undefined): void =>
  void (SERVER_MODE && call('POST', '/shop/equip', { itemId: itemId ?? null }))
export const equipMarbles = (itemId: string | undefined): void =>
  void (SERVER_MODE && call('POST', '/shop/equip-marbles', { itemId: itemId ?? null }))
export const claimMission = (index: number): void => void (SERVER_MODE && call('POST', `/missions/${index}/claim`))
export const claimBonus = (): void => void (SERVER_MODE && call('POST', '/missions/bonus'))
export const claimDaily = (): void => void (SERVER_MODE && call('POST', '/daily/claim'))
export const rename = (name: string): void => void (SERVER_MODE && call('PUT', '/me/name', { name }))

export function leaderboard(level: number): Promise<{ top: Array<{ name: string; score: number }> } | null> {
  return call('GET', `/leaderboard/${level}`)
}
