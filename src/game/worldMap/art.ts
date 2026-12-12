/**
 * World map painters (engine-free Canvas 2D): the chapter panorama stitched
 * from the chapter's level scenes, the sandstone road, carved medallions,
 * stars, the chapter chest, the tablet of fragments and the seal on locked
 * chapters. The scene paints these once into cached textures.
 *
 * Light comes from the top-left everywhere, like the title screen.
 */
import { rng } from '../egyptPaint'
import { goldGradient } from '../gildedPaint'
import type { Pt } from './layout'

const TAU = Math.PI * 2

type Ctx = CanvasRenderingContext2D
export type CanvasFactory = (w: number, h: number) => { canvas: CanvasImageSource; ctx: Ctx }

function hex(c: number, a = 1): string {
  return `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`
}

function shadeHex(c: number, f: number): number {
  const s = (v: number): number => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))))
  return (s((c >> 16) & 255) << 16) | (s((c >> 8) & 255) << 8) | s(c & 255)
}

// ------------------------------------------------------------ panorama

export interface PanoramaOpts {
  w: number
  h: number
  /** Level numbers of the chapter, in trail order. */
  levels: readonly number[]
  /** Centre of each level's region along the map (stop positions). */
  centers: readonly Pt[]
  portrait: boolean
  locked: boolean
  /** The road through the chapter (dense points). */
  road: readonly Pt[]
  roadWidth: number
  paintScene: (ctx: Ctx, w: number, h: number, level: number) => void
  makeCanvas: CanvasFactory
}

/**
 * The chapter panorama: each level's scene fills its stretch of the map and
 * dissolves into the next one, under a warm desert grade, with the sandstone
 * road painted through all of them. Locked chapters become dark silhouettes.
 */
export function paintPanorama(ctx: Ctx, o: PanoramaOpts): void {
  const { w, h, portrait } = o
  const n = o.levels.length
  ctx.fillStyle = '#1a120c'
  ctx.fillRect(0, 0, w, h)

  const span = (portrait ? h : w) / n
  const feather = span * 0.45
  for (let i = 0; i < n; i++) {
    const c = o.centers[i]
    const along = portrait ? c.y : c.x
    const sw = portrait ? w : Math.ceil(span + feather * 2)
    const sh = portrait ? Math.ceil(span + feather * 2) : h
    const { canvas, ctx: sc } = o.makeCanvas(sw, sh)
    o.paintScene(sc, sw, sh, o.levels[i])
    // Feathered edges: alpha ramps in over `feather` px on both ends.
    const g = portrait ? sc.createLinearGradient(0, 0, 0, sh) : sc.createLinearGradient(0, 0, sw, 0)
    const f = feather / (portrait ? sh : sw)
    g.addColorStop(0, i === 0 ? 'rgba(0,0,0,1)' : 'rgba(0,0,0,0)')
    g.addColorStop(f * 1.6, 'rgba(0,0,0,1)')
    g.addColorStop(1 - f * 1.6, 'rgba(0,0,0,1)')
    g.addColorStop(1, i === n - 1 ? 'rgba(0,0,0,1)' : 'rgba(0,0,0,0)')
    sc.globalCompositeOperation = 'destination-in'
    sc.fillStyle = g
    sc.fillRect(0, 0, sw, sh)
    sc.globalCompositeOperation = 'source-over'
    let start = along - sw / 2
    if (portrait) start = along - sh / 2
    if (i === 0) start = Math.min(start, 0)
    if (i === n - 1) start = Math.max(start, (portrait ? h - sh : w - sw))
    if (portrait) ctx.drawImage(canvas, 0, start)
    else ctx.drawImage(canvas, start, 0)
  }

  // Warm, slightly faded "painted on the tomb wall" grade.
  ctx.save()
  ctx.globalCompositeOperation = 'soft-light'
  ctx.fillStyle = 'rgba(255,190,110,0.45)'
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = 'rgba(40,24,10,0.12)'
  ctx.fillRect(0, 0, w, h)
  ctx.restore()

  if (o.locked) {
    // Silhouette: desaturate, then crush to night blue; the sky stays a
    // touch lighter than the ground so the shapes still read.
    ctx.save()
    ctx.globalCompositeOperation = 'saturation'
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = '#56648c'
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'screen'
    ctx.fillStyle = 'rgba(24,30,56,0.5)'
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }

  paintRoad(ctx, o.road, o.roadWidth, o.locked)

  // Inner vignette so the frame reads as a window onto the scene.
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.6)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, o.locked ? 'rgba(0,0,0,0.6)' : 'rgba(10,5,0,0.55)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, w, h)
}

