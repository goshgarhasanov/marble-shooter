/**
 * Track geometry, deterministic.
 *
 * Moved from src/game/levelPath.ts so the simulation (browser AND server
 * replay) builds bit-identical tracks: the shapes use the deterministic
 * `dsin/dcos/dtanh/dpowAbs` of ./dmath instead of `Math.*`, distances use
 * `Math.sqrt`, and every point is rounded to 1/16 px.
 *
 * The simulation builds tracks in CANONICAL space (centre 0,0, outer
 * radius 244 = BALANCE scale 1); the screen only scales and moves the
 * picture (see src/game/simView.ts).
 */
import { Polyline } from '../Polyline'
import type { PathKind } from '../levels'
import type { Vec2 } from '../types'
import { D_PI, dcos, dpowAbs, dsin, dtanh, q16 } from './dmath'

function dist(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.sqrt(dx * dx + dy * dy)
}

/** A built track: sampled points (canonical px, 1/16 px grid) and its arc-length geometry. */
export interface LevelPath {
  points: Vec2[]
  geometry: Polyline
}

/** Board box a track is fitted into: centre, outer radius and aspect, all in canonical px. */
export interface PathOptions {
  cx: number
  cy: number
  outer: number
  inner: number
  squash: number
  turns: number
}

/**
 * Sampling density. At the reference scale (~3000 px of track) this puts
 * points ~4 px apart: sparser makes the curve look angular, denser only
 * bloats Polyline's distance table.
 */
const STEPS = 760

function build(points: Vec2[]): LevelPath {
  const q = points.map((p) => ({ x: q16(p.x), y: q16(p.y) }))
  return { points: q, geometry: new Polyline(q) }
}

/**
 * Raw sample count. Shapes are sampled by angle and then redistributed by
 * arc length; there must be plenty of raw samples so the redistribution
 * does not cut corners off the curve.
 */
const RAW = 6000

function sample(steps: number, at: (t: number) => Vec2): Vec2[] {
  const points: Vec2[] = []
  for (let i = 0; i <= steps; i++) points.push(at(i / steps))
  return points
}

/** Polar position to board coordinates (x is squashed by the board aspect). */
function place(o: PathOptions, angle: number, radius: number): Vec2 {
  return {
    x: o.cx + dcos(angle) * radius * o.squash,
    y: o.cy + dsin(angle) * radius,
  }
}

/**
 * Redistributes raw samples at equal arc-length spacing.
 *
 * Sampled by angle, point density follows the curve's speed: at the
 * corners of a superellipse the spacing grows tenfold. Chain logic does not
 * care (Polyline already works in arc length) but the drawn track looks
 * angular.
 */
function resample(raw: Vec2[], steps: number): Vec2[] {
  const cum = new Float64Array(raw.length)
  for (let i = 1; i < raw.length; i++) {
    cum[i] = cum[i - 1] + dist(raw[i], raw[i - 1])
  }
  const total = cum[cum.length - 1]

  const out: Vec2[] = []
  let j = 0
  for (let i = 0; i <= steps; i++) {
    const target = (i / steps) * total
    while (j < raw.length - 2 && cum[j + 1] < target) j++
    const span = cum[j + 1] - cum[j]
    const f = span > 0 ? (target - cum[j]) / span : 0
    out.push({
      x: raw[j].x + (raw[j + 1].x - raw[j].x) * f,
      y: raw[j].y + (raw[j + 1].y - raw[j].y) * f,
    })
  }
  return out
}

/**
 * Clamps points into the play-field box. Shapes are already scaled to the
 * box; this only guarantees that rounding can never push the track off
 * the board.
 */
function clampToBox(points: Vec2[], o: PathOptions): Vec2[] {
  const ax = o.outer * o.squash
  const ay = o.outer
  return points.map((p) => ({
    x: Math.min(o.cx + ax, Math.max(o.cx - ax, p.x)),
    y: Math.min(o.cy + ay, Math.max(o.cy - ay, p.y)),
  }))
}

/**
 * Soft square wave. tanh flattens the sine's peaks: on the serpentine it
 * lengthens the horizontal runs and shortens the turns, and on the figure
 * eight it fattens the lobes instead of leaving them pointed.
 */
function flatten(s: number, k: number): number {
  return dtanh(k * s) / dtanh(k)
}

/** Spiral from the outside in. The classic marble-shooter layout. */
export function spiralPath(
  cx: number,
  cy: number,
  opts: { turns?: number; outer?: number; inner?: number; squash?: number; steps?: number } = {},
): LevelPath {
  const { turns = 2.45, outer = 300, inner = 104, squash = 1.34, steps = 720 } = opts

  const points: Vec2[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const angle = t * D_PI * 2 * turns - D_PI / 2
    const radius = outer + (inner - outer) * t
    points.push({
      x: cx + dcos(angle) * radius * squash,
      y: cy + dsin(angle) * radius,
    })
  }
  return build(points)
}

