/**
 * 3D glass marbles that really roll.
 *
 * A chain marble is three batched sprites:
 *   1. ROLL   a grey albedo frame from a 32-frame atlas, tinted with the
 *             marble colour and rotated to the path tangent. The frames are
 *             the inner veins and bubbles of the glass, sphere-mapped and
 *             rotated about the axis perpendicular to the motion, so the
 *             pattern turns over as the marble travels (frame = distance / r).
 *   2. SYMBOL the colour-blind mark, carved in and never rotating (optional).
 *   3. SHADE  one shared lighting overlay that never rotates: limb darkening,
 *             key light, subsurface glow, caustic, environment reflection,
 *             Fresnel rim, outline, specular and glints.
 * plus a soft cast shadow with a tight contact shadow under it.
 *
 * Grey + tint means one atlas serves every colour and every colour-blind
 * palette with no rebake. Textures are power-of-two so WebGL builds mipmaps
 * and the marbles stay clean when scaled down.
 */
import type Phaser from 'phaser'
import { shade, symbolPath, type MarbleSymbol } from './paint'

const TAU = Math.PI * 2

export const ROLL_FRAMES = 32
export const ROLL_RES = 128
const COLS = 8

export const MARBLE3D = {
  roll: 'm3_roll',
  shade: 'm3_shade',
  shadow: 'm3_shadow',
  symbol: (s: MarbleSymbol) => `m3_sym_${s}`,
} as const

// ---------------------------------------------------------------- math

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type V3 = [number, number, number]

function norm(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

interface Pattern {
  bands: Array<{ n: V3; m: V3; phase: number; width: number; amount: number }>
  bubbles: Array<{ p: V3; r: number }>
}

function makePattern(seed: number): Pattern {
  const r = rng(seed)
  const rv = (): V3 => norm([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1])
  return {
    bands: [
      { n: rv(), m: rv(), phase: r() * TAU, width: 0.16, amount: 0.24 },
      { n: rv(), m: rv(), phase: r() * TAU, width: 0.11, amount: -0.32 },
      { n: rv(), m: rv(), phase: r() * TAU, width: 0.06, amount: 0.2 },
      { n: rv(), m: rv(), phase: r() * TAU, width: 0.05, amount: -0.18 },
    ],
    bubbles: Array.from({ length: 9 }, () => ({ p: rv(), r: 0.05 + r() * 0.07 })),
  }
}

/**
 * Grey albedo of the glass at body-space point p (unit sphere): a base
 * level with twisted light and dark veins and a few tiny air bubbles.
 */
export function albedoAt(pat: Pattern, p: V3): number {
  let v = 0.8
  for (const b of pat.bands) {
    const d = p[0] * b.n[0] + p[1] * b.n[1] + p[2] * b.n[2]
    const twist = 0.28 * Math.sin(3 * (p[0] * b.m[0] + p[1] * b.m[1] + p[2] * b.m[2]) + b.phase)
    const x = (d + twist) / b.width
    v += b.amount * Math.exp(-x * x)
  }
  for (const b of pat.bubbles) {
    const c = p[0] * b.p[0] + p[1] * b.p[1] + p[2] * b.p[2]
    const ang = Math.acos(Math.min(1, Math.max(-1, c)))
    if (ang < b.r) {
      const e = ang / b.r
      v += e > 0.7 ? 0.28 : 0.06
    }
  }
  return Math.min(1, Math.max(0.3, v))
}

/**
 * Paints one roll frame (grey, or multiplied by `rgb`) into `data` at
 * (ox, oy) of an image `stride` pixels wide. θ is the roll angle; the
 * marble rolls towards +x.
 */
export function paintRollFrame(
  data: Uint8ClampedArray,
  stride: number,
  ox: number,
  oy: number,
  size: number,
  theta: number,
  pat: Pattern,
  rgb: V3 = [255, 255, 255],
): void {
  const R = size / 2
  const r = R - size * 0.025
  const c = Math.cos(theta)
  const s = Math.sin(theta)
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const dx = px + 0.5 - R
      const dy = py + 0.5 - R
      const dist = Math.hypot(dx, dy)
      const cover = Math.min(1, Math.max(0, r - dist + 0.5))
      if (cover <= 0) continue
      const x = Math.min(1, dx / r)
      const y = Math.min(1, dy / r)
      const z = Math.sqrt(Math.max(0, 1 - x * x - y * y))
      // World point → body point: undo the roll about the Y axis.
      const bx = x * c - z * s
      const bz = x * s + z * c
      const g = albedoAt(pat, [bx, y, bz])
      const i = ((oy + py) * stride + ox + px) * 4
      data[i] = rgb[0] * g
      data[i + 1] = rgb[1] * g
      data[i + 2] = rgb[2] * g
      data[i + 3] = 255 * cover
    }
  }
}

