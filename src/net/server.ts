/**
 * Client side of the server-authoritative mode (`VITE_SERVER=1` builds).
 *
 * The game keeps running its local rules for instant feedback, but in this
 * mode every server answer carries the full profile and REPLACES the local
 * copy: coins, progress, stars, missions and achievements edited in
 * localStorage or DevTools are overwritten on the next sync. Portal/offline
 * builds leave this module inert.
 *
 * Requests are serialised (a finish never overtakes its start) and time out.
 * Rate-limited requests are retried; a request that still fails triggers a
 * fresh read of the profile, so the screen never keeps a local effect the
 * server refused.
 *
 * Accounts: a device starts as an anonymous guest account. `login()` opens
 * another account (player id + login code from `newLoginCode()`); its full
 * state replaces the local one, and the guest account stays on the server
 * untouched (never merged — see docs/SECURITY.md, "Accounts").
 */
import { replaceAchievements, unlockedIds } from '../achievements'
import { dailyInfo, dailyMissions, replaceMissions, type ServerMissions } from '../missions'
import { GUEST_NAME, loadProfile, replaceProfile, type Profile } from '../profile'
import { SIM_VERSION, encodeLog, encodeTrace, toBase64, type Recorder, type SimParams } from '../core/sim'

// `?.`: tests import this module outside Vite, where `import.meta.env` is absent.
export let SERVER_MODE = import.meta.env?.VITE_SERVER === '1'

/** Tests only: switch the online mode on without a Vite build. */
export function setServerModeForTests(on: boolean): void {
  SERVER_MODE = on
  queue = Promise.resolve()
  pendingSync = 0
  latest = null
  needResync = false
}
const BASE = '/api'
const TIMEOUT_MS = 8000

export interface ServerProfile {
  id?: string
  name: string
  createdAt?: string
  hasLoginCode?: boolean
  coins: number
  gems: number
  levelReached: number
  stats: Profile['stats']
  owned: string[]
  equipped: { frogSkin?: string; marbleSet?: string; trail?: string; aimStyle?: string }
  inventory: Record<string, number>
  levelStars: Record<number, number>
  missions: ServerMissions
  daily: { day: number; coins: number; claimedToday: boolean }
  achievements: string[]
  /** Chapters whose chest was opened. */
  chests?: number[]
}

let queue: Promise<unknown> = Promise.resolve()
let lastRunId: string | null = null

/**
 * Profile-bearing calls queued or in flight. A server answer is a snapshot
 * taken when THAT request ran; applying it while a later request is still
 * pending would roll back the local, optimistic effect of the later action
 * (e.g. the buy's answer arriving after the local equip un-equipped the
 * frog until the equip's own answer came, or forever if that one was lost:
 * the "skin reverts on level 2" bug). So only the newest snapshot is
 * applied, once the queue is idle.
 */
let pendingSync = 0
let latest: ServerProfile | null = null
/** A mutation failed: its local effect may be wrong, ask the server. */
let needResync = false

export interface SyncEvent {
  /** Another account than before (login, or a new guest after the session expired). */
  accountChanged: boolean
  /** Something the screens show changed. */
  changed: boolean
}
const syncListeners = new Set<(e: SyncEvent) => void>()

/** Called after every applied server profile. Returns the unsubscribe function. */
export function onSync(fn: (e: SyncEvent) => void): () => void {
  syncListeners.add(fn)
  return () => syncListeners.delete(fn)
}

/** What the screens render from local state, as one comparable string. */
function visibleDigest(): string {
  const p = loadProfile()
  return JSON.stringify([
    p && { ...p, createdAt: undefined, stats: undefined },
    p?.stats,
    dailyMissions(),
    dailyInfo(),
    [...unlockedIds()].sort(),
  ])
}

/**
 * Replaces EVERY piece of per-player local state with the server's copy:
 * profile (name, coins, gems, progress, stars, stats, owned, equipped,
 * boosters), missions, login calendar and achievements. Nothing local is
 * merged in. Device settings (volume, language, colour mode) are not part
 * of the account and stay as they are.
 */
function apply(p: ServerProfile | undefined): void {
  if (!p || typeof p !== 'object') return
  const prevId = loadProfile()?.id ?? null
  const before = visibleDigest()
  replaceProfile({
    id: p.id,
    name: p.name || GUEST_NAME,
    createdAt: p.createdAt,
    stats: p.stats,
    levelReached: p.levelReached,
    levelStars: p.levelStars,
    coins: p.coins,
    gems: p.gems,
    owned: p.owned,
    equipped: p.equipped,
    inventory: p.inventory,
    chests: p.chests ?? [],
  })
  replaceMissions(p.missions, p.daily)
  replaceAchievements(Array.isArray(p.achievements) ? p.achievements : [])
  hasLoginCode = p.hasLoginCode === true
  const accountChanged = prevId !== (loadProfile()?.id ?? null)
  if (accountChanged) {
    // Tickets belong to the previous account.
    lastRunId = null
  }
  const event = { accountChanged, changed: accountChanged || before !== visibleDigest() }
  for (const fn of [...syncListeners]) fn(event)
}

