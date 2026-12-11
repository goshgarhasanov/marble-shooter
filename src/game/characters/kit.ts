/**
 * Painting kit for shooter characters. Engine-free (Canvas 2D only), so the
 * game, the shop and the Node contact-sheet script share the same pixels.
 *
 * Coordinate contract — identical to the frog (textures.ts → paintFrog):
 *   canvas 220×220 logical, character faces UP (-Y), seen from above.
 *   MOUTH (110, 36)  the loaded marble sits here (Shooter.mouthOffset 0.34)
 *   BACK  (110, 152) the next marble rides here (Shooter.backOffset 0.19)
 *   Eyes must stay outside the marble disc (centre MOUTH, r ≈ 32).
 *
 * Every form is lit the same way: key light top-left, a coloured rim light
 * bottom-right, ambient occlusion at the far edge and a dark ink outline —
 * that consistency is what makes 22 different animals read as one game.
 */
import { shade } from '../paint'

export const TAU = Math.PI * 2
export const CX = 110
export const MOUTH = { x: 110, y: 36 }
export const BACK = { x: 110, y: 152 }

export type Ctx = CanvasRenderingContext2D
export interface PaintOpts {
  /** Eyes closed (the blink frame). */
  blink: boolean
}

export interface CharacterArt {
  id: string
  /** Aura / rim-light colour, also the in-game aura pulse. */
  glow: number
  /** Paints the whole character into the 220×220 space. */
  paint(ctx: Ctx, o: PaintOpts): void
  /** In-game aura pulse + sparkles (legendaries). */
  aura?: boolean
}

export { shade }

// ------------------------------------------------------------ colour

export function rgba(color: number, alpha: number): string {
  return `rgba(${(color >> 16) & 0xff},${(color >> 8) & 0xff},${color & 0xff},${alpha})`
}

/** Deterministic PRNG: the same fur and scales on every device. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ------------------------------------------------------------ paths

export type PathFn = (ctx: Ctx) => void

export const ellipse =
  (x: number, y: number, rx: number, ry: number, rot = 0): PathFn =>
  (ctx) => {
    ctx.moveTo(x + Math.cos(rot) * rx, y + Math.sin(rot) * rx)
    ctx.ellipse(x, y, rx, ry, rot, 0, TAU)
  }

export const circle = (x: number, y: number, r: number): PathFn => ellipse(x, y, r, r)

/** Closed smooth shape through points (Catmull-Rom → Bézier). */
export const blobPath =
  (pts: ReadonlyArray<readonly [number, number]>, tension = 1): PathFn =>
  (ctx) => {
    const n = pts.length
    const p = (i: number) => pts[(i + n) % n]
    ctx.moveTo(p(0)[0], p(0)[1])
    for (let i = 0; i < n; i++) {
      const [x0, y0] = p(i - 1)
      const [x1, y1] = p(i)
      const [x2, y2] = p(i + 1)
      const [x3, y3] = p(i + 2)
      const k = tension / 6
      ctx.bezierCurveTo(x1 + (x2 - x0) * k, y1 + (y2 - y0) * k, x2 - (x3 - x1) * k, y2 - (y3 - y1) * k, x2, y2)
    }
    ctx.closePath()
  }

/** Mirror-symmetric blob from the right half's points (top → bottom). */
export const symBlob = (half: ReadonlyArray<readonly [number, number]>, cx = CX, tension = 1): PathFn => {
  const right = half.map(([x, y]) => [cx + x, y] as const)
  const left = [...half].reverse().map(([x, y]) => [cx - x, y] as const)
  return blobPath([...right, ...left.filter(([x]) => x !== cx)], tension)
}

export function withClip(ctx: Ctx, path: PathFn, draw: () => void): void {
  ctx.save()
  ctx.beginPath()
  path(ctx)
  ctx.clip()
  draw()
  ctx.restore()
}

// ------------------------------------------------------------ light