// -------------------------------------------------------------- overlays

/** The lighting overlay: everything that stays put while the glass rolls. */
export function paintShade(ctx: CanvasRenderingContext2D, size: number): void {
  const R = size / 2
  const r = R - size * 0.025
  ctx.save()
  ctx.beginPath()
  ctx.arc(R, R, r, 0, TAU)
  ctx.clip()

  // Key light from the upper left, limb darkening towards the far side.
  const key = ctx.createRadialGradient(R * 0.7, R * 0.64, r * 0.05, R * 1.06, R * 1.1, r * 1.12)
  key.addColorStop(0, 'rgba(255,255,255,0.42)')
  key.addColorStop(0.3, 'rgba(255,255,255,0.1)')
  key.addColorStop(0.55, 'rgba(0,0,0,0)')
  key.addColorStop(0.82, 'rgba(0,0,0,0.3)')
  key.addColorStop(1, 'rgba(0,0,0,0.68)')
  ctx.fillStyle = key
  ctx.fillRect(0, 0, size, size)

  // Subsurface glow: light that entered top-left gathers inside the far side.
  const sss = ctx.createRadialGradient(R * 1.28, R * 1.34, 0, R * 1.28, R * 1.34, r * 0.62)
  sss.addColorStop(0, 'rgba(255,255,255,0.34)')
  sss.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = sss
  ctx.fillRect(0, 0, size, size)

  // Caustic crescent on the lower-right inner edge.
  ctx.save()
  ctx.translate(R, R)
  ctx.rotate(Math.PI * 0.25)
  const cau = ctx.createLinearGradient(0, r * 0.45, 0, r)
  cau.addColorStop(0, 'rgba(255,255,255,0)')
  cau.addColorStop(0.75, 'rgba(255,255,255,0.45)')
  cau.addColorStop(1, 'rgba(255,255,255,0.7)')
  ctx.strokeStyle = cau
  ctx.lineWidth = r * 0.14
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.8, Math.PI * 0.5 - 0.9, Math.PI * 0.5 + 0.9)
  ctx.stroke()
  ctx.restore()

  // Environment reflection: a bright sky dome over a darker horizon, bent by
  // the sphere, plus a faint window.
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(R, R - r * 0.18, r * 0.92, r * 0.7, 0, Math.PI, TAU)
  ctx.ellipse(R, R - r * 0.18, r * 0.92, r * 0.28, 0, 0, Math.PI, true)
  ctx.closePath()
  const sky = ctx.createLinearGradient(0, R - r, 0, R)
  sky.addColorStop(0, 'rgba(235,245,255,0.3)')
  sky.addColorStop(1, 'rgba(235,245,255,0.04)')
  ctx.fillStyle = sky
  ctx.fill()
  ctx.restore()
  const ground = ctx.createLinearGradient(0, R + r * 0.3, 0, R + r)
  ground.addColorStop(0, 'rgba(0,0,0,0)')
  ground.addColorStop(1, 'rgba(10,5,20,0.18)')
  ctx.fillStyle = ground
  ctx.fillRect(0, R, size, R)

  // Fresnel rim: grazing angles reflect more, brightest where the bounce
  // light comes from (lower right).
  const rim = ctx.createRadialGradient(R, R, r * 0.8, R, R, r)
  rim.addColorStop(0, 'rgba(255,255,255,0)')
  rim.addColorStop(0.75, 'rgba(255,255,255,0.12)')
  rim.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = rim
  ctx.fillRect(0, 0, size, size)
  const bounce = ctx.createRadialGradient(R * 1.55, R * 1.6, 0, R * 1.55, R * 1.6, r * 0.6)
  bounce.addColorStop(0, 'rgba(255,240,220,0.3)')
  bounce.addColorStop(1, 'rgba(255,240,220,0)')
  ctx.fillStyle = bounce
  ctx.fillRect(0, 0, size, size)
  ctx.restore()

  // Outline separates the glass from the groove.
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineWidth = size * 0.024
  ctx.beginPath()
  ctx.arc(R, R, r - size * 0.008, 0, TAU)
  ctx.stroke()

  // Specular: soft lobe, sharp glint, tiny secondary glint from the bounce.
  ctx.save()
  ctx.translate(R * 0.62, R * 0.46)
  ctx.rotate(-0.45)
  ctx.scale(1, 0.62)
  const spec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.5)
  spec.addColorStop(0, 'rgba(255,255,255,0.95)')
  spec.addColorStop(0.3, 'rgba(255,255,255,0.55)')
  spec.addColorStop(0.7, 'rgba(255,255,255,0.12)')
  spec.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = spec
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.5, 0, TAU)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = 'rgba(255,255,255,0.97)'
  ctx.beginPath()
  ctx.ellipse(R * 0.5, R * 0.33, r * 0.13, r * 0.075, -0.55, 0, TAU)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.beginPath()
  ctx.ellipse(R * 1.42, R * 1.5, r * 0.06, r * 0.035, -0.6, 0, TAU)
  ctx.fill()
}