let hasLoginCode = false
/** Whether this account already has a login code (the code itself is never stored). */
export const loginCodeIssued = (): boolean => hasLoginCode

interface RawResponse {
  status: number
  data: any
  retryAfterMs: number | null
}

async function raw(method: string, path: string, body?: unknown): Promise<RawResponse> {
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
  const after = Number(res.headers.get('retry-after'))
  return { status: res.status, data, retryAfterMs: Number.isFinite(after) && after > 0 ? after * 1000 : null }
}

/** Longest a rate-limited action keeps retrying: the API's windows are one minute. */
const RETRY_BUDGET_MS = 75_000

/** One request with session renewal and rate-limit retries. */
async function send(method: string, path: string, body?: unknown): Promise<RawResponse> {
  // The cookie is HttpOnly, so its presence cannot be checked: just try.
  // A restored session answers directly; only a 401 creates a guest account
  // (creation is rate-limited per IP, a session restore must not spend it).
  let res = await raw(method, path, body)
  if (res.status === 401) {
    await createSession()
    res = await raw(method, path, body)
  }
  // Rate limited: wait out the window instead of dropping the action (a
  // dropped equip/purchase made the server profile disagree with the
  // screen). Other 429s (the daily ad cap) are final. 503: the server is
  // busy (replay queue full, a replay timed out); the run's ticket stays
  // open, so sending the same request again is safe.
  const deadline = Date.now() + RETRY_BUDGET_MS
  for (let attempt = 0; (res.status === 429 && res.data?.error === 'rate_limited') || res.status === 503; attempt++) {
    const left = deadline - Date.now()
    if (left <= 0) break
    const wait = res.retryAfterMs !== null ? res.retryAfterMs + 250 : 1500 * 2 ** Math.min(attempt, 4)
    await new Promise((resolve) => setTimeout(resolve, Math.min(wait, left)))
    res = await raw(method, path, body)
  }
  return res
}

/**
 * Serialised call. `sync` calls change or read the account and bring back
 * its profile (see `pendingSync`); `resync` marks the recovery read itself.
 */
function call<T = any>(
  method: string,
  path: string,
  body?: unknown,
  opts: { sync?: boolean; resync?: boolean } = {},
): Promise<T | null> {
  if (!SERVER_MODE) return Promise.resolve(null)
  const sync = opts.sync ?? true
  if (sync) pendingSync++
  const run = async (): Promise<T | null> => {
    let res: RawResponse | null = null
    try {
      res = await send(method, path, body)
    } catch {
      res = null
    }
    const ok = res !== null && res.status >= 200 && res.status < 300
    if (sync) {
      pendingSync--
      if (res?.data?.profile) latest = res.data.profile
      if (!ok && !opts.resync) needResync = true
      settle()
    }
    return ok ? (res!.data as T) : null
  }
  const p = queue.then(run, run)
  queue = p
  return p
}

/** Resolves once every queued request (and any resync it caused) is done. */
export async function idle(): Promise<void> {
  for (;;) {
    const tail = queue
    await tail.catch(() => undefined)
    if (tail === queue) return
  }
}

/** Queue idle: show the newest server state, and re-read it after a failure. */
function settle(): void {
  if (pendingSync > 0) return
  if (latest) {
    const p = latest
    latest = null
    apply(p)
  }
  if (needResync) {
    needResync = false
    void call('GET', '/me', undefined, { resync: true })
  }
}

/** New guest account + session cookie (`POST /session` also renews a valid one). */
async function createSession(): Promise<void> {
  const res = await raw('POST', '/session')
  if (res.status !== 200) throw new Error('session')
  // The profile comes with the request that needed the session.
}

// ------------------------------------------------------------ public API

/** Called once at boot: sign in (or create the anonymous account) and pull the profile. */
export function boot(): void {
  if (SERVER_MODE) void call('GET', '/me')
}

export interface RunRequest {
  level: number
  /** Booster ids consumed locally for this run. */
  boosters: string[]
  mode:
    | { kind: 'campaign' }
    | { kind: 'daily'; ranked: boolean }
    | { kind: 'duel'; duelId: string; practice?: boolean }
    | { kind: 'event'; eventId: string; stage: number }
  squash32: number
  lives: number
  scoreBefore: number
  nextLifeAt: number
  assistFails: number
  winStreak: number
}

