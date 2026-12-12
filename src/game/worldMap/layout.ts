/**
 * World map geometry, engine-free: where the ten level stops and the chest
 * sit inside the map rectangle, and the smooth road through them.
 */

export interface Pt {
  x: number
  y: number
}

export interface MapRect {
  x: number
  y: number
  w: number
  h: number
}

/** Portrait maps wind top→bottom, landscape maps left→right. */
export function isPortraitMap(r: MapRect): boolean {
  return r.h > r.w * 0.9
}

/**
 * `n` stops (ten levels + the chest = 11) on a serpentine through `r`.
 * Deterministic per chapter: the phase shifts so pages don't all look alike.
 */
export function mapStops(r: MapRect, n: number, chapter: number): Pt[] {
  const out: Pt[] = []
  const portrait = isPortraitMap(r)
  const phase = ((chapter * 0.37) % 1) * Math.PI * 0.6
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1)
    const wave = Math.sin(t * Math.PI * 2.4 + 0.5 + phase)
    // A second, slower wave keeps the trail from looking like a pure sine.
    const drift = Math.sin(t * Math.PI * 1.1 + chapter) * 0.25
    if (portrait) {
      out.push({ x: r.x + r.w * (0.5 + (wave * 0.75 + drift * 0.5) * 0.34), y: r.y + r.h * (0.07 + t * 0.86) })
    } else {
      out.push({ x: r.x + r.w * (0.06 + t * 0.88), y: r.y + r.h * (0.5 + (wave * 0.75 + drift * 0.5) * 0.42) })
    }
  }
  return out
}

/** Centripetal-ish Catmull-Rom through `pts`, `per` samples per segment. */
export function smoothPath(pts: readonly Pt[], per = 16): Pt[] {
  if (pts.length < 2) return pts.slice()
  const out: Pt[] = []
  const at = (i: number): Pt => pts[Math.max(0, Math.min(pts.length - 1, i))]
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = at(i - 1)
    const p1 = at(i)
    const p2 = at(i + 1)
    const p3 = at(i + 2)
    for (let s = 0; s < per; s++) {
      const t = s / per
      const t2 = t * t
      const t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) })
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

/** Node diameter that fits the spacing between stops. */
export function nodeSize(stops: readonly Pt[], ui: number): number {
  let step = Infinity
  for (let i = 1; i < stops.length; i++) step = Math.min(step, Math.hypot(stops[i].x - stops[i - 1].x, stops[i].y - stops[i - 1].y))
  if (!Number.isFinite(step)) step = 80 * ui
  return Math.max(34 * ui, Math.min(84 * ui, step * 0.66))
}

/**
 * Page swipe decision: where to settle after a drag of `dx` px (negative =
 * dragged left = next page) with release velocity `vx` px/ms.
 */
export function settlePage(current: number, dx: number, vx: number, pageW: number, pages: number): number {
  let next = current
  if (dx < -pageW * 0.18 || vx < -0.45) next = current + 1
  else if (dx > pageW * 0.18 || vx > 0.45) next = current - 1
  return Math.max(0, Math.min(pages - 1, next))
}
