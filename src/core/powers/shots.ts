/**
 * Shot powers: they arm the NEXT shot(s) with a modifier, or change the
 * colour in the hero's mouth. Chameleon (wildcard), Cobra (venom), Scarab
 * (bomb marble), Cat (pounce), Octopus (double shot), Robot (lock-on),
 * Phoenix (fire shot), Frog (colour pick), Sphinx (riddle).
 *
 * Also the pure geometry and impact rules those shots need in flight:
 * the best colour for a wildcard, what venom / bomb / fire burn, the
 * lock-on target, the double-shot V and the bank-shot bounce.
 */
import type { Ball } from '../Chain'
import type { Vec2 } from '../types'
import { aimedMarble, helpfulColor, locate, runAt, visible, type Located } from './board'
import type { PowerRule } from './context'
import { TUNING } from './tuning'
import type { Impact, PowerBoard, PowerId, ShotHit, ShotMod } from './types'

function arm(mod: ShotMod): PowerRule {
  return ({ rt }) => {
    const n = Math.max(1, Math.round(rt.magnitude))
    for (let i = 0; i < n; i++) rt.shotMods.push(mod)
    return { effects: [] }
  }
}

/** Chameleon: the next shot takes whatever colour fits where it lands. */
export const wildcard: PowerRule = ({ rt }) => {
  rt.shotMods.push('wild')
  return { effects: [] }
}
/** Cobra: the next shot dissolves the run it hits, and the poison spreads. */
export const venom: PowerRule = ({ rt }) => {
  rt.shotMods.push('venom')
  return { effects: [] }
}
/** Scarab: the next shot explodes on impact. */
export const bombMarble: PowerRule = ({ rt }) => {
  rt.shotMods.push('bomb')
  return { effects: [] }
}
/** Cat: the next shot leaps through the first marble it meets. */
export const pounce: PowerRule = ({ rt }) => {
  rt.shotMods.push('pierce')
  return { effects: [] }
}
/** Phoenix: the next shot is a fireball. */
export const fireShot: PowerRule = ({ rt }) => {
  rt.shotMods.push('fire')
  return { effects: [] }
}
/** Octopus: the next `magnitude` shots fire two marbles in a V. */
export const doubleShot: PowerRule = arm('double')
/** Robot: the next `magnitude` shots home in on a match. */
export const lockOn: PowerRule = arm('lock')

/** Frog: the marble in the mouth becomes the colour the aim touches. */
export const colorPick: PowerRule = ({ board, aim }) => {
  const hit = aimedMarble(board, aim)
  const color = hit && !hit.ball.lock ? hit.ball.color : helpfulColor(board)
  if (color === null) return null
  return { effects: [{ kind: 'load', color }], target: hit?.at, color }
}

/** Sphinx: for the next shots the mouth colour follows whatever the aim touches. */
export const riddle: PowerRule = ({ rt, board, aim }) => {
  rt.riddleShots += TUNING.riddleShots
  const color = riddleColor(board, aim)
  return color === null ? { effects: [] } : { effects: [{ kind: 'load', color }], color }
}

/** The colour a Riddle marble takes for the current aim (null: keep). */
export function riddleColor(board: PowerBoard, aim: Vec2): number | null {
  const hit = aimedMarble(board, aim)
  return hit && !hit.ball.lock ? hit.ball.color : null
}

// ------------------------------------------------------------ in flight

/** Double shot: the two directions of the V around `dir` (a unit vector). */
export function vSpread(dir: Vec2): [Vec2, Vec2] {
  const c = TUNING.vCos
  const s = TUNING.vSin
  return [
    { x: dir.x * c - dir.y * s, y: dir.x * s + dir.y * c },
    { x: dir.x * c + dir.y * s, y: -dir.x * s + dir.y * c },
  ]
}

export interface Bounds {
  x0: number
  y0: number
  x1: number
  y1: number
}

/**
 * Bank shot: reflects a velocity that has left `bounds` back inside. Returns
 * the new position and velocity, or null when the point is inside.
 */
