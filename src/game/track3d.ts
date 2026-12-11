/**
 * The 3D track: a carved stone groove with a rounded, polished lip, lit on
 * the CPU from a height map.
 *
 * 1. Height map: the path is stroked many times with shrinking widths, each
 *    stroke one ring of the cross-section profile (floor → raised lip →
 *    concave groove), so every pixel's grey is its height.
 * 2. Albedo: stone with grain for the lip, the theme's dark channel colour
 *    for the groove.
 * 3. Lighting: normals from the height map's gradient, a key light from the
 *    upper left (the same light as the marbles), Lambert diffuse, ambient
 *    occlusion from depth, and a tight specular on the polished lip.
 * 4. A soft drop shadow and contact shadow under the lip onto the floor.
 *
 * All baked once per level into one texture; zero per-frame cost.
 */
import type { Vec2 } from '../core'
import { mix } from './paint'

const TAU = Math.PI * 2
/** Key light, shared with the marbles: upper left, fairly high. */
const LIGHT = (() => {
  const v = [-0.52, -0.58, 0.62]
  const l = Math.hypot(v[0], v[1], v[2])
  return [v[0] / l, v[1] / l, v[2] / l]
})()
const HALF = (() => {
  const v = [LIGHT[0], LIGHT[1], LIGHT[2] + 1]
  const l = Math.hypot(v[0], v[1], v[2])
  return [v[0] / l, v[1] / l, v[2] / l]
})()

/**
 * Cross-section height at distance `d` from the centreline, in units of
 * the groove's half width (1 = groove wall top). 0 = floor, 1 = lip crest.
 */
export function trackProfile(d: number, rim: number): number {
  if (d <= 1) return 0.16 + 0.46 * d * d // concave groove, steepest at the wall
  const t = (d - 1) / rim
  if (t >= 1) return 0
  // Rounded lip: rises fast from the groove, crest at ~30 %, rolls off to the floor.
  const crest = 0.3
  if (t < crest) return 0.62 + 0.38 * Math.sin((t / crest) * (Math.PI / 2))
  const u = (t - crest) / (1 - crest)
  return Math.cos(u * (Math.PI / 2)) ** 1.4
}

function rgbOf(c: number): [number, number, number] {
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255]
}

export interface TrackColors {
  stone: number
  channel: number
  guide: number
  air: number
}

/** Lights a height field into RGBA. Exposed for the end hole too. */
export function lightHeightField(
  height: Uint8ClampedArray,
  albedo: Uint8ClampedArray,
  out: Uint8ClampedArray,
  w: number,
  h: number,
  relief: number,
  bounds = { x0: 1, y0: 1, x1: w - 1, y1: h - 1 },
): void {
  const [lx, ly, lz] = LIGHT
  const [hx, hy, hz] = HALF
  for (let y = Math.max(1, bounds.y0); y < Math.min(h - 1, bounds.y1); y++) {
    for (let x = Math.max(1, bounds.x0); x < Math.min(w - 1, bounds.x1); x++) {
      const i = (y * w + x) * 4
      const a = albedo[i + 3]
      if (a === 0) continue
      const hc = height[i] / 255
      const gx = (height[i + 4] - height[i - 4]) / 255
      const gy = (height[i + w * 4] - height[i - w * 4]) / 255
      let nx = -gx * relief
      let ny = -gy * relief
      let nz = 1
      const nl = Math.hypot(nx, ny, nz)
      nx /= nl
      ny /= nl
      nz /= nl
      const diff = Math.max(0, nx * lx + ny * ly + nz * lz)
      const nh = Math.max(0, nx * hx + ny * hy + nz * hz)
      // Polished stone: specular only on the high lip.
      const gloss = hc > 0.6 ? (hc - 0.6) / 0.4 : 0
      const spec = Math.pow(nh, 28) * 0.8 * gloss
      // Ambient occlusion: low places see less sky.
      const ao = 0.55 + 0.45 * Math.min(1, hc * 1.6)
      const k = (0.22 + 1.1 * diff) * ao
      out[i] = Math.min(255, albedo[i] * k + spec * 255)
      out[i + 1] = Math.min(255, albedo[i + 1] * k + spec * 245)
      out[i + 2] = Math.min(255, albedo[i + 2] * k + spec * 230)
      out[i + 3] = a
    }
  }
}