/** The server's ticket: the run id, its seed and the simulation parameters. */
export interface RunTicket {
  runId: string
  params: SimParams
  /** performance.now() when the ticket arrived (claimed duration cap). */
  openedAt: number
}

export interface FinishResult {
  accepted: boolean
  verified?: boolean
  desync?: boolean
  result?: { cleared: boolean; levelScore: number; shots: number; hash: number }
  stars?: number
  coinsEarned?: number
  /** Ranked tomb: the day's rank and the reward-row step paid. */
  tomb?: { day: string; score: number; cleared: boolean; rank: number; reward: { coins: number; gems: number } }
  /** Duel: both scores. */
  duel?: { duelId: string; you: number; them: number; won: boolean } | null
  /** Event stage: tokens paid and the event's progress after it. */
  event?: { eventId: string; tokens: number; stars: number; progress: { tokens: number; stages: number; claimed: number[] } }
  [k: string]: unknown
}

// ------------------------------------------------------------ live-ops events

export interface EventsInfo {
  serverNow: number
  events: Array<{ id: string; progress: { tokens: number; stages: number; claimed: number[] } }>
}

/** The server's clock and my progress on the running / claimable events. */
export function getEvents(): Promise<EventsInfo | null> {
  return call<EventsInfo>('GET', '/events', undefined, { sync: false })
}

/** Claims a reached tier (idempotent on the server). */
export function claimEventTier(
  eventId: string,
  tier: number,
): Promise<{ coins: number; item?: string; already?: boolean; progress: { tokens: number; stages: number; claimed: number[] } } | null> {
  return call('POST', `/events/${encodeURIComponent(eventId)}/claim/${tier}`)
}

// ------------------------------------------------------------ Daily Tomb & duels

export interface TombInfo {
  day: string
  number: number
  level: number
  hero: string
  heroLevel: number
  /** The PRACTICE seed (public). The ranked seed only comes with the ranked ticket. */
  seed: number
  /** Whether this account may start the ranked attempt (new accounts may not). */
  ranked?: { eligible: boolean; reason: 'account_age' | 'progress' | null; readyAt: string | null }
  reward: { coins: number; gems: number }
  me: { status: 'open' | 'done' | 'void'; score: number; cleared: boolean; timeline: number[]; rank: number | null } | null
  players: number
  top: Array<{ name: string; tag?: string; score: number; cleared: boolean; badge: string | null }>
  row: { steps: number; rewards: Array<{ coins: number; gems: number }> }
  tomorrow: { day: string; number: number; level: number; reward: { coins: number; gems: number } }
}

/** Today's tomb from the server (null offline or on failure). */
export function getTomb(): Promise<TombInfo | null> {
  return call<TombInfo>('GET', '/tomb', undefined, { sync: false })
}

export interface DuelInfo {
  duelId: string
  level: number
  own: boolean
  challenger: { name: string; tag?: string; score: number; cleared: boolean; timeline: number[] }
  ghost: { params: SimParams; log: string }
  me: { status: string; score: number; cleared: boolean } | null
}

/** A duel by id: the info, or why not ('gone' when missing or expired, 'offline'). */
export async function getDuel(id: string): Promise<DuelInfo | 'gone' | 'offline'> {
  if (!SERVER_MODE) return 'offline'
  const r = await call<DuelInfo>('GET', `/duels/${encodeURIComponent(id)}`, undefined, { sync: false })
  return r && typeof r.duelId === 'string' ? r : 'gone'
}

/** Turns a finished campaign run into a duel link id. */
export async function createDuel(runId: string): Promise<string | null> {
  if (!SERVER_MODE) return null
  const r = await call<{ duelId: string }>('POST', '/duels', { runId }, { sync: false })
  return typeof r?.duelId === 'string' ? r.duelId : null
}

/**
 * Opens a run on the server and waits for its ticket. Offline builds and
 * a server that does not answer give null: the game then plays from a
 * local seed (an unverified run that reports nothing).
 */
export async function openRun(req: RunRequest): Promise<RunTicket | null> {
  if (!SERVER_MODE) return null
  const mode = req.mode
  // Practice runs (tomb practice, a duel replayed for fun) are never sent.
  if ((mode.kind === 'daily' && !mode.ranked) || (mode.kind === 'duel' && mode.practice)) return null
  const body =
    mode.kind === 'daily'
      ? { level: req.level, mode: 'tomb', squash32: req.squash32 }
      : mode.kind === 'duel'
        ? { level: req.level, mode: 'duel', duelId: mode.duelId, squash32: req.squash32 }
        : mode.kind === 'event'
          ? { level: req.level, mode: 'event', eventId: mode.eventId, stage: mode.stage, squash32: req.squash32 }
          : {
            level: req.level,
            boosters: req.boosters,
            squash32: req.squash32,
            lives: req.lives,
            scoreBefore: req.scoreBefore,
            nextLifeAt: req.nextLifeAt,
          }
  const r = await call<{ runId: string; seed: number; simVersion: number; params: SimParams }>('POST', '/runs', body)
  if (!r || typeof r.runId !== 'string' || !r.params || typeof r.params !== 'object') return null
  // A server on another simulation build could not replay this client's run.
  if (r.simVersion !== SIM_VERSION) return null
  if (mode.kind === 'campaign' && r.params.level !== req.level) return null
  return { runId: r.runId, params: r.params, openedAt: performance.now() }
}

