/**
 * Engine-free painters for the gilded Egyptian UI kit shared by every
 * secondary screen: the panel (basalt-lapis slab in a thin gold frame) and
 * the tomb wall behind the screens (carved sandstone lit by torches).
 *
 * Same visual language as the title screen (`egyptPaint.ts`): gold has a
 * metallic horizon, stone carries pyrite flecks, the key light comes from
 * the top. Pure Canvas 2D so tests and scripts can render it anywhere.
 */
import { rng, type PlaqueTone } from './egyptPaint'


/** Stone tone of a plaque button for a legacy accent colour. */
export function toneOfAccent(accent: number): PlaqueTone {
  const r = (accent >> 16) & 255
  const g = (accent >> 8) & 255
  const b = accent & 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const sat = max === 0 ? 0 : (max - min) / max
  if (sat < 0.3) return 'basalt'
  let hue = 0
  const d = max - min
  if (max === r) hue = ((g - b) / d + 6) % 6
  else if (max === g) hue = (b - r) / d + 2
  else hue = (r - g) / d + 4
  hue *= 60
  // Gold/yellow is the default accent: the classic lapis plaque.
  if (hue >= 40 && hue < 70) return 'lapis'
  if (hue < 25 || hue >= 330) return 'carnelian'
  if (hue < 40) return 'carnelian'
  if (hue < 150) return 'malachite'
  if (hue < 200) return 'turquoise'
  if (hue < 260) return 'lapis'
  return 'amethyst'
}

/** Metallic gold gradient between y0 and y1 (bright, horizon, bright). */
export function goldGradient(ctx: CanvasRenderingContext2D, y0: number, y1: number): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, '#fff6cc')
  g.addColorStop(0.35, '#f0bf4a')
  g.addColorStop(0.5, '#9a5e14')
  g.addColorStop(0.62, '#d9a23a')
  g.addColorStop(1, '#fff0a8')
  return g
}

/**
 * Gilded panel: dark basalt-lapis slab with pyrite flecks, a thin bevelled
 * gold frame, a hairline in the accent colour and small gold corner studs.
 */
