/**
 * Canvas painting toolkit for the level scenery.
 *
 * Engine-free: every helper takes a 2D context and draws in that canvas's
 * own pixels. Painters work in proportions of the canvas (`w`, `h`, `u`), so
 * the same scene paints at half resolution for the soft far layer and at
 * full device resolution for the sharp near layer.
 */

export const TAU = Math.PI * 2

export type Ctx = CanvasRenderingContext2D

/** Deterministic random numbers: the same level always paints the same. */
export function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1
  return () => {
    s ^= s << 13
    s >>>= 0
    s ^= s >>> 17
    s ^= s << 5
    s >>>= 0
    return s / 4294967296
  }
}

export const ch = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255]

export function css(c: number, a = 1): string {
  const [r, g, b] = ch(c)
  return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a.toFixed(3)})`
}

export function mix(a: number, b: number, t: number): number {
  const [ar, ag, ab] = ch(a)
  const [br, bg, bb] = ch(b)
  const k = Math.min(1, Math.max(0, t))
  return (
    (Math.round(ar + (br - ar) * k) << 16) |
    (Math.round(ag + (bg - ag) * k) << 8) |
    Math.round(ab + (bb - ab) * k)
  )
}

/** Multiplies brightness: 0.5 = half as bright, 1.3 = brighter. */
export function shade(c: number, f: number): number {
  const [r, g, b] = ch(c)
  const s = (v: number) => Math.min(255, Math.max(0, Math.round(v * f)))
  return (s(r) << 16) | (s(g) << 8) | s(b)
}

/** Scene mood: one of the five variants of an archetype. */
export interface Mood {
  /** Sky (or water) gradient: top, middle, horizon. */
  sky: [number, number, number]
  /** Nearest silhouette colour; farther layers fade towards the horizon. */
  ground: number
  /** Key light: moon, sun, fire, glow. Rims and highlights use it. */
  light: number
  /** Sun or moon in the sky, and where (0..1 of width). */
  orb?: { kind: 'moon' | 'sun' | 'planet'; x: number; y: number; r: number; color?: number }
  /** Star density 0..1. */
  stars?: number
  /** Extra living weather (or other life) for this variant. */
  weather?: Life[]
  /** Seed tweak so variants of one archetype lay out differently. */
  seed: number
  /** Colour that far layers fade into; defaults to the horizon colour. */
  haze?: number
  /** Extra colours for props (crystals, corals, candy, aurora...). */
  accents?: number[]
}

export type Weather = 'rain' | 'snow' | 'fog' | 'lightning' | 'ash' | 'dust' | 'leaves' | 'fireflies' | 'stars'

export interface Painter {
  ctx: Ctx
  w: number
  h: number
  /** min(w, h): the unit for sizes, so shapes stay round on any aspect. */
  u: number
  r: () => number
  mood: Mood
  /** Records a point where living effects attach (in this canvas's pixels). */
  anchor(kind: AnchorKind, x: number, y: number, size: number, color?: number): void
}

/**
 * Where a living effect sits on the painting:
 * fire (flame + flicker), glow (slow pulse), blink (beacon), smoke (plume),
 * gear (turning wheel), kelp (swaying frond), beam (sweeping light),
 * fall (waterfall spray), lava (bubbling pool), ferry (a lane where ferries
 * cross), troika (a road where a lit sleigh passes), flame (an LED flame
 * facade, `size` = tower height).
 */
export type AnchorKind = 'fire' | 'glow' | 'blink' | 'smoke' | 'gear' | 'kelp' | 'beam' | 'fall' | 'lava' | 'ferry' | 'troika' | 'flame'

/** Animated life that does not need an anchor. */
export type Life =
  | 'embers'
  | 'bubbles'
  | 'fish'
  | 'bats'
  | 'ghosts'
  | 'jellyfish'
  | 'godrays'
  | 'birds'
  | 'petals'
  | 'spores'
  | 'sparkles'
  | 'aurora'
  | 'clouds'
  | 'shooting'
  | 'glints'
  | 'steam'
  | 'seagulls'
  | 'fireworks'
  | Weather

export interface Archetype {
  /** Track/frog palette (contrast-measured in theme.ts) that suits the scene. */
  track: 'temple' | 'jungle' | 'ice' | 'volcano' | 'dusk' | 'abyss'
  moods: Mood[]
  /** Sky and far layers, painted at half resolution (soft, distant). */
  back(p: Painter): void
  /** Near silhouettes on a transparent layer at full resolution. */
  front(p: Painter): void
  life: Life[]
}

/** Colour of a silhouette `depth` layers back (0 = nearest). */
export function layerColor(m: Mood, depth: number): number {
  return mix(m.ground, m.haze ?? m.sky[2], Math.min(0.85, depth * 0.24))
}

// ------------------------------------------------------------------ sky

export function paintSky(p: Painter, bottom = p.h): void {
  const { ctx, w, mood } = p
  const g = ctx.createLinearGradient(0, 0, 0, bottom)
  g.addColorStop(0, css(mood.sky[0]))
  g.addColorStop(0.55, css(mood.sky[1]))
  g.addColorStop(1, css(mood.sky[2]))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, p.h)
}

export function paintStars(p: Painter, density: number, maxY = p.h * 0.6): void {
  const { ctx, w, r } = p
  const n = Math.round(((w * maxY) / 2600) * density)
  for (let i = 0; i < n; i++) {
    const y = r() * maxY
    const a = (0.25 + r() * 0.75) * (1 - (y / maxY) * 0.7)
    const s = r() < 0.06 ? 2.2 : 0.6 + r() * 1.1
    ctx.fillStyle = `rgba(255,${235 + Math.round(r() * 20)},${215 + Math.round(r() * 40)},${a.toFixed(2)})`
    ctx.beginPath()
    ctx.arc(r() * w, y, (s * p.u) / 900, 0, TAU)
    ctx.fill()
  }
  // A faint milky band.
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 26; i++) {
    const t = i / 25
    const x = w * (0.05 + t * 0.9)
    const y = maxY * (0.15 + 0.5 * t + Math.sin(t * 5) * 0.05)
    const rad = p.u * (0.08 + r() * 0.08)
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(0, `rgba(170,170,230,${(0.035 * density).toFixed(3)})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  ctx.restore()
}