/** Sandstone road with a cast shadow, worn edges and paving joints. */
export function paintRoad(ctx: Ctx, pts: readonly Pt[], width: number, dim: boolean): void {
  if (pts.length < 2) return
  const trace = (): void => {
    ctx.beginPath()
    ctx.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
  }
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // Cast shadow.
  ctx.save()
  ctx.translate(width * 0.08, width * 0.18)
  ctx.filter = `blur(${Math.max(1, width * 0.12)}px)`
  trace()
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineWidth = width * 1.25
  ctx.stroke()
  ctx.restore()
  // Kerb stones.
  trace()
  ctx.strokeStyle = dim ? '#2a2e3a' : '#5a3a1c'
  ctx.lineWidth = width * 1.18
  ctx.stroke()
  // Sand bed.
  trace()
  ctx.strokeStyle = dim ? '#4a5064' : '#c99a5a'
  ctx.lineWidth = width
  ctx.stroke()
  // Worn, lighter crown.
  trace()
  ctx.strokeStyle = dim ? 'rgba(140,150,180,0.25)' : 'rgba(255,228,170,0.55)'
  ctx.lineWidth = width * 0.5
  ctx.stroke()
  // Paving joints across the road.
  let acc = 0
  const step = width * 0.7
  ctx.strokeStyle = dim ? 'rgba(10,12,20,0.4)' : 'rgba(90,56,22,0.45)'
  ctx.lineWidth = Math.max(1, width * 0.06)
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    acc += seg
    if (acc < step || seg === 0) continue
    acc = 0
    const nx = -(b.y - a.y) / seg
    const ny = (b.x - a.x) / seg
    ctx.beginPath()
    ctx.moveTo(b.x + nx * width * 0.46, b.y + ny * width * 0.46)
    ctx.lineTo(b.x - nx * width * 0.46, b.y - ny * width * 0.46)
    ctx.stroke()
  }
  ctx.restore()
}

// ------------------------------------------------------------ medallions

export type NodeState = 'done' | 'current' | 'locked'

const FACE: Record<NodeState | 'boss', [string, string, string]> = {
  done: ['#4a7ad8', '#1d3f8e', '#0a1a44'],
  current: ['#62f0d0', '#12a08a', '#05463e'],
  boss: ['#ff7a54', '#b0281a', '#4a0a06'],
  locked: ['#4a4c58', '#2a2b34', '#141419'],
}

/**
 * Carved medallion on a canvas of size×size: a gold (or, locked, dull
 * bronze) beaded ring, a thin ring in the level's mechanic colour, and a
 * recessed enamel face (lapis = cleared, turquoise = current, carnelian =
 * boss, basalt = locked).
 */
