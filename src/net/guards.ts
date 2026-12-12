/**
 * Runtime shape checks for API answers (src/net/server.ts).
 *
 * The client never trusts a response body's type: a server on another
 * build, a proxy's error page or a cached old API would otherwise turn
 * into TypeErrors inside scenes. Each endpoint's answer passes its guard
 * or the call counts as failed (null), which every caller already handles
 * as "offline". Checks cover what the client reads; extra fields are fine.
 * Hand-written on purpose: zod would add tens of kB to the game bundle.
 */
import { isSimParams } from '../core/sim'
import type { SimParams } from '../core/sim'

export type Guard<T> = (v: unknown) => v is T

export type Obj = Record<string, unknown>

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
export const isStr = (v: unknown): v is string => typeof v === 'string'
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
export const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
export const isNumArray = (v: unknown): v is number[] => Array.isArray(v) && v.every(isNum)
export const isStrArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr)
const opt = (v: unknown, g: (x: unknown) => boolean): boolean => v === undefined || g(v)

// ---------------------------------------------------------------- profile

const isMission = (v: unknown): boolean =>
  isObj(v) && isStr(v.kind) && isNum(v.target) && isNum(v.reward) && isNum(v.progress) && isBool(v.claimed)

/** The account snapshot every profile-bearing answer carries (see `apply`). */
export function isServerProfileShape(v: unknown): boolean {
  if (!isObj(v)) return false
  const m = v.missions
  const d = v.daily
  return (
    (v.name === null || v.name === undefined || isStr(v.name)) &&
    opt(v.id, isStr) &&
    isNum(v.coins) &&
    isNum(v.gems) &&
    isNum(v.levelReached) &&
    isObj(v.stats) &&
    isStrArray(v.owned) &&
    isObj(v.equipped) &&
    isObj(v.inventory) &&
    isObj(v.levelStars) &&
    isObj(m) && Array.isArray(m.list) && m.list.every(isMission) &&
    isObj(d) && isNum(d.day) && isBool(d.claimedToday) &&
    isStrArray(v.achievements) &&
    opt(v.chests, isNumArray) &&
    opt(v.serverNow, isNum) &&
    opt(v.hasLoginCode, isBool)
  )
}

// ---------------------------------------------------------------- runs

export interface TicketBody {
  runId: string
  seed: number
  simVersion: number
  params: SimParams
}

export const isTicket = (v: unknown): v is TicketBody =>
  isObj(v) && isStr(v.runId) && isNum(v.simVersion) && isSimParams(v.params)

const isEventProgress = (v: unknown): boolean => isObj(v) && isNum(v.tokens) && isNum(v.stages) && isNumArray(v.claimed)
const isReward = (v: unknown): boolean => isObj(v) && isNum(v.coins) && isNum(v.gems)

/** `FinishResult`'s optional blocks are checked only when present. */
export function isFinishShape(v: unknown): boolean {
  if (!isObj(v) || !isBool(v.accepted)) return false
  const r = v.result
  const t = v.tomb
  const du = v.duel
  const ev = v.event
  return (
    opt(v.verified, isBool) &&
    opt(v.desync, isBool) &&
    opt(r, (x) => isObj(x) && isBool(x.cleared) && isNum(x.levelScore) && isNum(x.shots) && isNum(x.hash)) &&
    opt(v.stars, isNum) &&
    opt(v.coinsEarned, isNum) &&
    opt(t, (x) => isObj(x) && isStr(x.day) && isNum(x.score) && isBool(x.cleared) && isNum(x.rank) && isReward(x.reward)) &&
    (du === undefined || du === null || (isObj(du) && isStr(du.duelId) && isNum(du.you) && isNum(du.them) && isBool(du.won))) &&
    opt(ev, (x) => isObj(x) && isStr(x.eventId) && isNum(x.tokens) && isNum(x.stars) && isEventProgress(x.progress))
  )
}

// ---------------------------------------------------------------- live ops

export function isEventsShape(v: unknown): boolean {
  return isObj(v) && isNum(v.serverNow) && Array.isArray(v.events) && v.events.every((e) => isObj(e) && isStr(e.id) && isEventProgress(e.progress))
}

export function isTierClaimShape(v: unknown): boolean {
  return isObj(v) && isNum(v.coins) && opt(v.item, isStr) && opt(v.already, isBool) && isEventProgress(v.progress)
}

// ---------------------------------------------------------------- tomb & duels

const isTopRow = (v: unknown): boolean =>
  isObj(v) && isStr(v.name) && opt(v.tag, isStr) && isNum(v.score) && isBool(v.cleared) && (v.badge === undefined || v.badge === null || isStr(v.badge))

export function isTombShape(v: unknown): boolean {
  if (!isObj(v)) return false
  const me = v.me
  const row = v.row
  const tm = v.tomorrow
  const rk = v.ranked
  return (
    isStr(v.day) &&
    isNum(v.number) &&
    isNum(v.level) &&
    isStr(v.hero) &&
    isNum(v.heroLevel) &&
    isNum(v.seed) &&
    isReward(v.reward) &&
    opt(rk, (x) => isObj(x) && isBool(x.eligible)) &&
    (me === null || (isObj(me) && isStr(me.status) && isNum(me.score) && isBool(me.cleared) && isNumArray(me.timeline))) &&
    isNum(v.players) &&
    Array.isArray(v.top) && v.top.every(isTopRow) &&
    isObj(row) && isNum(row.steps) && Array.isArray(row.rewards) && row.rewards.every(isReward) &&
    isObj(tm) && isStr(tm.day) && isNum(tm.number) && isNum(tm.level) && isReward(tm.reward)
  )
}

/** A duel, including its ghost: the params go straight into a `LevelSim`. */
export function isDuelShape(v: unknown): boolean {
  if (!isObj(v)) return false
  const c = v.challenger
  const g = v.ghost
  const me = v.me
  return (
    isStr(v.duelId) &&
    isNum(v.level) &&
    isBool(v.own) &&
    isObj(c) && isStr(c.name) && opt(c.tag, isStr) && isNum(c.score) && isBool(c.cleared) && isNumArray(c.timeline) &&
    isObj(g) && isSimParams(g.params) && isStr(g.log) &&
    (me === null || me === undefined || (isObj(me) && isStr(me.status) && isNum(me.score) && isBool(me.cleared)))
  )
}

export const hasDuelId = (v: unknown): v is { duelId: string } => isObj(v) && isStr(v.duelId)
export const hasCode = (v: unknown): v is { code: string } => isObj(v) && isStr(v.code)
/** A chest purchase: the prize the server rolled (absent: nothing to show). */
export const isChestShape = (v: unknown): v is { prize?: string } => isObj(v) && opt(v.prize, isStr)