/**
 * One continuous track that spirals in, turns at the centre and spirals out.
 *
 * The return arm turns the opposite way and opens with the SAME pitch as
 * the inbound arm, so the two arms pass exactly between each other and
 * never cross. A return arm turning the same way sooner or later cuts the
 * inbound arm (tried: marbles overlapped). The U-turn at the centre has a
 * radius of half the half-turn gap; it is placed at the bottom of the board
 * so the area above, where the frog sits, stays clear.
 */
function doubleSpiralPath(o: PathOptions): Vec2[] {
  const rOut = 0.98
  const rMid = 0.3
  const turnsIn = 1.5
  const gap = (rOut - rMid) / turnsIn
  const turnsOut = 1.0
  const start = -D_PI / 2
  const endAngle = start + D_PI * 2 * turnsIn

  const raw: Vec2[] = []
  const inSteps = Math.round(RAW * 0.55)
  for (let i = 0; i <= inSteps; i++) {
    const u = (i / inSteps) * turnsIn
    raw.push(place(o, start + D_PI * 2 * u, (rOut - gap * u) * o.outer))
  }

  // U-turn at the centre: a half circle of radius gap/4 that joins the
  // inbound arm to the return arm, offset by half a turn's gap.
  const hub = gap / 4
  const ur = { x: dcos(endAngle), y: dsin(endAngle) }
  const ut = { x: -dsin(endAngle), y: dcos(endAngle) }
  const cxr = (rMid + hub) * ur.x
  const cyr = (rMid + hub) * ur.y
  const hubSteps = Math.round(RAW * 0.05)
  for (let i = 1; i <= hubSteps; i++) {
    const w = (i / hubSteps) * D_PI
    const dx = -dcos(w) * ur.x + dsin(w) * ut.x
    const dy = -dcos(w) * ur.y + dsin(w) * ut.y
    raw.push({
      x: o.cx + (cxr + hub * dx) * o.outer * o.squash,
      y: o.cy + (cyr + hub * dy) * o.outer,
    })
  }

  const outSteps = Math.round(RAW * 0.4)
  for (let i = 1; i <= outSteps; i++) {
    const v = (i / outSteps) * turnsOut
    raw.push(place(o, endAngle - D_PI * 2 * v, (rMid + gap / 2 + gap * v) * o.outer))
  }
  return resample(raw, STEPS)
}

/**
 * Serpentine running from top to bottom.
 *
 * The number of bends depends on the board aspect: on a narrow (portrait)
 * board the horizontal runs are shorter, so the track is too; one or two
 * extra bends keep its length in the same band as the other tables.
 *
 * The phase is shifted so the curve reaches a horizontal extreme at the
 * shooter's height (cy - outer * 0.2); otherwise the S's middle crossing
 * ran right over the frog.
 */
function serpentinePath(o: PathOptions): Vec2[] {
  const waves = Math.min(2.8, Math.max(2, 2 + 0.4 / o.squash))
  const ax = o.outer * o.squash * 0.94
  const top = -o.outer * 0.94
  const span = o.outer * 1.88

  // The t that lands on the shooter's height (y = cy - 0.2 * outer).
  const tShooter = (-0.2 * o.outer - top) / span
  const phase = D_PI / 2 - D_PI * 2 * waves * tShooter

  const raw = sample(RAW, (t) => ({
    x: o.cx + ax * flatten(dsin(D_PI * 2 * waves * t + phase), 1.45),
    y: o.cy + top + span * t,
  }))
  return resample(raw, STEPS)
}

/**
 * Lying figure eight: two nested loops.
 *
 * A single-loop eight gives half a spiral's length (its horizontal and
 * vertical travel are bounded by the box), so the curve shrinks and runs a
 * second loop. The centre drifts down over the loop so the crossing points
 * do not stack and none of them lands where the frog sits.
 *
 * The Gerono curve's pointed lobes are fattened with tanh; otherwise the
 * track turns into two thin tongues in the middle.
 */
function figureEightPath(o: PathOptions): Vec2[] {
  const laps = 2
  const raw = sample(RAW, (t) => {
    const a = D_PI * 2 * laps * t - D_PI / 2
    const ax = o.outer * o.squash * (0.97 - 0.5 * t)
    const ay = o.outer * (0.58 - 0.24 * t)
    const yc = o.outer * (0.16 + 0.34 * t)
    return {
      x: o.cx + ax * flatten(dsin(a), 1.5),
      y: o.cy + yc + ay * dsin(a * 2),
    }
  })
  return resample(raw, STEPS)
}

/**
 * Rounded rectangular loops that shrink inwards.
 *
 * A superellipse: lowering the exponent pushes the ellipse towards a
 * rectangle while the corners stay differentiable, so unlike a polyline the
 * marbles turn the corners without snagging. Sampled by angle the corner
 * spacing grows tenfold, so the output is redistributed by arc length.
 */