export function paintMedallion(ctx: Ctx, size: number, state: NodeState, boss: boolean, accent: number): void {
  const c = size / 2
  const R = size * 0.44
  ctx.save()
  // Contact shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.beginPath()
  ctx.ellipse(c + R * 0.06, c + R * 0.16, R * 1.02, R * 0.98, 0, 0, TAU)
  ctx.fill()

  const locked = state === 'locked'
  // Outer ring.
  const ring = locked ? ctx.createLinearGradient(0, c - R, 0, c + R) : goldGradient(ctx, c - R, c + R)
  if (locked) {
    ring.addColorStop(0, '#8a7a66')
    ring.addColorStop(0.5, '#3a3026')
    ring.addColorStop(1, '#6a5a48')
  }
  ctx.fillStyle = ring
  ctx.beginPath()
  ctx.arc(c, c, R, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = '#1a0c02'
  ctx.lineWidth = Math.max(1.5, size * 0.02)
  ctx.stroke()
  // Beads around the ring.
  const beads = boss ? 20 : 16
  for (let i = 0; i < beads; i++) {
    const a = (i / beads) * TAU
    const bx = c + Math.cos(a) * R * 0.88
    const by = c + Math.sin(a) * R * 0.88
    ctx.fillStyle = locked ? 'rgba(200,180,150,0.25)' : 'rgba(255,250,220,0.75)'
    ctx.beginPath()
    ctx.arc(bx - size * 0.004, by - size * 0.004, size * 0.018, 0, TAU)
    ctx.fill()
    ctx.fillStyle = 'rgba(40,20,0,0.45)'
    ctx.beginPath()
    ctx.arc(bx + size * 0.006, by + size * 0.006, size * 0.012, 0, TAU)
    ctx.fill()
  }
  // Mechanic colour ring.
  ctx.strokeStyle = locked ? 'rgba(90,96,120,0.7)' : hex(accent, 0.95)
  ctx.lineWidth = size * 0.035
  ctx.beginPath()
  ctx.arc(c, c, R * 0.76, 0, TAU)
  ctx.stroke()
  // Enamel face.
  const fr = R * 0.7
  const stops = FACE[boss && !locked ? 'boss' : state]
  const face = ctx.createRadialGradient(c - fr * 0.35, c - fr * 0.4, fr * 0.05, c, c, fr)
  face.addColorStop(0, stops[0])
  face.addColorStop(0.55, stops[1])
  face.addColorStop(1, stops[2])
  ctx.fillStyle = face
  ctx.beginPath()
  ctx.arc(c, c, fr, 0, TAU)
  ctx.fill()
  // Recess: dark upper lip, bright lower lip.
  ctx.lineWidth = size * 0.03
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.beginPath()
  ctx.arc(c, c, fr - size * 0.012, Math.PI * 1.05, Math.PI * 1.95)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'
  ctx.beginPath()
  ctx.arc(c, c, fr - size * 0.012, Math.PI * 0.1, Math.PI * 0.9)
  ctx.stroke()
  // Gloss.
  ctx.fillStyle = locked ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.22)'
  ctx.beginPath()
  ctx.ellipse(c - fr * 0.18, c - fr * 0.5, fr * 0.62, fr * 0.3, -0.2, 0, TAU)
  ctx.fill()
  if (boss && !locked) {
    // Uraeus crest: a small gold cobra hood above the face.
    ctx.fillStyle = goldGradient(ctx, c - R * 1.05, c - R * 0.7)
    ctx.strokeStyle = '#1a0c02'
    ctx.lineWidth = Math.max(1, size * 0.015)
    ctx.beginPath()
    ctx.moveTo(c, c - R * 1.08)
    ctx.quadraticCurveTo(c + R * 0.22, c - R * 0.98, c + R * 0.16, c - R * 0.78)
    ctx.lineTo(c - R * 0.16, c - R * 0.78)
    ctx.quadraticCurveTo(c - R * 0.22, c - R * 0.98, c, c - R * 1.08)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}

/** Bevelled gold star (on) or a carved empty socket (off). */
export function paintStar(ctx: Ctx, size: number, on: boolean): void {
  const c = size / 2
  const outer = size * 0.46
  const inner = outer * 0.45
  const path = (): void => {
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      if (i === 0) ctx.moveTo(c + Math.cos(a) * r, c + Math.sin(a) * r)
      else ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r)
    }
    ctx.closePath()
  }
  ctx.save()
  ctx.lineJoin = 'round'
  if (on) {
    path()
    ctx.fillStyle = goldGradient(ctx, c - outer, c + outer)
    ctx.fill()
    ctx.strokeStyle = '#2a1404'
    ctx.lineWidth = Math.max(1, size * 0.07)
    ctx.stroke()
    // Facet light: brighter upper-left half.
    ctx.save()
    path()
    ctx.clip()
    ctx.fillStyle = 'rgba(255,255,240,0.45)'
    ctx.beginPath()
    ctx.moveTo(c, c)
    ctx.lineTo(c - size, c - size * 0.2)
    ctx.lineTo(c - size * 0.2, c - size)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  } else {
    path()
    ctx.fillStyle = 'rgba(10,8,6,0.7)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,220,160,0.3)'
    ctx.lineWidth = Math.max(1, size * 0.05)
    ctx.stroke()
  }
  ctx.restore()
}

