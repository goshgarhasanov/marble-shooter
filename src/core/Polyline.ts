import type { PathGeometry, Vec2 } from './types'

/**
 * Builds an arc-length parameterised path from densely sampled points.
 *
 * Why: on bezier/spline curves the parameter `t` is NOT proportional to arc
 * length; in tight parts of the curve the same `t` step covers less
 * distance. Chain marbles must sit at a fixed spacing, so we work with real
 * distance through a cumulative distance table.
 *
 * Shared by the sim and the server replay (keep it deterministic). The
 * `*Into` variants write into a caller's vector so hot render paths
 * allocate nothing per frame.
 */
export class Polyline implements PathGeometry {
  private readonly pts: Vec2[]
  /** cum[i] = arc length from the start to pts[i]. */
  private readonly cum: Float64Array
  readonly length: number

  constructor(points: readonly Vec2[]) {
    if (points.length < 2) throw new Error('Polyline en az 2 nokta ister')

    this.pts = points.map((p) => ({ x: p.x, y: p.y }))
    this.cum = new Float64Array(this.pts.length)
    for (let i = 1; i < this.pts.length; i++) {
      const dx = this.pts[i].x - this.pts[i - 1].x
      const dy = this.pts[i].y - this.pts[i - 1].y
      this.cum[i] = this.cum[i - 1] + Math.sqrt(dx * dx + dy * dy)
    }
    this.length = this.cum[this.cum.length - 1]
  }

  /** Result of the last `locate` (no object per call: it runs per marble per frame). */
  private lo = 0
  private hi = 1
  private t = 0

  /** Finds the piece containing distance `d` and the fraction within it (-> lo, hi, t). */
  private locate(d: number): void {
    const target = d < 0 ? 0 : d > this.length ? this.length : d

    let lo = 0
    let hi = this.cum.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (this.cum[mid] <= target) lo = mid
      else hi = mid
    }

    const span = this.cum[hi] - this.cum[lo]
    this.lo = lo
    this.hi = hi
    this.t = span > 0 ? (target - this.cum[lo]) / span : 0
  }

  pointAt(d: number): Vec2 {
    return this.pointAtInto(d, { x: 0, y: 0 })
  }

  /** `pointAt` written into `out` (render loops reuse one object). */
  pointAtInto(d: number, out: Vec2): Vec2 {
    this.locate(d)
    const a = this.pts[this.lo]
    const b = this.pts[this.hi]
    const t = this.t
    out.x = a.x + (b.x - a.x) * t
    out.y = a.y + (b.y - a.y) * t
    return out
  }

  /**
   * Approximate shortest distance from a point to the path.
   *
   * Used for gap-shot detection: if a shot crossed over the track without
   * touching any marble, it went through the gap there. `step` thins the
   * sampling, which matters because this is called every frame.
   */
  distanceTo(p: Vec2, step = 4): number {
    let best = Number.POSITIVE_INFINITY
    for (let i = 0; i < this.pts.length; i += step) {
      const dx = p.x - this.pts[i].x
      const dy = p.y - this.pts[i].y
      const dist = dx * dx + dy * dy
      if (dist < best) best = dist
    }
    return Math.sqrt(best)
  }

  tangentAt(d: number): Vec2 {
    return this.tangentAtInto(d, { x: 0, y: 0 })
  }

  /** `tangentAt` written into `out`. */
  tangentAtInto(d: number, out: Vec2): Vec2 {
    this.locate(d)
    const dx = this.pts[this.hi].x - this.pts[this.lo].x
    const dy = this.pts[this.hi].y - this.pts[this.lo].y
    const len = Math.sqrt(dx * dx + dy * dy) || 1
    out.x = dx / len
    out.y = dy / len
    return out
  }
}