export function glow(ctx: Ctx, x: number, y: number, rad: number, color: number, a: number): void {
  if (rad <= 0) return
  const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
  g.addColorStop(0, css(color, a))
  g.addColorStop(0.4, css(color, a * 0.4))
  g.addColorStop(1, css(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
}

export function paintOrb(p: Painter): void {
  const o = p.mood.orb
  if (!o) return
  const { ctx, w, h, u } = p
  const x = w * o.x
  const y = h * o.y
  const rad = u * o.r
  const color = o.color ?? p.mood.light
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, x, y, rad * (o.kind === 'sun' ? 7 : 5), color, o.kind === 'sun' ? 0.5 : 0.28)
  ctx.restore()
  if (o.kind === 'planet') {
    planet(ctx, x, y, rad, color, p.mood.sky[0])
    return
  }
  const body = ctx.createRadialGradient(x - rad * 0.3, y - rad * 0.3, rad * 0.1, x, y, rad)
  body.addColorStop(0, css(mix(color, 0xffffff, 0.75)))
  body.addColorStop(0.7, css(mix(color, 0xffffff, 0.35)))
  body.addColorStop(1, css(color))
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(x, y, rad, 0, TAU)
  ctx.fill()
  if (o.kind === 'moon') {
    // Maria: soft darker patches.
    ctx.save()
    ctx.clip()
    for (const [dx, dy, s] of [
      [-0.3, -0.15, 0.32],
      [0.25, 0.2, 0.24],
      [0.05, -0.4, 0.16],
      [-0.1, 0.42, 0.2],
    ] as const) {
      ctx.fillStyle = css(shade(color, 0.72), 0.35)
      ctx.beginPath()
      ctx.arc(x + dx * rad, y + dy * rad, s * rad, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }
}

export function planet(ctx: Ctx, x: number, y: number, rad: number, color: number, shadow: number): void {
  const g = ctx.createRadialGradient(x - rad * 0.4, y - rad * 0.4, rad * 0.1, x, y, rad)
  g.addColorStop(0, css(mix(color, 0xffffff, 0.4)))
  g.addColorStop(0.6, css(color))
  g.addColorStop(1, css(mix(color, shadow, 0.8)))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, rad, 0, TAU)
  ctx.fill()
  ctx.save()
  ctx.clip()
  for (let i = -4; i <= 4; i++) {
    ctx.fillStyle = css(i % 2 ? shade(color, 0.8) : mix(color, 0xffffff, 0.2), 0.25)
    ctx.fillRect(x - rad, y + (i * rad) / 4.5, rad * 2, rad / 9)
  }
  ctx.restore()
  // Ring.
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.35)
  ctx.scale(1, 0.24)
  ctx.lineWidth = rad * 0.5
  ctx.strokeStyle = css(mix(color, 0xffffff, 0.5), 0.45)
  ctx.beginPath()
  ctx.arc(0, 0, rad * 1.75, Math.PI * 1.02, Math.PI * 1.98, true)
  ctx.stroke()
  ctx.restore()
}

// ------------------------------------------------------------ landforms

/** Rolling or jagged ridge line filled to the bottom. */
export function ridge(
  p: Painter,
  baseY: number,
  amp: number,
  color: number,
  opts: { jag?: number; freq?: number; light?: number; seed?: number } = {},
): void {
  const { ctx, w, h } = p
  const r = rng((opts.seed ?? 1) * 97 + p.mood.seed)
  const freq = opts.freq ?? 1
  const jag = opts.jag ?? 0.15
  const ph = [r() * TAU, r() * TAU, r() * TAU]
  const step = Math.max(2, w / 260)
  const pts: Array<[number, number]> = []
  for (let x = -step; x <= w + step; x += step) {
    const t = (x / w) * freq
    let y =
      Math.sin(t * 3.1 + ph[0]) * 0.5 +
      Math.sin(t * 7.3 + ph[1]) * 0.28 +
      Math.sin(t * 17 + ph[2]) * 0.12 * (1 + jag * 4)
    y += (r() - 0.5) * jag
    pts.push([x, baseY - (y * 0.5 + 0.5) * amp])
  }
  ctx.beginPath()
  ctx.moveTo(-step, h + 2)
  for (const [x, y] of pts) ctx.lineTo(x, y)
  ctx.lineTo(w + step, h + 2)
  ctx.closePath()
  const g = ctx.createLinearGradient(0, baseY - amp, 0, h)
  g.addColorStop(0, css(mix(color, p.mood.light, opts.light ?? 0.12)))
  g.addColorStop(0.35, css(color))
  g.addColorStop(1, css(shade(color, 0.7)))
  ctx.fillStyle = g
  ctx.fill()
  // Rim light along the crest.
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.strokeStyle = css(p.mood.light, 0.12)
  ctx.lineWidth = Math.max(1, p.u / 400)
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.stroke()
  ctx.restore()
}

/** Pointy mountain range with snow caps or lit faces. */
export function mountains(
  p: Painter,
  baseY: number,
  height: number,
  color: number,
  opts: { peaks?: number; snow?: number; seed?: number } = {},
): void {
  const { ctx, w, h } = p
  const r = rng((opts.seed ?? 3) * 131 + p.mood.seed)
  const n = opts.peaks ?? 5
  const peaks: Array<[number, number]> = []
  for (let i = 0; i <= n; i++) {
    peaks.push([(w * (i + 0.2 + r() * 0.6)) / n - w * 0.08, baseY - height * (0.45 + r() * 0.55)])
  }
  ctx.beginPath()
  ctx.moveTo(-10, h)
  ctx.lineTo(-10, baseY - height * 0.2)
  const outline: Array<[number, number]> = [[-10, baseY - height * 0.2]]
  for (let i = 0; i < peaks.length; i++) {
    const [px, py] = peaks[i]
    const next = peaks[i + 1]
    outline.push([px, py])
    if (next) {
      const vx = (px + next[0]) / 2 + (r() - 0.5) * w * 0.03
      const vy = Math.max(py, next[1]) + height * (0.15 + r() * 0.25)
      // Small notches on the way down.
      outline.push([(px + vx) / 2, (py + vy) / 2 - height * 0.04 * r()])
      outline.push([vx, vy])
    }
  }
  outline.push([w + 10, baseY - height * 0.25])
  for (const [x, y] of outline) ctx.lineTo(x, y)
  ctx.lineTo(w + 10, h)
  ctx.closePath()
  const g = ctx.createLinearGradient(0, baseY - height, 0, baseY + height * 0.3)
  g.addColorStop(0, css(mix(color, p.mood.light, 0.18)))
  g.addColorStop(1, css(shade(color, 0.8)))
  ctx.fillStyle = g
  ctx.fill()
  // Shadow faces: right side of each peak.
  ctx.save()
  ctx.clip()
  for (const [px, py] of peaks) {
    ctx.fillStyle = css(shade(color, 0.55), 0.45)
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px + height * 0.9, baseY + 4)
    ctx.lineTo(px + height * 0.05, baseY + 4)
    ctx.closePath()
    ctx.fill()
    if (opts.snow) {
      ctx.fillStyle = css(mix(0xffffff, p.mood.light, 0.3), opts.snow)
      ctx.beginPath()
      ctx.moveTo(px, py)
      const sh = height * 0.22
      ctx.lineTo(px - sh * 0.8, py + sh)
      ctx.lineTo(px - sh * 0.3, py + sh * 0.8)
      ctx.lineTo(px, py + sh * 1.1)
      ctx.lineTo(px + sh * 0.35, py + sh * 0.75)
      ctx.lineTo(px + sh * 0.8, py + sh)
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.restore()
}

/** Horizontal band of haze between silhouette layers. */
export function haze(p: Painter, y: number, thick: number, color: number, a: number): void {
  const { ctx, w } = p
  const g = ctx.createLinearGradient(0, y - thick, 0, y + thick)
  g.addColorStop(0, css(color, 0))
  g.addColorStop(0.5, css(color, a))
  g.addColorStop(1, css(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(0, y - thick, w, thick * 2)
}

/** Soft cloud made of overlapping puffs. */
export function cloud(ctx: Ctx, x: number, y: number, s: number, color: number, a: number, r: () => number): void {
  for (let i = 0; i < 9; i++) {
    const cx = x + (r() - 0.5) * s * 2.2
    const cy = y + (r() - 0.5) * s * 0.4
    const rad = s * (0.35 + r() * 0.45)
    glow(ctx, cx, cy, rad, color, a)
  }
}

/** Light shafts from above (sun through water, cave openings, clouds). */
export function shafts(p: Painter, x: number, color: number, a: number, count = 6, spread = 0.5): void {
  const { ctx, w, h, r } = p
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < count; i++) {
    const x0 = x + (r() - 0.5) * w * spread * 0.5
    const wid = w * (0.02 + r() * 0.05)
    const tilt = (r() - 0.3) * w * 0.25
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, css(color, a * (0.5 + r() * 0.5)))
    g.addColorStop(0.8, css(color, 0))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(x0, -5)
    ctx.lineTo(x0 + wid, -5)
    ctx.lineTo(x0 + wid * 2.6 + tilt, h)
    ctx.lineTo(x0 + tilt, h)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/**
 * Fills the current path with `base`, then washes it from the lit side so
 * every prop reads as a solid with a light source, not a cut-out.
 */
export function litFill(
  ctx: Ctx,
  base: number,
  light: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  strength = 0.35,
): void {
  ctx.fillStyle = css(base)
  ctx.fill()
  const g = ctx.createLinearGradient(x0, y0, x1, y1)
  g.addColorStop(0, css(light, strength))
  g.addColorStop(0.5, css(light, strength * 0.15))
  g.addColorStop(1, css(0x000000, 0.25))
  ctx.fillStyle = g
  ctx.fill()
}

// ------------------------------------------------------------- vegetation

export function deadTree(ctx: Ctx, x: number, y: number, h: number, color: number, r: () => number): void {
  ctx.strokeStyle = css(color)
  ctx.lineCap = 'round'
  const branch = (bx: number, by: number, len: number, ang: number, wid: number, depth: number): void => {
    const ex = bx + Math.cos(ang) * len
    const ey = by + Math.sin(ang) * len
    ctx.lineWidth = wid
    ctx.beginPath()
    ctx.moveTo(bx, by)
    ctx.quadraticCurveTo(
      (bx + ex) / 2 + (r() - 0.5) * len * 0.3,
      (by + ey) / 2 + (r() - 0.5) * len * 0.3,
      ex,
      ey,
    )
    ctx.stroke()
    if (depth <= 0) return
    const kids = 2 + (r() < 0.35 ? 1 : 0)
    for (let i = 0; i < kids; i++) {
      branch(ex, ey, len * (0.55 + r() * 0.2), ang + (r() - 0.5) * 1.5, wid * 0.62, depth - 1)
    }
  }
  // Trunk flare.
  ctx.fillStyle = css(color)
  ctx.beginPath()
  ctx.moveTo(x - h * 0.08, y)
  ctx.quadraticCurveTo(x - h * 0.03, y - h * 0.1, x - h * 0.025, y - h * 0.3)
  ctx.lineTo(x + h * 0.025, y - h * 0.3)
  ctx.quadraticCurveTo(x + h * 0.03, y - h * 0.1, x + h * 0.09, y)
  ctx.closePath()
  ctx.fill()
  branch(x, y - h * 0.25, h * 0.32, -Math.PI / 2 + (r() - 0.5) * 0.3, h * 0.05, 4)
}

export function pine(ctx: Ctx, x: number, y: number, h: number, color: number, snow = 0, light = 0xffffff): void {
  const tiers = 5
  ctx.fillStyle = css(shade(color, 0.7))
  ctx.fillRect(x - h * 0.025, y - h * 0.15, h * 0.05, h * 0.15)
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers
    const top = y - h * (0.32 + t * 0.68) - h * 0.1
    const bot = y - h * (0.1 + t * 0.62)
    const half = h * (0.3 - t * 0.045)
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x - half, bot)
    ctx.quadraticCurveTo(x, bot - h * 0.04, x + half, bot)
    ctx.closePath()
    litFill(ctx, color, light, x - half, top, x + half, bot, 0.25)
    if (snow) {
      ctx.fillStyle = css(0xf4fbff, snow)
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x - half * 0.55, top + (bot - top) * 0.55)
      ctx.quadraticCurveTo(x, top + (bot - top) * 0.4, x + half * 0.3, top + (bot - top) * 0.5)
      ctx.closePath()
      ctx.fill()
    }
  }
}

export function palm(ctx: Ctx, x: number, y: number, h: number, color: number, lean: number, r: () => number): void {
  const tx = x + lean * h
  const ty = y - h
  ctx.strokeStyle = css(color)
  ctx.lineCap = 'round'
  ctx.lineWidth = h * 0.05
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.quadraticCurveTo(x + lean * h * 0.1, y - h * 0.6, tx, ty)
  ctx.stroke()
  // Trunk rings.
  ctx.strokeStyle = css(shade(color, 0.6))
  ctx.lineWidth = h * 0.008
  for (let i = 1; i < 12; i++) {
    const t = i / 12
    const px = x + (tx - x) * t * t + lean * h * 0.1 * (1 - t) * t * 2
    const py = y + (ty - y) * t
    ctx.beginPath()
    ctx.moveTo(px - h * 0.025, py)
    ctx.lineTo(px + h * 0.025, py + h * 0.005)
    ctx.stroke()
  }
  ctx.fillStyle = css(color)
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + (i / 7 - 0.5) * 3.6 + (r() - 0.5) * 0.3
    const len = h * (0.38 + r() * 0.12)
    const ex = tx + Math.cos(a) * len
    const ey = ty + Math.sin(a) * len * 0.6 + len * 0.25
    const nx = -Math.sin(a) * h * 0.05
    const ny = Math.cos(a) * h * 0.05
    ctx.beginPath()
    ctx.moveTo(tx, ty)
    ctx.quadraticCurveTo((tx + ex) / 2 + nx, (ty + ey) / 2 - h * 0.12 + ny, ex, ey)
    ctx.quadraticCurveTo((tx + ex) / 2 - nx, (ty + ey) / 2 - h * 0.06 - ny, tx, ty)
    ctx.fill()
  }
}

