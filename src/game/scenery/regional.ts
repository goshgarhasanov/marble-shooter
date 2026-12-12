/**
 * Regional bonus worlds for the live-ops events: Istanbul, Baku and a
 * Russian winter. Painted with the same kit as the hundred campaign scenes
 * (sky, far silhouettes at half resolution, near props at full resolution,
 * anchors for the living parts).
 *
 * Landmarks are SCENERY only: far skylines and quiet silhouettes, never
 * targets, never on the track, never something the player shoots at.
 * Places of worship appear as part of a city's skyline, without symbols.
 */
import type { WorldId } from '../../core/events'
import {
  type Archetype,
  type Ctx,
  type Painter,
  TAU,
  css,
  glow,
  haze,
  layerColor,
  litFill,
  mix,
  pine,
  ridge,
  shade,
  vgrad,
  windows,
} from './kit'

const L = (p: Painter, d: number) => layerColor(p.mood, d)

function additive(p: Painter, draw: () => void): void {
  p.ctx.save()
  p.ctx.globalCompositeOperation = 'lighter'
  draw()
  p.ctx.restore()
}

/** The night moods get lit windows and floodlights; the day moods do not. */
const isNight = (p: Painter): boolean => {
  const [r, g, b] = [(p.mood.sky[0] >> 16) & 255, (p.mood.sky[0] >> 8) & 255, p.mood.sky[0] & 255]
  return r + g + b < 160
}

// ------------------------------------------------------------------ water

/** Sea band from `top` to the bottom: sky reflection, light streaks, shimmer. */
function sea(p: Painter, top: number, tint: number, lights: Array<[number, number]>): void {
  const { ctx, w, h, mood } = p
  vgrad(ctx, 0, top, w, h - top, [
    [0, css(mix(mood.sky[2], tint, 0.45))],
    [0.35, css(mix(mood.sky[1], tint, 0.6))],
    [1, css(shade(tint, 0.55))],
  ])
  // Long horizontal ripples.
  const r = p.r
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 70; i++) {
    const y = top + (h - top) * Math.pow(r(), 1.6)
    const len = p.u * (0.02 + r() * 0.09) * (1 + (y - top) / (h - top))
    ctx.strokeStyle = css(mix(mood.light, 0xffffff, 0.3), 0.05 + r() * 0.08)
    ctx.lineWidth = Math.max(1, p.u / 700)
    const x = r() * w
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + len, y)
    ctx.stroke()
  }
  // Reflections of shore lights: broken vertical streaks.
  for (const [x, color] of lights) {
    for (let k = 0; k < 9; k++) {
      const y = top + p.u * 0.004 + k * p.u * 0.012
      const wid = p.u * (0.006 + r() * 0.012)
      ctx.fillStyle = css(color, 0.32 * (1 - k / 10))
      ctx.fillRect(x - wid / 2 + (r() - 0.5) * p.u * 0.006, y, wid, p.u * 0.005)
    }
  }
  ctx.restore()
}

// ================================================================ ISTANBUL

/** Slender pencil minaret: shaft, two balconies, a tall conical cap. */
function minaret(ctx: Ctx, x: number, base: number, hgt: number, color: number, light: number): void {
  const wd = hgt * 0.045
  ctx.beginPath()
  ctx.moveTo(x - wd, base)
  ctx.lineTo(x - wd * 0.85, base - hgt * 0.78)
  ctx.lineTo(x + wd * 0.85, base - hgt * 0.78)
  ctx.lineTo(x + wd, base)
  ctx.closePath()
  litFill(ctx, color, light, x - wd, 0, x + wd, 0, 0.4)
  for (const t of [0.45, 0.66]) {
    const y = base - hgt * t
    ctx.fillStyle = css(shade(color, 1.1))
    ctx.fillRect(x - wd * 1.7, y - wd * 0.35, wd * 3.4, wd * 0.7)
  }
  ctx.beginPath()
  ctx.moveTo(x - wd * 1.05, base - hgt * 0.78)
  ctx.lineTo(x, base - hgt)
  ctx.lineTo(x + wd * 1.05, base - hgt * 0.78)
  ctx.closePath()
  litFill(ctx, shade(color, 0.85), light, x - wd, 0, x + wd, 0, 0.5)
}

/** A dome on a drum, lit from the key light side. */
function dome(ctx: Ctx, x: number, base: number, rad: number, color: number, light: number): void {
  ctx.beginPath()
  ctx.moveTo(x - rad, base)
  ctx.ellipse(x, base, rad, rad * 0.92, 0, Math.PI, 0)
  ctx.closePath()
  litFill(ctx, color, light, x - rad, base - rad, x + rad, base, 0.45)
  // Finial: a short plain spire.
  ctx.fillStyle = css(shade(color, 1.2))
  ctx.fillRect(x - rad * 0.03, base - rad * 1.16, rad * 0.06, rad * 0.26)
}

/**
 * The classic Istanbul skyline shape: a central dome stepping down over
 * half domes and small domes, flanked by pencil minarets.
 */
function skylineMosque(p: Painter, x: number, base: number, s: number, color: number, minarets: number): void {
  const { ctx, mood } = p
  const light = mood.light
  // Body.
  ctx.fillStyle = css(color)
  ctx.fillRect(x - s * 0.62, base - s * 0.22, s * 1.24, s * 0.24)
  ctx.fillRect(x - s * 0.42, base - s * 0.36, s * 0.84, s * 0.16)
  // Small domes along the base, half domes, then the main dome on a drum.
  for (const dx of [-0.52, -0.34, 0.34, 0.52]) dome(ctx, x + dx * s, base - s * 0.22, s * 0.075, shade(color, 0.95), light)
  for (const dx of [-0.24, 0.24]) dome(ctx, x + dx * s, base - s * 0.36, s * 0.14, shade(color, 1.02), light)
  ctx.fillStyle = css(color)
  ctx.fillRect(x - s * 0.24, base - s * 0.44, s * 0.48, s * 0.09)
  dome(ctx, x, base - s * 0.44, s * 0.25, shade(color, 1.08), light)
  // Minarets at the corners.
  const spots = minarets === 2 ? [-0.7, 0.7] : minarets === 4 ? [-0.74, -0.6, 0.6, 0.74] : [-0.72, -0.62, 0.62, 0.72, 0.0, 0.0].slice(0, minarets)
  for (const dx of spots) minaret(ctx, x + dx * s, base, s * (Math.abs(dx) > 0.65 ? 1.05 : 0.92), shade(color, 0.98), light)
  if (isNight(p)) {
    // Soft floodlight from below.
    additive(p, () => glow(ctx, x, base - s * 0.3, s * 0.8, mix(light, 0xffc070, 0.5), 0.22))
  }
}

