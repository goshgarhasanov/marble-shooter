/**
 * "My best moments": the last few highlights, kept on the device so any of
 * them can be rendered into a clip again later.
 *
 * A moment stores what a replay needs (the run's parameters and its input
 * log, a few KB) plus the highlight and a slice of the aim trace for the
 * frog's rotation. Never a video, never personal data: the display name is
 * read at render time from the profile, so renaming updates old clips.
 *
 * Pure: storage is injected, every loaded entry is validated (the store is
 * user-editable), and a log from another simulation version is dropped,
 * because it would no longer replay the same run.
 */
import { decodeLog, encodeLog, fromBase64, toBase64, type RunLog, type TraceSample } from '../sim/log'
import type { SimParams } from '../sim/LevelSim'
import { SUPPORTED_SIM_VERSIONS } from '../sim/version'
import { HIGHLIGHT_KINDS, type Highlight } from './highlights'
import { clipWindow } from './plan'

export const MOMENTS_KEY = 'ms.moments'
export const MOMENTS_MAX = 10
/** A run log bigger than this is not kept (a very long run; ~3× a normal one). */
export const MOMENT_LOG_MAX = 24 * 1024
/**
 * Highlights from this score up are kept in "My best moments": combo 3+,
 * a double gap shot, a big hero power, any near save or guardian kill.
 * (A combo 2 and a plain level clear still make a clip from the win screen.)
 */
export const EPIC_SCORE = 270
/** Aim samples kept per moment (only around the clip window). */
export const MOMENT_AIM_MAX = 400

export type MomentMode = 'campaign' | 'daily' | 'duel'

export interface Moment {
  v: 1
  id: string
  /** When it happened (ms since epoch). */
  at: number
  level: number
  mode: MomentMode
  /** Daily Tomb day (yyyy-mm-dd) for tomb links. */
  day?: string
  params: SimParams
  /** MRPL log, base64. */
  log: string
  /** Aim samples [tick, ax, ay] around the moment (frog rotation in the replay). */
  aim: Array<[number, number, number]>
  highlight: Highlight
  /** Level score of the run and whether it was cleared. */
  score: number
  cleared: boolean
  /** Server run (a verified campaign run can become a duel link). */
  runId?: string
  duelId?: string
}

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isInt = (v: unknown): v is number => Number.isInteger(v)
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max

function validHighlight(h: unknown): h is Highlight {
  if (!h || typeof h !== 'object') return false
  const o = h as Record<string, unknown>
  if (!HIGHLIGHT_KINDS.includes(o.kind as Highlight['kind'])) return false
  for (const k of ['tick', 'from', 'to', 'attempt', 'floor']) if (!isInt(o[k]) || (o[k] as number) < 0) return false
  if (!isNum(o.score) || !isNum(o.value)) return false
  if ((o.from as number) > (o.tick as number) || (o.tick as number) > (o.to as number) + 600) return false
  if (o.at !== null && (typeof o.at !== 'object' || !isNum((o.at as Record<string, unknown>).x) || !isNum((o.at as Record<string, unknown>).y))) return false
  return true
}

function validParams(p: unknown): p is SimParams {
  if (!p || typeof p !== 'object') return false
  const o = p as Record<string, unknown>
  return isInt(o.level) && isInt(o.seed) && isInt(o.squash32) && isInt(o.lives) && typeof o.boosters === 'object' && o.boosters !== null
}