/** Round broadleaf tree / bush: a cluster of shaded blobs. */
export function bushTree(
  ctx: Ctx,
  x: number,
  y: number,
  h: number,
  color: number,
  light: number,
  r: () => number,
  trunk = true,
  blossom?: number,
): void {
  if (trunk) {
    ctx.fillStyle = css(shade(color, 0.6))
    ctx.beginPath()
    ctx.moveTo(x - h * 0.05, y)
    ctx.lineTo(x - h * 0.025, y - h * 0.55)
    ctx.lineTo(x + h * 0.025, y - h * 0.55)
    ctx.lineTo(x + h * 0.06, y)
    ctx.closePath()
    ctx.fill()
  }
  const cy = y - h * (trunk ? 0.68 : 0.3)
  for (let i = 0; i < 14; i++) {
    const bx = x + (r() - 0.5) * h * 0.7
    const by = cy + (r() - 0.5) * h * 0.4
    const br = h * (0.14 + r() * 0.12)
    const tint = blossom !== undefined ? mix(color, blossom, 0.7 + r() * 0.3) : color
    const g = ctx.createRadialGradient(bx - br * 0.4, by - br * 0.5, br * 0.1, bx, by, br)
    g.addColorStop(0, css(mix(tint, light, 0.35)))
    g.addColorStop(1, css(shade(tint, 0.75)))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(bx, by, br, 0, TAU)
    ctx.fill()
  }
}