/** Galata Tower: a round stone tower with a gallery and a conical roof. */
function galata(p: Painter, x: number, base: number, hgt: number, color: number): void {
  const { ctx, mood } = p
  const wd = hgt * 0.17
  ctx.beginPath()
  ctx.moveTo(x - wd, base)
  ctx.lineTo(x - wd * 0.92, base - hgt * 0.7)
  ctx.lineTo(x + wd * 0.92, base - hgt * 0.7)
  ctx.lineTo(x + wd, base)
  ctx.closePath()
  litFill(ctx, color, mood.light, x - wd, 0, x + wd, 0, 0.45)
  // Gallery with arched openings.
  ctx.fillStyle = css(shade(color, 1.15))
  ctx.fillRect(x - wd * 1.12, base - hgt * 0.74, wd * 2.24, hgt * 0.05)
  ctx.fillStyle = css(color)
  ctx.fillRect(x - wd * 0.95, base - hgt * 0.8, wd * 1.9, hgt * 0.07)
  const night = isNight(p)
  for (let i = 0; i < 5; i++) {
    const ax = x - wd * 0.72 + i * wd * 0.36
    ctx.fillStyle = night ? css(0xffd890, 0.9) : css(shade(color, 0.55))
    ctx.fillRect(ax - wd * 0.07, base - hgt * 0.795, wd * 0.14, hgt * 0.05)
  }
  // Conical roof.
  ctx.beginPath()
  ctx.moveTo(x - wd * 1.02, base - hgt * 0.8)
  ctx.lineTo(x, base - hgt)
  ctx.lineTo(x + wd * 1.02, base - hgt * 0.8)
  ctx.closePath()
  litFill(ctx, mix(color, 0x3a4a5a, 0.4), mood.light, x - wd, 0, x + wd, 0, 0.5)
  // Narrow windows down the shaft.
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = night ? css(0xffd080, 0.75) : css(shade(color, 0.6))
    ctx.fillRect(x - wd * 0.05, base - hgt * (0.18 + k * 0.13), wd * 0.1, hgt * 0.05)
  }
  if (night) {
    additive(p, () => glow(ctx, x, base - hgt * 0.77, hgt * 0.35, 0xffc070, 0.35))
    p.anchor('glow', x, base - hgt * 0.77, hgt * 0.4, 0xffc070)
  }
}

/** A low row of old houses with lit windows (the far shores). */
function shoreTown(p: Painter, x0: number, x1: number, base: number, hgt: number, color: number, lit: number, on: number): void {
  const { ctx, r } = p
  let x = x0
  while (x < x1) {
    const bw = p.u * (0.02 + r() * 0.035)
    const bh = hgt * (0.4 + r() * 0.6)
    ctx.fillStyle = css(shade(color, 0.9 + r() * 0.25))
    ctx.fillRect(x, base - bh, bw, bh + 2)
    // Pitched roof.
    ctx.beginPath()
    ctx.moveTo(x - bw * 0.05, base - bh)
    ctx.lineTo(x + bw / 2, base - bh - bw * 0.3)
    ctx.lineTo(x + bw * 1.05, base - bh)
    ctx.fill()
    if (on > 0) windows(ctx, x, base - bh, bw, bh, 2, Math.max(1, Math.round(bh / (p.u * 0.012))), lit, on, r)
    x += bw * (0.9 + r() * 0.3)
  }
}

/** Suspension bridge across the strait; its pylon lights blink. */
function bridge(p: Painter, y: number, color: number): void {
  const { ctx, w, u } = p
  const xa = w * 0.52
  const xb = w * 1.08
  const top = y - u * 0.11
  ctx.strokeStyle = css(color)
  ctx.lineWidth = Math.max(1, u * 0.006)
  ctx.beginPath()
  ctx.moveTo(w * 0.4, y)
  ctx.lineTo(w * 1.1, y)
  ctx.stroke()
  for (const px of [xa, xb]) {
    ctx.fillStyle = css(color)
    ctx.fillRect(px - u * 0.004, top, u * 0.008, y - top + u * 0.01)
    p.anchor('blink', px, top, u * 0.012, 0xff4a3a)
  }
  ctx.lineWidth = Math.max(1, u * 0.0025)
  ctx.beginPath()
  ctx.moveTo(w * 0.4, y)
  ctx.quadraticCurveTo((w * 0.4 + xa) / 2, y - u * 0.02, xa, top)
  ctx.quadraticCurveTo((xa + xb) / 2, y + u * 0.02, xb, top)
  ctx.stroke()
  if (isNight(p)) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let x = w * 0.42; x < w; x += u * 0.012) {
      ctx.fillStyle = css([0x6ab8ff, 0xff7ad0, 0xffd070][Math.floor(x / (u * 0.06)) % 3], 0.65)
      ctx.fillRect(x, y - u * 0.003, u * 0.004, u * 0.004)
    }
    ctx.restore()
  }
}

/** A string of lanterns sagging between two points; each lantern glows live. */
function lanternString(p: Painter, x0: number, y0: number, x1: number, y1: number, sag: number, n: number, colors: number[]): void {
  const { ctx, u } = p
  const pt = (t: number): [number, number] => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag]
  ctx.strokeStyle = css(0x1a1208, 0.9)
  ctx.lineWidth = Math.max(1, u * 0.003)
  ctx.beginPath()
  for (let i = 0; i <= 30; i++) {
    const [x, y] = pt(i / 30)
    if (i) ctx.lineTo(x, y)
    else ctx.moveTo(x, y)
  }
  ctx.stroke()
  for (let i = 1; i < n; i++) {
    const [x, y] = pt(i / n)
    const s = u * (0.022 + (i % 3) * 0.004)
    const c = colors[i % colors.length]
    ottomanLantern(p, x, y + s * 0.9, s, c)
  }
}

/** A pierced-metal lantern: a cap, a glowing faceted body, a drop. */
function ottomanLantern(p: Painter, x: number, y: number, s: number, lit: number): void {
  const { ctx } = p
  ctx.strokeStyle = css(0x1a1208)
  ctx.lineWidth = Math.max(1, s * 0.06)
  ctx.beginPath()
  ctx.moveTo(x, y - s * 0.9)
  ctx.lineTo(x, y - s * 0.55)
  ctx.stroke()
  additive(p, () => glow(ctx, x, y, s * 2.6, lit, 0.4))
  // Body: a tall hexagon with a warm gradient.
  const g = ctx.createLinearGradient(x - s * 0.4, 0, x + s * 0.4, 0)
  g.addColorStop(0, css(shade(lit, 0.7)))
  g.addColorStop(0.45, css(mix(lit, 0xffffff, 0.55)))
  g.addColorStop(1, css(shade(lit, 0.6)))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(x, y - s * 0.5)
  ctx.lineTo(x + s * 0.36, y - s * 0.22)
  ctx.lineTo(x + s * 0.36, y + s * 0.28)
  ctx.lineTo(x, y + s * 0.58)
  ctx.lineTo(x - s * 0.36, y + s * 0.28)
  ctx.lineTo(x - s * 0.36, y - s * 0.22)
  ctx.closePath()
  ctx.fill()
  // Pierced metal lattice.
  ctx.strokeStyle = css(0x2a1a06, 0.75)
  ctx.lineWidth = Math.max(1, s * 0.05)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x, y - s * 0.5)
  ctx.lineTo(x, y + s * 0.58)
  ctx.moveTo(x - s * 0.36, y + s * 0.03)
  ctx.lineTo(x + s * 0.36, y + s * 0.03)
  ctx.stroke()
  ctx.fillStyle = css(0x2a1a06)
  ctx.beginPath()
  ctx.moveTo(x - s * 0.22, y - s * 0.5)
  ctx.lineTo(x, y - s * 0.72)
  ctx.lineTo(x + s * 0.22, y - s * 0.5)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(x - s * 0.1, y + s * 0.58)
  ctx.lineTo(x, y + s * 0.85)
  ctx.lineTo(x + s * 0.1, y + s * 0.58)
  ctx.fill()
  p.anchor('glow', x, y, s * 2.2, lit)
}