export function paintGildedPanel(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: number,
  opts: { radius?: number; alpha?: number } = {},
): void {
  const a = opts.alpha ?? 0.96
  const small = Math.min(w, h)
  const fw = Math.max(2, Math.min(6, small * 0.05))
  const inset = fw / 2 + 1
  const r = Math.min(opts.radius ?? 16, small / 2 - inset)
  const x = inset
  const y = inset
  const W = w - inset * 2
  const H = h - inset * 2

  // Slab.
  const body = ctx.createLinearGradient(0, 0, 0, h)
  body.addColorStop(0, `rgba(36, 42, 70, ${a})`)
  body.addColorStop(0.45, `rgba(20, 23, 42, ${a})`)
  body.addColorStop(1, `rgba(11, 12, 22, ${a})`)
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.roundRect(x, y, W, H, r)
  ctx.fill()

  ctx.save()
  ctx.clip()
  // Pyrite flecks and stone grain (deterministic per size).
  const rand = rng(Math.round(w * 31 + h * 7))
  const flecks = Math.min(500, (W * H) / 700)
  const dot = Math.max(1, small * 0.012)
  for (let i = 0; i < flecks; i++) {
    const p = rand()
    ctx.fillStyle = p > 0.95 ? `rgba(255,214,120,${0.15 + rand() * 0.25})` : `rgba(${p > 0.45 ? '255,255,255' : '0,0,0'},${rand() * 0.07})`
    ctx.fillRect(x + rand() * W, y + rand() * H, dot, dot)
  }
  // Soft top light and an accent-tinted floor glow.
  const top = ctx.createLinearGradient(0, y, 0, y + Math.min(H * 0.5, 60))
  top.addColorStop(0, 'rgba(255,240,200,0.10)')
  top.addColorStop(1, 'rgba(255,240,200,0)')
  ctx.fillStyle = top
  ctx.fillRect(x, y, W, H)
  const ar = (accent >> 16) & 255
  const ag = (accent >> 8) & 255
  const ab = accent & 255
  const floor = ctx.createRadialGradient(w / 2, h, 0, w / 2, h, Math.max(W, H) * 0.7)
  floor.addColorStop(0, `rgba(${ar},${ag},${ab},0.10)`)
  floor.addColorStop(1, `rgba(${ar},${ag},${ab},0)`)
  ctx.fillStyle = floor
  ctx.fillRect(x, y, W, H)
  ctx.restore()

  // Dark outline, gold frame, bright bevel.
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(26,12,2,0.9)'
  ctx.lineWidth = fw + 2
  ctx.beginPath()
  ctx.roundRect(x, y, W, H, r)
  ctx.stroke()
  ctx.strokeStyle = goldGradient(ctx, y, y + H)
  ctx.lineWidth = fw
  ctx.stroke()
  // Bright bevel on the upper lip only (clipped, so no line crosses the slab).
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, w, y + Math.min(H * 0.35, r + fw * 2))
  ctx.clip()
  ctx.strokeStyle = 'rgba(255,255,235,0.55)'
  ctx.lineWidth = Math.max(0.75, fw * 0.25)
  ctx.beginPath()
  ctx.roundRect(x - fw * 0.2, y - fw * 0.2, W + fw * 0.4, H + fw * 0.4, r)
  ctx.stroke()
  ctx.restore()

  // Accent hairline inside the frame.
  const ii = fw / 2 + Math.max(2, fw * 0.6)
  if (W > ii * 4 && H > ii * 4) {
    ctx.strokeStyle = `rgba(${ar},${ag},${ab},0.55)`
    ctx.lineWidth = Math.max(1, fw * 0.3)
    ctx.beginPath()
    ctx.roundRect(x + ii, y + ii, W - ii * 2, H - ii * 2, Math.max(1, r - ii))
    ctx.stroke()
  }

  // Corner studs on larger panels.
  if (small >= 70) {
    const s = Math.max(2.5, fw * 0.9)
    const o = Math.max(r * 0.3, fw)
    for (const [cx, cy] of [
      [x + o, y + o],
      [x + W - o, y + o],
      [x + o, y + H - o],
      [x + W - o, y + H - o],
    ]) {
      ctx.fillStyle = goldGradient(ctx, cy - s, cy + s)
      ctx.strokeStyle = 'rgba(26,12,2,0.85)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(cx, cy - s)
      ctx.lineTo(cx + s, cy)
      ctx.lineTo(cx, cy + s)
      ctx.lineTo(cx - s, cy)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
  }
}

/** Positions of the torches on a tomb wall of size w×h (shared with the live layer). */
export function tombTorches(w: number, h: number): Array<{ x: number; y: number }> {
  const portrait = h > w
  const y = h * (portrait ? 0.2 : 0.34)
  const inset = Math.max(w * (portrait ? 0.09 : 0.06), 40)
  return [
    { x: inset, y },
    { x: w - inset, y },
  ]
}

/**
 * Tomb interior behind the secondary screens: dark carved sandstone with
 * registers of hieroglyphs, a painted frieze, pillars at the sides and warm
 * pools of torchlight. Kept low-key so panels and text stay in front.
 */