export function grassTufts(p: Painter, y: number, color: number, count: number, hgt: number): void {
  const { ctx, w, r } = p
  ctx.strokeStyle = css(color)
  ctx.lineCap = 'round'
  for (let i = 0; i < count; i++) {
    const x = r() * w
    const blades = 3 + Math.floor(r() * 4)
    for (let b = 0; b < blades; b++) {
      const hh = hgt * (0.5 + r() * 0.8)
      ctx.lineWidth = Math.max(1, hgt * 0.08)
      ctx.beginPath()
      ctx.moveTo(x + b * 2, y + r() * hgt * 0.3)
      ctx.quadraticCurveTo(x + b * 2 + (r() - 0.5) * hh * 0.6, y - hh * 0.5, x + b * 2 + (r() - 0.5) * hh, y - hh)
      ctx.stroke()
    }
  }
}

// --------------------------------------------------------------- props

export function rock(ctx: Ctx, x: number, y: number, s: number, color: number, light: number, r: () => number): void {
  ctx.beginPath()
  const n = 7
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI
    const rad = s * (0.75 + r() * 0.35)
    const px = x + Math.cos(a) * rad * 1.2
    const py = y + Math.sin(a) * rad * 0.8
    if (i) ctx.lineTo(px, py)
    else ctx.moveTo(px, py)
  }
  ctx.closePath()
  litFill(ctx, color, light, x - s, y - s, x + s, y, 0.3)
}

