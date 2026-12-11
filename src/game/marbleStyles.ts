/**
 * Premium marble sets. Engine-free canvas painters (like paint.ts).
 *
 * Hard rule: the COLOUR must stay the loudest thing on every marble — it is
 * the game. Each set changes the material (pearl, chrome, neon …), never the
 * hue, and keeps the colour-blind symbol on top of the body.
 */
import { shade, symbolPath, type MarbleSymbol } from './paint'
import { isExtraSet, paintSetMarble } from './marbles/sets'

const TAU = Math.PI * 2

export type MarbleStyleId = 'classic' | 'pearl' | 'chrome' | 'neon' | 'gem' | 'galaxy' | 'swirl'

export const MARBLE_STYLE_IDS: readonly MarbleStyleId[] = ['pearl', 'chrome', 'neon', 'gem', 'galaxy', 'swirl']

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

function carveSymbol(ctx: CanvasRenderingContext2D, symbol: MarbleSymbol, R: number, r: number, light = false): void {
  if (symbol === 'none') return
  const s = r * 0.4
  ctx.fillStyle = light ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.5)'
  symbolPath(ctx, symbol, R, R * 1.04 + r * 0.075, s)
  ctx.fill()
  ctx.fillStyle = light ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.55)'
  symbolPath(ctx, symbol, R, R * 1.04, s)
  ctx.fill()
}

function specular(ctx: CanvasRenderingContext2D, R: number, r: number, strength = 1): void {
  ctx.save()
  ctx.translate(R * 0.62, R * 0.48)
  ctx.rotate(-0.4)
  ctx.scale(1, 0.62)
  const spec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.44)
  spec.addColorStop(0, `rgba(255,255,255,${0.95 * strength})`)
  spec.addColorStop(0.4, `rgba(255,255,255,${0.45 * strength})`)
  spec.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = spec
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.44, 0, TAU)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = `rgba(255,255,255,${0.95 * strength})`
  ctx.beginPath()
  ctx.ellipse(R * 0.5, R * 0.32, r * 0.11, r * 0.07, -0.5, 0, TAU)
  ctx.fill()
}

function rimShadow(ctx: CanvasRenderingContext2D, R: number, r: number, alpha = 0.5): void {
  const g = ctx.createRadialGradient(R, R, r * 0.7, R, R, r)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(1, `rgba(0,0,0,${alpha})`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, R * 2, R * 2)
}

function outline(ctx: CanvasRenderingContext2D, R: number, r: number, size: number, color = 'rgba(0,0,0,0.5)'): void {
  ctx.strokeStyle = color
  ctx.lineWidth = size * 0.022
  ctx.beginPath()
  ctx.arc(R, R, r - size * 0.006, 0, TAU)
  ctx.stroke()
}

// ------------------------------------------------------------ bodies