export interface SolidOpts {
  /** Light falloff centre and radius (defaults to the bbox guess). */
  x: number
  y: number
  r: number
  /** Rim-light colour (bottom-right). */
  rim?: number
  rimAlpha?: number
  /** Brightness of the key light (0..1). */
  light?: number
  /** Ink outline alpha; 0 = none. */
  ink?: number
  inkWidth?: number
  /** Extra painter run inside the clip, before the light passes. */
  texture?: () => void
  /** Lighter fill for a flat-ish surface (e.g. bellies). */
  flat?: boolean
}

/**
 * A lit volume: gradient body, optional texture, then the shared light
 * passes (key glow, ambient occlusion, rim light) and the ink outline.
 */
export function solid(ctx: Ctx, path: PathFn, base: number, o: SolidOpts): void {
  const { x, y, r } = o
  const lx = x - r * 0.38
  const ly = y - r * 0.42
  const light = o.light ?? 1
  const body = ctx.createRadialGradient(lx, ly, r * 0.04, x, y, r * 1.12)
  if (o.flat) {
    body.addColorStop(0, shade(base, 0.3 * light))
    body.addColorStop(0.7, shade(base, 0))
    body.addColorStop(1, shade(base, -0.3))
  } else {
    body.addColorStop(0, shade(base, 0.55 * light))
    body.addColorStop(0.32, shade(base, 0.14 * light))
    body.addColorStop(0.62, shade(base, -0.06))
    body.addColorStop(0.86, shade(base, -0.34))
    body.addColorStop(1, shade(base, -0.6))
  }
  ctx.save()
  ctx.beginPath()
  path(ctx)
  ctx.fillStyle = body
  ctx.fill()
  ctx.clip()
  if (o.texture) {
    ctx.save()
    o.texture()
    ctx.restore()
  }
  // Ambient occlusion: the far (lower-right) side sinks into shadow.
  const ao = ctx.createRadialGradient(lx, ly, r * 0.5, lx, ly, r * 1.75)
  ao.addColorStop(0, 'rgba(0,0,0,0)')
  ao.addColorStop(1, 'rgba(0,0,0,0.42)')
  ctx.fillStyle = ao
  ctx.fillRect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2)
  // Rim light: a ring around the key-light centre only grazes the far edge.
  if (o.rim !== undefined) {
    ctx.globalCompositeOperation = 'lighter'
    const rim = ctx.createRadialGradient(lx, ly, r * 1.05, lx, ly, r * 1.62)
    rim.addColorStop(0, rgba(o.rim, 0))
    rim.addColorStop(0.55, rgba(o.rim, o.rimAlpha ?? 0.55))
    rim.addColorStop(1, rgba(o.rim, 0))
    ctx.fillStyle = rim
    ctx.fillRect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2)
    ctx.globalCompositeOperation = 'source-over'
  }
  ctx.restore()
  const ink = o.ink ?? 0.55
  if (ink > 0) {
    ctx.save()
    ctx.beginPath()
    path(ctx)
    ctx.strokeStyle = `rgba(10,6,14,${ink})`
    ctx.lineWidth = o.inkWidth ?? 3.2
    ctx.lineJoin = 'round'
    ctx.stroke()
    ctx.restore()
  }
}

/** Wet/polished specular: a sharp core inside a soft halo. */
export function gloss(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot = -0.55, alpha = 0.85): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.scale(1, ry / rx)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * 1.6)
  g.addColorStop(0, `rgba(255,255,255,${alpha})`)
  g.addColorStop(0.28, `rgba(255,255,255,${alpha * 0.45})`)
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, rx * 1.6, 0, TAU)
  ctx.fill()
  ctx.restore()
}

/** Soft ground shadow under the whole character. */
export function contactShadow(ctx: Ctx, x: number, y: number, rx: number, ry: number, alpha = 0.5): void {
  ctx.save()
  ctx.translate(x + 5, y + 8)
  ctx.scale(1, ry / rx)
  const g = ctx.createRadialGradient(0, 0, rx * 0.4, 0, 0, rx)
  g.addColorStop(0, `rgba(0,0,0,${alpha})`)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, rx, 0, TAU)
  ctx.fill()
  ctx.restore()
}