export function tombstone(ctx: Ctx, x: number, y: number, s: number, color: number, light: number, kind: number, tilt: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(tilt)
  ctx.beginPath()
  if (kind === 0) {
    ctx.moveTo(-s * 0.4, 0)
    ctx.lineTo(-s * 0.4, -s * 0.7)
    ctx.arc(0, -s * 0.7, s * 0.4, Math.PI, 0)
    ctx.lineTo(s * 0.4, 0)
  } else if (kind === 1) {
    // Cross.
    ctx.rect(-s * 0.09, -s * 1.3, s * 0.18, s * 1.3)
    ctx.rect(-s * 0.4, -s * 1.02, s * 0.8, s * 0.17)
  } else if (kind === 2) {
    ctx.rect(-s * 0.45, -s * 0.75, s * 0.9, s * 0.75)
    ctx.moveTo(-s * 0.5, -s * 0.75)
    ctx.lineTo(0, -s * 1.0)
    ctx.lineTo(s * 0.5, -s * 0.75)
  } else {
    // Obelisk.
    ctx.moveTo(-s * 0.25, 0)
    ctx.lineTo(-s * 0.17, -s * 1.4)
    ctx.lineTo(0, -s * 1.6)
    ctx.lineTo(s * 0.17, -s * 1.4)
    ctx.lineTo(s * 0.25, 0)
  }
  ctx.closePath()
  litFill(ctx, color, light, -s * 0.5, -s * 1.2, s * 0.5, 0, 0.45)
  // Engraved line.
  if (kind === 0 || kind === 2) {
    ctx.fillStyle = css(shade(color, 0.6), 0.8)
    ctx.fillRect(-s * 0.18, -s * 0.62, s * 0.36, s * 0.05)
    ctx.fillRect(-s * 0.05, -s * 0.8, s * 0.1, s * 0.4)
  }
  ctx.restore()
}