function grain(seed: number, size: number, base: number): HTMLCanvasElement {
  const tile = document.createElement('canvas')
  tile.width = size
  tile.height = size
  const t = tile.getContext('2d') as CanvasRenderingContext2D
  const [r, g, b] = rgbOf(base)
  t.fillStyle = `rgb(${r},${g},${b})`
  t.fillRect(0, 0, size, size)
  let s = seed
  const rnd = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  // Soft mottling first, then a fine, faint grain on top.
  for (let i = 0; i < 18; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const rr = size * (0.1 + rnd() * 0.25)
    for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
      const m = t.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rr)
      m.addColorStop(0, rnd() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)')
      m.addColorStop(1, 'rgba(0,0,0,0)')
      t.fillStyle = m
      t.fillRect(0, 0, size, size)
    }
  }
  for (let i = 0; i < size * size * 0.2; i++) {
    const v = rnd()
    t.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.1})` : `rgba(0,0,0,${(0.5 - v) * 0.14})`
    t.fillRect(rnd() * size, rnd() * size, 1, 1)
  }
  // A few darker veins.
  t.strokeStyle = 'rgba(0,0,0,0.12)'
  for (let i = 0; i < 6; i++) {
    t.lineWidth = 1 + rnd() * 1.5
    t.beginPath()
    t.moveTo(rnd() * size, rnd() * size)
    t.bezierCurveTo(rnd() * size, rnd() * size, rnd() * size, rnd() * size, rnd() * size, rnd() * size)
    t.stroke()
  }
  return tile
}

/**
 * Paints the whole lit track into `ctx` (a w×h transparent canvas).
 * `channelWidth` is the marble size; the groove is a little wider.
 */
export function paintTrack3D(
  ctx: CanvasRenderingContext2D,
  points: Vec2[],
  channelWidth: number,
  w: number,
  h: number,
  colors: TrackColors,
): void {
  const half = channelWidth * 0.56 // groove half width
  const rim = 0.62 // lip width in groove half widths
  const outer = half * (1 + rim)

  // Bounds of the track (skip empty screen in the lighting loop).
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const p of points) {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  const pad = Math.ceil(outer + 4)
  const bounds = {
    x0: Math.max(0, Math.floor(x0 - pad)),
    y0: Math.max(0, Math.floor(y0 - pad)),
    x1: Math.min(w, Math.ceil(x1 + pad)),
    y1: Math.min(h, Math.ceil(y1 + pad)),
  }

  const trace = (c: CanvasRenderingContext2D): void => {
    c.beginPath()
    c.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y)
  }
  const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const x = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
    x.lineCap = 'round'
    x.lineJoin = 'round'
    return [c, x]
  }

  // 1) Height map: rings of the profile from the outside in.
  const [, hx] = make()
  const steps = Math.max(24, Math.ceil(outer / 1.2))
  for (let k = 0; k <= steps; k++) {
    const d = outer * (1 - k / steps)
    const v = Math.round(trackProfile(d / half, rim) * 255)
    hx.strokeStyle = `rgb(${v},${v},${v})`
    hx.lineWidth = Math.max(1, d * 2)
    trace(hx)
    hx.stroke()
  }

  // 2) Albedo: grained stone lip, dark channel with ambient bounce.
  const [ac, ax] = make()
  const pattern = ax.createPattern(grain(7, 96, colors.stone), 'repeat')
  ax.strokeStyle = pattern ?? '#777'
  ax.lineWidth = outer * 2
  trace(ax)
  ax.stroke()
  const groove = mix(colors.channel, colors.air, 0.18)
  const [gr, gg, gb] = rgbOf(groove)
  ax.strokeStyle = `rgb(${gr},${gg},${gb})`
  ax.lineWidth = half * 2
  trace(ax)
  ax.stroke()
  // Fine grain in the groove as well.
  ax.save()
  ax.globalCompositeOperation = 'source-atop'
  ax.globalAlpha = 0.35
  const gp = ax.createPattern(grain(11, 64, groove), 'repeat')
  if (gp) {
    ax.strokeStyle = gp
    ax.lineWidth = half * 2
    trace(ax)
    ax.stroke()
  }
  ax.restore()

  // 3) Light it.
  const H = hx.getImageData(0, 0, w, h).data
  const A = ax.getImageData(0, 0, w, h)
  const out = new ImageData(w, h)
  // Relief: how steep a full 0→1 height step over one pixel looks.
  const relief = Math.max(8, half * 1.5)
  lightHeightField(H, A.data, out.data, w, h, relief, bounds)
  ax.putImageData(out, 0, 0)

  // 4) Drop shadow and contact shadow on the floor, then the lit track.
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.shadowColor = 'rgba(0,0,0,0.7)'
  ctx.shadowBlur = channelWidth * 0.7
  ctx.shadowOffsetX = channelWidth * 0.12
  ctx.shadowOffsetY = channelWidth * 0.26
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineWidth = outer * 2
  trace(ctx)
  ctx.stroke()
  ctx.shadowBlur = channelWidth * 0.14
  ctx.shadowOffsetX = channelWidth * 0.03
  ctx.shadowOffsetY = channelWidth * 0.06
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'
  ctx.lineWidth = outer * 2
  trace(ctx)
  ctx.stroke()
  ctx.restore()
  ctx.drawImage(ac, 0, 0)

  // 5) A faint guide line down the groove floor keeps the route readable.
  const [r, g, b] = rgbOf(colors.guide)
  ctx.strokeStyle = `rgba(${r},${g},${b},0.22)`
  ctx.lineWidth = Math.max(1, channelWidth * 0.04)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  trace(ctx)
  ctx.stroke()
}

/**
 * The end hole: a raised stone collar around a deep shaft, lit by the same
 * light, with a hot ember glow far down. `size` square, transparent.
 */
export function paintHole3D(ctx: CanvasRenderingContext2D, size: number, stone: number, glow: string): void {
  const c = size / 2
  const collarOut = c * 0.94
  const collarIn = c * 0.56
  const hgt = document.createElement('canvas')
  hgt.width = hgt.height = size
  const hx = hgt.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  const alb = document.createElement('canvas')
  alb.width = alb.height = size
  const axx = alb.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  // Height: collar dome, then a steep drop into the shaft.
  const steps = 60
  for (let k = 0; k <= steps; k++) {
    const rad = collarOut * (1 - k / steps)
    let v: number
    if (rad > collarIn) {
      const t = (collarOut - rad) / (collarOut - collarIn)
      v = Math.sin(Math.min(1, t * 1.25) * (Math.PI / 2)) * (t > 0.8 ? 1 - (t - 0.8) * 1.5 : 1)
    } else {
      v = Math.max(0, 0.7 * (rad / collarIn) ** 3)
    }
    const g = Math.round(Math.max(0, Math.min(1, v)) * 255)
    hx.fillStyle = `rgb(${g},${g},${g})`
    hx.beginPath()
    hx.arc(c, c, rad, 0, TAU)
    hx.fill()
  }
  const pat = axx.createPattern(grain(3, 64, stone), 'repeat')
  axx.fillStyle = pat ?? '#666'
  axx.beginPath()
  axx.arc(c, c, collarOut, 0, TAU)
  axx.fill()
  axx.fillStyle = 'rgb(40,30,34)'
  axx.beginPath()
  axx.arc(c, c, collarIn, 0, TAU)
  axx.fill()
  const H = hx.getImageData(0, 0, size, size).data
  const A = axx.getImageData(0, 0, size, size)
  const out = new ImageData(size, size)
  lightHeightField(H, A.data, out.data, size, size, size * 0.12)
  axx.putImageData(out, 0, 0)

  // Contact shadow, then the lit collar.
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.7)'
  ctx.shadowBlur = size * 0.06
  ctx.shadowOffsetX = size * 0.02
  ctx.shadowOffsetY = size * 0.04
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.beginPath()
  ctx.arc(c, c, collarOut * 0.97, 0, TAU)
  ctx.fill()
  ctx.restore()
  ctx.drawImage(alb, 0, 0)

  // The shaft: the far wall (lower right) catches a little light, the near
  // wall falls into shadow, the bottom is lost in the dark, with a faint
  // ember glow far down.
  ctx.save()
  ctx.beginPath()
  ctx.arc(c, c, collarIn, 0, TAU)
  ctx.clip()
  const wall = ctx.createLinearGradient(c - collarIn, c - collarIn, c + collarIn, c + collarIn)
  wall.addColorStop(0, '#050205')
  wall.addColorStop(0.55, '#1a1014')
  wall.addColorStop(1, '#4a3632')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, size, size)
  for (const [k, a] of [
    [0.85, 0.35],
    [0.68, 0.55],
    [0.5, 0.8],
    [0.34, 1],
  ]) {
    const ox = c + collarIn * 0.08 * (1 - k)
    const g = ctx.createRadialGradient(ox, ox, collarIn * k * 0.6, ox, ox, collarIn * k)
    g.addColorStop(0, `rgba(0,0,0,${a})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = `rgba(0,0,0,${a})`
    ctx.beginPath()
    ctx.arc(ox, ox, collarIn * k * 0.6, 0, TAU)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'lighter'
  const ember = ctx.createRadialGradient(c + collarIn * 0.06, c + collarIn * 0.06, 0, c + collarIn * 0.06, c + collarIn * 0.06, collarIn * 0.42)
  ember.addColorStop(0, glow.replace('ALPHA', '0.5'))
  ember.addColorStop(0.5, glow.replace('ALPHA', '0.18'))
  ember.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = ember
  ctx.fillRect(0, 0, size, size)
  ctx.restore()
  // Thin dark lip where the collar meets the shaft.
  ctx.strokeStyle = 'rgba(0,0,0,0.7)'
  ctx.lineWidth = size * 0.012
  ctx.beginPath()
  ctx.arc(c, c, collarIn, 0, TAU)
  ctx.stroke()
}