/** Backdrop glow (premium/legendary characters). */
export function aura(ctx: Ctx, color: number, strength = 0.5, y = 108): void {
  const g = ctx.createRadialGradient(CX, y, 26, CX, y, 108)
  g.addColorStop(0, rgba(color, strength))
  g.addColorStop(0.55, rgba(color, strength * 0.3))
  g.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 220, 220)
}

export function sparkle(ctx: Ctx, x: number, y: number, r: number, color = '#ffffff'): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = r * 1.4
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    const rad = i % 2 === 0 ? r : r * 0.2
    ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

// ------------------------------------------------------------ eyes

export interface EyeOpts {
  iris: [light: string, mid: string, dark: string]
  /** Skin colour of the eyelid (blink frame and upper-lid shadow). */
  lid: number
  blink: boolean
  pupil?: 'round' | 'slit' | 'bar' | 'none'
  /** Iris fraction of the eye radius. */
  irisR?: number
  /** Look direction offset of iris (fraction of r). */
  look?: [number, number]
  /** Eye shape: ry / rx. */
  squash?: number
  rot?: number
  /** Glowing iris (magic/robot). */
  glow?: string
  /** No white: the iris fills the eye (birds, reptiles, insects). */
  full?: boolean
  /** Lashes on the blink line. */
  lashes?: boolean
}

/**
 * A glossy, expressive eye: socket shadow, shaded sclera, striated iris,
 * limbal ring, pupil, two catchlights and an upper-lid shadow. The blink
 * frame replaces it with a lid and a curved lash line.
 */
