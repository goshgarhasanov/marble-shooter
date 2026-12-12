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
 *
 * A session that ends (unused for 180 days, or signed out by a new login
 * code on another device) never silently turns a real profile into a fresh
 * empty guest: when the device holds an account's progress, the account is
 * marked LOST (`sessionLost()`, `onSessionLost`) and the player chooses:
 * log in again with player id + code, or `startFresh(true)` (a new account
 * that keeps this device's levels and stars, within the server's bounds).
 * A device that never had an account (account creation was refused, e.g. a
 * busy school network) creates one as soon as it can, and that account
 * adopts the device's offline progress (docs/SECURITY.md, "Offline progress").
 */
import { replaceAchievements, unlockedIds } from '../achievements'
import { serverNow, setServerTime } from '../liveEvents'
import { dailyInfo, dailyMissions, followServerDay, replaceMissions, type ServerMissions } from '../missions'
import { GUEST_NAME, hasLocalProgress, loadProfile, replaceProfile, type Profile } from '../profile'
import { SIM_VERSION, encodeLog, encodeTrace, toBase64, type Recorder, type SimParams } from '../core/sim'
import {
  hasCode,
  hasDuelId,
  isChestShape,
  isDuelShape,
  isEventsShape,
  isFinishShape,
  isObj,
  isServerProfileShape,
  isTicket,
  isTierClaimShape,
  isTombShape,
  type Guard,
} from './guards'

/** A boolean shape check used as the guard of the type it was written for. */
const guard = <T>(check: (v: unknown) => boolean): Guard<T> => check as Guard<T>

/** The account snapshot carried by a response body, if it has a valid one. */
function profileIn(data: unknown): ServerProfile | null {
  return isObj(data) && isServerProfileShape(data.profile) ? (data.profile as ServerProfile) : null
}

// `?.`: tests import this module outside Vite, where `import.meta.env` is absent.
export let SERVER_MODE = import.meta.env?.VITE_SERVER === '1'