// ------------------------------------------------------------ chest

export type ChestState = 'sealed' | 'ready' | 'opened'

/**
 * Egyptian chest (w×h canvas, roughly 1.1:1): ebony body with gold bands, a
 * gabled lid with an ankh, a lapis scarab lock. Sealed chests are bound
 * with rope and a clay seal; opened chests show the lid up and treasure.
 */
export function paintChest(ctx: Ctx, w: number, h: number, state: ChestState): void {
  const bx = w * 0.12
  const bw = w * 0.76
  const by = h * 0.5
  const bh = h * 0.38
  ctx.save()
  ctx.lineJoin = 'round'
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.beginPath()
  ctx.ellipse(w / 2, by + bh + h * 0.02, bw * 0.58, h * 0.06, 0, 0, TAU)
  ctx.fill()

  const ebony = ctx.createLinearGradient(bx, 0, bx + bw, 0)
  ebony.addColorStop(0, '#2a140a')
  ebony.addColorStop(0.45, '#6a3a1a')
  ebony.addColorStop(1, '#1e0e06')

  if (state === 'opened') {
    // Lid thrown back, glow and treasure inside.
    ctx.fillStyle = ebony
    ctx.strokeStyle = '#140802'
    ctx.lineWidth = Math.max(1.5, w * 0.015)
    ctx.beginPath()
    ctx.moveTo(bx + bw * 0.04, by - h * 0.02)
    ctx.lineTo(bx + bw * 0.12, h * 0.1)
    ctx.lineTo(bx + bw * 0.88, h * 0.1)
    ctx.lineTo(bx + bw * 0.96, by - h * 0.02)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = goldGradient(ctx, h * 0.1, h * 0.14)
    ctx.fillRect(bx + bw * 0.12, h * 0.1, bw * 0.76, h * 0.035)
    const glow = ctx.createRadialGradient(w / 2, by, 0, w / 2, by, bw * 0.6)
    glow.addColorStop(0, 'rgba(255,240,160,0.95)')
    glow.addColorStop(0.5, 'rgba(255,190,60,0.5)')
    glow.addColorStop(1, 'rgba(255,160,40,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, by + bh * 0.3)
    const r = rng(7)
    for (let i = 0; i < 14; i++) {
      const cx = bx + bw * (0.18 + r() * 0.64)
      const cy = by - h * (0.02 + r() * 0.08)
      ctx.fillStyle = goldGradient(ctx, cy - w * 0.03, cy + w * 0.03)
      ctx.strokeStyle = '#5a3206'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.ellipse(cx, cy, w * 0.04, w * 0.025, r() - 0.5, 0, TAU)
      ctx.fill()
      ctx.stroke()
    }
    for (const [gx, col] of [[0.35, '#3ad0ff'], [0.62, '#ff3a6a'], [0.5, '#7aff6a']] as const) {
      ctx.fillStyle = col
      ctx.beginPath()
      const cx = bx + bw * gx
      const cy = by - h * 0.07
      ctx.moveTo(cx, cy - w * 0.04)
      ctx.lineTo(cx + w * 0.03, cy)
      ctx.lineTo(cx, cy + w * 0.03)
      ctx.lineTo(cx - w * 0.03, cy)
      ctx.closePath()
      ctx.fill()
    }
  }

  // Body.
  ctx.fillStyle = ebony
  ctx.strokeStyle = '#140802'
  ctx.lineWidth = Math.max(1.5, w * 0.015)
  ctx.beginPath()
  ctx.roundRect(bx, by, bw, bh, w * 0.02)
  ctx.fill()
  ctx.stroke()
  // Gold bands.
  ctx.fillStyle = goldGradient(ctx, by, by + bh)
  ctx.fillRect(bx, by, bw, bh * 0.12)
  ctx.fillRect(bx, by + bh * 0.88, bw, bh * 0.12)
  for (const f of [0.08, 0.92]) ctx.fillRect(bx + bw * f - bw * 0.04, by, bw * 0.08, bh)
  // Painted register: lapis and carnelian squares.
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#1f4f9a' : '#a8341c'
    ctx.fillRect(bx + bw * (0.16 + i * 0.085), by + bh * 0.2, bw * 0.06, bh * 0.1)
  }

  if (state !== 'opened') {
    // Gabled lid.
    const ly = h * 0.22
    ctx.fillStyle = ebony
    ctx.beginPath()
    ctx.moveTo(bx - bw * 0.03, by + h * 0.01)
    ctx.lineTo(bx + bw * 0.1, ly)
    ctx.lineTo(bx + bw * 0.9, ly)
    ctx.lineTo(bx + bw * 1.03, by + h * 0.01)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = goldGradient(ctx, ly, by)
    ctx.fillRect(bx + bw * 0.1, ly - h * 0.015, bw * 0.8, h * 0.035)
    ctx.fillRect(bx - bw * 0.03, by - h * 0.012, bw * 1.06, h * 0.03)
    // Ankh on the lid.
    const ax = w / 2
    const ay = (ly + by) / 2
    const as = h * 0.09
    ctx.strokeStyle = goldGradient(ctx, ay - as, ay + as)
    ctx.lineWidth = Math.max(2, as * 0.32)
    ctx.beginPath()
    ctx.ellipse(ax, ay - as * 0.55, as * 0.32, as * 0.42, 0, 0, TAU)
    ctx.moveTo(ax, ay - as * 0.12)
    ctx.lineTo(ax, ay + as * 0.95)
    ctx.moveTo(ax - as * 0.55, ay + as * 0.12)
    ctx.lineTo(ax + as * 0.55, ay + as * 0.12)
    ctx.stroke()
  }

  // Scarab lock.
  const lx = w / 2
  const lyy = by + bh * 0.58
  const ls = bh * 0.22
  ctx.fillStyle = goldGradient(ctx, lyy - ls * 1.3, lyy + ls * 1.3)
  ctx.strokeStyle = '#1a0c02'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.ellipse(lx, lyy, ls * 1.15, ls * 1.3, 0, 0, TAU)
  ctx.fill()
  ctx.stroke()
  const lap = ctx.createRadialGradient(lx - ls * 0.3, lyy - ls * 0.4, 0, lx, lyy, ls)
  lap.addColorStop(0, state === 'ready' ? '#bff4ff' : '#7aa8ff')
  lap.addColorStop(0.5, state === 'ready' ? '#2ac8ff' : '#1f4f9a')
  lap.addColorStop(1, '#0a1a44')
  ctx.fillStyle = lap
  ctx.beginPath()
  ctx.ellipse(lx, lyy, ls * 0.8, ls, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,220,120,0.8)'
  ctx.lineWidth = Math.max(1, ls * 0.1)
  ctx.beginPath()
  ctx.moveTo(lx, lyy - ls * 0.9)
  ctx.lineTo(lx, lyy + ls * 0.9)
  ctx.stroke()

  if (state === 'sealed') {
    // Rope binding and a clay seal.
    ctx.strokeStyle = '#8a6a3a'
    ctx.lineWidth = Math.max(2, h * 0.03)
    ctx.setLineDash([h * 0.03, h * 0.015])
    for (const f of [0.3, 0.7]) {
      ctx.beginPath()
      ctx.moveTo(bx + bw * f, h * 0.22)
      ctx.lineTo(bx + bw * f, by + bh)
      ctx.stroke()
    }
    ctx.setLineDash([])
    const sx = w / 2
    const sy = by + h * 0.005
    const sr = h * 0.1
    const clay = ctx.createRadialGradient(sx - sr * 0.3, sy - sr * 0.3, 0, sx, sy, sr)
    clay.addColorStop(0, '#d0603a')
    clay.addColorStop(1, '#5a1a0a')
    ctx.fillStyle = clay
    ctx.beginPath()
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU
      const rr = sr * (0.9 + (i % 2) * 0.1)
      ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr)
    }
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,200,160,0.5)'
    ctx.lineWidth = Math.max(1, sr * 0.1)
    ctx.beginPath()
    ctx.ellipse(sx, sy, sr * 0.35, sr * 0.6, 0, 0, TAU)
    ctx.stroke()
  }
  ctx.restore()
}