export function eye(ctx: Ctx, x: number, y: number, r: number, o: EyeOpts): void {
  const sq = o.squash ?? 1
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(o.rot ?? 0)
  const shape = (rr: number) => {
    ctx.beginPath()
    ctx.ellipse(0, 0, rr, rr * sq, 0, 0, TAU)
  }
  // Socket.
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.45)'
  ctx.shadowBlur = r * 0.5
  ctx.shadowOffsetY = r * 0.12
  shape(r * 1.06)
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.fill()
  ctx.restore()

  if (o.blink) {
    const lid = ctx.createLinearGradient(0, -r * sq, 0, r * sq)
    lid.addColorStop(0, shade(o.lid, 0.35))
    lid.addColorStop(1, shade(o.lid, -0.35))
    shape(r)
    ctx.fillStyle = lid
    ctx.fill()
    ctx.strokeStyle = 'rgba(10,6,14,0.6)'
    ctx.lineWidth = Math.max(1.5, r * 0.14)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(10,6,14,0.85)'
    ctx.lineWidth = Math.max(1.8, r * 0.16)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-r * 0.82, r * 0.05 * sq)
    ctx.quadraticCurveTo(0, r * 0.55 * sq, r * 0.82, r * 0.05 * sq)
    ctx.stroke()
    if (o.lashes) {
      for (const t of [-0.5, 0, 0.5]) {
        const lx = t * r * 0.8
        const ly = r * (0.33 - Math.abs(t) * 0.18) * sq
        ctx.beginPath()
        ctx.moveTo(lx, ly)
        ctx.lineTo(lx + t * r * 0.2, ly + r * 0.28)
        ctx.stroke()
      }
    }
    gloss(ctx, -r * 0.3, -r * 0.35 * sq, r * 0.28, r * 0.14, -0.4, 0.5)
    ctx.restore()
    return
  }

  // Sclera (or full iris for birds/reptiles).
  shape(r)
  ctx.save()
  ctx.clip()
  if (!o.full) {
    const sc = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.05)
    sc.addColorStop(0, '#ffffff')
    sc.addColorStop(0.7, '#eef1f7')
    sc.addColorStop(1, '#a9b2c6')
    ctx.fillStyle = sc
    ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4)
  }
  const [lx, ly] = o.look ?? [0, 0.05]
  const ir = r * (o.full ? 1.02 : o.irisR ?? 0.68)
  const ix = lx * r
  const iy = ly * r
  if (o.glow) {
    ctx.shadowColor = o.glow
    ctx.shadowBlur = r * 0.9
  }
  const iris = ctx.createRadialGradient(ix - ir * 0.25, iy - ir * 0.3, ir * 0.05, ix, iy, ir)
  iris.addColorStop(0, o.iris[0])
  iris.addColorStop(0.55, o.iris[1])
  iris.addColorStop(1, o.iris[2])
  ctx.fillStyle = iris
  ctx.beginPath()
  ctx.ellipse(ix, iy, ir, ir * (o.full ? sq : 1), 0, 0, TAU)
  ctx.fill()
  ctx.shadowBlur = 0
  // Striations: thin radial fibres give the iris depth at close range.
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'
  ctx.lineWidth = Math.max(0.6, r * 0.04)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU
    ctx.beginPath()
    ctx.moveTo(ix + Math.cos(a) * ir * 0.35, iy + Math.sin(a) * ir * 0.35)
    ctx.lineTo(ix + Math.cos(a) * ir * 0.9, iy + Math.sin(a) * ir * 0.9)
    ctx.stroke()
  }
  // Limbal ring.
  if (!o.full) {
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'
    ctx.lineWidth = Math.max(1, r * 0.08)
    ctx.beginPath()
    ctx.arc(ix, iy, ir * 0.97, 0, TAU)
    ctx.stroke()
  }
  // Pupil.
  const pupil = o.pupil ?? 'round'
  ctx.fillStyle = '#07060a'
  ctx.beginPath()
  if (pupil === 'round') ctx.arc(ix, iy, ir * 0.46, 0, TAU)
  else if (pupil === 'slit') ctx.ellipse(ix, iy, ir * 0.16, ir * 0.86, 0, 0, TAU)
  else if (pupil === 'bar') ctx.ellipse(ix, iy, ir * 0.7, ir * 0.22, 0, 0, TAU)
  if (pupil !== 'none') ctx.fill()
  // Upper-lid shadow.
  const lidShadow = ctx.createLinearGradient(0, -r * sq, 0, -r * 0.1 * sq)
  lidShadow.addColorStop(0, 'rgba(0,0,0,0.45)')
  lidShadow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = lidShadow
  ctx.fillRect(-r * 1.2, -r * 1.2 * sq, r * 2.4, r * 1.2 * sq)
  ctx.restore()

  // Catchlights: a big soft one and a small sharp one.
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  ctx.beginPath()
  ctx.ellipse(ix - ir * 0.36, iy - ir * 0.42, r * 0.2, r * 0.15, -0.5, 0, TAU)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.beginPath()
  ctx.arc(ix + ir * 0.38, iy + ir * 0.36, r * 0.08, 0, TAU)
  ctx.fill()
  // Rim.
  shape(r)
  ctx.strokeStyle = 'rgba(10,6,14,0.75)'
  ctx.lineWidth = Math.max(1.4, r * 0.13)
  ctx.stroke()
  ctx.restore()
}

// ------------------------------------------------------------ surfaces

/** Short fur strokes along the rim of a body: soft, not a hard vector edge. */
export function furEdge(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: number,
  n = 70,
  len = 7,
  seed = 7,
): void {
  const rand = rng(seed)
  ctx.save()
  ctx.lineCap = 'round'
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand() * 0.05
    const ex = x + Math.cos(a) * rx
    const ey = y + Math.sin(a) * ry
    const lit = Math.cos(a - Math.PI * 1.25)
    ctx.strokeStyle = shade(color, lit * 0.3 - 0.12, 0.75)
    ctx.lineWidth = 1.7
    const l = len * (0.6 + rand() * 0.6)
    ctx.beginPath()
    ctx.moveTo(ex - Math.cos(a) * l * 0.7, ey - Math.sin(a) * l * 0.7)
    ctx.lineTo(ex + Math.cos(a + 0.3) * l * 0.5, ey + Math.sin(a + 0.3) * l * 0.5)
    ctx.stroke()
  }
  ctx.restore()
}