/** Old street lamp on the quay. */
function quayLamp(p: Painter, x: number, base: number, hgt: number, color: number, lit: number, on: boolean): void {
  const { ctx } = p
  ctx.fillStyle = css(color)
  ctx.fillRect(x - hgt * 0.025, base - hgt, hgt * 0.05, hgt)
  ctx.fillRect(x - hgt * 0.07, base - hgt * 0.06, hgt * 0.14, hgt * 0.06)
  ctx.beginPath()
  ctx.moveTo(x - hgt * 0.07, base - hgt * 0.98)
  ctx.lineTo(x + hgt * 0.07, base - hgt * 0.98)
  ctx.lineTo(x + hgt * 0.045, base - hgt * 1.12)
  ctx.lineTo(x - hgt * 0.045, base - hgt * 1.12)
  ctx.closePath()
  ctx.fillStyle = css(on ? mix(lit, 0xffffff, 0.5) : shade(color, 1.3))
  ctx.fill()
  ctx.fillStyle = css(color)
  ctx.beginPath()
  ctx.moveTo(x - hgt * 0.09, base - hgt * 1.12)
  ctx.lineTo(x, base - hgt * 1.2)
  ctx.lineTo(x + hgt * 0.09, base - hgt * 1.12)
  ctx.fill()
  if (on) {
    additive(p, () => glow(ctx, x, base - hgt * 1.05, hgt * 0.5, lit, 0.5))
    p.anchor('glow', x, base - hgt * 1.05, hgt * 0.5, lit)
  }
}

const istanbul: Archetype = {
  track: 'dusk',
  life: ['seagulls'],
  moods: [
    // Ramadan evening: violet dusk, the moon rising, lanterns lit.
    {
      seed: 801,
      sky: [0x1a1540, 0x6a3a78, 0xf08a5a],
      ground: 0x1a1226,
      light: 0xffc48a,
      orb: { kind: 'moon', x: 0.8, y: 0.17, r: 0.045, color: 0xfff0c8 },
      stars: 0.45,
      accents: [0xffb347, 0xff7a5a, 0xffd86a, 0x7ad0ff],
    },
    // Bayram morning: clear sky over the ferries.
    {
      seed: 802,
      sky: [0x3a7ac8, 0x8ec0ea, 0xf4e6c8],
      ground: 0x2a3446,
      light: 0xfff2d0,
      orb: { kind: 'sun', x: 0.2, y: 0.16, r: 0.05 },
      accents: [0xff5a5a, 0xffffff, 0x5ab0ff],
      weather: ['clouds'],
    },
    // Weekend night: deep blue, the city lit.
    {
      seed: 803,
      sky: [0x060a22, 0x16205a, 0x3a3a7a],
      ground: 0x0a0c1c,
      light: 0xffd090,
      orb: { kind: 'moon', x: 0.3, y: 0.14, r: 0.04, color: 0xe8ecff },
      stars: 0.8,
      accents: [0xffb347, 0x8ad0ff, 0xff8ac0],
    },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    const night = isNight(p)
    const shore = h * 0.64
    // Asian shore: low hills with a scatter of lights.
    ridge(p, shore - h * 0.035, h * 0.07, L(p, 3.4), { seed: 11, jag: 0.05, freq: 0.7 })
    shoreTown(p, w * 0.0, w * 0.45, shore - h * 0.02, u * 0.04, L(p, 3.0), 0xffd090, night ? 0.55 : 0)
    // The historic peninsula: mosques and minarets on the skyline.
    const c = L(p, 2.2)
    shoreTown(p, w * 0.08, w * 0.95, shore + h * 0.005, u * 0.05, L(p, 2.6), 0xffc070, night ? 0.45 : 0)
    skylineMosque(p, w * 0.24, shore, u * 0.2, c, 4)
    skylineMosque(p, w * 0.6, shore + h * 0.004, u * 0.26, c, 6)
    // Galata Tower on its hill to the right.
    ctx.fillStyle = css(L(p, 1.9))
    ctx.beginPath()
    ctx.ellipse(w * 0.88, shore + h * 0.01, w * 0.14, h * 0.05, 0, Math.PI, 0)
    ctx.fill()
    galata(p, w * 0.88, shore - h * 0.035, u * 0.26, L(p, 1.6))
    // The Bosphorus and its bridge.
    bridge(p, shore - h * 0.065, L(p, 3.0))
    const lights: Array<[number, number]> = night || p.mood.stars
      ? Array.from({ length: 14 }, () => [r() * w, r() < 0.5 ? 0xffc070 : p.mood.light] as [number, number])
      : []
    sea(p, shore, 0x1a3a5a, lights)
    haze(p, shore, h * 0.02, p.mood.sky[2], 0.35)
    // Ferry lanes for the living layer.
    p.anchor('ferry', w * 0.5, shore + h * 0.05, u * 0.05)
    p.anchor('ferry', w * 0.5, shore + h * 0.12, u * 0.075)
  },
  front(p) {
    const { ctx, w, h, u } = p
    const night = isNight(p)
    const g = L(p, 0)
    const lit = p.mood.accents ?? [0xffb347]
    // Quay with an iron railing along the bottom.
    const quay = h * 0.9
    ctx.fillStyle = css(g)
    ctx.fillRect(0, quay, w, h - quay)
    vgrad(ctx, 0, quay, w, h * 0.02, [
      [0, css(p.mood.light, 0.25)],
      [1, css(p.mood.light, 0)],
    ])
    ctx.strokeStyle = css(shade(g, 1.4))
    ctx.lineWidth = Math.max(1, u * 0.004)
    ctx.beginPath()
    ctx.moveTo(0, quay - u * 0.04)
    ctx.lineTo(w, quay - u * 0.04)
    ctx.stroke()
    for (let x = u * 0.01; x < w; x += u * 0.03) {
      ctx.beginPath()
      ctx.moveTo(x, quay)
      ctx.lineTo(x, quay - u * 0.04)
      ctx.stroke()
    }
    quayLamp(p, w * 0.06, quay, u * 0.2, g, 0xffd28a, night || p.mood.stars !== undefined)
    quayLamp(p, w * 0.94, quay, u * 0.2, g, 0xffd28a, night || p.mood.stars !== undefined)
    // Foliage in the top corners, lanterns strung between them.
    if (night || p.mood.stars !== undefined) {
      lanternString(p, -u * 0.02, u * 0.06, w * 0.3, u * 0.02, u * 0.09, 6, lit)
      lanternString(p, w * 0.7, u * 0.02, w + u * 0.02, u * 0.06, u * 0.09, 6, lit)
    } else {
      // Daytime: bunting in red and white instead of lanterns.
      for (const [a, b] of [
        [-u * 0.02, w * 0.3],
        [w * 0.7, w + u * 0.02],
      ]) {
        for (let i = 0; i < 12; i++) {
          const t = i / 12
          const x = a + (b - a) * t
          const y = u * 0.04 + Math.sin(t * Math.PI) * u * 0.08
          ctx.fillStyle = css(i % 2 ? 0xffffff : 0xd8323a, 0.95)
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + u * 0.024, y)
          ctx.lineTo(x + u * 0.012, y + u * 0.035)
          ctx.fill()
        }
      }
    }
  },
}

// ==================================================================== BAKU