/** Checks a stored entry; null when it is malformed or no longer replayable. */
export function validMoment(raw: unknown): Moment | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (o.v !== 1 || !isStr(o.id, 40) || !isNum(o.at) || !isInt(o.level) || (o.level as number) < 1) return null
  if (o.mode !== 'campaign' && o.mode !== 'daily' && o.mode !== 'duel') return null
  if (!validParams(o.params) || !validHighlight(o.highlight)) return null
  if (!isStr(o.log, Math.ceil((MOMENT_LOG_MAX * 4) / 3) + 4)) return null
  try {
    const log = decodeLog(fromBase64(o.log))
    if (!SUPPORTED_SIM_VERSIONS.includes(log.simVersion)) return null
    if ((o.highlight as Highlight).tick > log.endTick) return null
  } catch {
    return null
  }
  const aim = Array.isArray(o.aim)
    ? (o.aim as unknown[])
        .filter((s): s is [number, number, number] => Array.isArray(s) && s.length === 3 && s.every(isInt))
        .slice(0, MOMENT_AIM_MAX)
    : []
  return {
    v: 1,
    id: o.id as string,
    at: o.at as number,
    level: o.level as number,
    mode: o.mode as MomentMode,
    day: typeof o.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.day) ? o.day : undefined,
    params: o.params as SimParams,
    log: o.log as string,
    aim,
    highlight: o.highlight as Highlight,
    score: isNum(o.score) ? Math.max(0, Math.floor(o.score)) : 0,
    cleared: o.cleared === true,
    runId: isStr(o.runId, 64) ? (o.runId as string) : undefined,
    duelId: isStr(o.duelId, 64) ? (o.duelId as string) : undefined,
  }
}

export function loadMoments(store: KeyValueStore): Moment[] {
  try {
    const raw = JSON.parse(store.getItem(MOMENTS_KEY) ?? '[]') as unknown
    if (!Array.isArray(raw)) return []
    return raw.map(validMoment).filter((m): m is Moment => m !== null).slice(0, MOMENTS_MAX)
  } catch {
    return []
  }
}

function save(store: KeyValueStore, list: Moment[]): void {
  try {
    store.setItem(MOMENTS_KEY, JSON.stringify(list))
  } catch {
    // storage full or disabled: moments are a nicety
  }
}

/** Newest first; at most MOMENTS_MAX. Returns the new list. */
export function addMoment(store: KeyValueStore, m: Moment): Moment[] {
  if (m.log.length > Math.ceil((MOMENT_LOG_MAX * 4) / 3) + 4) return loadMoments(store)
  const list = [m, ...loadMoments(store).filter((x) => x.id !== m.id)].slice(0, MOMENTS_MAX)
  save(store, list)
  return list
}

/** Updates one stored moment (e.g. remembers the duel id once a link was made). */
export function patchMoment(store: KeyValueStore, id: string, patch: Partial<Pick<Moment, 'runId' | 'duelId'>>): void {
  const list = loadMoments(store)
  const m = list.find((x) => x.id === id)
  if (!m) return
  Object.assign(m, patch)
  save(store, list)
}

/** Aim samples within [from, to] as compact triples, capped. */
export function aimSlice(aim: readonly TraceSample[], from: number, to: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = []
  for (const s of aim) {
    if (s.tick < from) continue
    if (s.tick > to || out.length >= MOMENT_AIM_MAX) break
    out.push([s.tick, s.ax, s.ay])
  }
  return out
}

/** A short random id (not derived from anything about the player). */
export function momentId(rand: () => number = Math.random): string {
  let s = ''
  for (let i = 0; i < 12; i++) s += Math.floor(rand() * 36).toString(36)
  return s
}

/** A moment from a finished (or ending) run. */
export function makeMoment(o: {
  params: SimParams
  log: RunLog
  aim: readonly TraceSample[]
  highlight: Highlight
  mode: MomentMode
  day?: string
  score: number
  cleared: boolean
  runId?: string
  duelId?: string
  now: number
  id?: string
}): Moment {
  const w = clipWindow(o.highlight, o.log.endTick)
  return {
    v: 1,
    id: o.id ?? momentId(),
    at: o.now,
    level: o.params.level,
    mode: o.mode,
    day: o.day,
    params: structuredClone(o.params),
    log: toBase64(encodeLog(o.log)),
    aim: aimSlice(o.aim, w.from - 60, w.to),
    highlight: { ...o.highlight },
    score: Math.max(0, Math.floor(o.score)),
    cleared: o.cleared,
    runId: o.runId,
    duelId: o.duelId,
  }
}