/** Fine fur texture inside a clip: thousands of tiny lit/shaded strokes. */
export function furTexture(ctx: Ctx, x: number, y: number, r: number, color: number, seed = 3, density = 260): void {
  const rand = rng(seed)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineWidth = 1.3
  for (let i = 0; i < density; i++) {
    const a = rand() * TAU
    const d = Math.sqrt(rand()) * r
    const px = x + Math.cos(a) * d
    const py = y + Math.sin(a) * d
    const dir = Math.atan2(py - (y - r * 0.6), px - x)
    ctx.strokeStyle = rand() < 0.5 ? shade(color, 0.35, 0.35) : shade(color, -0.35, 0.3)
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px + Math.cos(dir) * 4, py + Math.sin(dir) * 4)
    ctx.stroke()
  }
  ctx.restore()
}

/** Overlapping scales (reptiles, dragon, fish). */
export function scales(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, s: number, color: number, alpha = 0.55): void {
  ctx.save()
  let row = 0
  for (let y = y0; y < y1; y += s * 0.62, row++) {
    for (let x = x0 + (row % 2 ? s * 0.5 : 0); x < x1; x += s) {
      const g = ctx.createRadialGradient(x - s * 0.2, y - s * 0.25, 0, x, y, s * 0.62)
      g.addColorStop(0, shade(color, 0.45, alpha))
      g.addColorStop(0.7, shade(color, 0, alpha * 0.5))
      g.addColorStop(1, shade(color, -0.5, alpha))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, s * 0.55, Math.PI * 0.05, Math.PI * 0.95, false)
      ctx.arc(x, y - s * 0.3, s * 0.25, Math.PI * 0.95, Math.PI * 0.05, true)
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.restore()
}

/** Metallic banding (gold, chrome): bright reflections across the curvature. */
export function metal(ctx: Ctx, x: number, y: number, r: number, strength = 1): void {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r)
  g.addColorStop(0.0, 'rgba(255,255,255,0)')
  g.addColorStop(0.2, `rgba(255,255,255,${0.55 * strength})`)
  g.addColorStop(0.27, 'rgba(255,255,255,0)')
  g.addColorStop(0.5, 'rgba(255,255,255,0)')
  g.addColorStop(0.56, `rgba(255,255,255,${0.28 * strength})`)
  g.addColorStop(0.64, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4)
  ctx.restore()
}

/** The open mouth where the marble sits: a dark lit-rim hollow. */
export function mouth(ctx: Ctx, rx = 22, ry = 15, y = MOUTH.y, inner = '#24101a', lip?: number): void {
  const g = ctx.createRadialGradient(CX, y - ry * 0.2, 1, CX, y, rx)
  g.addColorStop(0, '#0d0509')
  g.addColorStop(0.7, inner)
  g.addColorStop(1, lip !== undefined ? shade(lip, -0.4) : '#3a1a28')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.ellipse(CX, y, rx, ry, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(10,6,14,0.7)'
  ctx.lineWidth = 3
  ctx.stroke()
}

/** A soft lit saddle on the back where the next marble rides. */
export function saddle(ctx: Ctx, color: number, r = 17): void {
  const g = ctx.createRadialGradient(BACK.x, BACK.y + 3, 2, BACK.x, BACK.y, r)
  g.addColorStop(0, shade(color, -0.55, 0.9))
  g.addColorStop(0.75, shade(color, -0.25, 0.6))
  g.addColorStop(1, shade(color, 0.3, 0))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(BACK.x, BACK.y, r, 0, TAU)
  ctx.fill()
}

/** Glowing gem stud. */
export function jewel(ctx: Ctx, x: number, y: number, r: number, color: number): void {
  ctx.save()
  ctx.shadowColor = rgba(color, 0.9)
  ctx.shadowBlur = r * 1.4
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r)
  g.addColorStop(0, shade(color, 0.8))
  g.addColorStop(0.5, shade(color, 0))
  g.addColorStop(1, shade(color, -0.6))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = 'rgba(60,35,0,0.8)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.beginPath()
  ctx.arc(x - r * 0.35, y - r * 0.38, r * 0.25, 0, TAU)
  ctx.fill()
}