export function column(
  ctx: Ctx,
  x: number,
  y: number,
  wid: number,
  hgt: number,
  color: number,
  light: number,
  broken: number,
): void {
  const top = y - hgt
  ctx.beginPath()
  ctx.moveTo(x - wid * 0.5, y)
  ctx.lineTo(x - wid * 0.42, top + wid * 0.3)
  if (broken > 0) {
    ctx.lineTo(x - wid * 0.2, top + wid * 0.3 - broken * wid * 0.4)
    ctx.lineTo(x + wid * 0.05, top + wid * 0.5)
    ctx.lineTo(x + wid * 0.25, top + wid * 0.1 - broken * wid * 0.6)
  }
  ctx.lineTo(x + wid * 0.42, top + wid * 0.3)
  ctx.lineTo(x + wid * 0.5, y)
  ctx.closePath()
  litFill(ctx, color, light, x - wid * 0.5, 0, x + wid * 0.5, 0, 0.4)
  // Flutes.
  ctx.strokeStyle = css(shade(color, 0.7), 0.6)
  ctx.lineWidth = Math.max(1, wid * 0.04)
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath()
    ctx.moveTo(x + i * wid * 0.16, y - wid * 0.2)
    ctx.lineTo(x + i * wid * 0.14, top + wid * 0.6)
    ctx.stroke()
  }
  // Base and capital.
  ctx.fillStyle = css(mix(color, light, 0.15))
  ctx.fillRect(x - wid * 0.65, y - wid * 0.22, wid * 1.3, wid * 0.22)
  if (!broken) {
    ctx.fillRect(x - wid * 0.7, top, wid * 1.4, wid * 0.3)
    ctx.fillStyle = css(shade(color, 0.7))
    ctx.fillRect(x - wid * 0.55, top + wid * 0.3, wid * 1.1, wid * 0.1)
  }
}

