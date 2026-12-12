/**
 * The v0.7 marble sets. Engine-free canvas painters like marbleStyles.ts.
 *
 * Rules every set keeps:
 * 1. The game COLOUR stays the loudest thing on the marble.
 * 2. Every colour also carries its own SYMBOL (dot, triangle, diamond, plus,
 *    ring, bar), always — not only with the accessibility setting on — and
 *    each set renders it in its own material (gold inlay, glow, engraving…),
 *    so colour-blind players can play every set.
 * 3. "Living" sets take a phase `t` in [0, 1) and loop seamlessly; the game
 *    repaints their cached textures a few times a second (marbles/animate.ts).
 */
import { BALANCE } from '../../core/balance'
import { shade, symbolPath, type MarbleSymbol } from '../paint'

const TAU = Math.PI * 2

/** Symbol per palette index — the same order as theme.ts. */
const SYMBOLS: readonly MarbleSymbol[] = ['dot', 'triangle', 'diamond', 'plus', 'ring', 'bar']

type SymbolLook = 'engrave' | 'gold' | 'glow' | 'ink' | 'frost' | 'white'

interface SetDef {
  /** Paints the body inside the clip. */
  body(ctx: CanvasRenderingContext2D, R: number, r: number, c: number, t: number): void
  symbol: SymbolLook
  living?: boolean
  /** Specular strength (0 = none). */
  spec?: number
  /** Edge darkening. */
  rim?: number
  /** Outline colour override ('toon' etc.). */
  outline?: (c: number) => string
  outlineWidth?: number
}

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = a
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

function rgb(c: number): [number, number, number] {
  return [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff]
}

/** Nearest palette index for a display colour (symbol fallback). */
export function symbolForColor(color: number): MarbleSymbol {
  const [r, g, b] = rgb(color)
  let best = 0
  let bestD = Infinity
  BALANCE.colors.forEach((p, i) => {
    const [pr, pg, pb] = rgb(p)
    const d = (pr - r) ** 2 + (pg - g) ** 2 + (pb - b) ** 2
    if (d < bestD) {
      bestD = d
      best = i
    }
  })
  return SYMBOLS[best] ?? 'dot'
}

function fill(ctx: CanvasRenderingContext2D, R: number, style: string | CanvasGradient): void {
  ctx.fillStyle = style
  ctx.fillRect(0, 0, R * 2, R * 2)
}

/** Glass-ish sphere body: lit top-left, deep at the rim. */
function sphere(ctx: CanvasRenderingContext2D, R: number, r: number, c: number, hi = 0.6, lo = -0.55): void {
  const g = ctx.createRadialGradient(R * 0.66, R * 0.58, r * 0.05, R, R, r)
  g.addColorStop(0, shade(c, hi))
  g.addColorStop(0.3, shade(c, hi * 0.35))
  g.addColorStop(0.65, shade(c, 0))
  g.addColorStop(1, shade(c, lo))
  fill(ctx, R, g)
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, inner: string, outer: string): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
  g.addColorStop(0, inner)
  g.addColorStop(1, outer)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, rad, 0, TAU)
  ctx.fill()
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, alpha = 0.95): void {
  ctx.fillStyle = `rgba(255,255,255,${alpha})`
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    const rad = i % 2 ? s * 0.2 : s
    ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad)
  }
  ctx.closePath()
  ctx.fill()
}

/** Faceted ring of `n` facets between radii, lit from the top-left. */
function facets(ctx: CanvasRenderingContext2D, R: number, c: number, n: number, r0: number, r1: number, rot = 0, gain = 0.5): void {
  for (let i = 0; i < n; i++) {
    const a0 = rot + (i / n) * TAU
    const a1 = rot + ((i + 1) / n) * TAU
    const lit = Math.cos((a0 + a1) / 2 - Math.PI * 1.25)
    ctx.fillStyle = shade(c, lit * gain + (i % 2 ? 0.08 : -0.06))
    ctx.beginPath()
    ctx.moveTo(R + Math.cos(a0) * r0, R + Math.sin(a0) * r0)
    ctx.lineTo(R + Math.cos(a0) * r1, R + Math.sin(a0) * r1)
    ctx.lineTo(R + Math.cos(a1) * r1, R + Math.sin(a1) * r1)
    ctx.lineTo(R + Math.cos(a1) * r0, R + Math.sin(a1) * r0)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = shade(c, 0.75, 0.55)
    ctx.lineWidth = R * 0.018
    ctx.stroke()
  }
}