/** Gold material colours. */
export const GOLD = 0xf2b52a
export const GOLD_DARK = 0x8a5a00

/** Ink stroke of an arbitrary path. */
export function inkPath(ctx: Ctx, path: PathFn, alpha = 0.55, width = 3): void {
  ctx.save()
  ctx.beginPath()
  path(ctx)
  ctx.strokeStyle = `rgba(10,6,14,${alpha})`
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.restore()
}

/** Sample a smooth curve (Catmull-Rom) through [x, y, radius] knots. */
export function sampleCurve(
  knots: ReadonlyArray<readonly [number, number, number]>,
  step = 1.5,
): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = []
  const k = (i: number) => knots[Math.max(0, Math.min(knots.length - 1, i))]
  for (let i = 0; i < knots.length - 1; i++) {
    const p0 = k(i - 1)
    const p1 = k(i)
    const p2 = k(i + 1)
    const p3 = k(i + 2)
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
    const n = Math.max(2, Math.ceil(len / step))
    for (let j = 0; j < n; j++) {
      const t = j / n
      const t2 = t * t
      const t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]), f(p0[2], p1[2], p2[2], p3[2])])
    }
  }
  const last = knots[knots.length - 1]
  out.push([last[0], last[1], last[2]])
  return out
}

/**
 * A lit tube (tail, tentacle, neck) along knots [x, y, radius]. Painted as
 * stacked strokes — ink, shadow, body, light, specular — each pass offset
 * toward the key light, so the cylinder shades smoothly with no banding.
 * `stripe` alternates colour every `stripe[0]` samples.
 */
export function tube(
  ctx: Ctx,
  knots: ReadonlyArray<readonly [number, number, number]>,
  color: number,
  o: { rim?: number; stripe?: [number, number]; tipColor?: number; ink?: number } = {},
): void {
  const pts = sampleCurve(knots)
  const colorAt = (i: number): number => {
    const f = i / pts.length
    if (o.tipColor !== undefined && f > 0.74) return o.tipColor
    if (o.stripe && Math.floor(i / o.stripe[0]) % 2 === 1) return o.stripe[1]
    return color
  }
  const pass = (width: (r: number) => number, off: number, style: (c: number) => string): void => {
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0, r0] = pts[i - 1]
      const [x1, y1, r1] = pts[i]
      const r = (r0 + r1) / 2
      ctx.strokeStyle = style(colorAt(i))
      ctx.lineWidth = Math.max(0.5, width(r))
      ctx.beginPath()
      ctx.moveTo(x0 - r * off, y0 - r * off * 1.1)
      ctx.lineTo(x1 - r * off, y1 - r * off * 1.1)
      ctx.stroke()
    }
  }
  ctx.save()
  ctx.lineCap = 'round'
  pass((r) => r * 2 + 3.2, 0, () => `rgba(10,6,14,${o.ink ?? 0.6})`)
  pass((r) => r * 2, 0, (c) => shade(c, -0.42))
  pass((r) => r * 1.55, 0.16, (c) => shade(c, -0.08))
  pass((r) => r * 0.95, 0.3, (c) => shade(c, 0.22))
  pass((r) => r * 0.4, 0.45, (c) => shade(c, 0.55, 0.85))
  if (o.rim !== undefined) pass((r) => r * 0.3, -0.62, () => rgba(o.rim!, 0.5))
  ctx.restore()
}