/** One of the Flame Towers: a flame-shaped glass tower. */
function flameTowerPath(ctx: Ctx, x: number, base: number, hgt: number, wd: number, lean: number): void {
  ctx.beginPath()
  ctx.moveTo(x - wd / 2, base)
  ctx.bezierCurveTo(x - wd * 0.62, base - hgt * 0.45, x - wd * 0.35 + lean * 0.4, base - hgt * 0.8, x + lean, base - hgt)
  ctx.bezierCurveTo(x + wd * 0.2 + lean * 0.5, base - hgt * 0.75, x + wd * 0.62, base - hgt * 0.4, x + wd / 2, base)
  ctx.closePath()
}

function flameTower(p: Painter, x: number, base: number, hgt: number, wd: number, lean: number, glass: number, fire: number[]): void {
  const { ctx } = p
  flameTowerPath(ctx, x, base, hgt, wd, lean)
  const g = ctx.createLinearGradient(x - wd / 2, 0, x + wd / 2, 0)
  g.addColorStop(0, css(shade(glass, 0.8)))
  g.addColorStop(0.4, css(mix(glass, p.mood.light, 0.35)))
  g.addColorStop(1, css(shade(glass, 0.6)))
  ctx.fillStyle = g
  ctx.fill()
  ctx.save()
  flameTowerPath(ctx, x, base, hgt, wd, lean)
  ctx.clip()
  // Floor lines.
  ctx.strokeStyle = css(shade(glass, 0.5), 0.5)
  ctx.lineWidth = Math.max(1, hgt * 0.004)
  for (let k = 1; k < 30; k++) {
    const y = base - (hgt * k) / 30
    ctx.beginPath()
    ctx.moveTo(x - wd, y)
    ctx.lineTo(x + wd, y)
    ctx.stroke()
  }
  if (fire.length) {
    // The LED facade: flame tongues painted in, animated live on top.
    ctx.globalCompositeOperation = 'lighter'
    const fg = ctx.createLinearGradient(0, base, 0, base - hgt)
    fire.forEach((c, i) => fg.addColorStop(i / Math.max(1, fire.length - 1), css(c, 0.55)))
    ctx.fillStyle = fg
    ctx.fillRect(x - wd, base - hgt, wd * 2, hgt)
  }
  ctx.restore()
  if (fire.length) p.anchor('flame', x + lean * 0.3, base - hgt * 0.45, hgt, fire[Math.floor(fire.length / 2)])
}

/** The Maiden Tower: a round stone tower with its buttress, crenellated. */
function maidenTower(p: Painter, x: number, base: number, hgt: number, color: number): void {
  const { ctx, mood } = p
  const wd = hgt * 0.36
  ctx.beginPath()
  ctx.moveTo(x - wd, base)
  ctx.lineTo(x - wd * 0.97, base - hgt)
  ctx.lineTo(x + wd * 0.97, base - hgt)
  ctx.lineTo(x + wd, base)
  ctx.closePath()
  litFill(ctx, color, mood.light, x - wd, 0, x + wd, 0, 0.45)
  // The buttress on the right side.
  ctx.beginPath()
  ctx.moveTo(x + wd * 0.9, base)
  ctx.lineTo(x + wd * 1.55, base)
  ctx.lineTo(x + wd * 1.45, base - hgt * 0.86)
  ctx.lineTo(x + wd * 0.95, base - hgt * 0.86)
  ctx.closePath()
  litFill(ctx, shade(color, 0.85), mood.light, x + wd, 0, x + wd * 1.5, 0, 0.25)
  // Stone courses.
  ctx.strokeStyle = css(shade(color, 0.7), 0.5)
  ctx.lineWidth = Math.max(1, hgt * 0.006)
  for (let k = 1; k < 9; k++) {
    const y = base - (hgt * k) / 9
    ctx.beginPath()
    ctx.moveTo(x - wd, y)
    ctx.lineTo(x + wd * 1.5, y)
    ctx.stroke()
  }
  // Crenellations.
  ctx.fillStyle = css(color)
  for (let i = 0; i < 7; i++) ctx.fillRect(x - wd * 0.97 + i * wd * 0.3, base - hgt - hgt * 0.06, wd * 0.16, hgt * 0.06)
  // Slit windows.
  const night = isNight(p)
  for (const t of [0.3, 0.55, 0.78]) {
    ctx.fillStyle = night ? css(0xffd080, 0.8) : css(shade(color, 0.45))
    ctx.fillRect(x - wd * 0.06, base - hgt * t, wd * 0.12, hgt * 0.07)
  }
  if (night) additive(p, () => glow(ctx, x, base - hgt * 0.5, hgt * 0.8, 0xffb860, 0.22))
}

/** Old City wall with square towers and a gate arch. */
function oldCityWall(p: Painter, x0: number, x1: number, base: number, hgt: number, color: number): void {
  const { ctx, mood, u } = p
  ctx.fillStyle = css(color)
  ctx.fillRect(x0, base - hgt, x1 - x0, hgt + 2)
  vgrad(ctx, x0, base - hgt, x1 - x0, hgt, [
    [0, css(mood.light, 0.2)],
    [0.3, css(mood.light, 0.04)],
    [1, css(0x000000, 0.25)],
  ])
  const merlon = hgt * 0.16
  for (let x = x0; x < x1; x += merlon * 2) {
    ctx.fillStyle = css(color)
    ctx.fillRect(x, base - hgt - merlon * 0.8, merlon, merlon * 0.8)
  }
  // Towers.
  for (let x = x0 + (x1 - x0) * 0.15; x < x1; x += (x1 - x0) * 0.35) {
    const tw = hgt * 0.6
    ctx.fillStyle = css(shade(color, 1.08))
    ctx.fillRect(x - tw / 2, base - hgt * 1.35, tw, hgt * 1.35)
    for (let k = 0; k < 3; k++) ctx.fillRect(x - tw / 2 + k * tw * 0.38, base - hgt * 1.35 - merlon * 0.8, tw * 0.24, merlon * 0.8)
  }
  // Gate.
  const gx = (x0 + x1) / 2
  const gw = hgt * 0.5
  ctx.fillStyle = css(shade(color, 0.35))
  ctx.beginPath()
  ctx.moveTo(gx - gw / 2, base)
  ctx.lineTo(gx - gw / 2, base - hgt * 0.5)
  ctx.arc(gx, base - hgt * 0.5, gw / 2, Math.PI, 0)
  ctx.lineTo(gx + gw / 2, base)
  ctx.fill()
  if (isNight(p)) {
    additive(p, () => glow(ctx, gx, base - hgt * 0.3, gw, 0xffc070, 0.35))
    p.anchor('glow', gx, base - hgt * 0.35, gw * 1.2, 0xffc070)
  }
  void u
}

