/**
 * Read-only queries on a `PowerBoard` shared by the power rules: rays,
 * colour runs, "the front of the chain". Pure and deterministic.
 */
import type { Ball } from '../Chain'
import type { Vec2 } from '../types'
import type { PowerBoard, PowerTrack } from './types'

/** A visible marble with its place on the board. */
export interface Located {
  track: number
  seg: number
  index: number
  ball: Ball
}

/** Unit vector from `from` to `to` (straight up when they coincide). */
export function direction(from: Vec2, to: Vec2): Vec2 {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len = Math.sqrt(dx * dx + dy * dy)
  return len > 1e-9 ? { x: dx / len, y: dy / len } : { x: 0, y: -1 }
}

/** Visible marbles of a track, front (nearest the skull) to back. */
export function visible(track: PowerTrack, t: number): Located[] {
  const out: Located[] = []
  track.segments.forEach((seg, s) => {
    seg.balls.forEach((ball, i) => {
      if (ball.d >= 0) out.push({ track: t, seg: s, index: i, ball })
    })
  })
  return out
}

/** The track whose leading marble is closest to its skull (by fraction). */
export function dangerTrack(board: PowerBoard): number {
  let best = 0
  let bestP = -1
  board.tracks.forEach((track, t) => {
    const lead = track.segments[0]?.balls[0]
    const p = lead ? lead.d / track.length : -1
    if (p > bestP) {
      bestP = p
      best = t
    }
  })
  return best
}

/** A marble that can take part in a colour run. */
export function matchable(b: Ball): boolean {
  return !b.lock
}

/**
 * The same-colour run around `index` in a segment: [lo, hi] inclusive.
 * Locked marbles never join a run (a locked start returns just itself).
 */
export function runAt(balls: readonly Ball[], index: number): [number, number] {
  const b = balls[index]
  if (!b || b.lock) return [index, index]
  let lo = index
  let hi = index
  while (lo - 1 >= 0 && balls[lo - 1].color === b.color && matchable(balls[lo - 1])) lo--
  while (hi + 1 < balls.length && balls[hi + 1].color === b.color && matchable(balls[hi + 1])) hi++
  return [lo, hi]
}

/** A marble hit by `rayCast`: where it lies on its track and how far along the ray. */
export interface RayHit extends Located {
  /** Distance along the ray (px). */
  t: number
  /** Perpendicular distance from the ray (px). */
  off: number
  at: Vec2
}

/**
 * Every visible marble whose centre lies within `radius(t)` of the ray from
 * `from` towards `toward`, nearest first. `radius` may widen with distance
 * (a breath cone).
 */
export function rayCast(
  board: PowerBoard,
  from: Vec2,
  toward: Vec2,
  radius: (t: number) => number,
): RayHit[] {
  const dir = direction(from, toward)
  const hits: RayHit[] = []
  board.tracks.forEach((track, t) => {
    track.segments.forEach((seg, s) => {
      seg.balls.forEach((ball, i) => {
        if (ball.d < 0) return
        const at = track.pointAt(ball.d)
        const rx = at.x - from.x
        const ry = at.y - from.y
        const along = rx * dir.x + ry * dir.y
        if (along <= 0) return
        const off = Math.abs(rx * dir.y - ry * dir.x)
        if (off > radius(along)) return
        hits.push({ track: t, seg: s, index: i, ball, t: along, off, at })
      })
    })
  })
  // Stable order: distance, then track/segment/index for exact ties.
  hits.sort((a, b) => a.t - b.t || a.track - b.track || a.seg - b.seg || a.index - b.index)
  return hits
}

/** The first marble the aim line touches (what "tap a colour" means). */
export function aimedMarble(board: PowerBoard, aim: Vec2): RayHit | null {
  const r = board.spacing * 0.5
  return rayCast(board, board.shooter, aim, () => r)[0] ?? null
}

/**
 * The colour that helps most right now: the longest free run on the
 * dangerous track, nearest the skull on a tie. Fallback for aim-based
 * powers fired at empty space.
 */
export function helpfulColor(board: PowerBoard): number | null {
  const t = dangerTrack(board)
  const balls = visible(board.tracks[t], t)
  let best: { color: number; n: number } | null = null
  for (const m of balls) {
    if (m.ball.lock) continue
    const segBalls = board.tracks[t].segments[m.seg].balls
    const [lo, hi] = runAt(segBalls, m.index)
    const n = hi - lo + 1
    if (!best || n > best.n) best = { color: m.ball.color, n }
  }
  return best?.color ?? null
}

/** Most common colour in a list (ties: the one seen first). */
export function dominantColor(balls: readonly Ball[]): number | null {
  const counts = new Map<number, number>()
  let best: number | null = null
  let bestN = 0
  for (const b of balls) {
    const n = (counts.get(b.color) ?? 0) + 1
    counts.set(b.color, n)
    if (n > bestN) {
      bestN = n
      best = b.color
    }
  }
  return best
}

/** Finds a marble by id on a track. */
export function locate(board: PowerBoard, track: number, id: number): Located | null {
  const tr = board.tracks[track]
  if (!tr) return null
  for (let s = 0; s < tr.segments.length; s++) {
    const i = tr.segments[s].balls.findIndex((b) => b.id === id)
    if (i >= 0) return { track, seg: s, index: i, ball: tr.segments[s].balls[i] }
  }
  return null
}