const BODIES: Record<Exclude<MarbleStyleId, 'classic'>, (ctx: CanvasRenderingContext2D, R: number, r: number, c: number) => boolean> = {
  /** Mother-of-pearl: soft colour with an iridescent sheen. Returns "light symbol?". */
  pearl(ctx, R, r, c) {
    const body = ctx.createRadialGradient(R * 0.7, R * 0.6, r * 0.05, R, R, r)
    body.addColorStop(0, shade(c, 0.75))
    body.addColorStop(0.45, shade(c, 0.25))
    body.addColorStop(1, shade(c, -0.35))
    ctx.fillStyle = body
    ctx.fillRect(0, 0, R * 2, R * 2)
    ctx.save()
    ctx.globalCompositeOperation = 'soft-light'
    const bands = ['rgba(255,120,220,0.8)', 'rgba(120,220,255,0.8)', 'rgba(255,245,150,0.8)', 'rgba(150,255,190,0.8)']
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = bands[i]
      ctx.lineWidth = r * 0.28
      ctx.beginPath()
      ctx.arc(R * 1.25, R * 1.3, r * (0.45 + i * 0.32), Math.PI * 0.9, Math.PI * 1.75)
      ctx.stroke()
    }
    ctx.restore()
    return false
  },

  /** Polished chrome tinted with the colour: sky above, ground below, sharp horizon. */
  chrome(ctx, R, r, c) {
    const g = ctx.createLinearGradient(0, R - r, 0, R + r)
    g.addColorStop(0, shade(c, 0.85))
    g.addColorStop(0.42, shade(c, 0.15))
    g.addColorStop(0.5, shade(c, -0.7))
    g.addColorStop(0.56, shade(c, 0.05))
    g.addColorStop(0.8, shade(c, -0.25))
    g.addColorStop(1, shade(c, 0.35))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, R * 2, R * 2)
    // Window reflections.
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.save()
    ctx.translate(R * 0.72, R * 0.62)
    ctx.rotate(-0.25)
    ctx.fillRect(-r * 0.3, -r * 0.22, r * 0.18, r * 0.3)
    ctx.fillRect(-r * 0.06, -r * 0.22, r * 0.18, r * 0.3)
    ctx.restore()
    return false
  },

  /** Neon tube: dark glass, the colour burning in a ring and a core. */
  neon(ctx, R, r, c) {
    ctx.fillStyle = shade(c, -0.85)
    ctx.fillRect(0, 0, R * 2, R * 2)
    const core = ctx.createRadialGradient(R, R, 0, R, R, r * 0.55)
    core.addColorStop(0, shade(c, 0.6, 0.95))
    core.addColorStop(0.5, shade(c, 0, 0.55))
    core.addColorStop(1, shade(c, 0, 0))
    ctx.fillStyle = core
    ctx.fillRect(0, 0, R * 2, R * 2)
    ctx.save()
    ctx.shadowColor = shade(c, 0.2)
    ctx.shadowBlur = r * 0.35
    ctx.strokeStyle = shade(c, 0.45)
    ctx.lineWidth = r * 0.16
    ctx.beginPath()
    ctx.arc(R, R, r * 0.74, 0, TAU)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = r * 0.05
    ctx.stroke()
    ctx.restore()
    return true
  },

  /** Brilliant-cut gem: table in the middle, alternating lit facets around it. */
  gem(ctx, R, r, c) {
    ctx.fillStyle = shade(c, -0.2)
    ctx.fillRect(0, 0, R * 2, R * 2)
    const n = 10
    const table = r * 0.42
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU
      const a1 = ((i + 1) / n) * TAU
      const lit = Math.cos(a0 - Math.PI * 1.25)
      ctx.fillStyle = lit > 0 ? shade(c, 0.25 + lit * 0.5) : shade(c, -0.15 + lit * 0.45)
      ctx.beginPath()
      ctx.moveTo(R + Math.cos(a0) * table, R + Math.sin(a0) * table)
      ctx.lineTo(R + Math.cos(a0) * r * 1.05, R + Math.sin(a0) * r * 1.05)
      ctx.lineTo(R + Math.cos(a1) * r * 1.05, R + Math.sin(a1) * r * 1.05)
      ctx.lineTo(R + Math.cos(a1) * table, R + Math.sin(a1) * table)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = shade(c, 0.6, 0.6)
      ctx.lineWidth = r * 0.025
      ctx.stroke()
    }
    const t = ctx.createLinearGradient(R - table, R - table, R + table, R + table)
    t.addColorStop(0, shade(c, 0.7))
    t.addColorStop(1, shade(c, 0.05))
    ctx.fillStyle = t
    ctx.beginPath()
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      ctx.lineTo(R + Math.cos(a) * table, R + Math.sin(a) * table)
    }
    ctx.closePath()
    ctx.fill()
    // Fire: two sparkles.
    for (const [x, y, s] of [
      [R * 1.35, R * 0.7, r * 0.16],
      [R * 0.7, R * 1.38, r * 0.1],
    ]) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)'
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU
        const rad = i % 2 ? s * 0.2 : s
        ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad)
      }
      ctx.closePath()
      ctx.fill()
    }
    return false
  },

  /** A tiny galaxy of the colour inside dark glass. */
  galaxy(ctx, R, r, c) {
    ctx.fillStyle = shade(c, -0.78)
    ctx.fillRect(0, 0, R * 2, R * 2)
    const neb = ctx.createRadialGradient(R * 1.05, R * 1.05, 0, R, R, r * 0.9)
    neb.addColorStop(0, shade(c, 0.55, 0.95))
    neb.addColorStop(0.4, shade(c, 0.05, 0.6))
    neb.addColorStop(1, shade(c, -0.3, 0))
    ctx.fillStyle = neb
    ctx.fillRect(0, 0, R * 2, R * 2)
    ctx.save()
    ctx.strokeStyle = shade(c, 0.7, 0.55)
    ctx.lineWidth = r * 0.1
    ctx.beginPath()
    for (let t = 0; t < 3.6; t += 0.06) {
      const rad = r * 0.08 + t * r * 0.2
      ctx.lineTo(R + Math.cos(t * 1.7) * rad, R + Math.sin(t * 1.7) * rad * 0.75)
    }
    ctx.stroke()
    ctx.restore()
    const rand = rng(c)
    for (let i = 0; i < 26; i++) {
      const a = rand() * TAU
      const d = Math.sqrt(rand()) * r * 0.92
      ctx.fillStyle = `rgba(255,255,255,${0.5 + rand() * 0.5})`
      ctx.beginPath()
      ctx.arc(R + Math.cos(a) * d, R + Math.sin(a) * d, r * (rand() < 0.15 ? 0.045 : 0.022), 0, TAU)
      ctx.fill()
    }
    return true
  },

  /** Classic cat's-eye: clear glass with a twisted colour ribbon inside. */
  swirl(ctx, R, r, c) {
    const body = ctx.createRadialGradient(R * 0.7, R * 0.6, r * 0.05, R, R, r)
    body.addColorStop(0, 'rgba(240,250,255,1)')
    body.addColorStop(0.6, shade(c, 0.6))
    body.addColorStop(1, shade(c, -0.1))
    ctx.fillStyle = body
    ctx.fillRect(0, 0, R * 2, R * 2)
    for (const [w, col] of [
      [0.34, shade(c, -0.25)],
      [0.2, shade(c, 0.1)],
      [0.07, 'rgba(255,255,255,0.8)'],
    ] as Array<[number, string]>) {
      ctx.strokeStyle = col
      ctx.lineWidth = r * w
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(R - r * 0.85, R + r * 0.35)
      ctx.bezierCurveTo(R - r * 0.3, R - r * 0.75, R + r * 0.3, R + r * 0.75, R + r * 0.85, R - r * 0.35)
      ctx.stroke()
    }
    return false
  },
}

/** Paints a premium marble filling (0,0)-(size,size). */
export function paintStyledMarble(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: number,
  symbol: MarbleSymbol,
  style: Exclude<MarbleStyleId, 'classic'>,
): void {
  // v0.7 sets (src/game/marbles/sets.ts) have their own painter.
  if (isExtraSet(style)) return paintSetMarble(ctx, size, color, symbol, style)
  const R = size / 2
  const r = R - size * 0.025
  ctx.save()
  ctx.beginPath()
  ctx.arc(R, R, r, 0, TAU)
  ctx.clip()
  const lightSymbol = BODIES[style](ctx, R, r, color)
  carveSymbol(ctx, symbol, R, r, lightSymbol)
  rimShadow(ctx, R, r, style === 'neon' || style === 'galaxy' ? 0.35 : 0.45)
  ctx.restore()
  outline(ctx, R, r, size, style === 'neon' ? shade(color, 0.3, 0.9) : 'rgba(0,0,0,0.5)')
  specular(ctx, R, r, style === 'chrome' ? 1 : 0.85)
}
