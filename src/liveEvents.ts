/**
 * Live-ops events on the device: which event runs (by the server's clock),
 * the player's progress on its track, and claiming reached tiers.
 *
 * The calendar itself is `src/core/events.ts`. Online (`VITE_SERVER=1`) the
 * server is the authority: it counts tokens from replayed runs and pays
 * claims once; this module mirrors its answers. Offline builds (portals)
 * keep the progress on the device and pay claims locally.
 */
import {
  type GameEvent,
  OWNED_ITEM_FALLBACK_COINS,
  activeEvent,
  eventById,
  isClaimable,
  nextEvent,
  runTokens,
  tokenMultiplier,
} from './core/events'
import * as net from './net/server'
import { getProfile, grantItem } from './profile'
import * as storage from './storage'
import { addCoins } from './wallet'

// ------------------------------------------------------------ server clock

let offsetMs = 0

/**
 * Event dates follow the server's clock, not the device's: a player who
 * moves the phone's date forward does not open next month's event. The
 * offset comes from the API (`serverNow`) or the portal SDK (Yandex).
 */
export function setServerTime(serverMs: number, receivedAt = Date.now()): void {
  if (Number.isFinite(serverMs) && serverMs > 1.6e12) offsetMs = serverMs - receivedAt
}

export function serverNow(): number {
  return Date.now() + offsetMs
}

// ------------------------------------------------------------ progress

export interface EventProgress {
  tokens: number
  /** Stages cleared in order (stage n+1 opens after n). */
  stages: number
  /** Tier indices already paid. */
  claimed: number[]
}

const KEY = 'ms.events'
const EMPTY: EventProgress = { tokens: 0, stages: 0, claimed: [] }

function load(): Record<string, EventProgress> {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? '{}') as Record<string, Partial<EventProgress>>
    const out: Record<string, EventProgress> = {}
    for (const [id, p] of Object.entries(raw ?? {})) {
      if (!eventById(id)) continue
      out[id] = {
        tokens: Math.max(0, Math.floor(Number(p.tokens) || 0)),
        stages: Math.max(0, Math.min(12, Math.floor(Number(p.stages) || 0))),
        claimed: Array.isArray(p.claimed) ? p.claimed.filter((n) => Number.isInteger(n) && n >= 0 && n < 8) : [],
      }
    }
    return out
  } catch {
    return {}
  }
}

function save(all: Record<string, EventProgress>): void {
  // Keep only events that can still matter (claim windows), so it stays small.
  const now = serverNow()
  const kept: Record<string, EventProgress> = {}
  for (const [id, p] of Object.entries(all)) {
    const ev = eventById(id)
    if (ev && now < ev.end + 30 * 86_400_000) kept[id] = p
  }
  storage.setItem(KEY, JSON.stringify(kept))
}

export function progressOf(id: string): EventProgress {
  const p = load()[id]
  return p ? { ...p, claimed: [...p.claimed] } : { ...EMPTY, claimed: [] }
}

function setProgress(id: string, p: EventProgress): void {
  const all = load()
  all[id] = p
  save(all)
}

/** The event to show on the menu: the running one, else the next one (teaser). */
export function currentEvent(): { event: GameEvent; open: boolean } | null {
  const now = serverNow()
  const live = activeEvent(now)
  if (live) return { event: live, open: true }
  const next = nextEvent(now)
  return next ? { event: next, open: false } : null
}

/** Tiers reached but not yet claimed (a badge on the banner). */
export function claimableTiers(ev: GameEvent): number[] {
  if (!isClaimable(ev, serverNow())) return []
  const p = progressOf(ev.id)
  return ev.tiers.flatMap((tier, i) => (p.tokens >= tier.points && !p.claimed.includes(i) ? [i] : []))
}

/**
 * A finished event stage. Offline the device counts it (same rules as the
 * server); online the server's answer replaces the numbers.
 */
export function recordStageLocal(ev: GameEvent, stage: number, stars: number, cleared: boolean): number {
  const p = progressOf(ev.id)
  const gained = runTokens(stars, cleared, tokenMultiplier(ev, serverNow()))
  p.tokens += gained
  if (cleared && stage === p.stages + 1) p.stages = stage
  setProgress(ev.id, p)
  return gained
}

/** Mirrors the server's view of one event. */
export function applyServerProgress(id: string, p: Partial<EventProgress>): void {
  if (!eventById(id)) return
  setProgress(id, {
    tokens: Math.max(0, Math.floor(Number(p.tokens) || 0)),
    stages: Math.max(0, Math.floor(Number(p.stages) || 0)),
    claimed: Array.isArray(p.claimed) ? p.claimed.filter((n) => Number.isInteger(n)) : [],
  })
}

export interface ClaimResult {
  coins: number
  item?: string
}

/**
 * Claims a reached tier. Offline: paid here, once. Online: the server pays
 * (idempotent: a repeated claim pays nothing twice) and we mirror it.
 */
export async function claimTier(ev: GameEvent, tier: number): Promise<ClaimResult | null> {
  const def = ev.tiers[tier]
  if (!def) return null
  if (net.SERVER_MODE) {
    const r = await net.claimEventTier(ev.id, tier)
    if (!r) return null
    applyServerProgress(ev.id, r.progress)
    return { coins: r.coins, item: r.item }
  }
  if (!isClaimable(ev, serverNow())) return null
  const p = progressOf(ev.id)
  if (p.tokens < def.points || p.claimed.includes(tier)) return null
  p.claimed.push(tier)
  setProgress(ev.id, p)
  let coins = def.reward.coins ?? 0
  let item: string | undefined
  if (def.reward.item) {
    if (getProfile().owned.includes(def.reward.item)) coins += OWNED_ITEM_FALLBACK_COINS
    else {
      item = def.reward.item
      grantItem(item)
    }
  }
  if (coins > 0) addCoins(coins)
  return { coins, item }
}

/** Online: pull the server's clock and my progress on the current events. */
export async function refreshFromServer(): Promise<void> {
  const r = await net.getEvents()
  if (!r) return
  setServerTime(r.serverNow)
  for (const e of r.events) applyServerProgress(e.id, e.progress)
}