/**
 * Sends a finished run: only the input log (and the aim telemetry). The
 * server replays it and pays from its own result.
 */
export async function finishRun(ticket: RunTicket, rec: Recorder): Promise<FinishResult | null> {
  if (!SERVER_MODE) return null
  lastRunId = ticket.runId
  const trace = rec.trace()
  return call<FinishResult>('POST', `/runs/${ticket.runId}/finish`, {
    simVersion: SIM_VERSION,
    log: toBase64(encodeLog(rec.log())),
    trace: toBase64(encodeTrace(trace)),
    pausedMs: trace.pausedMs,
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
export const equipCosmetic = (slot: 'trail' | 'aimStyle', itemId: string | undefined): void =>
  void (SERVER_MODE && call('POST', '/shop/equip-cosmetic', { slot, itemId: itemId ?? null }))

/**
 * Opens a mystery chest. Server mode: the server rolls and the answer names
 * the prize (null on failure). Offline builds return undefined and the
 * caller rolls locally.
 */
export async function openChest(itemId: string): Promise<{ itemId: string } | null | undefined> {
  if (!SERVER_MODE) return undefined
  const res = await call<{ prize?: string }>('POST', '/shop/buy', { itemId })
  return res?.prize ? { itemId: res.prize } : null
}

export const claimMission = (index: number): void => void (SERVER_MODE && call('POST', `/missions/${index}/claim`))
export const claimBonus = (): void => void (SERVER_MODE && call('POST', '/missions/bonus'))
export const claimDaily = (): void => void (SERVER_MODE && call('POST', '/daily/claim'))
export const claimChest = (chapter: number): void => void (SERVER_MODE && call('POST', `/chapters/${chapter}/claim`))
export const rename = (name: string): void => void (SERVER_MODE && call('PUT', '/me/name', { name }))

export function leaderboard(level: number): Promise<{ top: Array<{ name: string; tag?: string; score: number }> } | null> {
  return call('GET', `/leaderboard/${level}`, undefined, { sync: false })
}

/** A new login code for this account (shown once; the previous code stops working). */
export async function newLoginCode(): Promise<string | null> {
  const res = await call<{ code: string }>('POST', '/account/code')
  return typeof res?.code === 'string' ? res.code : null
}

/**
 * Signs this device out of its account and opens a fresh guest account.
 * The account left behind stays on the server as it is (reopen it with its
 * player id and login code). Queued behind every earlier request, like
 * `login`, so nothing of the old account is sent after the switch.
 */
export function newGuest(): Promise<boolean> {
  if (!SERVER_MODE) return Promise.resolve(false)
  pendingSync++
  const run = async (): Promise<boolean> => {
    let ok = false
    const before = loadProfile()?.id ?? null
    try {
      await raw('POST', '/session/logout')
      const res = await raw('POST', '/session')
      // A failed logout would leave the old session alive and hand back the same account.
      if (res.status === 200 && res.data?.profile && res.data.profile.id !== before) {
        latest = res.data.profile
        needResync = false
        ok = true
      }
    } catch {
      ok = false
    }
    pendingSync--
    if (!ok) needResync = true
    settle()
    return ok
  }
  const p = queue.then(run, run)
  queue = p
  return p
}

export type LoginResult = 'ok' | 'bad' | 'busy' | 'error'

/**
 * Opens the account `id` with its login code on this device. On success the
 * whole local state is replaced by that account's (`apply`). Queued behind
 * every earlier request, so nothing of the previous account is sent after
 * the switch.
 */
export function login(id: string, code: string): Promise<LoginResult> {
  if (!SERVER_MODE) return Promise.resolve('error')
  pendingSync++
  const run = async (): Promise<LoginResult> => {
    let result: LoginResult = 'error'
    try {
      const res = await raw('POST', '/session/login', { id: id.slice(0, 20), code: code.slice(0, 32) })
      if (res.status === 200 && res.data?.profile) {
        latest = res.data.profile
        needResync = false
        result = 'ok'
      } else if (res.status === 429) result = 'busy'
      else if (res.status >= 400 && res.status < 500) result = 'bad'
    } catch {
      result = 'error'
    }
    pendingSync--
    settle()
    return result
  }
  const p = queue.then(run, run)
  queue = p
  return p
}
