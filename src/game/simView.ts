/**
 * Canonical board → screen.
 *
 * The simulation plays on a fixed canonical board (centre 0,0, outer radius
 * 244); the screen only scales it, moves it and — when the board's aspect
 * fights the screen's (a landscape Daily Tomb on a portrait phone, or a
 * phone rotated mid-level) — turns it by 90°. Uniform scaling keeps every
 * relation the rules care about, so rendering never touches gameplay.
 */
import { Polyline, type Vec2 } from '../core'
import { CANON_OUTER, CANON_SQUASH32 } from '../core/sim/paths'
import type { Layout } from './layout'

export interface ViewXf {
  /** Screen pixels per simulation pixel. */
  s: number
  ox: number
  oy: number
  /** Board turned by 90° (simulation x runs down the screen). */
  rot: boolean
}

export function fitBoard(l: Layout): ViewXf {
  const sq = CANON_SQUASH32 / 32
  const { halfW, halfH, cx, cy } = l.play
  const flat = Math.min(halfW / (CANON_OUTER * sq), halfH / CANON_OUTER) * 0.97
  const turned = Math.min(halfW / CANON_OUTER, halfH / (CANON_OUTER * sq)) * 0.97
  const rot = turned > flat * 1.08
  return { s: rot ? turned : flat, ox: cx, oy: cy, rot }
}

export function toScreen(xf: ViewXf, p: Vec2): Vec2 {
  return xf.rot ? { x: xf.ox - p.y * xf.s, y: xf.oy + p.x * xf.s } : { x: xf.ox + p.x * xf.s, y: xf.oy + p.y * xf.s }
}

export function toSim(xf: ViewXf, x: number, y: number): Vec2 {
  const dx = (x - xf.ox) / xf.s
  const dy = (y - xf.oy) / xf.s
  return xf.rot ? { x: dy, y: -dx } : { x: dx, y: dy }
}

/** A track's points on screen (for drawing and for the marble views). */
export function screenTrack(xf: ViewXf, points: readonly Vec2[]): { points: Vec2[]; geometry: Polyline } {
  const pts = points.map((p) => toScreen(xf, p))
  return { points: pts, geometry: new Polyline(pts) }
}