const SETS: Record<string, SetDef> = {
  // ---------------------------------------------------------- common
  candy: {
    symbol: 'white',
    spec: 1,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.5, -0.35)
      ctx.save()
      ctx.translate(R, R)
      for (let i = 0; i < 6; i++) {
        ctx.rotate(TAU / 6)
        ctx.fillStyle = shade(c, 0.55, 0.55)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.quadraticCurveTo(r * 0.6, -r * 0.2, r * 1.1, r * 0.1)
        ctx.quadraticCurveTo(r * 0.5, r * 0.15, 0, 0)
        ctx.fill()
      }
      ctx.restore()
    },
  },
  stone: {
    symbol: 'engrave',
    spec: 0.55,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.4, -0.45)
      const rand = rng(c ^ 0x51)
      for (let i = 0; i < 5; i++) {
        ctx.strokeStyle = i % 2 ? shade(c, 0.7, 0.55) : shade(c, -0.55, 0.45)
        ctx.lineWidth = r * (0.02 + rand() * 0.04)
        ctx.beginPath()
        let x = R - r + rand() * r * 0.4
        let y = R - r * 0.8 + rand() * r * 1.6
        ctx.moveTo(x, y)
        for (let k = 0; k < 6; k++) {
          x += r * 0.35
          y += (rand() - 0.5) * r * 0.6
          ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
    },
  },
  toon: {
    symbol: 'ink',
    spec: 0,
    rim: 0,
    outline: () => '#0a0a12',
    outlineWidth: 0.06,
    body(ctx, R, r, c) {
      fill(ctx, R, shade(c, 0.05))
      ctx.fillStyle = shade(c, -0.38)
      ctx.beginPath()
      ctx.arc(R + r * 0.25, R + r * 0.28, r * 1.02, 0, TAU)
      ctx.arc(R - r * 0.05, R - r * 0.05, r * 0.92, 0, TAU, true)
      ctx.fill('evenodd')
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.ellipse(R - r * 0.38, R - r * 0.42, r * 0.22, r * 0.13, -0.6, 0, TAU)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(R - r * 0.08, R - r * 0.6, r * 0.06, 0, TAU)
      ctx.fill()
    },
  },
  bubble: {
    symbol: 'white',
    spec: 1,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.75, -0.3)
      const rand = rng(c ^ 0x77)
      for (let i = 0; i < 16; i++) {
        const a = rand() * TAU
        const d = Math.sqrt(rand()) * r * 0.82
        const s = r * (0.03 + rand() * 0.08)
        const x = R + Math.cos(a) * d
        const y = R + Math.sin(a) * d
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'
        ctx.lineWidth = s * 0.35
        ctx.beginPath()
        ctx.arc(x, y, s, 0, TAU)
        ctx.stroke()
        ctx.fillStyle = 'rgba(255,255,255,0.9)'
        ctx.beginPath()
        ctx.arc(x - s * 0.35, y - s * 0.35, s * 0.3, 0, TAU)
        ctx.fill()
      }
    },
  },
  // ---------------------------------------------------------- rare
  ribbon: {
    symbol: 'white',
    spec: 1,
    body(ctx, R, r, c) {
      const g = ctx.createRadialGradient(R * 0.7, R * 0.6, r * 0.05, R, R, r)
      g.addColorStop(0, shade(c, 0.85))
      g.addColorStop(0.7, shade(c, 0.25))
      g.addColorStop(1, shade(c, -0.35))
      fill(ctx, R, g)
      ctx.lineCap = 'round'
      for (let k = 0; k < 4; k++) {
        const off = (k - 1.5) * r * 0.34
        ctx.strokeStyle = k % 2 ? shade(c, -0.35, 0.9) : 'rgba(255,255,255,0.85)'
        ctx.lineWidth = r * (k % 2 ? 0.16 : 0.07)
        ctx.beginPath()
        for (let s = -1; s <= 1.0001; s += 0.05) {
          const x = R + s * r
          const y = R + off * Math.cos(s * 2.2) + Math.sin(s * 3 + k) * r * 0.12
          if (s === -1) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
    },
  },
  frost: {
    symbol: 'frost',
    spec: 1,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.85, -0.3)
      const rand = rng(c ^ 0x3c)
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'
      ctx.lineCap = 'round'
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + rand() * 0.3
        const x0 = R + Math.cos(a) * r
        const y0 = R + Math.sin(a) * r
        const len = r * (0.35 + rand() * 0.25)
        const ia = a + Math.PI
        ctx.lineWidth = r * 0.03
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x0 + Math.cos(ia) * len, y0 + Math.sin(ia) * len)
        for (const f of [0.35, 0.65]) {
          const bx = x0 + Math.cos(ia) * len * f
          const by = y0 + Math.sin(ia) * len * f
          for (const s of [-1, 1]) {
            ctx.moveTo(bx, by)
            ctx.lineTo(bx + Math.cos(ia + s * 0.8) * len * 0.3, by + Math.sin(ia + s * 0.8) * len * 0.3)
          }
        }
        ctx.stroke()
      }
      const frost = ctx.createRadialGradient(R, R, r * 0.5, R, R, r)
      frost.addColorStop(0, 'rgba(255,255,255,0)')
      frost.addColorStop(1, 'rgba(230,248,255,0.55)')
      fill(ctx, R, frost)
    },
  },
  lapis: {
    symbol: 'gold',
    spec: 0.7,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.3, -0.6)
      const rand = rng(c ^ 0x1a)
      ctx.strokeStyle = shade(c, 0.4, 0.45)
      ctx.lineWidth = r * 0.05
      for (let i = 0; i < 3; i++) {
        ctx.beginPath()
        ctx.moveTo(R - r, R + (rand() - 0.5) * r)
        ctx.bezierCurveTo(R - r * 0.3, R + (rand() - 0.5) * r * 2, R + r * 0.3, R + (rand() - 0.5) * r * 2, R + r, R + (rand() - 0.5) * r)
        ctx.stroke()
      }
      for (let i = 0; i < 30; i++) {
        const a = rand() * TAU
        const d = Math.sqrt(rand()) * r
        ctx.fillStyle = rand() < 0.5 ? '#ffe28a' : '#d8a020'
        ctx.beginPath()
        ctx.arc(R + Math.cos(a) * d, R + Math.sin(a) * d, r * (0.015 + rand() * 0.03), 0, TAU)
        ctx.fill()
      }
    },
  },
  cabochon: {
    symbol: 'white',
    spec: 1.1,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.55, -0.65)
      // Asterism: a six-rayed star of light across the dome.
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.translate(R * 0.86, R * 0.82)
      for (let i = 0; i < 3; i++) {
        ctx.rotate(Math.PI / 3)
        const g = ctx.createLinearGradient(-r, 0, r, 0)
        g.addColorStop(0, 'rgba(255,255,255,0)')
        g.addColorStop(0.5, 'rgba(255,255,255,0.55)')
        g.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.fillStyle = g
        ctx.fillRect(-r, -r * 0.025, r * 2, r * 0.05)
      }
      ctx.restore()
    },
  },
  silver: {
    symbol: 'engrave',
    spec: 1,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.5, -0.5)
      // Chrome bands like a jeweller's ornament.
      for (const y of [-0.55, 0.55]) {
        const by = R + y * r
        const g = ctx.createLinearGradient(0, by - r * 0.1, 0, by + r * 0.1)
        g.addColorStop(0, '#f6f8ff')
        g.addColorStop(0.45, '#8a92a8')
        g.addColorStop(0.55, '#3a4050')
        g.addColorStop(1, '#dfe6f5')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.ellipse(R, by, r, r * 0.12, 0, 0, TAU)
        ctx.fill()
      }
    },
  },
  // ---------------------------------------------------------- epic
  emerald: {
    symbol: 'white',
    spec: 0.9,
    body(ctx, R, r, c) {
      fill(ctx, R, shade(c, -0.3))
      // Step cut: concentric octagons, alternating lit and dark.
      for (let k = 0; k < 4; k++) {
        const rad = r * (1.05 - k * 0.22)
        facets(ctx, R, c, 8, rad - r * 0.22, rad, Math.PI / 8, 0.55 - k * 0.05)
      }
      ctx.fillStyle = shade(c, 0.45)
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU
        ctx.lineTo(R + Math.cos(a) * r * 0.2, R + Math.sin(a) * r * 0.2)
      }
      ctx.fill()
      star(ctx, R * 1.38, R * 0.66, r * 0.14)
    },
  },
  gilded: {
    symbol: 'gold',
    spec: 0.9,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.45, -0.6)
      // Gold filigree scrolls.
      ctx.strokeStyle = '#f2c23a'
      ctx.lineWidth = r * 0.045
      ctx.lineCap = 'round'
      for (let i = 0; i < 4; i++) {
        ctx.save()
        ctx.translate(R, R)
        ctx.rotate((i / 4) * TAU + Math.PI / 4)
        ctx.beginPath()
        ctx.moveTo(r * 0.45, 0)
        ctx.bezierCurveTo(r * 0.7, -r * 0.3, r * 0.95, -r * 0.05, r * 0.8, r * 0.12)
        ctx.arc(r * 0.72, r * 0.1, r * 0.08, 0, Math.PI * 1.6)
        ctx.stroke()
        ctx.restore()
      }
      ctx.beginPath()
      ctx.arc(R, R, r * 0.46, 0, TAU)
      ctx.stroke()
    },
  },
  rosegold: {
    symbol: 'engrave',
    spec: 1,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.6, -0.5)
      // Brushed concentric grooves.
      for (let k = 1; k < 14; k++) {
        ctx.strokeStyle = k % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'
        ctx.lineWidth = r * 0.025
        ctx.beginPath()
        ctx.arc(R, R, (k / 14) * r, 0, TAU)
        ctx.stroke()
      }
      ctx.strokeStyle = '#f0b2a0'
      ctx.lineWidth = r * 0.14
      ctx.beginPath()
      ctx.arc(R, R, r * 0.95, 0, TAU)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(255,240,230,0.8)'
      ctx.lineWidth = r * 0.03
      ctx.beginPath()
      ctx.arc(R, R, r * 0.9, Math.PI * 1.05, Math.PI * 1.6)
      ctx.stroke()
    },
  },
  scarab: {
    symbol: 'gold',
    spec: 0.8,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.4, -0.55)
      // Faience glaze crackle + a carved scarab in low relief.
      ctx.strokeStyle = shade(c, -0.5, 0.35)
      ctx.lineWidth = r * 0.04
      ctx.save()
      ctx.translate(R, R)
      ctx.beginPath()
      ctx.ellipse(0, r * 0.12, r * 0.42, r * 0.52, 0, 0, TAU)
      ctx.moveTo(0, -r * 0.4)
      ctx.lineTo(0, r * 0.64)
      ctx.moveTo(-r * 0.42, -r * 0.1)
      ctx.lineTo(r * 0.42, -r * 0.1)
      for (const s of [-1, 1]) {
        ctx.moveTo(s * r * 0.4, r * 0.1)
        ctx.lineTo(s * r * 0.75, r * 0.0)
        ctx.moveTo(s * r * 0.4, r * 0.4)
        ctx.lineTo(s * r * 0.72, r * 0.55)
        ctx.moveTo(s * r * 0.2, -r * 0.45)
        ctx.lineTo(s * r * 0.55, -r * 0.7)
      }
      ctx.stroke()
      ctx.restore()
    },
  },
  lava: {
    symbol: 'glow',
    living: true,
    spec: 0.6,
    rim: 0.3,
    body(ctx, R, r, c, t) {
      const pulse = 0.5 + 0.5 * Math.sin(t * TAU)
      // Molten colour underneath.
      const g = ctx.createRadialGradient(R, R, 0, R, R, r)
      g.addColorStop(0, shade(c, 0.85))
      g.addColorStop(0.5, shade(c, 0.35 + pulse * 0.2))
      g.addColorStop(1, shade(c, -0.2))
      fill(ctx, R, g)
      // Dark crust plates drifting slowly.
      const rand = rng(c ^ 0x99)
      ctx.fillStyle = shade(c, -0.82)
      for (let i = 0; i < 9; i++) {
        const a = rand() * TAU + t * TAU * 0.1
        const d = Math.sqrt(rand()) * r * 0.85
        const s = r * (0.17 + rand() * 0.14)
        ctx.beginPath()
        for (let k = 0; k < 6; k++) {
          const ka = (k / 6) * TAU + rand() * 0.4
          ctx.lineTo(R + Math.cos(a) * d + Math.cos(ka) * s, R + Math.sin(a) * d + Math.sin(ka) * s * 0.85)
        }
        ctx.closePath()
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'lighter'
      glow(ctx, R, R, r, shade(c, 0.6, 0.25 + pulse * 0.3), 'rgba(0,0,0,0)')
      ctx.globalCompositeOperation = 'source-over'
    },
  },
  poison: {
    symbol: 'glow',
    living: true,
    spec: 1,
    body(ctx, R, r, c, t) {
      sphere(ctx, R, r, c, 0.65, -0.45)
      // Rising bubbles that loop with the phase.
      const rand = rng(c ^ 0x42)
      for (let i = 0; i < 12; i++) {
        const x = R + (rand() - 0.5) * r * 1.4
        const speed = 0.6 + rand() * 0.8
        const y = R + r - ((rand() + t * speed) % 1) * r * 2
        const s = r * (0.04 + rand() * 0.08)
        ctx.fillStyle = shade(c, 0.8, 0.55)
        ctx.beginPath()
        ctx.arc(x, y, s, 0, TAU)
        ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,0.8)'
        ctx.beginPath()
        ctx.arc(x - s * 0.35, y - s * 0.35, s * 0.3, 0, TAU)
        ctx.fill()
      }
      // A toxic meniscus line sloshing.
      ctx.strokeStyle = shade(c, 0.9, 0.6)
      ctx.lineWidth = r * 0.05
      ctx.beginPath()
      for (let s = -1; s <= 1.0001; s += 0.1) {
        const y = R + r * 0.25 + Math.sin(s * 3 + t * TAU) * r * 0.08
        if (s === -1) ctx.moveTo(R + s * r, y)
        else ctx.lineTo(R + s * r, y)
      }
      ctx.stroke()
    },
  },
  lightning: {
    symbol: 'glow',
    living: true,
    spec: 0.9,
    rim: 0.35,
    body(ctx, R, r, c, t) {
      fill(ctx, R, shade(c, -0.5))
      glow(ctx, R, R, r * 1.05, shade(c, 0.3, 0.95), shade(c, -0.3, 0.2))
      // Bolts re-roll each frame step for a flicker.
      const step = Math.floor(t * 12)
      const rand = rng((c ^ 0xb017) + step * 7919)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (let i = 0; i < 3; i++) {
        const a = rand() * TAU
        let x = R
        let y = R
        const pts: Array<[number, number]> = [[x, y]]
        for (let k = 1; k <= 5; k++) {
          const d = (k / 5) * r * 0.95
          x = R + Math.cos(a + (rand() - 0.5) * 0.9) * d
          y = R + Math.sin(a + (rand() - 0.5) * 0.9) * d
          pts.push([x, y])
        }
        for (const [w, col] of [
          [0.16, shade(c, 0.4, 0.45)],
          [0.05, 'rgba(255,255,255,0.95)'],
        ] as Array<[number, string]>) {
          ctx.strokeStyle = col
          ctx.lineWidth = r * w
          ctx.beginPath()
          pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
          ctx.stroke()
        }
      }
      glow(ctx, R, R, r * 0.25, 'rgba(255,255,255,0.95)', shade(c, 0.4, 0))
    },
  },
  // ---------------------------------------------------------- legendary
  horus: {
    symbol: 'gold',
    spec: 0.9,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.4, -0.6)
      // Eye of Horus inlaid in gold; the symbol becomes its iris.
      ctx.save()
      ctx.translate(R, R * 0.96)
      ctx.strokeStyle = '#f2c23a'
      ctx.fillStyle = 'rgba(10,8,20,0.55)'
      ctx.lineWidth = r * 0.06
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(-r * 0.7, 0)
      ctx.quadraticCurveTo(0, -r * 0.55, r * 0.7, 0)
      ctx.quadraticCurveTo(0, r * 0.45, -r * 0.7, 0)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-r * 0.72, -r * 0.42)
      ctx.quadraticCurveTo(0, -r * 0.78, r * 0.78, -r * 0.4)
      ctx.moveTo(-r * 0.15, r * 0.2)
      ctx.lineTo(-r * 0.25, r * 0.7)
      ctx.moveTo(r * 0.15, r * 0.2)
      ctx.quadraticCurveTo(r * 0.45, r * 0.55, r * 0.3, r * 0.75)
      ctx.arc(r * 0.22, r * 0.7, r * 0.08, 0, Math.PI * 1.5)
      ctx.stroke()
      ctx.restore()
    },
  },
  opal: {
    symbol: 'white',
    living: true,
    spec: 1,
    body(ctx, R, r, c, t) {
      sphere(ctx, R, r, c, 0.7, -0.35)
      // Play-of-colour flecks whose hue walks round the wheel with t.
      const rand = rng(c ^ 0x0a1)
      ctx.globalCompositeOperation = 'overlay'
      for (let i = 0; i < 26; i++) {
        const a = rand() * TAU
        const d = Math.sqrt(rand()) * r * 0.95
        const hue = (rand() * 360 + t * 360) % 360
        ctx.fillStyle = `hsla(${hue}, 100%, 60%, 0.75)`
        ctx.beginPath()
        ctx.ellipse(R + Math.cos(a) * d, R + Math.sin(a) * d, r * (0.08 + rand() * 0.12), r * (0.05 + rand() * 0.08), rand() * 3, 0, TAU)
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'source-over'
    },
  },
  nebula: {
    symbol: 'engrave',
    living: true,
    spec: 0.8,
    rim: 0.35,
    body(ctx, R, r, c, t) {
      fill(ctx, R, shade(c, -0.6))
      ctx.save()
      ctx.translate(R, R)
      ctx.rotate(t * TAU)
      ctx.globalCompositeOperation = 'lighter'
      const rand = rng(c ^ 0x5e)
      for (let i = 0; i < 6; i++) {
        const a = rand() * TAU
        const d = rand() * r * 0.5
        glow(ctx, Math.cos(a) * d, Math.sin(a) * d, r * (0.4 + rand() * 0.35), shade(c, 0.3 + rand() * 0.4, 0.7), shade(c, 0, 0))
      }
      ctx.globalCompositeOperation = 'source-over'
      for (let i = 0; i < 26; i++) {
        const a = rand() * TAU
        const d = Math.sqrt(rand()) * r
        ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * Math.abs(Math.sin(t * TAU * 2 + i))})`
        ctx.beginPath()
        ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * (rand() < 0.15 ? 0.045 : 0.022), 0, TAU)
        ctx.fill()
      }
      ctx.restore()
    },
  },
  vortex: {
    symbol: 'white',
    living: true,
    spec: 0.9,
    body(ctx, R, r, c, t) {
      sphere(ctx, R, r, c, 0.3, -0.7)
      ctx.save()
      ctx.translate(R, R)
      ctx.rotate(-t * TAU)
      for (let arm = 0; arm < 3; arm++) {
        ctx.rotate(TAU / 3)
        ctx.strokeStyle = shade(c, 0.75, 0.7)
        ctx.lineWidth = r * 0.12
        ctx.lineCap = 'round'
        ctx.beginPath()
        for (let k = 0; k <= 30; k++) {
          const f = k / 30
          const a = f * Math.PI * 1.6
          const d = f * r
          if (k) ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d)
          else ctx.moveTo(0, 0)
        }
        ctx.stroke()
      }
      ctx.restore()
      glow(ctx, R, R, r * 0.35, 'rgba(255,255,255,0.9)', shade(c, 0.5, 0))
    },
  },
  plasma: {
    symbol: 'glow',
    living: true,
    spec: 1,
    rim: 0.3,
    body(ctx, R, r, c, t) {
      fill(ctx, R, shade(c, -0.5))
      glow(ctx, R, R, r, shade(c, 0.15, 0.85), shade(c, -0.3, 0.3))
      ctx.lineCap = 'round'
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + Math.sin(t * TAU + i * 1.7) * 0.45
        const wob = Math.sin(t * TAU * 2 + i) * 0.35
        for (const [w, col] of [
          [0.12, shade(c, 0.35, 0.45)],
          [0.035, 'rgba(255,255,255,0.9)'],
        ] as Array<[number, string]>) {
          ctx.strokeStyle = col
          ctx.lineWidth = r * w
          ctx.beginPath()
          ctx.moveTo(R, R)
          ctx.quadraticCurveTo(
            R + Math.cos(a + wob) * r * 0.55,
            R + Math.sin(a + wob) * r * 0.55,
            R + Math.cos(a) * r * 0.97,
            R + Math.sin(a) * r * 0.97,
          )
          ctx.stroke()
        }
        glow(ctx, R + Math.cos(a) * r * 0.95, R + Math.sin(a) * r * 0.95, r * 0.14, 'rgba(255,255,255,0.9)', shade(c, 0.5, 0))
      }
      glow(ctx, R, R, r * 0.3, 'rgba(255,255,255,1)', shade(c, 0.6, 0))
    },
  },
  diamond: {
    symbol: 'white',
    living: true,
    spec: 1.1,
    body(ctx, R, r, c, t) {
      fill(ctx, R, shade(c, -0.1))
      facets(ctx, R, c, 16, r * 0.62, r * 1.05, t * 0, 0.6)
      facets(ctx, R, c, 8, r * 0.36, r * 0.62, Math.PI / 8, 0.5)
      const tg = ctx.createLinearGradient(R - r * 0.36, R - r * 0.36, R + r * 0.36, R + r * 0.36)
      tg.addColorStop(0, shade(c, 0.85))
      tg.addColorStop(1, shade(c, 0.15))
      ctx.fillStyle = tg
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU
        ctx.lineTo(R + Math.cos(a) * r * 0.36, R + Math.sin(a) * r * 0.36)
      }
      ctx.fill()
      // Fire: rainbow dispersion + twinkling stars.
      ctx.globalCompositeOperation = 'overlay'
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.3
        ctx.fillStyle = `hsla(${i * 60}, 100%, 60%, 0.28)`
        ctx.beginPath()
        ctx.moveTo(R, R)
        ctx.arc(R, R, r, a, a + 0.25)
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'source-over'
      for (const [x, y, s, ph] of [
        [1.36, 0.66, 0.2, 0],
        [0.62, 1.4, 0.13, 0.33],
        [1.42, 1.3, 0.1, 0.66],
      ]) {
        const k = 0.35 + 0.65 * Math.max(0, Math.sin((t + ph) * TAU))
        star(ctx, R * x, R * y, r * s * k, k)
      }
    },
  },
  // ------------------------------------------------- event-only (live-ops)
  /** Ramadan evenings: warm glass with a lantern's pierced gold cage and a living flame. */
  lantern: {
    symbol: 'gold',
    living: true,
    spec: 0.8,
    body(ctx, R, r, c, t) {
      sphere(ctx, R, r, c, 0.5, -0.55)
      const flick = 0.75 + 0.25 * Math.sin(t * TAU * 3) * Math.sin(t * TAU)
      ctx.globalCompositeOperation = 'lighter'
      glow(ctx, R, R * 1.1, r * 0.75 * flick, 'rgba(255,214,140,0.55)', 'rgba(255,160,60,0)')
      ctx.globalCompositeOperation = 'source-over'
      // Pierced cage: gold ribs and a row of small star cut-outs.
      ctx.strokeStyle = '#f2c23a'
      ctx.lineWidth = r * 0.05
      for (const k of [-0.55, 0, 0.55]) {
        ctx.beginPath()
        ctx.ellipse(R + k * r * 0.9, R, r * (1 - Math.abs(k) * 0.6) * 0.35, r * 0.98, 0, 0, TAU)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.ellipse(R, R, r * 0.98, r * 0.3, 0, 0, TAU)
      ctx.stroke()
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU
        star(ctx, R + Math.cos(a) * r * 0.62, R + Math.sin(a) * r * 0.62 * 0.5, r * 0.07, 0.75 * flick)
      }
    },
  },
  /** Novruz: deep lacquer with gold buta (paisley) flames. */
  buta: {
    symbol: 'white',
    spec: 0.9,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.4, -0.6)
      ctx.fillStyle = 'rgba(242,194,58,0.9)'
      for (let i = 0; i < 5; i++) {
        ctx.save()
        ctx.translate(R, R)
        ctx.rotate((i / 5) * TAU + 0.3)
        ctx.translate(0, -r * 0.64)
        const s = r * 0.17
        ctx.beginPath()
        ctx.moveTo(0, s)
        ctx.bezierCurveTo(-s * 1.1, s * 0.9, -s * 0.9, -s * 0.6, s * 0.3, -s)
        ctx.bezierCurveTo(-s * 0.1, -s * 0.4, s * 1.1, -s * 0.1, 0, s)
        ctx.fill()
        ctx.restore()
      }
      ctx.strokeStyle = 'rgba(242,194,58,0.7)'
      ctx.lineWidth = r * 0.03
      ctx.beginPath()
      ctx.arc(R, R, r * 0.42, 0, TAU)
      ctx.stroke()
    },
  },
  /** Kurban Bayramı: white-glazed tile glass with tulip line work. */
  tulip: {
    symbol: 'engrave',
    spec: 1,
    body(ctx, R, r, c) {
      sphere(ctx, R, r, c, 0.55, -0.45)
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.lineWidth = r * 0.04
      for (let i = 0; i < 3; i++) {
        ctx.save()
        ctx.translate(R, R)
        ctx.rotate((i / 3) * TAU)
        ctx.translate(0, -r * 0.55)
        const s = r * 0.22
        ctx.beginPath()
        ctx.moveTo(0, s)
        ctx.quadraticCurveTo(-s * 0.9, s * 0.2, -s * 0.5, -s)
        ctx.lineTo(-s * 0.15, -s * 0.3)
        ctx.lineTo(0, -s * 1.1)
        ctx.lineTo(s * 0.15, -s * 0.3)
        ctx.lineTo(s * 0.5, -s)
        ctx.quadraticCurveTo(s * 0.9, s * 0.2, 0, s)
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      }
    },
  },
  /** Victory Day: a living flame rising inside the glass. */
  flame: {
    symbol: 'glow',
    living: true,
    spec: 0.7,
    rim: 0.35,
    body(ctx, R, r, c, t) {
      sphere(ctx, R, r, c, 0.35, -0.65)
      ctx.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 3; i++) {
        const ph = (t + i / 3) % 1
        const y = R + r * 0.7 - ph * r * 1.3
        const s = r * (0.45 - ph * 0.3)
        glow(ctx, R + Math.sin((ph + i) * TAU) * r * 0.12, y, s, shade(c, 0.85, 0.6 * (1 - ph)), 'rgba(0,0,0,0)')
      }
      ctx.globalCompositeOperation = 'source-over'
    },
  },
  /** New Year: a snow globe, flakes drifting down inside. */
  snowglobe: {
    symbol: 'frost',
    living: true,
    spec: 1.1,
    body(ctx, R, r, c, t) {
      sphere(ctx, R, r, c, 0.55, -0.5)
      const rand = rng(c ^ 0x5157)
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      for (let i = 0; i < 14; i++) {
        const x0 = R + (rand() - 0.5) * r * 1.5
        const y = R - r + (((rand() + t) % 1) * r * 2)
        const x = x0 + Math.sin((t + rand()) * TAU) * r * 0.06
        ctx.beginPath()
        ctx.arc(x, y, r * (0.025 + rand() * 0.03), 0, TAU)
        ctx.fill()
      }
      // A snow bank at the bottom of the globe.
      ctx.fillStyle = 'rgba(245,250,255,0.85)'
      ctx.beginPath()
      ctx.ellipse(R, R + r * 0.95, r * 0.9, r * 0.32, 0, Math.PI, 0)
      ctx.fill()
    },
  },
}

// ------------------------------------------------------------ finishing

function paintSymbol(ctx: CanvasRenderingContext2D, look: SymbolLook, symbol: MarbleSymbol, R: number, r: number, c: number, t: number): void {
  if (symbol === 'none') return
  const s = r * 0.36
  const cx = R
  const cy = R * 1.04
  ctx.save()
  switch (look) {
    case 'gold': {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      symbolPath(ctx, symbol, cx, cy + r * 0.05, s)
      ctx.fill()
      const g = ctx.createLinearGradient(cx - s, cy - s, cx + s, cy + s)
      g.addColorStop(0, '#fff4c0')
      g.addColorStop(0.45, '#f2c23a')
      g.addColorStop(1, '#a8740a')
      ctx.fillStyle = g
      symbolPath(ctx, symbol, cx, cy, s)
      ctx.fill()
      ctx.strokeStyle = 'rgba(90,50,0,0.85)'
      ctx.lineWidth = r * 0.03
      ctx.stroke()
      break
    }
    case 'glow': {
      const pulse = 0.75 + 0.25 * Math.sin(t * TAU)
      ctx.shadowColor = 'rgba(255,255,255,0.9)'
      ctx.shadowBlur = r * 0.25
      ctx.fillStyle = `rgba(255,255,255,${0.75 * pulse + 0.2})`
      symbolPath(ctx, symbol, cx, cy, s)
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.strokeStyle = shade(c, -0.6, 0.8)
      ctx.lineWidth = r * 0.03
      ctx.stroke()
      break
    }
    case 'ink':
      ctx.fillStyle = '#0a0a12'
      symbolPath(ctx, symbol, cx, cy, s)
      ctx.fill()
      break
    case 'frost':
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      symbolPath(ctx, symbol, cx, cy, s)
      ctx.fill()
      ctx.strokeStyle = shade(c, -0.4, 0.8)
      ctx.lineWidth = r * 0.03
      ctx.stroke()
      break
    case 'white':
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      symbolPath(ctx, symbol, cx, cy + r * 0.05, s)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      symbolPath(ctx, symbol, cx, cy, s)
      ctx.fill()
      break
    default:
      // Engraved: light lower bevel, dark cut.
      ctx.fillStyle = 'rgba(255,255,255,0.5)'
      symbolPath(ctx, symbol, cx, cy + r * 0.07, s)
      ctx.fill()
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      symbolPath(ctx, symbol, cx, cy, s)
      ctx.fill()
  }
  ctx.restore()
}

function specular(ctx: CanvasRenderingContext2D, R: number, r: number, k: number): void {
  if (k <= 0) return
  ctx.save()
  ctx.translate(R * 0.62, R * 0.48)
  ctx.rotate(-0.4)
  ctx.scale(1, 0.62)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.44)
  g.addColorStop(0, `rgba(255,255,255,${Math.min(1, 0.9 * k)})`)
  g.addColorStop(0.4, `rgba(255,255,255,${0.4 * k})`)
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.44, 0, TAU)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = `rgba(255,255,255,${Math.min(1, 0.95 * k)})`
  ctx.beginPath()
  ctx.ellipse(R * 0.5, R * 0.32, r * 0.1, r * 0.065, -0.5, 0, TAU)
  ctx.fill()
}

export const EXTRA_SET_IDS: readonly string[] = Object.keys(SETS)

export function isExtraSet(style: string | undefined): boolean {
  return !!style && style in SETS
}

export function isLivingSet(style: string | undefined): boolean {
  return !!style && !!SETS[style]?.living
}

/**
 * Paints one marble of set `style` filling (0,0)-(size,size).
 * `symbol` 'none' means "pick by colour" — sets always carry a symbol.
 */
export function paintSetMarble(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: number,
  symbol: MarbleSymbol,
  style: string,
  t = 0,
): void {
  const def = SETS[style]
  if (!def) return
  const R = size / 2
  const r = R - size * 0.025
  const sym = symbol === 'none' ? symbolForColor(color) : symbol
  ctx.save()
  ctx.beginPath()
  ctx.arc(R, R, r, 0, TAU)
  ctx.clip()
  def.body(ctx, R, r, color, t)
  paintSymbol(ctx, def.symbol, sym, R, r, color, t)
  const rim = def.rim ?? 0.45
  if (rim > 0) {
    const g = ctx.createRadialGradient(R, R, r * 0.7, R, R, r)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(1, `rgba(0,0,0,${rim})`)
    fill(ctx, R, g)
  }
  // Bounce light from the lower right keeps the sphere round.
  const b = ctx.createRadialGradient(R * 1.4, R * 1.45, 0, R * 1.4, R * 1.45, r * 0.7)
  b.addColorStop(0, shade(color, 0.7, 0.35))
  b.addColorStop(1, 'rgba(255,255,255,0)')
  fill(ctx, R, b)
  ctx.restore()
  ctx.strokeStyle = def.outline ? def.outline(color) : 'rgba(0,0,0,0.5)'
  ctx.lineWidth = size * (def.outlineWidth ?? 0.022)
  ctx.beginPath()
  ctx.arc(R, R, r - size * 0.006, 0, TAU)
  ctx.stroke()
  specular(ctx, R, r, def.spec ?? 0.85)
}