/** Carved colour-blind mark, neutral so it works over any tint. */
export function paintSymbol(ctx: CanvasRenderingContext2D, size: number, symbol: MarbleSymbol): void {
  if (symbol === 'none') return
  const R = size / 2
  const r = R - size * 0.025
  const cy = R * 1.04
  const s = r * 0.4
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  symbolPath(ctx, symbol, R, cy + r * 0.075, s)
  ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.55)'
  symbolPath(ctx, symbol, R, cy, s)
  ctx.fill()
}

/**
 * Cast shadow (soft, offset away from the top-left light) plus a tight
 * contact shadow right under the ball. Centred on the marble: display it at
 * 2× the marble size on the marble's position.
 */
export function paintShadow(ctx: CanvasRenderingContext2D, size: number): void {
  const c = size / 2
  const m = size / 4 // marble radius in this texture
  const soft = ctx.createRadialGradient(c + m * 0.3, c + m * 0.45, 0, c + m * 0.3, c + m * 0.45, m * 1.35)
  soft.addColorStop(0, 'rgba(0,0,0,0.55)')
  soft.addColorStop(0.55, 'rgba(0,0,0,0.3)')
  soft.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = soft
  ctx.fillRect(0, 0, size, size)
  const contact = ctx.createRadialGradient(c + m * 0.08, c + m * 0.14, 0, c + m * 0.08, c + m * 0.14, m * 0.98)
  contact.addColorStop(0, 'rgba(0,0,0,0.55)')
  contact.addColorStop(0.8, 'rgba(0,0,0,0.35)')
  contact.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = contact
  ctx.fillRect(0, 0, size, size)
}

// ------------------------------------------------------ Phaser textures

const PATTERN_SEED = 4242