export function paintTombWall(ctx: CanvasRenderingContext2D, w: number, h: number, glyphFont: string, glyphs: string): void {
  const u = Math.min(w, h)
  const rand = rng(Math.round(w + h * 3))

  // Base: warm dark stone, darker at the floor.
  const base = ctx.createLinearGradient(0, 0, 0, h)
  base.addColorStop(0, '#2a1d14')
  base.addColorStop(0.55, '#1d140e')
  base.addColorStop(1, '#0c0806')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)

  // Masonry blocks: staggered courses with chiselled joints.
  const course = u * 0.11
  for (let row = 0, yy = 0; yy < h; row++, yy += course) {
    const blockW = course * (2.2 + rand() * 0.6)
    let xx = -((row % 2) * blockW) / 2
    while (xx < w) {
      const bw = blockW * (0.8 + rand() * 0.4)
      const tone = rand() * 0.06
      ctx.fillStyle = `rgba(255,210,150,${tone.toFixed(3)})`
      ctx.fillRect(xx + 1, yy + 1, bw - 2, course - 2)
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.fillRect(xx, yy + course - 1.5, bw, 1.5)
      ctx.fillRect(xx + bw - 1.5, yy, 1.5, course)
      ctx.fillStyle = 'rgba(255,220,170,0.06)'
      ctx.fillRect(xx, yy, bw, 1)
      xx += bw
    }
  }

  // Grain.
  for (let i = 0; i < (w * h) / 900; i++) {
    ctx.fillStyle = `rgba(${rand() > 0.5 ? '255,230,190' : '0,0,0'},${(rand() * 0.06).toFixed(3)})`
    ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5)
  }

  // Registers of carved hieroglyphs between incised lines.
  const regH = u * 0.13
  const glyphPx = Math.round(regH * 0.62)
  ctx.font = `${glyphPx}px ${glyphFont}`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  const chars = Array.from(glyphs)
  for (let ry = h * 0.08; ry < h * 0.92; ry += regH * 1.25) {
    for (const ly of [ry - regH * 0.5, ry + regH * 0.5]) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      ctx.fillRect(0, ly, w, 2)
      ctx.fillStyle = 'rgba(255,220,170,0.08)'
      ctx.fillRect(0, ly + 2, w, 1)
    }
    for (let gx = glyphPx * 0.8; gx < w; gx += glyphPx * 1.25) {
      const ch = chars[Math.floor(rand() * chars.length)]
      // Carved: shadow on the upper-left lip, light on the lower-right.
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      ctx.fillText(ch, gx - 1.2, ry - 1.2)
      ctx.fillStyle = 'rgba(255,214,160,0.10)'
      ctx.fillText(ch, gx + 1, ry + 1)
      ctx.fillStyle = rand() > 0.82 ? 'rgba(60,120,170,0.22)' : 'rgba(120,80,40,0.24)'
      ctx.fillText(ch, gx, ry)
    }
  }

  // Painted frieze along the top: lapis, gold and carnelian blocks.
  const fh = Math.max(10, u * 0.035)
  const colors = ['#1f4f9a', '#d9a23a', '#a8341c', '#d9a23a']
  const step = fh * 0.9
  for (let i = 0, x = 0; x < w; i++, x += step) {
    ctx.fillStyle = colors[i % colors.length]
    ctx.globalAlpha = 0.4
    ctx.fillRect(x, 0, step - 2, fh)
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = goldGradient(ctx, fh, fh + 4)
  ctx.fillRect(0, fh, w, Math.max(2, fh * 0.18))

  // Pillars at the sides (or only a sliver on portrait screens).
  const pw = Math.max(26, w * (h > w ? 0.06 : 0.045))
  for (const px of [0, w - pw]) {
    const g = ctx.createLinearGradient(px, 0, px + pw, 0)
    g.addColorStop(0, '#120c08')
    g.addColorStop(0.35, '#4a3422')
    g.addColorStop(0.7, '#2c1f14')
    g.addColorStop(1, '#0e0906')
    ctx.fillStyle = g
    ctx.fillRect(px, 0, pw, h)
    // Lotus capital band.
    ctx.fillStyle = goldGradient(ctx, h * 0.04, h * 0.07)
    ctx.globalAlpha = 0.7
    ctx.fillRect(px, h * 0.04, pw, Math.max(4, h * 0.015))
    ctx.fillRect(px, h * 0.93, pw, Math.max(4, h * 0.015))
    ctx.globalAlpha = 1
  }

  // Torchlight pools (warm, additive) and darkness in the corners.
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const t of tombTorches(w, h)) {
    const rad = u * 0.9
    const g = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, rad)
    g.addColorStop(0, 'rgba(255,150,60,0.26)')
    g.addColorStop(0.35, 'rgba(200,90,30,0.10)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(t.x - rad, t.y - rad, rad * 2, rad * 2)
  }
  ctx.restore()

  const vig = ctx.createRadialGradient(w / 2, h * 0.45, u * 0.2, w / 2, h * 0.5, Math.hypot(w, h) * 0.62)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(0.7, 'rgba(0,0,0,0.35)')
  vig.addColorStop(1, 'rgba(0,0,0,0.8)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, w, h)
}