export function bounce(p: Vec2, v: Vec2, b: Bounds): { p: Vec2; v: Vec2 } | null {
  let { x, y } = p
  let { x: vx, y: vy } = v
  let hit = false
  if (x < b.x0 && vx < 0) {
    x = 2 * b.x0 - x
    vx = -vx
    hit = true
  } else if (x > b.x1 && vx > 0) {
    x = 2 * b.x1 - x
    vx = -vx
    hit = true
  }
  if (y < b.y0 && vy < 0) {
    y = 2 * b.y0 - y
    vy = -vy
    hit = true
  } else if (y > b.y1 && vy > 0) {
    y = 2 * b.y1 - y
    vy = -vy
    hit = true
  }
  return hit ? { p: { x, y }, v: { x: vx, y: vy } } : null
}

/**
 * The bank-shot aim line: from `from` along `dir`, reflected off the walls
 * up to `bounces` times, `length` px in total. Returns the corner points.
 */
export function bankPath(from: Vec2, dir: Vec2, b: Bounds, bounces: number, length: number): Vec2[] {
  const pts: Vec2[] = [{ ...from }]
  let p = { ...from }
  let d = { ...dir }
  let left = length
  for (let i = 0; i <= bounces && left > 1e-6; i++) {
    // Distance to the wall the ray meets first.
    const tx = d.x > 0 ? (b.x1 - p.x) / d.x : d.x < 0 ? (b.x0 - p.x) / d.x : Number.POSITIVE_INFINITY
    const ty = d.y > 0 ? (b.y1 - p.y) / d.y : d.y < 0 ? (b.y0 - p.y) / d.y : Number.POSITIVE_INFINITY
    const wall = Math.max(0, Math.min(tx, ty))
    const t = Math.min(wall, left)
    p = { x: p.x + d.x * t, y: p.y + d.y * t }
    pts.push(p)
    left -= t
    if (t < wall) break
    if (tx <= ty) d = { x: -d.x, y: d.y }
    if (ty <= tx) d = { x: d.x, y: -d.y }
  }
  return pts
}

/**
 * Lock-on: the marble a shot of `color` should home in on. Prefers marbles
 * whose run already has two or more (a guaranteed pop), then the one
 * nearest the skull. Null when the colour is not on the board.
 */
export function lockTarget(board: PowerBoard, color: number): { track: number; id: number; at: Vec2 } | null {
  let best: { score: number; m: Located } | null = null
  board.tracks.forEach((track, t) => {
    for (const m of visible(track, t)) {
      if (m.ball.color !== color || m.ball.lock) continue
      const [lo, hi] = runAt(track.segments[m.seg].balls, m.index)
      const run = Math.min(hi - lo + 1, 2)
      const score = run * 10 + m.ball.d / track.length
      if (!best || score > best.score) best = { score, m }
    }
  })
  if (!best) return null
  const m = (best as { m: Located }).m
  return { track: m.track, id: m.ball.id, at: board.tracks[m.track].pointAt(m.ball.d) }
}

/** Index a shot inserts at, for a hit (same rule as `Chain.insert`). */
function insertIndex(hit: ShotHit): number {
  return hit.side === 'front' ? hit.ballIndex : hit.ballIndex + 1
}

/** Length of the free same-colour run that ends at `from`, walking by `step`. */
function runFrom(balls: readonly Ball[], from: number, step: 1 | -1): { color: number | null; n: number } {
  const first = balls[from]
  if (!first || first.lock) return { color: null, n: 0 }
  let n = 0
  for (let i = from; i >= 0 && i < balls.length && balls[i].color === first.color && !balls[i].lock; i += step) n++
  return { color: first.color, n }
}

/**
 * Wildcard: the colour that makes the longest run at the insertion point.
 * Both neighbours alike → that colour (a bridge). Otherwise the longer
 * side; on a tie, the side nearer the skull.
 */
export function wildColor(board: PowerBoard, hit: ShotHit, fallback: number): number {
  const balls = board.tracks[hit.track]?.segments[hit.segIndex]?.balls
  if (!balls) return fallback
  const k = insertIndex(hit)
  const front = runFrom(balls, k - 1, -1)
  const back = runFrom(balls, k, 1)
  if (front.color !== null && front.color === back.color) return front.color
  if (front.color === null && back.color === null) return fallback
  if (back.color === null || (front.color !== null && front.n >= back.n)) return front.color as number
  return back.color
}