function canvasTex(scene: Phaser.Scene, key: string, w: number, h: number): CanvasRenderingContext2D | null {
  if (scene.textures.exists(key)) return null
  const tex = scene.textures.createCanvas(key, w, h)
  return tex ? tex.getContext() : null
}

/** Creates the shared roll atlas, shade overlay and shadow (idempotent). */
export function createMarble3D(scene: Phaser.Scene): void {
  const atlas = canvasTex(scene, MARBLE3D.roll, ROLL_RES * COLS, ROLL_RES * (ROLL_FRAMES / COLS))
  if (atlas) {
    const W = ROLL_RES * COLS
    const H = ROLL_RES * (ROLL_FRAMES / COLS)
    const img = atlas.createImageData(W, H)
    const pat = makePattern(PATTERN_SEED)
    const tex = scene.textures.get(MARBLE3D.roll) as Phaser.Textures.CanvasTexture
    for (let f = 0; f < ROLL_FRAMES; f++) {
      const ox = (f % COLS) * ROLL_RES
      const oy = Math.floor(f / COLS) * ROLL_RES
      paintRollFrame(img.data, W, ox, oy, ROLL_RES, (f / ROLL_FRAMES) * TAU, pat)
      tex.add(f, 0, ox, oy, ROLL_RES, ROLL_RES)
    }
    atlas.putImageData(img, 0, 0)
    tex.refresh()
  }
  const sh = canvasTex(scene, MARBLE3D.shade, ROLL_RES, ROLL_RES)
  if (sh) {
    paintShade(sh, ROLL_RES)
    ;(scene.textures.get(MARBLE3D.shade) as Phaser.Textures.CanvasTexture).refresh()
  }
  const sd = canvasTex(scene, MARBLE3D.shadow, ROLL_RES, ROLL_RES)
  if (sd) {
    paintShadow(sd, ROLL_RES)
    ;(scene.textures.get(MARBLE3D.shadow) as Phaser.Textures.CanvasTexture).refresh()
  }
}

/** Symbol overlay texture for one colour-blind mark (idempotent). */
export function createSymbol(scene: Phaser.Scene, symbol: MarbleSymbol): string {
  const key = MARBLE3D.symbol(symbol)
  const ctx = canvasTex(scene, key, ROLL_RES, ROLL_RES)
  if (ctx) {
    paintSymbol(ctx, ROLL_RES, symbol)
    ;(scene.textures.get(key) as Phaser.Textures.CanvasTexture).refresh()
  }
  return key
}

/**
 * The still marble (projectiles, the frog's mouth, previews): roll frame 0
 * multiplied by the colour, the mark and the shade, so a fired marble looks
 * exactly like the ones in the chain.
 */
export function paintStaticMarble3D(ctx: CanvasRenderingContext2D, size: number, color: number, symbol: MarbleSymbol): void {
  const img = ctx.createImageData(size, size)
  const rgb: V3 = [(color >> 16) & 255, (color >> 8) & 255, color & 255]
  paintRollFrame(img.data, size, 0, 0, size, 0.6, makePattern(PATTERN_SEED), rgb)
  const tmp = document.createElement('canvas')
  tmp.width = size
  tmp.height = size
  const t = tmp.getContext('2d') as CanvasRenderingContext2D
  t.putImageData(img, 0, 0)
  paintSymbol(t, size, symbol)
  paintShade(t, size)
  // A touch of colour in the caustic, which the neutral overlay can't give.
  const R = size / 2
  const glow = t.createRadialGradient(R * 1.3, R * 1.35, 0, R * 1.3, R * 1.35, R * 0.5)
  glow.addColorStop(0, shade(color, 0.5, 0.25))
  glow.addColorStop(1, shade(color, 0.5, 0))
  t.globalCompositeOperation = 'source-atop'
  t.fillStyle = glow
  t.fillRect(0, 0, size, size)
  ctx.drawImage(tmp, 0, 0)
}