export function arch(ctx: Ctx, x: number, y: number, wid: number, hgt: number, color: number, light: number): void {
  const t = wid * 0.22
  ctx.beginPath()
  ctx.moveTo(x - wid / 2, y)
  ctx.lineTo(x - wid / 2, y - hgt + wid / 2)
  ctx.arc(x, y - hgt + wid / 2, wid / 2, Math.PI, 0)
  ctx.lineTo(x + wid / 2, y)
  ctx.lineTo(x + wid / 2 - t, y)
  ctx.lineTo(x + wid / 2 - t, y - hgt + wid / 2)
  ctx.arc(x, y - hgt + wid / 2, wid / 2 - t, 0, Math.PI, true)
  ctx.lineTo(x - wid / 2 + t, y)
  ctx.closePath()
  litFill(ctx, color, light, x - wid / 2, 0, x + wid / 2, 0, 0.35)
  // Voussoir joints.
  ctx.strokeStyle = css(shade(color, 0.55), 0.7)
  ctx.lineWidth = Math.max(1, wid * 0.012)
  for (let i = 1; i < 9; i++) {
    const a = Math.PI + (i / 9) * Math.PI
    const cx = x
    const cy = y - hgt + wid / 2
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * (wid / 2 - t), cy + Math.sin(a) * (wid / 2 - t))
    ctx.lineTo(cx + Math.cos(a) * (wid / 2), cy + Math.sin(a) * (wid / 2))
    ctx.stroke()
  }
}

/** Lit windows: a grid of small rectangles, some on. */
export function windows(
  ctx: Ctx,
  x: number,
  y: number,
  wid: number,
  hgt: number,
  cols: number,
  rows: number,
  lit: number,
  on: number,
  r: () => number,
): void {
  const cw = wid / cols
  const rh = hgt / rows
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (r() > on) continue
      const c = r() < 0.15 ? mix(lit, 0x9fd8ff, 0.6) : lit
      ctx.fillStyle = css(c, 0.55 + r() * 0.45)
      ctx.fillRect(x + i * cw + cw * 0.25, y + j * rh + rh * 0.25, cw * 0.5, rh * 0.5)
    }
  }
}