/** A hanging carpet with a medallion and borders (geometric, no script). */
function carpet(p: Painter, x: number, y: number, wd: number, hgt: number, field: number, border: number, accent: number): void {
  const { ctx } = p
  ctx.save()
  ctx.fillStyle = css(shade(field, 0.6))
  ctx.fillRect(x + wd * 0.03, y + hgt * 0.02, wd, hgt)
  ctx.fillStyle = css(field)
  ctx.fillRect(x, y, wd, hgt)
  // Borders.
  const b = wd * 0.1
  ctx.fillStyle = css(border)
  ctx.fillRect(x, y, wd, b)
  ctx.fillRect(x, y + hgt - b, wd, b)
  ctx.fillRect(x, y, b, hgt)
  ctx.fillRect(x + wd - b, y, b, hgt)
  // Running zig-zag in the border.
  ctx.strokeStyle = css(accent)
  ctx.lineWidth = Math.max(1, b * 0.18)
  ctx.beginPath()
  for (let i = 0; i <= 12; i++) {
    const yy = y + b + ((hgt - 2 * b) * i) / 12
    ctx.lineTo(x + (i % 2 ? b * 0.75 : b * 0.25), yy)
  }
  ctx.stroke()
  ctx.beginPath()
  for (let i = 0; i <= 12; i++) {
    const yy = y + b + ((hgt - 2 * b) * i) / 12
    ctx.lineTo(x + wd - (i % 2 ? b * 0.75 : b * 0.25), yy)
  }
  ctx.stroke()
  // Central medallions (lozenges) and small buta motifs.
  const cx = x + wd / 2
  for (const [t, s] of [
    [0.3, 0.28],
    [0.7, 0.28],
    [0.5, 0.34],
  ] as const) {
    const cy = y + hgt * t
    const sw = wd * s
    ctx.fillStyle = css(t === 0.5 ? accent : border)
    ctx.beginPath()
    ctx.moveTo(cx, cy - sw)
    ctx.lineTo(cx + sw * 0.8, cy)
    ctx.lineTo(cx, cy + sw)
    ctx.lineTo(cx - sw * 0.8, cy)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = css(field)
    ctx.beginPath()
    ctx.moveTo(cx, cy - sw * 0.45)
    ctx.lineTo(cx + sw * 0.36, cy)
    ctx.lineTo(cx, cy + sw * 0.45)
    ctx.lineTo(cx - sw * 0.36, cy)
    ctx.closePath()
    ctx.fill()
  }
  for (const [tx, ty] of [
    [0.25, 0.14],
    [0.75, 0.86],
    [0.25, 0.86],
    [0.75, 0.14],
  ]) buta(ctx, x + wd * tx, y + hgt * ty, wd * 0.07, accent)
  // Fringe.
  ctx.strokeStyle = css(mix(border, 0xffffff, 0.5))
  ctx.lineWidth = Math.max(1, wd * 0.01)
  for (let i = 0; i <= 14; i++) {
    const fx = x + (wd * i) / 14
    ctx.beginPath()
    ctx.moveTo(fx, y + hgt)
    ctx.lineTo(fx, y + hgt + hgt * 0.04)
    ctx.stroke()
  }
  // Light falling across the cloth.
  const lg = ctx.createLinearGradient(x, y, x + wd, y + hgt)
  lg.addColorStop(0, css(p.mood.light, 0.18))
  lg.addColorStop(1, css(0x000000, 0.3))
  ctx.fillStyle = lg
  ctx.fillRect(x, y, wd, hgt)
  ctx.restore()
}

/** Buta: the teardrop-flame motif of Azerbaijani textiles. */
function buta(ctx: Ctx, x: number, y: number, s: number, color: number): void {
  ctx.fillStyle = css(color)
  ctx.beginPath()
  ctx.moveTo(x, y + s)
  ctx.bezierCurveTo(x - s * 1.1, y + s * 0.9, x - s * 0.9, y - s * 0.6, x + s * 0.3, y - s)
  ctx.bezierCurveTo(x - s * 0.1, y - s * 0.4, x + s * 1.1, y - s * 0.1, x, y + s)
  ctx.fill()
}

/** Pomegranate branch reaching in from a corner. */
function pomegranates(p: Painter, x: number, y: number, s: number, side: -1 | 1): void {
  const { ctx, r } = p
  const leaf = mix(L(p, 0), 0x2f6a2a, 0.5)
  ctx.strokeStyle = css(shade(L(p, 0), 1.3))
  ctx.lineWidth = s * 0.06
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.quadraticCurveTo(x - side * s * 1.2, y - s * 0.3, x - side * s * 2.4, y + s * 0.4)
  ctx.stroke()
  for (let i = 0; i < 14; i++) {
    const t = r()
    const lx = x - side * s * 2.4 * t
    const ly = y + Math.sin(t * Math.PI) * -s * 0.3 + (r() - 0.5) * s * 0.5
    ctx.fillStyle = css(mix(leaf, p.mood.light, r() * 0.2))
    ctx.beginPath()
    ctx.ellipse(lx, ly, s * 0.28, s * 0.09, r() * Math.PI, 0, TAU)
    ctx.fill()
  }
  for (const [t, k] of [
    [0.35, 1],
    [0.7, 0.85],
    [0.95, 0.75],
  ]) {
    const fx = x - side * s * 2.4 * t
    const fy = y + s * 0.45 + Math.sin(t * Math.PI) * -s * 0.2
    const fr = s * 0.36 * k
    const g = ctx.createRadialGradient(fx - fr * 0.35, fy - fr * 0.35, fr * 0.1, fx, fy, fr)
    g.addColorStop(0, css(mix(0xd8203a, p.mood.light, 0.35)))
    g.addColorStop(0.6, css(0xb0142c))
    g.addColorStop(1, css(0x4a0612))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(fx, fy, fr, 0, TAU)
    ctx.fill()
    // Crown.
    ctx.fillStyle = css(0x6a0a18)
    ctx.beginPath()
    ctx.moveTo(fx - fr * 0.25, fy - fr * 0.9)
    for (let k2 = 0; k2 < 5; k2++) ctx.lineTo(fx - fr * 0.25 + k2 * fr * 0.125, fy - fr * (k2 % 2 ? 1.05 : 1.25))
    ctx.lineTo(fx + fr * 0.25, fy - fr * 0.9)
    ctx.fill()
  }
}

/** Semeni: a plate of green wheat sprouts with a red ribbon (Novruz table). */
function semeni(p: Painter, x: number, base: number, s: number): void {
  const { ctx, r } = p
  ctx.fillStyle = css(0xd8c8a8)
  ctx.beginPath()
  ctx.ellipse(x, base, s, s * 0.22, 0, 0, TAU)
  ctx.fill()
  for (let i = 0; i < 70; i++) {
    const bx = x + (r() - 0.5) * s * 1.6
    const hh = s * (0.7 + r() * 0.5)
    ctx.strokeStyle = css(mix(0x5ac83a, p.mood.light, r() * 0.3))
    ctx.lineWidth = Math.max(1, s * 0.03)
    ctx.beginPath()
    ctx.moveTo(bx, base - s * 0.05)
    ctx.quadraticCurveTo(bx + (r() - 0.5) * s * 0.3, base - hh * 0.6, bx + (r() - 0.5) * s * 0.4, base - hh)
    ctx.stroke()
  }
  ctx.fillStyle = css(0xd81e2e)
  ctx.fillRect(x - s * 0.85, base - s * 0.35, s * 1.7, s * 0.13)
  ctx.beginPath()
  ctx.moveTo(x, base - s * 0.3)
  ctx.lineTo(x - s * 0.3, base - s * 0.05)
  ctx.lineTo(x - s * 0.15, base - s * 0.3)
  ctx.lineTo(x + s * 0.15, base - s * 0.3)
  ctx.lineTo(x + s * 0.3, base - s * 0.05)
  ctx.fill()
}

const FLAG = [0x00b5e2, 0xef3340, 0x509e2f]