// ------------------------------------------------------------ tablet

/**
 * The chapter's hieroglyph tablet: a stone slab in ten broken pieces. Found
 * pieces are back in place, lit gold with a carved glyph; missing ones are
 * dark sockets.
 */
export function paintTablet(ctx: Ctx, w: number, h: number, found: number, glyphFont: string, glyphs: string, seed: number): void {
  const pad = h * 0.08
  const x0 = pad
  const y0 = pad
  const W = w - pad * 2
  const H = h - pad * 2
  const cell = W / 10
  const chars = Array.from(glyphs)
  const r = rng(seed * 97 + 13)
  ctx.save()
  // Slab outline (gold frame).
  ctx.fillStyle = 'rgba(0,0,0,0.55)'
  ctx.beginPath()
  ctx.roundRect(x0 - pad * 0.6, y0 - pad * 0.6, W + pad * 1.2, H + pad * 1.2, h * 0.18)
  ctx.fill()
  ctx.strokeStyle = goldGradient(ctx, y0, y0 + H)
  ctx.lineWidth = Math.max(1.5, h * 0.06)
  ctx.stroke()

  // Jagged cut lines between pieces, shared by neighbours.
  const cuts: number[][] = []
  for (let i = 0; i <= 10; i++) {
    const pts: number[] = []
    for (let k = 0; k <= 4; k++) pts.push(i === 0 || i === 10 ? 0 : (r() - 0.5) * cell * 0.35)
    cuts.push(pts)
  }
  ctx.font = `${Math.round(H * 0.62)}px ${glyphFont}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < 10; i++) {
    const have = i < found
    ctx.beginPath()
    for (let k = 0; k <= 4; k++) {
      const y = y0 + (H * k) / 4
      const x = x0 + i * cell + cuts[i][k]
      if (k === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    for (let k = 4; k >= 0; k--) ctx.lineTo(x0 + (i + 1) * cell + cuts[i + 1][k], y0 + (H * k) / 4)
    ctx.closePath()
    if (have) {
      const g = ctx.createLinearGradient(0, y0, 0, y0 + H)
      g.addColorStop(0, '#f6dca0')
      g.addColorStop(0.5, '#d2a85e')
      g.addColorStop(1, '#8a6530')
      ctx.fillStyle = g
    } else {
      ctx.fillStyle = 'rgba(16,12,10,0.9)'
    }
    ctx.fill()
    ctx.strokeStyle = have ? 'rgba(70,40,10,0.9)' : 'rgba(255,220,160,0.18)'
    ctx.lineWidth = Math.max(1, h * 0.03)
    ctx.stroke()
    const cx = x0 + (i + 0.5) * cell
    const cy = y0 + H / 2
    const ch = chars[(seed * 3 + i * 7) % chars.length]
    if (have) {
      ctx.fillStyle = 'rgba(60,30,6,0.85)'
      ctx.fillText(ch, cx, cy + 1)
      ctx.fillStyle = 'rgba(255,250,230,0.35)'
      ctx.fillText(ch, cx + 0.8, cy + 1.8)
    } else {
      ctx.fillStyle = 'rgba(255,220,160,0.08)'
      ctx.fillText(ch, cx, cy)
    }
  }
  ctx.restore()
}

/** Big clay seal over a locked chapter, with a cartouche and a keyhole. */
export function paintSeal(ctx: Ctx, size: number): void {
  const c = size / 2
  const R = size * 0.44
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.beginPath()
  ctx.arc(c + R * 0.05, c + R * 0.1, R, 0, TAU)
  ctx.fill()
  const clay = ctx.createRadialGradient(c - R * 0.3, c - R * 0.35, R * 0.1, c, c, R)
  clay.addColorStop(0, '#c4583a')
  clay.addColorStop(0.6, '#7a2412')
  clay.addColorStop(1, '#3a0e06')
  ctx.fillStyle = clay
  ctx.beginPath()
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU
    const rr = R * (0.94 + (i % 3 === 0 ? 0.06 : 0) + Math.sin(i * 2.7) * 0.02)
    ctx.lineTo(c + Math.cos(a) * rr, c + Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,190,150,0.35)'
  ctx.lineWidth = size * 0.02
  ctx.beginPath()
  ctx.arc(c, c, R * 0.78, 0, TAU)
  ctx.stroke()
  // Cartouche.
  ctx.strokeStyle = goldGradient(ctx, c - R * 0.55, c + R * 0.55)
  ctx.lineWidth = size * 0.035
  ctx.beginPath()
  ctx.ellipse(c, c, R * 0.36, R * 0.55, 0, 0, TAU)
  ctx.stroke()
  // Keyhole.
  ctx.fillStyle = '#1a0602'
  ctx.beginPath()
  ctx.arc(c, c - R * 0.12, R * 0.12, 0, TAU)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(c - R * 0.07, c - R * 0.06)
  ctx.lineTo(c + R * 0.07, c - R * 0.06)
  ctx.lineTo(c + R * 0.11, c + R * 0.26)
  ctx.lineTo(c - R * 0.11, c + R * 0.26)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** Thin carved-gold frame around the map window (drawn on a transparent canvas). */
export function paintMapFrame(ctx: Ctx, w: number, h: number, inset: number): void {
  const fw = Math.max(3, inset * 0.45)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(20,10,2,0.9)'
  ctx.lineWidth = fw + 3
  ctx.beginPath()
  ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, inset * 1.2)
  ctx.stroke()
  ctx.strokeStyle = goldGradient(ctx, 0, h)
  ctx.lineWidth = fw
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,250,220,0.5)'
  ctx.lineWidth = Math.max(1, fw * 0.25)
  ctx.beginPath()
  ctx.roundRect(inset + fw * 0.8, inset + fw * 0.8, w - inset * 2 - fw * 1.6, h - inset * 2 - fw * 1.6, inset)
  ctx.stroke()
  // Corner rosettes.
  for (const [x, y] of [
    [inset, inset],
    [w - inset, inset],
    [inset, h - inset],
    [w - inset, h - inset],
  ]) {
    const r = fw * 1.6
    ctx.fillStyle = goldGradient(ctx, y - r, y + r)
    ctx.strokeStyle = '#1a0c02'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU
      const rr = i % 2 ? r * 0.6 : r
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
    }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = hex(shadeHex(0x1f4f9a, 0.1))
    ctx.beginPath()
    ctx.arc(x, y, r * 0.35, 0, TAU)
    ctx.fill()
  }
  ctx.restore()
}