export function crystal(
  ctx: Ctx,
  x: number,
  y: number,
  hgt: number,
  wid: number,
  ang: number,
  color: number,
  light: number,
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(ang)
  // Two faces: lit left, dark right.
  ctx.beginPath()
  ctx.moveTo(-wid / 2, 0)
  ctx.lineTo(-wid / 2, -hgt * 0.8)
  ctx.lineTo(0, -hgt)
  ctx.lineTo(0, 0)
  ctx.closePath()
  const g = ctx.createLinearGradient(0, -hgt, 0, 0)
  g.addColorStop(0, css(mix(color, 0xffffff, 0.6)))
  g.addColorStop(1, css(color, 0.9))
  ctx.fillStyle = g
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, -hgt)
  ctx.lineTo(wid / 2, -hgt * 0.8)
  ctx.lineTo(wid / 2, 0)
  ctx.closePath()
  ctx.fillStyle = css(shade(color, 0.55), 0.95)
  ctx.fill()
  ctx.strokeStyle = css(mix(light, 0xffffff, 0.5), 0.55)
  ctx.lineWidth = Math.max(1, wid * 0.05)
  ctx.beginPath()
  ctx.moveTo(-wid / 2, -hgt * 0.8)
  ctx.lineTo(0, -hgt)
  ctx.lineTo(0, 0)
  ctx.stroke()
  ctx.restore()
}

export function gear(ctx: Ctx, x: number, y: number, rad: number, teeth: number, color: number, light: number): void {
  ctx.beginPath()
  for (let i = 0; i < teeth * 2; i++) {
    const a0 = (i / (teeth * 2)) * TAU
    const a1 = ((i + 1) / (teeth * 2)) * TAU
    const rr = i % 2 ? rad * 0.82 : rad
    ctx.arc(x, y, rr, a0, a1)
  }
  ctx.closePath()
  ctx.moveTo(x + rad * 0.3, y)
  ctx.arc(x, y, rad * 0.3, 0, TAU, true)
  litFill(ctx, color, light, x - rad, y - rad, x + rad, y + rad, 0.45)
  ctx.strokeStyle = css(shade(color, 0.6))
  ctx.lineWidth = rad * 0.08
  ctx.beginPath()
  ctx.arc(x, y, rad * 0.6, 0, TAU)
  ctx.stroke()
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4
    ctx.beginPath()
    ctx.moveTo(x + Math.cos(a) * rad * 0.3, y + Math.sin(a) * rad * 0.3)
    ctx.lineTo(x + Math.cos(a) * rad * 0.6, y + Math.sin(a) * rad * 0.6)
    ctx.stroke()
  }
}

/** Iron brazier on a pole; the flame itself is live (a `fire` anchor). */
export function brazier(p: Painter, x: number, y: number, s: number, color: number): void {
  const { ctx } = p
  ctx.fillStyle = css(color)
  ctx.fillRect(x - s * 0.06, y - s, s * 0.12, s)
  ctx.fillRect(x - s * 0.25, y - s * 0.04, s * 0.5, s * 0.06)
  ctx.beginPath()
  ctx.moveTo(x - s * 0.3, y - s)
  ctx.lineTo(x + s * 0.3, y - s)
  ctx.lineTo(x + s * 0.16, y - s * 0.84)
  ctx.lineTo(x - s * 0.16, y - s * 0.84)
  ctx.closePath()
  litFill(ctx, color, p.mood.light, x - s * 0.3, 0, x + s * 0.3, 0, 0.4)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, x, y - s * 1.05, s * 0.9, 0xff8a2a, 0.35)
  ctx.restore()
  p.anchor('fire', x, y - s * 1.02, s * 0.5)
}

/** Paper/stone lantern with a warm glow. */
export function lantern(p: Painter, x: number, y: number, s: number, color: number, lit: number): void {
  const { ctx } = p
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, x, y, s * 2.2, lit, 0.35)
  ctx.restore()
  const g = ctx.createRadialGradient(x, y, 0, x, y, s * 0.6)
  g.addColorStop(0, css(mix(lit, 0xffffff, 0.6)))
  g.addColorStop(1, css(lit))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.ellipse(x, y, s * 0.42, s * 0.55, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = css(color)
  ctx.fillRect(x - s * 0.3, y - s * 0.65, s * 0.6, s * 0.14)
  ctx.fillRect(x - s * 0.3, y + s * 0.52, s * 0.6, s * 0.14)
  p.anchor('glow', x, y, s * 1.6, lit)
}

/** Fills a rect with an arbitrary vertical gradient (stops 0..1). */
export function vgrad(ctx: Ctx, x: number, y: number, w: number, h: number, stops: Array<[number, string]>): void {
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  for (const [t, c] of stops) g.addColorStop(t, c)
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)
}