const baku: Archetype = {
  track: 'temple',
  life: ['birds'],
  moods: [
    // Novruz evening: spring dusk, bonfires on the boulevard.
    {
      seed: 811,
      sky: [0x16204a, 0x7a4a80, 0xf3a070],
      ground: 0x1a1422,
      light: 0xffc890,
      orb: { kind: 'sun', x: 0.16, y: 0.5, r: 0.06, color: 0xff9a5a },
      stars: 0.25,
      accents: [0xffd24a, 0xff7a1a, 0xff3a1a],
      weather: ['embers'],
    },
    // Victory Day night: the towers lit in the flag's colours, fireworks.
    {
      seed: 812,
      sky: [0x040818, 0x0c1a3e, 0x24305e],
      ground: 0x080a16,
      light: 0xd8e4ff,
      orb: { kind: 'moon', x: 0.82, y: 0.15, r: 0.04 },
      stars: 0.7,
      accents: FLAG,
      weather: ['fireworks'],
    },
    // Golden hour over the Caspian.
    {
      seed: 813,
      sky: [0x2a4a8a, 0xd8885a, 0xffd890],
      ground: 0x2a1c1a,
      light: 0xffe0a0,
      orb: { kind: 'sun', x: 0.72, y: 0.46, r: 0.07, color: 0xffb060 },
      accents: [0xffe07a, 0xffa040, 0xff6a2a],
    },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    const night = isNight(p)
    const coast = h * 0.66
    // Hills behind the city, rising to the left where the towers stand.
    ridge(p, h * 0.62, h * 0.1, L(p, 3.2), { seed: 21, jag: 0.04, freq: 0.6 })
    ctx.fillStyle = css(L(p, 2.4))
    ctx.beginPath()
    ctx.moveTo(-w * 0.05, coast)
    ctx.quadraticCurveTo(w * 0.18, h * 0.5, w * 0.42, coast)
    ctx.fill()
    shoreTown(p, w * 0.32, w * 1.0, coast + h * 0.004, u * 0.045, L(p, 2.6), 0xffd090, night ? 0.5 : 0.08)
    // The Flame Towers on the hill.
    const glass = mix(L(p, 1.8), 0x3a5a7a, 0.35)
    const fire = p.mood.accents ?? [0xffd24a, 0xff7a1a, 0xff3a1a]
    flameTower(p, w * 0.11, h * 0.56, u * 0.33, u * 0.11, u * 0.012, glass, fire)
    flameTower(p, w * 0.25, h * 0.56, u * 0.3, u * 0.105, -u * 0.012, glass, fire)
    flameTower(p, w * 0.18, h * 0.575, u * 0.4, u * 0.13, u * 0.002, glass, fire)
    // Old City walls and the Maiden Tower near the shore.
    oldCityWall(p, w * 0.42, w * 0.78, coast + h * 0.005, u * 0.05, L(p, 1.9))
    maidenTower(p, w * 0.64, coast - u * 0.045, u * 0.17, mix(L(p, 1.6), 0xb89a70, 0.25))
    // A Ferris wheel on the boulevard.
    const wx = w * 0.88
    const wy = coast - u * 0.09
    const wr = u * 0.075
    ctx.strokeStyle = css(L(p, 1.6))
    ctx.lineWidth = Math.max(1, u * 0.004)
    ctx.beginPath()
    ctx.arc(wx, wy, wr, 0, TAU)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU
      ctx.moveTo(wx, wy)
      ctx.lineTo(wx + Math.cos(a) * wr, wy + Math.sin(a) * wr)
    }
    ctx.moveTo(wx - wr * 0.5, coast)
    ctx.lineTo(wx, wy)
    ctx.lineTo(wx + wr * 0.5, coast)
    ctx.stroke()
    if (night) {
      additive(p, () => {
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * TAU
          glow(ctx, wx + Math.cos(a) * wr, wy + Math.sin(a) * wr, u * 0.008, fire[i % fire.length], 0.9)
        }
      })
      p.anchor('glow', wx, wy, wr * 2.4, fire[0])
    }
    // The Caspian with the boulevard lights reflected.
    const lights: Array<[number, number]> = Array.from({ length: 16 }, (_, i) => [w * 0.3 + (w * 0.7 * i) / 16 + r() * u * 0.02, night ? 0xffc070 : mix(p.mood.light, 0xffffff, 0.3)] as [number, number])
    sea(p, coast, 0x1a4a5a, night || p.mood.stars ? lights : [])
    haze(p, coast, h * 0.018, p.mood.sky[2], 0.35)
    // Boulevard lamps along the water.
    for (let i = 0; i < 16; i++) {
      const lx = w * 0.3 + (w * 0.7 * i) / 16
      ctx.fillStyle = css(L(p, 1.4))
      ctx.fillRect(lx, coast - u * 0.03, Math.max(1, u * 0.003), u * 0.03)
      if (night || p.mood.stars) additive(p, () => glow(ctx, lx, coast - u * 0.032, u * 0.012, 0xffd090, 0.8))
    }
  },
  front(p) {
    const { ctx, w, h, u } = p
    const night = isNight(p)
    const g = L(p, 0)
    // Stone terrace along the bottom.
    const base = h * 0.9
    ctx.fillStyle = css(g)
    ctx.fillRect(0, base, w, h - base)
    vgrad(ctx, 0, base, w, h * 0.02, [
      [0, css(p.mood.light, 0.22)],
      [1, css(p.mood.light, 0)],
    ])
    // Carpets airing on a rail at the left.
    ctx.fillStyle = css(shade(g, 1.3))
    ctx.fillRect(-u * 0.01, h * 0.42, u * 0.3, u * 0.012)
    carpet(p, u * 0.0, h * 0.42 + u * 0.01, u * 0.13, u * 0.26, 0x8a1424, 0x1c2a5a, 0xe8b04a)
    carpet(p, u * 0.14, h * 0.42 + u * 0.01, u * 0.12, u * 0.22, 0x1c3a6a, 0x8a1424, 0xf0d8a0)
    // A pomegranate branch from the top right.
    pomegranates(p, w + u * 0.02, u * 0.05, u * 0.12, 1)
    // Novruz evening: a bonfire and a semeni plate; otherwise lamps.
    if (p.mood.weather?.includes('embers')) {
      const bx = w * 0.88
      ctx.fillStyle = css(shade(g, 1.2))
      for (let i = 0; i < 6; i++) {
        ctx.save()
        ctx.translate(bx, base)
        ctx.rotate(-0.9 + i * 0.36)
        ctx.fillRect(-u * 0.005, -u * 0.07, u * 0.01, u * 0.07)
        ctx.restore()
      }
      additive(p, () => glow(ctx, bx, base - u * 0.03, u * 0.18, 0xff8a2a, 0.45))
      p.anchor('fire', bx, base - u * 0.02, u * 0.04)
      semeni(p, w * 0.75, base - u * 0.005, u * 0.05)
    } else {
      quayLamp(p, w * 0.93, base, u * 0.2, g, 0xffd28a, night || p.mood.stars !== undefined)
    }
  },
}

// ============================================================ RUSSIAN WINTER