/** Tests only: switch the online mode on without a Vite build. */
export function setServerModeForTests(on: boolean): void {
  SERVER_MODE = on
  queue = Promise.resolve()
  pendingSync = 0
  latest = null
  needResync = false
  lostAccount = null
  creationBlockedUntil = 0
  lastRunId = null
  chestsInFlight.clear()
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
  /** The server's clock (ms): the day (UTC) of missions and the login calendar. */
  serverNow?: number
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
function apply(p: ServerProfile): void {
  if (typeof p.serverNow === 'number') setServerTime(p.serverNow)
  followServerDay(serverNow)
  // A server profile arrived: this device has a working session again.
  lostAccount = null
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
  replaceAchievements(p.achievements)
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
  /** The parsed JSON body (null if none): untrusted until a guard checked it. */
  data: unknown
  retryAfterMs: number | null
}

async function raw(method: string, path: string, body?: unknown, timeoutMs = TIMEOUT_MS): Promise<RawResponse> {
  const res = await fetch(BASE + path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'marble' },
    body: body === undefined ? (method === 'GET' ? undefined : '{}') : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  let data: unknown = null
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
async function send(method: string, path: string, body?: unknown, timeoutMs = TIMEOUT_MS): Promise<RawResponse> {
  // The cookie is HttpOnly, so its presence cannot be checked: just try.
  // A restored session answers directly; only a 401 may create an account
  // (creation is rate-limited per address, a session restore must not spend it).
  let res = await raw(method, path, body, timeoutMs)
  if (res.status === 401 && (await ensureSession())) res = await raw(method, path, body, timeoutMs)
  // Rate limited: wait out the window instead of dropping the action (a
  // dropped equip/purchase made the server profile disagree with the
  // screen). Other 429s (the daily ad cap) are final. 503: the server is
  // busy (replay queue full, a replay timed out); the run's ticket stays
  // open, so sending the same request again is safe.
  const deadline = Date.now() + RETRY_BUDGET_MS
  for (let attempt = 0; (res.status === 429 && isObj(res.data) && res.data.error === 'rate_limited') || res.status === 503; attempt++) {
    const left = deadline - Date.now()
    if (left <= 0) break
    const wait = res.retryAfterMs !== null ? res.retryAfterMs + 250 : 1500 * 2 ** Math.min(attempt, 4)
    await new Promise((resolve) => setTimeout(resolve, Math.min(wait, left)))
    res = await raw(method, path, body, timeoutMs)
  }
  return res
}

/**
 * Serialised call. `sync` calls change or read the account and bring back
 * its profile (see `pendingSync`); `resync` marks the recovery read itself.
 * `is` checks the answer's shape: an answer that fails it counts as a
 * failed call (null). Without `is` the answer is `unknown`.
 */
function call<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  opts: { sync?: boolean; resync?: boolean; timeoutMs?: number; is?: Guard<T> } = {},
): Promise<T | null> {
  if (!SERVER_MODE) return Promise.resolve(null)
  const sync = opts.sync ?? true
  if (sync) pendingSync++
  const run = async (): Promise<T | null> => {
    let res: RawResponse | null = null
    try {
      res = await send(method, path, body, opts.timeoutMs)
    } catch {
      res = null
    }
    const data = res?.data ?? null
    const ok = res !== null && res.status >= 200 && res.status < 300 && (!opts.is || opts.is(data))
    if (sync) {
      pendingSync--
      const prof = profileIn(data)
      if (prof) latest = prof
      if (!ok && !opts.resync) needResync = true
      settle()
    }
    return ok ? (data as T) : null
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

// ------------------------------------------------------------ session recovery

/** Public id of the account whose session ended while this device holds its progress. */
let lostAccount: string | null = null
/** Account creation was refused (budget): do not ask again before this time. */
let creationBlockedUntil = 0
const lostListeners = new Set<(id: string) => void>()

/** The account this device was signed out of with its progress still here (null: none). */
export const sessionLost = (): string | null => lostAccount

/** Called once when a session ends on a device that holds that account's progress. */
export function onSessionLost(fn: (id: string) => void): () => void {
  lostListeners.add(fn)
  return () => lostListeners.delete(fn)
}

/**
 * The device's offline progress, offered to a NEW account (the server keeps
 * levels and stars within its bounds and some coins; nothing else).
 */
function adoption(): { adopt: Record<string, unknown> } | undefined {
  const p = loadProfile()
  if (!p || !hasLocalProgress(p)) return undefined
  return {
    adopt: {
      ...(p.name && p.name !== GUEST_NAME ? { name: p.name.slice(0, 64) } : {}),
      levelReached: Math.min(101, Math.max(1, p.levelReached)),
      levelStars: Object.fromEntries(Object.entries(p.levelStars).filter(([l, n]) => Number(l) >= 1 && Number(l) <= 100 && n >= 1)),
      coins: Math.min(1_000_000_000, Math.max(0, p.coins)),
    },
  }
}

/**
 * The request got 401: there is no valid session. Returns whether one now
 * exists (the request is then sent again).
 *  - The device holds an ACCOUNT's progress (it has a player id and
 *    progress): never replaced silently. The account is marked lost and the
 *    player decides (log in again, or `startFresh`).
 *  - Otherwise a new account is created; a device that never had one
 *    offers its offline progress for adoption.
 */
async function ensureSession(): Promise<boolean> {
  if (lostAccount) return false
  const p = loadProfile()
  if (p?.id && hasLocalProgress(p)) {
    lostAccount = p.id
    for (const fn of [...lostListeners]) fn(p.id)
    return false
  }
  if (Date.now() < creationBlockedUntil) return false
  const res = await raw('POST', '/session', p?.id ? undefined : adoption())
  if (res.status === 200) return true
  // Refused (budget) or failed: keep playing locally, try again later.
  creationBlockedUntil = Date.now() + (res.retryAfterMs ?? 60_000)
  return false
}

// ------------------------------------------------------------ public API

/** Called once at boot: sign in (or create the anonymous account) and pull the profile. */
export function boot(): void {
  if (!SERVER_MODE) return
  followServerDay(serverNow)
  // Any use of a session renews it on the server (sliding expiry, cookie
  // re-sent), so the plain profile read is the renewal. Not POST /session:
  // without a session that would create an account straight away, past
  // the lost-account check of `ensureSession`.
  void call('GET', '/me')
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
  return call('GET', '/events', undefined, { sync: false, is: guard<EventsInfo>(isEventsShape) })
}

/** Claims a reached tier (idempotent on the server). */
export interface TierClaim {
  coins: number
  item?: string
  already?: boolean
  progress: { tokens: number; stages: number; claimed: number[] }
}

export function claimEventTier(eventId: string, tier: number): Promise<TierClaim | null> {
  return call('POST', `/events/${encodeURIComponent(eventId)}/claim/${tier}`, undefined, { is: guard<TierClaim>(isTierClaimShape) })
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
  return call('GET', '/tomb', undefined, { sync: false, is: guard<TombInfo>(isTombShape) })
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
  // The ghost's params go straight into a LevelSim: the guard checks them too.
  const r = await call('GET', `/duels/${encodeURIComponent(id)}`, undefined, { sync: false, is: guard<DuelInfo>(isDuelShape) })
  return r ?? 'gone'
}

/** Turns a finished campaign run into a duel link id. */
export async function createDuel(runId: string): Promise<string | null> {
  if (!SERVER_MODE) return null
  const r = await call('POST', '/duels', { runId }, { sync: false, is: hasDuelId })
  return r?.duelId ?? null
}

/**
 * Opens a run on the server and waits for its ticket. Offline builds and
 * a server that does not answer give null: the game then plays from a
 * local seed (an unverified run that reports nothing).
 */
export async function openRun(req: RunRequest): Promise<RunTicket | null> {
  if (!SERVER_MODE) return null
  // Whatever happens to this run, the previous one can no longer be doubled.
  lastRunId = null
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
  const r = await call('POST', '/runs', body, { is: isTicket })
  if (!r) return null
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
  lastRunId = null
  const trace = rec.trace()
  const res = await call(
    'POST',
    `/runs/${ticket.runId}/finish`,
    {
      simVersion: SIM_VERSION,
      log: toBase64(encodeLog(rec.log())),
      trace: toBase64(encodeTrace(trace)),
      pausedMs: trace.pausedMs,
    },
    // The server may queue the replay for a few seconds before answering.
    { timeoutMs: 20_000, is: guard<FinishResult>(isFinishShape) },
  )
  // Only a run the server accepted (and paid) can be doubled.
  if (res?.accepted) lastRunId = ticket.runId
  return res
}

/** The run the "coins ×2" offer applies to: the last finished run, if the server paid it. */
export const doublableRun = (): string | null => lastRunId

/**
 * Rewarded "coins ×2" for the run just finished. Only that run, only once:
 * the id is consumed here, and nothing is sent when the current level had
 * no server run (no ticket, refused, not paid). The server also refuses
 * any run but the account's latest.
 */
export function doubleLastRun(runId?: string): void {
  if (!SERVER_MODE) return
  // Queued behind the finish, so a tap before its answer still finds the id.
  void call('GET', '/health', undefined, { sync: false }).then(() => {
    const id = runId ?? lastRunId
    if (!id || id !== lastRunId) return
    lastRunId = null
    void call('POST', `/runs/${id}/double`)
  })
}

/** A fresh id for one purchase intent (the server answers a repeat without charging again). */
function requestId(): string {
  const c = globalThis.crypto
  if (c?.randomUUID) return c.randomUUID()
  const b = new Uint8Array(16)
  c.getRandomValues(b)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export const buy = (itemId: string): void => void (SERVER_MODE && call('POST', '/shop/buy', { itemId, requestId: requestId() }))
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
  // A second tap while the first is on its way is the SAME purchase: it
  // gets the same answer (and the server dedupes the request id anyway).
  const pending = chestsInFlight.get(itemId)
  if (pending) return pending
  const p = call('POST', '/shop/buy', { itemId, requestId: requestId() }, { is: isChestShape })
    .then((res) => (res?.prize ? { itemId: res.prize } : null))
    .finally(() => chestsInFlight.delete(itemId))
  chestsInFlight.set(itemId, p)
  return p
}
const chestsInFlight = new Map<string, Promise<{ itemId: string } | null>>()

export const claimMission = (index: number): void => void (SERVER_MODE && call('POST', `/missions/${index}/claim`))
export const claimBonus = (): void => void (SERVER_MODE && call('POST', '/missions/bonus'))
export const claimDaily = (): void => void (SERVER_MODE && call('POST', '/daily/claim'))
export const claimChest = (chapter: number): void => void (SERVER_MODE && call('POST', `/chapters/${chapter}/claim`))
export const rename = (name: string): void => void (SERVER_MODE && call('PUT', '/me/name', { name }))

/** A new login code for this account (shown once; the previous code stops working). */
export async function newLoginCode(): Promise<string | null> {
  const res = await call('POST', '/account/code', undefined, { is: hasCode })
  return res?.code ?? null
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
      const prof = profileIn(res.data)
      // A failed logout would leave the old session alive and hand back the same account.
      if (res.status === 200 && prof && prof.id !== before) {
        latest = prof
        needResync = false
        lostAccount = null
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

/**
 * After a lost session (`sessionLost()`): the player chose to go on without
 * logging in. Opens a new account; with `keepLocal` it adopts this device's
 * progress (levels and stars within the server's bounds, some coins). The
 * old account stays on the server and can still be opened with its code.
 */
export function startFresh(keepLocal: boolean): Promise<boolean> {
  if (!SERVER_MODE) return Promise.resolve(false)
  pendingSync++
  const run = async (): Promise<boolean> => {
    let ok = false
    try {
      // Drop whatever cookie is left (an expired session) before creating.
      await raw('POST', '/session/logout')
      const res = await raw('POST', '/session', keepLocal ? adoption() : undefined)
      const prof = profileIn(res.data)
      if (res.status === 200 && prof) {
        latest = prof
        needResync = false
        lostAccount = null
        ok = true
      } else if (res.status === 429) creationBlockedUntil = Date.now() + (res.retryAfterMs ?? 60_000)
    } catch {
      ok = false
    }
    pendingSync--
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
      const prof = profileIn(res.data)
      if (res.status === 200 && prof) {
        latest = prof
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