/** Ids of balls[lo..hi]. */
function ids(balls: readonly Ball[], lo: number, hi: number): number[] {
  const out: number[] = []
  for (let i = Math.max(0, lo); i <= Math.min(balls.length - 1, hi); i++) if (balls[i].d >= 0) out.push(balls[i].id)
  return out
}

/**
 * Venom: the struck run dissolves (any length, even a single marble, and a
 * locked one). The poison then looks up to `venomReach` marbles past each
 * end for the same colour and dissolves that run too.
 */
export function venomTargets(board: PowerBoard, hit: ShotHit): number[] {
  const balls = board.tracks[hit.track]?.segments[hit.segIndex]?.balls
  const struck = balls?.[hit.ballIndex]
  if (!balls || !struck) return []
  const [lo, hi] = runAt(balls, hit.ballIndex)
  const out = new Set(ids(balls, lo, hi))
  const color = struck.color
  const spread = (from: number, step: 1 | -1): void => {
    for (let j = 1; j <= TUNING.venomReach; j++) {
      const i = from + step * j
      const b = balls[i]
      if (!b) return
      if (b.color === color && !b.lock) {
        const [a, z] = runAt(balls, i)
        for (const id of ids(balls, a, z)) out.add(id)
        return
      }
    }
  }
  spread(lo, -1)
  spread(hi, 1)
  return [...out].slice(0, TUNING.venomCap)
}

/** Bomb marble: everything within `radius` marbles of the impact, locks included. */
export function bombTargets(board: PowerBoard, hit: ShotHit, radius: number): number[] {
  const track = board.tracks[hit.track]
  const struck = track?.segments[hit.segIndex]?.balls[hit.ballIndex]
  if (!track || !struck) return []
  const reach = board.spacing * (radius + 0.5)
  const out: number[] = []
  for (const m of visible(track, hit.track)) if (Math.abs(m.ball.d - struck.d) <= reach) out.push(m.ball.id)
  return out
}

/**
 * Fire shot: burns `count` marbles centred on the impact, then the fire
 * runs on along touching marbles of the same colour as the burning edge.
 */
export function fireTargets(board: PowerBoard, hit: ShotHit, count: number): number[] {
  const balls = board.tracks[hit.track]?.segments[hit.segIndex]?.balls
  if (!balls || !balls[hit.ballIndex]) return []
  const n = Math.max(1, Math.min(count, balls.length))
  let lo = hit.ballIndex - Math.floor((n - 1) / 2)
  let hi = lo + n - 1
  if (lo < 0) {
    hi -= lo
    lo = 0
  }
  if (hi > balls.length - 1) {
    lo = Math.max(0, lo - (hi - (balls.length - 1)))
    hi = balls.length - 1
  }
  while (lo > 0 && balls[lo - 1].color === balls[lo].color && !balls[lo - 1].lock && hi - lo + 1 < TUNING.fireCap) lo--
  while (hi < balls.length - 1 && balls[hi + 1].color === balls[hi].color && !balls[hi + 1].lock && hi - lo + 1 < TUNING.fireCap) hi++
  return ids(balls, lo, hi)
}

/**
 * What a modified shot does when it strikes the chain. `pierce`, `double`
 * and `lock` only change the flight; on impact they insert as usual.
 */
export function resolveImpact(
  mod: ShotMod | null,
  board: PowerBoard,
  hit: ShotHit,
  shotColor: number,
  magnitude: number,
): Impact {
  const pop = (list: number[], by: PowerId): Impact => ({
    insertColor: null,
    effects: list.length ? [{ kind: 'pop', track: hit.track, ids: list, by }] : [],
  })
  switch (mod) {
    case 'wild':
      return { insertColor: wildColor(board, hit, shotColor), effects: [] }
    case 'venom':
      return pop(venomTargets(board, hit), 'venom')
    case 'bomb':
      return pop(bombTargets(board, hit, magnitude || 2), 'bombMarble')
    case 'fire':
      return pop(fireTargets(board, hit, magnitude || 3), 'fireShot')
    default:
      return { insertColor: shotColor, effects: [] }
  }
}

/** Live position of a locked-on marble, or null once it is gone. */
export function targetPoint(board: PowerBoard, track: number, id: number): Vec2 | null {
  const m = locate(board, track, id)
  return m && m.ball.d >= 0 ? board.tracks[track].pointAt(m.ball.d) : null
}