/** An onion dome on a drum, painted stripes or zig-zags, ending in a plain point. */
function onionDome(ctx: Ctx, x: number, base: number, s: number, colors: [number, number], pattern: number, light: number): void {
  // Drum.
  ctx.fillStyle = css(shade(colors[0], 0.6))
  ctx.fillRect(x - s * 0.32, base - s * 0.5, s * 0.64, s * 0.5)
  // Onion: wide belly, pinched tip.
  const path = (): void => {
    ctx.beginPath()
    ctx.moveTo(x - s * 0.36, base - s * 0.5)
    ctx.bezierCurveTo(x - s * 0.75, base - s * 0.9, x - s * 0.35, base - s * 1.25, x, base - s * 1.6)
    ctx.bezierCurveTo(x + s * 0.35, base - s * 1.25, x + s * 0.75, base - s * 0.9, x + s * 0.36, base - s * 0.5)
    ctx.closePath()
  }
  path()
  ctx.fillStyle = css(colors[0])
  ctx.fill()
  ctx.save()
  path()
  ctx.clip()
  ctx.fillStyle = css(colors[1])
  if (pattern === 0) {
    // Twisted stripes.
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath()
      ctx.moveTo(x + i * s * 0.2, base - s * 0.5)
      ctx.quadraticCurveTo(x + i * s * 0.2 + s * 0.3, base - s * 1.0, x, base - s * 1.6)
      ctx.lineTo(x + s * 0.06, base - s * 1.6)
      ctx.quadraticCurveTo(x + i * s * 0.2 + s * 0.42, base - s * 1.0, x + i * s * 0.2 + s * 0.1, base - s * 0.5)
      ctx.fill()
    }
  } else if (pattern === 1) {
    // Zig-zag bands.
    for (let k = 0; k < 4; k++) {
      const y = base - s * (0.65 + k * 0.22)
      ctx.beginPath()
      for (let i = 0; i <= 10; i++) ctx.lineTo(x - s * 0.8 + i * s * 0.16, y - (i % 2 ? s * 0.08 : 0))
      ctx.lineTo(x + s * 0.8, y + s * 0.06)
      ctx.lineTo(x - s * 0.8, y + s * 0.06)
      ctx.fill()
    }
  } else {
    // Scales.
    for (let k = 0; k < 6; k++) {
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath()
        ctx.arc(x + i * s * 0.16 + (k % 2) * s * 0.08, base - s * (0.6 + k * 0.16), s * 0.07, 0, Math.PI)
        ctx.fill()
      }
    }
  }
  // Shading and a highlight from the key light.
  const g = ctx.createLinearGradient(x - s * 0.7, 0, x + s * 0.7, 0)
  g.addColorStop(0, css(light, 0.3))
  g.addColorStop(0.45, css(light, 0.05))
  g.addColorStop(1, css(0x000000, 0.4))
  ctx.fillStyle = g
  ctx.fillRect(x - s, base - s * 1.7, s * 2, s * 1.3)
  ctx.restore()
  // Snow on the shoulders.
  ctx.fillStyle = 'rgba(245,250,255,0.9)'
  ctx.beginPath()
  ctx.ellipse(x - s * 0.22, base - s * 1.0, s * 0.2, s * 0.06, -0.7, 0, TAU)
  ctx.fill()
  // The point.
  ctx.fillStyle = css(0xe8c060)
  ctx.fillRect(x - s * 0.02, base - s * 1.9, s * 0.04, s * 0.32)
}

/** A cluster of towers with onion domes of different heights and patterns. */
function domedCathedral(p: Painter, x: number, base: number, s: number, wall: number): void {
  const { ctx, mood } = p
  const palette: Array<[number, number]> = [
    [0xc8202a, 0xf2e6c8],
    [0x1a6a4a, 0xf0d050],
    [0x2a4aa8, 0xffffff],
    [0xe09a20, 0x1a7a4a],
    [0x8a2a6a, 0xf2d070],
  ]
  const towers: Array<[number, number, number]> = [
    // dx, tower height, dome size
    [0, 1.25, 0.3],
    [-0.42, 0.75, 0.22],
    [0.42, 0.75, 0.22],
    [-0.22, 0.95, 0.2],
    [0.22, 0.95, 0.2],
  ]
  // Base building.
  ctx.fillStyle = css(wall)
  ctx.fillRect(x - s * 0.6, base - s * 0.35, s * 1.2, s * 0.37)
  towers.forEach(([dx, th, ds], i) => {
    const tx = x + dx * s
    const tw = s * ds * 0.8
    ctx.beginPath()
    ctx.rect(tx - tw / 2, base - s * th, tw, s * th)
    litFill(ctx, shade(wall, 1.05 + (i % 2) * 0.08), mood.light, tx - tw / 2, 0, tx + tw / 2, 0, 0.3)
    // Kokoshnik arches.
    ctx.fillStyle = css(shade(wall, 1.3))
    for (let k = 0; k < 3; k++) {
      ctx.beginPath()
      ctx.arc(tx - tw * 0.33 + k * tw * 0.33, base - s * th + s * 0.02, tw * 0.16, Math.PI, 0)
      ctx.fill()
    }
    // A window.
    ctx.fillStyle = isNight(p) ? css(0xffd080, 0.85) : css(shade(wall, 0.55))
    ctx.fillRect(tx - tw * 0.08, base - s * th * 0.6, tw * 0.16, s * 0.08)
    onionDome(ctx, tx, base - s * th, s * ds, palette[i % palette.length], i % 3, mood.light)
  })
  if (isNight(p)) additive(p, () => glow(ctx, x, base - s * 0.6, s * 1.1, 0xffc890, 0.2))
}