function labyrinthPath(o: PathOptions): Vec2[] {
  const turnsL = 2.15
  const exponent = 0.42
  const shrinkTo = 0.4

  const raw = sample(RAW, (t) => {
    const a = t * D_PI * 2 * turnsL - D_PI / 2
    const s = (1 - (1 - shrinkTo) * t) * 0.97
    const c = dcos(a)
    const n = dsin(a)
    return {
      x: o.cx + Math.sign(c) * dpowAbs(c, exponent) * o.outer * o.squash * s,
      y: o.cy + Math.sign(n) * dpowAbs(n, exponent) * o.outer * s,
    }
  })
  return resample(raw, STEPS)
}

/**
 * One big ellipse whose tail finally curls inwards into a small ring.
 *
 * Unlike the spiral, most of the track keeps a constant radius: the player
 * watches the same circle for a long time. The curl drops fast at first (a
 * squared transition); otherwise it grazed the ring a second time and ran
 * over itself.
 */
function loopPath(o: PathOptions): Vec2[] {
  const rRing = 0.95
  const rEnd = 0.44
  const ring = 0.9
  const curl = 0.75
  const tail = 0.45
  const total = ring + curl + tail

  const raw = sample(RAW, (t) => {
    const turned = t * total
    let radius = rRing
    if (turned > ring + curl) radius = rEnd
    else if (turned > ring) {
      const u = (turned - ring) / curl
      radius = rRing - (rRing - rEnd) * (1 - (1 - u) * (1 - u) * (1 - u))
    }
    return place(o, turned * D_PI * 2 - D_PI / 2, radius * o.outer)
  })
  return resample(raw, STEPS)
}

/** Turns a level's track kind into geometry. */
export function buildLevelPath(kind: PathKind, o: PathOptions): LevelPath {
  switch (kind) {
    case 'doubleSpiral':
      return build(clampToBox(doubleSpiralPath(o), o))
    case 'serpentine':
      return build(clampToBox(serpentinePath(o), o))
    case 'figureEight':
      return build(clampToBox(figureEightPath(o), o))
    case 'labyrinth':
      return build(clampToBox(labyrinthPath(o), o))
    case 'loop':
      return build(clampToBox(loopPath(o), o))
    case 'spiral':
    default:
      return spiralPath(o.cx, o.cy, {
        outer: o.outer,
        inner: o.inner,
        squash: o.squash,
        turns: o.turns,
      })
  }
}

/**
 * Twin-track levels: two spirals side by side (landscape) or one above the
 * other (portrait), each ending in its own hole, with the frog in the gap
 * between them. `gap` is the clearance kept free around the frog.
 *
 * The second spiral turns the other way, so the board reads as a mirrored
 * pair rather than a copy.
 */
export function buildTwinPaths(o: PathOptions, gap: number): [LevelPath, LevelPath] {
  const halfW = o.outer * o.squash
  const halfH = o.outer
  const wide = halfW >= halfH
  const make = (side: -1 | 1): LevelPath => {
    let cx = o.cx
    let cy = o.cy
    let rx: number
    let ry: number
    if (wide) {
      rx = (halfW - gap / 2) / 2
      ry = halfH
      cx = o.cx + side * (gap / 2 + rx)
    } else {
      rx = halfW
      ry = (halfH - gap / 2) / 2
      cy = o.cy + side * (gap / 2 + ry)
    }
    const outer = ry
    const squash = rx / ry
    const turns = 1.7
    const inner = outer * 0.34
    const raw = sample(RAW, (t) => {
      const angle = side * (t * D_PI * 2 * turns) - D_PI / 2
      const radius = outer + (inner - outer) * t
      return { x: cx + dcos(angle) * radius * squash, y: cy + dsin(angle) * radius }
    })
    return build(resample(raw, Math.round(STEPS * 0.7)))
  }
  return [make(-1), make(1)]
}

/** Outer radius of the canonical board (BALANCE distances are at this scale). */
export const CANON_OUTER = 244

/**
 * The board's aspect ×32 — ONE value for every screen (61/32 ≈ 1.9, the
 * desktop board). It used to follow the player's screen, and a portrait
 * phone got tracks up to half as long (twin levels became unwinnable, the
 * Daily Tomb was not the same board for everyone). Now every device plays
 * the same board; the view scales it, and turns it by 90° on a portrait
 * screen (src/game/simView.ts).
 */
export const CANON_SQUASH32 = 61

/** The canonical board: identical on every device. */
export function canonicalOptions(): PathOptions {
  return { cx: 0, cy: 0, outer: CANON_OUTER, inner: CANON_OUTER * 0.4, squash: CANON_SQUASH32 / 32, turns: 2.45 }
}

/** The frog sits a fifth of the radius above the board's centre. */
export const FROG_OFFSET_Y = -CANON_OUTER * 0.2