/** A tall fortress tower with a tent roof. */
function tentTower(p: Painter, x: number, base: number, hgt: number, color: number): void {
  const { ctx, mood } = p
  const wd = hgt * 0.14
  ctx.beginPath()
  ctx.rect(x - wd, base - hgt * 0.55, wd * 2, hgt * 0.55)
  litFill(ctx, color, mood.light, x - wd, 0, x + wd, 0, 0.35)
  ctx.beginPath()
  ctx.rect(x - wd * 0.7, base - hgt * 0.72, wd * 1.4, hgt * 0.17)
  litFill(ctx, shade(color, 1.05), mood.light, x - wd, 0, x + wd, 0, 0.35)
  // Clock face.
  ctx.fillStyle = css(0xf0e8d0, isNight(p) ? 0.95 : 0.8)
  ctx.beginPath()
  ctx.arc(x, base - hgt * 0.45, wd * 0.5, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = css(0x2a2a2a)
  ctx.lineWidth = Math.max(1, wd * 0.06)
  ctx.beginPath()
  ctx.moveTo(x, base - hgt * 0.45)
  ctx.lineTo(x, base - hgt * 0.45 - wd * 0.35)
  ctx.moveTo(x, base - hgt * 0.45)
  ctx.lineTo(x + wd * 0.25, base - hgt * 0.45)
  ctx.stroke()
  // Tent roof.
  ctx.beginPath()
  ctx.moveTo(x - wd * 0.7, base - hgt * 0.72)
  ctx.lineTo(x, base - hgt)
  ctx.lineTo(x + wd * 0.7, base - hgt * 0.72)
  ctx.closePath()
  litFill(ctx, mix(color, 0x2a5a3a, 0.4), mood.light, x - wd, 0, x + wd, 0, 0.4)
  // A lit point at the top.
  additive(p, () => glow(ctx, x, base - hgt, wd * 0.8, 0xffd890, 0.6))
  p.anchor('glow', x, base - hgt, wd * 1.4, 0xffd890)
}

/** Decorated New Year tree with lights (blinking live). */
function yolka(p: Painter, x: number, base: number, hgt: number): void {
  const { ctx, r } = p
  pine(ctx, x, base, hgt, mix(L(p, 0), 0x1a4a2a, 0.5), 0.8, p.mood.light)
  const colors = [0xff4a4a, 0xffd24a, 0x4ab0ff, 0x7aff8a, 0xff7ad8]
  for (let i = 0; i < 16; i++) {
    const t = 0.15 + r() * 0.8
    const yy = base - hgt * (1 - t) - hgt * 0.02
    const xx = x + (r() - 0.5) * hgt * 0.36 * t
    const c = colors[i % colors.length]
    ctx.fillStyle = css(c)
    ctx.beginPath()
    ctx.arc(xx, yy, hgt * 0.018, 0, TAU)
    ctx.fill()
    if (i % 2 === 0) p.anchor('blink', xx, yy, hgt * 0.02, c)
  }
  // Star of light at the top (a plain eight-ray sparkle).
  additive(p, () => glow(ctx, x, base - hgt, hgt * 0.12, 0xfff0a0, 0.8))
  p.anchor('glow', x, base - hgt, hgt * 0.16, 0xfff0a0)
}

/** Snow drift along the bottom. */
function drift(p: Painter, y: number, amp: number): void {
  const { ctx, w, h, r } = p
  ctx.beginPath()
  ctx.moveTo(0, h)
  for (let x = 0; x <= w; x += w / 24) ctx.lineTo(x, y - Math.sin((x / w) * 9 + r()) * amp - r() * amp * 0.3)
  ctx.lineTo(w, h)
  ctx.closePath()
  const g = ctx.createLinearGradient(0, y - amp, 0, h)
  g.addColorStop(0, css(mix(0xf4f8ff, p.mood.light, 0.25)))
  g.addColorStop(1, css(mix(0x9ab0d0, p.mood.sky[0], 0.4)))
  ctx.fillStyle = g
  ctx.fill()
}

const moscow: Archetype = {
  track: 'ice',
  life: ['snow'],
  moods: [
    // New Year night: aurora, fireworks, a lit tree.
    {
      seed: 821,
      sky: [0x040a1e, 0x0c2440, 0x1e4a66],
      ground: 0x0a1222,
      light: 0xd0e8ff,
      orb: { kind: 'moon', x: 0.84, y: 0.13, r: 0.035 },
      stars: 0.9,
      accents: [0x4affb0, 0x8a6aff, 0x3ad0ff],
      weather: ['aurora', 'fireworks'],
    },
    // Blue hour with snow falling.
    {
      seed: 822,
      sky: [0x1a2a5a, 0x4a6aa0, 0xb8c8e8],
      ground: 0x1a2236,
      light: 0xffe0c0,
      stars: 0.2,
      accents: [0xffc890, 0x9fd8ff],
      weather: ['fog'],
    },
    // Frosty pink morning.
    {
      seed: 823,
      sky: [0x5a7ab8, 0xe0a8c0, 0xffe0d0],
      ground: 0x3a3a52,
      light: 0xfff0e0,
      orb: { kind: 'sun', x: 0.22, y: 0.44, r: 0.06, color: 0xffc8a0 },
      accents: [0xffd0e0, 0xffffff],
      weather: ['glints'],
    },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    const ground = h * 0.66
    // Snowy forest on the far hills.
    ridge(p, h * 0.6, h * 0.08, L(p, 3.3), { seed: 31, jag: 0.06, freq: 0.8 })
    for (let i = 0; i < 46; i++) {
      const x = r() * w
      pine(ctx, x, h * 0.6 + r() * h * 0.04, u * (0.04 + r() * 0.04), L(p, 3.0), 0.7, p.mood.light)
    }
    // Snow field.
    vgrad(ctx, 0, ground - h * 0.02, w, h - ground + h * 0.02, [
      [0, css(mix(0xe8f0ff, p.mood.sky[2], 0.45))],
      [1, css(mix(0x8aa0c8, p.mood.sky[0], 0.5))],
    ])
    // City on the near bank: cathedral, tower and walls.
    const wall = mix(L(p, 2.0), 0x8a2a2a, 0.35)
    ctx.fillStyle = css(wall)
    ctx.fillRect(w * 0.3, ground - u * 0.035, w * 0.6, u * 0.04)
    for (let x = w * 0.3; x < w * 0.9; x += u * 0.02) ctx.fillRect(x, ground - u * 0.045, u * 0.012, u * 0.012)
    tentTower(p, w * 0.78, ground - u * 0.02, u * 0.3, wall)
    tentTower(p, w * 0.36, ground - u * 0.02, u * 0.2, wall)
    domedCathedral(p, w * 0.57, ground - u * 0.01, u * 0.2, mix(L(p, 1.8), 0xc89a7a, 0.4))
    // The frozen river with skaters' lights.
    const river = ground + h * 0.06
    vgrad(ctx, 0, river, w, h * 0.05, [
      [0, css(mix(0xc8e0ff, p.mood.light, 0.3), 0.75)],
      [1, css(mix(0x6a8ab8, p.mood.sky[0], 0.4), 0.8)],
    ])
    additive(p, () => {
      for (let i = 0; i < 12; i++) glow(ctx, r() * w, river + r() * h * 0.05, u * 0.01, i % 2 ? 0xffd090 : 0x9fd8ff, 0.6)
    })
    haze(p, ground, h * 0.02, p.mood.sky[2], 0.4)
    // The troika's road, just above the river.
    p.anchor('troika', w * 0.5, ground + h * 0.045, u * 0.06)
  },
  front(p) {
    const { ctx, w, h, u } = p
    drift(p, h * 0.9, h * 0.02)
    // Snowy pines framing both sides, a decorated tree on the right.
    const g = mix(L(p, 0), 0x1a3a2a, 0.4)
    pine(ctx, u * 0.04, h * 0.98, u * 0.5, g, 0.9, p.mood.light)
    pine(ctx, u * 0.16, h * 1.0, u * 0.34, g, 0.9, p.mood.light)
    pine(ctx, w - u * 0.05, h * 0.99, u * 0.46, g, 0.9, p.mood.light)
    yolka(p, w - u * 0.2, h * 0.97, u * 0.3)
    // Garland of lights across the top.
    const colors = [0xff5a5a, 0xffd24a, 0x5ab8ff, 0x7aff8a]
    ctx.strokeStyle = css(0x0a0a10, 0.8)
    ctx.lineWidth = Math.max(1, u * 0.003)
    for (const [a, b] of [
      [-u * 0.02, w * 0.28],
      [w * 0.72, w + u * 0.02],
    ]) {
      ctx.beginPath()
      for (let i = 0; i <= 20; i++) {
        const t = i / 20
        const x = a + (b - a) * t
        const y = u * 0.03 + Math.sin(t * Math.PI) * u * 0.07
        if (i) ctx.lineTo(x, y)
        else ctx.moveTo(x, y)
      }
      ctx.stroke()
      for (let i = 1; i < 12; i++) {
        const t = i / 12
        const x = a + (b - a) * t
        const y = u * 0.03 + Math.sin(t * Math.PI) * u * 0.07 + u * 0.008
        const c = colors[i % colors.length]
        additive(p, () => glow(ctx, x, y, u * 0.02, c, 0.7))
        ctx.fillStyle = css(mix(c, 0xffffff, 0.4))
        ctx.beginPath()
        ctx.arc(x, y, u * 0.006, 0, TAU)
        ctx.fill()
        if (i % 3 === 0) p.anchor('blink', x, y, u * 0.012, c)
      }
    }
  },
}

export const REGIONAL: Readonly<Record<WorldId, Archetype>> = { istanbul, baku, moscow }
