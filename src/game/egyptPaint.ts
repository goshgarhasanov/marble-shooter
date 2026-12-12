/**
 * Engine-free painters for the Egyptian title screen: a matte painting split
 * into depth layers (sky, far, mid, near), plus the animated actors' sprite
 * sheets, the carved-gold logo and the gilded button plaques.
 *
 * Everything is drawn once into canvases at device resolution; the scene
 * (egyptMenu.ts) only moves, tints and blends the results. Pure Canvas 2D, no
 * Phaser, so the same pixels can be rendered anywhere.
 *
 * Light: the sun sits low on the horizon to the right of centre, so every
 * form has a warm, sunlit right side, a cool violet shadow side and a hot rim
 * where the silhouette meets the sky.
 */
import { paintMarble, shade } from './paint'

const TAU = Math.PI * 2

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

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Mix two #rrggbb ints, return rgba() with alpha. */
function mixc(a: number, b: number, t: number, alpha = 1): string {
  const p = Math.min(1, Math.max(0, t))
  const r = Math.round(((a >> 16) & 255) * (1 - p) + ((b >> 16) & 255) * p)
  const g = Math.round(((a >> 8) & 255) * (1 - p) + ((b >> 8) & 255) * p)
  const bl = Math.round((a & 255) * (1 - p) + (b & 255) * p)
  return `rgba(${r},${g},${bl},${alpha})`
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w))
  c.height = Math.max(1, Math.ceil(h))
  return [c, c.getContext('2d') as CanvasRenderingContext2D]
}

// ------------------------------------------------------------- geometry

/** Shared scene geometry so every layer agrees on the horizon and the sun. */
export interface MenuGeo {
  w: number
  h: number
  u: number
  horizon: number
  sunX: number
  sunY: number
  sunR: number
  /** Extra width on each side of the parallax layers. */
  margin: number
}

export function menuGeo(w: number, h: number): MenuGeo {
  const u = Math.min(w, h)
  const portrait = h > w
  const horizon = h * (portrait ? 0.6 : 0.63)
  return {
    w,
    h,
    u,
    horizon,
    sunX: w * (portrait ? 0.72 : 0.7),
    sunY: horizon - u * 0.045,
    sunR: u * 0.06,
    margin: Math.round(w * 0.035),
  }
}

// -------------------------------------------------------------------- sky

const HAZE = 0xc0789a

export function paintSky(ctx: CanvasRenderingContext2D, g: MenuGeo): void {
  const { w, h, u, horizon, sunX, sunY, sunR } = g
  const r = rng(11)

  const sky = ctx.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#05071c')
  sky.addColorStop(0.22, '#141238')
  sky.addColorStop(0.45, '#3b1d52')
  sky.addColorStop(0.66, '#8a3159')
  sky.addColorStop(0.82, '#d9574a')
  sky.addColorStop(0.94, '#f8a052')
  sky.addColorStop(1, '#ffd98e')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, horizon + 2)
  ctx.fillStyle = '#c27a44'
  ctx.fillRect(0, horizon, w, h - horizon)

  // Stars, fading out where the dusk glow takes over.
  for (let i = 0; i < 420; i++) {
    const y = Math.pow(r(), 1.6) * horizon * 0.62
    const fade = 1 - y / (horizon * 0.62)
    const s = (0.6 + r() * 1.4) * (u / 1080)
    ctx.fillStyle = `rgba(${230 + r() * 25},${225 + r() * 30},255,${(0.2 + r() * 0.8) * fade})`
    ctx.beginPath()
    ctx.arc(r() * w, y, s, 0, TAU)
    ctx.fill()
  }

  // Sunset clouds: long violet bands, lit orange from below near the sun.
  for (let i = 0; i < 70; i++) {
    const band = i % 4
    const y = horizon * (0.3 + band * 0.12 + r() * 0.06)
    const x = r() * w
    const cw = u * (0.12 + r() * 0.3)
    const ch = cw * (0.07 + r() * 0.05)
    const near = Math.max(0, 1 - Math.hypot(x - sunX, (y - sunY) * 2) / (w * 0.6))
    const low = y / horizon
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, ch / cw)
    const body = ctx.createRadialGradient(0, 0, 0, 0, 0, cw)
    body.addColorStop(0, mixc(0x3a2252, 0xd0605a, low * 0.7 + near * 0.3, 0.32))
    body.addColorStop(1, mixc(0x3a2252, 0xd0605a, low, 0))
    ctx.fillStyle = body
    ctx.fillRect(-cw, -cw, cw * 2, cw * 2)
    // Underside catching the sun.
    const lit = ctx.createRadialGradient(0, cw * 0.45, 0, 0, cw * 0.45, cw * 0.8)
    lit.addColorStop(0, mixc(0xff9a5a, 0xffe0a0, near, 0.28 * (0.3 + near + low * 0.4)))
    lit.addColorStop(1, 'rgba(255,170,90,0)')
    ctx.fillStyle = lit
    ctx.fillRect(-cw, -cw, cw * 2, cw * 2)
    ctx.restore()
  }

  // Sun: wide bloom, then the disc, all additive.
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const bloom = (rad: number, color: string): void => {
    const b = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, rad)
    b.addColorStop(0, color)
    b.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = b
    ctx.fillRect(sunX - rad, sunY - rad, rad * 2, rad * 2)
  }
  bloom(sunR * 14, 'rgba(255,110,60,0.32)')
  bloom(sunR * 6, 'rgba(255,160,80,0.45)')
  bloom(sunR * 2.6, 'rgba(255,220,140,0.6)')
  // Horizon glow: a flat, wide ellipse along the skyline.
  ctx.save()
  ctx.translate(sunX, horizon)
  ctx.scale(1, 0.12)
  const hg = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.7)
  hg.addColorStop(0, 'rgba(255,200,120,0.75)')
  hg.addColorStop(1, 'rgba(255,120,80,0)')
  ctx.fillStyle = hg
  ctx.fillRect(-w, -w, w * 2, w * 2)
  ctx.restore()
  ctx.restore()

  const disc = ctx.createRadialGradient(sunX - sunR * 0.2, sunY - sunR * 0.25, sunR * 0.05, sunX, sunY, sunR)
  disc.addColorStop(0, '#fffef0')
  disc.addColorStop(0.55, '#fff1b0')
  disc.addColorStop(0.85, '#ffcf6a')
  disc.addColorStop(1, '#ffae4a')
  ctx.fillStyle = disc
  ctx.beginPath()
  ctx.arc(sunX, sunY, sunR, 0, TAU)
  ctx.fill()
}

// --------------------------------------------------------------- pyramids

interface PyramidSpec {
  x: number
  base: number
  half: number
  height: number
  haze: number
  seed: number
}

/**
 * One pyramid with two visible faces, stepped stone courses, staggered
 * joints, erosion, a sunlit right face with a hot rim, a violet shadow face
 * and a gold capstone. `haze` pulls it towards the sky colour (aerial
 * perspective).
 */
export function paintPyramid(ctx: CanvasRenderingContext2D, p: PyramidSpec, g: MenuGeo): void {
  const r = rng(p.seed)
  const pad = p.half * 0.1
  const W = p.half * 2 + pad * 2
  const H = p.height + pad * 2
  const [cv, c] = makeCanvas(W, H)
  const ax = W / 2
  const ay = pad
  const by = pad + p.height
  const L = { x: ax - p.half, y: by - p.height * 0.01 }
  const R = { x: ax + p.half, y: by - p.height * 0.02 }
  const F = { x: ax - p.half * 0.22, y: by + p.height * 0.035 }
  const rows = Math.max(10, Math.min(64, Math.round(p.height / (g.u * 0.0085))))
  const at = (e: { x: number; y: number }, t: number) => ({ x: lerp(ax, e.x, t), y: lerp(ay, e.y, t) })

  // Stepped silhouette: every course is a little terrace.
  const face = (e1: { x: number; y: number }, e2: { x: number; y: number }, stepSide: 1 | 2): void => {
    c.beginPath()
    c.moveTo(ax, ay)
    for (let i = 1; i <= rows; i++) {
      const t0 = (i - 1) / rows
      const t1 = i / rows
      const a = at(stepSide === 1 ? e1 : e2, t0)
      const b = at(stepSide === 1 ? e1 : e2, t1)
      c.lineTo(b.x, a.y)
      c.lineTo(b.x, b.y)
    }
    const other = stepSide === 1 ? e2 : e1
    c.lineTo(other.x, other.y)
    c.closePath()
  }

  // Shadow face (left).
  face(L, F, 1)
  const sh = c.createLinearGradient(0, ay, 0, by)
  sh.addColorStop(0, '#6a3f62')
  sh.addColorStop(0.6, '#4a2c4e')
  sh.addColorStop(1, '#5a3448')
  c.fillStyle = sh
  c.fill()
  // Lit face (right).
  face(F, R, 2)
  const lit = c.createLinearGradient(F.x, 0, R.x, 0)
  lit.addColorStop(0, '#c98a52')
  lit.addColorStop(0.55, '#e9ae6a')
  lit.addColorStop(0.92, '#ffd08a')
  lit.addColorStop(1, '#fff0c0')
  c.fillStyle = lit
  c.fill()

  // Courses, joints and erosion, clipped to each face.
  const courses = (e1: { x: number; y: number }, e2: { x: number; y: number }, litFace: boolean, stepSide: 1 | 2): void => {
    c.save()
    face(e1, e2, stepSide)
    c.clip()
    const lw = Math.max(1, g.u * 0.0012)
    for (let i = 1; i <= rows; i++) {
      const t0 = (i - 1) / rows
      const t1 = i / rows
      const a0 = at(e1, t0)
      const b0 = at(e2, t0)
      const a1 = at(e1, t1)
      const b1 = at(e2, t1)
      // Per-course tone wobble: no two rows of stone are the same.
      c.fillStyle = litFace ? `rgba(${r() > 0.5 ? '255,230,180' : '90,40,20'},${r() * 0.08})` : `rgba(${r() > 0.5 ? '150,110,170' : '20,10,30'},${r() * 0.1})`
      c.beginPath()
      c.moveTo(a0.x, a0.y)
      c.lineTo(b0.x, b0.y)
      c.lineTo(b1.x, b1.y)
      c.lineTo(a1.x, a1.y)
      c.closePath()
      c.fill()
      // Lit top edge of each course, dark seam under it.
      c.strokeStyle = litFace ? 'rgba(255,236,190,0.45)' : 'rgba(190,140,190,0.18)'
      c.lineWidth = lw
      c.beginPath()
      c.moveTo(a0.x, a0.y + lw)
      c.lineTo(b0.x, b0.y + lw)
      c.stroke()
      c.strokeStyle = litFace ? 'rgba(80,36,18,0.5)' : 'rgba(10,4,18,0.45)'
      c.beginPath()
      c.moveTo(a1.x, a1.y)
      c.lineTo(b1.x, b1.y)
      c.stroke()
      // Vertical joints, staggered.
      const len = Math.hypot(b1.x - a1.x, b1.y - a1.y)
      const blocks = Math.max(2, Math.round(len / (g.u * 0.022)))
      const off = (i % 2) * 0.5
      c.strokeStyle = litFace ? 'rgba(90,44,22,0.35)' : 'rgba(10,4,18,0.3)'
      for (let k = 0; k < blocks; k++) {
        const t = (k + off + (r() - 0.5) * 0.3) / blocks
        if (t <= 0 || t >= 1) continue
        c.beginPath()
        c.moveTo(lerp(a0.x, b0.x, t), lerp(a0.y, b0.y, t))
        c.lineTo(lerp(a1.x, b1.x, t), lerp(a1.y, b1.y, t))
        c.stroke()
      }
    }
    // Weathering blotches and chipped blocks.
    for (let i = 0; i < 26; i++) {
      const t = 0.15 + r() * 0.85
      const s = r()
      const pa = at(e1, t)
      const pb = at(e2, t)
      const x = lerp(pa.x, pb.x, s)
      const y = lerp(pa.y, pb.y, s)
      const rad = p.half * (0.04 + r() * 0.14)
      const b = c.createRadialGradient(x, y, 0, x, y, rad)
      b.addColorStop(0, r() > 0.4 ? 'rgba(40,16,10,0.16)' : 'rgba(255,230,190,0.12)')
      b.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = b
      c.fillRect(x - rad, y - rad, rad * 2, rad * 2)
    }
    c.restore()
  }
  courses(L, F, false, 1)
  courses(F, R, true, 2)

  // Ridge highlight and the sun rim on the right edge.
  c.save()
  c.lineCap = 'round'
  c.strokeStyle = 'rgba(255,220,170,0.55)'
  c.lineWidth = Math.max(1, g.u * 0.0018)
  c.beginPath()
  c.moveTo(ax, ay)
  c.lineTo(F.x, F.y)
  c.stroke()
  c.shadowColor = 'rgba(255,200,110,0.95)'
  c.shadowBlur = g.u * 0.012
  c.strokeStyle = 'rgba(255,244,200,0.95)'
  c.lineWidth = Math.max(1.5, g.u * 0.0028)
  c.beginPath()
  c.moveTo(ax, ay)
  c.lineTo(R.x, R.y)
  c.stroke()
  c.restore()

  // Gold capstone.
  const cap = 0.06
  const cl = at(L, cap)
  const cf = at(F, cap)
  const cr = at(R, cap)
  c.fillStyle = '#b07a2a'
  c.beginPath()
  c.moveTo(ax, ay)
  c.lineTo(cl.x, cl.y)
  c.lineTo(cf.x, cf.y)
  c.closePath()
  c.fill()
  const gold = c.createLinearGradient(cf.x, 0, cr.x, 0)
  gold.addColorStop(0, '#ffd56a')
  gold.addColorStop(1, '#fffbe0')
  c.fillStyle = gold
  c.beginPath()
  c.moveTo(ax, ay)
  c.lineTo(cf.x, cf.y)
  c.lineTo(cr.x, cr.y)
  c.closePath()
  c.fill()

  // Aerial perspective: distance pulls everything towards the dusk haze,
  // and the base sinks into the dust kicked up along the horizon.
  c.save()
  c.globalCompositeOperation = 'source-atop'
  c.fillStyle = mixc(HAZE, 0x7a6aa8, 0.5, p.haze)
  c.fillRect(0, 0, W, H)
  const dust = c.createLinearGradient(0, ay + p.height * 0.55, 0, by)
  dust.addColorStop(0, 'rgba(240,150,110,0)')
  dust.addColorStop(1, `rgba(240,150,110,${0.25 + p.haze * 0.4})`)
  c.fillStyle = dust
  c.fillRect(0, 0, W, H)
  c.restore()

  // Cast shadow on the sand (sun behind-right → shadow falls front-left).
  const ox = p.x - ax
  const oy = p.base - by
  ctx.save()
  const sg = ctx.createLinearGradient(L.x + ox, 0, F.x + ox, 0)
  sg.addColorStop(0, `rgba(40,18,40,0)`)
  sg.addColorStop(1, `rgba(40,18,40,${0.35 * (1 - p.haze)})`)
  ctx.fillStyle = sg
  ctx.beginPath()
  ctx.moveTo(F.x + ox, F.y + oy)
  ctx.lineTo(L.x + ox, L.y + oy)
  ctx.lineTo(L.x + ox - p.half * 0.8, F.y + oy + p.height * 0.07)
  ctx.lineTo(F.x + ox - p.half * 0.3, F.y + oy + p.height * 0.1)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  ctx.drawImage(cv, ox, oy)
}

// ----------------------------------------------------------- far layer

/** Distant dunes and hazy pyramids, blue-violet with distance. */
export function paintFar(ctx: CanvasRenderingContext2D, g: MenuGeo): void {
  const { u, horizon, margin } = g
  const W = g.w + margin * 2
  ctx.translate(margin, 0)
  const r = rng(21)

  // Far ridge line.
  ctx.fillStyle = mixc(0x9a5a7a, 0xd88a6a, 0.4, 1)
  ctx.beginPath()
  ctx.moveTo(-margin, horizon + 2)
  for (let x = -margin; x <= W; x += 6) {
    ctx.lineTo(x, horizon - u * 0.012 - Math.sin(x / (u * 0.31) + 1.3) * u * 0.008 - Math.sin(x / (u * 0.07)) * u * 0.002)
  }
  ctx.lineTo(W, horizon + 2)
  ctx.closePath()
  ctx.fill()

  const pyr: PyramidSpec[] = [
    { x: g.w * 0.08, base: horizon, half: u * 0.13, height: u * 0.12, haze: 0.72, seed: 5 },
    { x: g.w * 0.86, base: horizon, half: u * 0.15, height: u * 0.15, haze: 0.62, seed: 6 },
    { x: g.w * 0.52, base: horizon - u * 0.004, half: u * 0.09, height: u * 0.08, haze: 0.78, seed: 7 },
  ]
  for (const p of pyr) paintPyramid(ctx, p, g)

  // Ground haze band hugging the horizon.
  const hz = ctx.createLinearGradient(0, horizon - u * 0.06, 0, horizon + u * 0.03)
  hz.addColorStop(0, 'rgba(255,170,120,0)')
  hz.addColorStop(0.7, 'rgba(255,175,125,0.35)')
  hz.addColorStop(1, 'rgba(255,175,125,0)')
  ctx.fillStyle = hz
  ctx.fillRect(-margin, horizon - u * 0.06, W + margin, u * 0.09)
  void r
}

// ------------------------------------------------------------ mid layer

function paintSphinx(ctx: CanvasRenderingContext2D, x: number, y: number, len: number): void {
  // Profile facing right (towards the sun). Normalised (0..1 along the body).
  const P: Array<[number, number]> = [
    [0, 0],
    [0.01, -0.07],
    [0.05, -0.15],
    [0.11, -0.18],
    [0.18, -0.165],
    [0.3, -0.155],
    [0.45, -0.16],
    [0.55, -0.18],
    [0.6, -0.22],
    [0.61, -0.3],
    [0.635, -0.37],
    [0.68, -0.415],
    [0.74, -0.425],
    [0.775, -0.4],
    [0.79, -0.36],
    [0.795, -0.345],
    [0.81, -0.33],
    [0.8, -0.315],
    [0.795, -0.295],
    [0.785, -0.275],
    [0.8, -0.23],
    [0.81, -0.15],
    [0.84, -0.085],
    [0.97, -0.075],
    [1.0, -0.06],
    [1.01, -0.02],
    [1.0, 0],
  ]
  const path = (): void => {
    ctx.beginPath()
    P.forEach(([px, py], i) => {
      const X = x + px * len
      const Y = y + py * len
      if (i === 0) ctx.moveTo(X, Y)
      else ctx.lineTo(X, Y)
    })
    ctx.closePath()
  }
  ctx.save()
  path()
  const body = ctx.createLinearGradient(x, 0, x + len, 0)
  body.addColorStop(0, '#4a2c40')
  body.addColorStop(0.55, '#7a4a44')
  body.addColorStop(0.85, '#b9744a')
  body.addColorStop(1, '#d99a5a')
  ctx.fillStyle = body
  ctx.fill()
  ctx.clip()
  // Top light from the low sun: everything that faces up-right glows.
  const top = ctx.createLinearGradient(0, y - len * 0.43, 0, y)
  top.addColorStop(0, 'rgba(255,200,130,0.35)')
  top.addColorStop(0.5, 'rgba(255,200,130,0)')
  ctx.fillStyle = top
  ctx.fillRect(x, y - len * 0.5, len * 1.1, len * 0.5)
  // Nemes headdress stripes.
  ctx.strokeStyle = 'rgba(40,20,30,0.45)'
  ctx.lineWidth = Math.max(1, len * 0.006)
  for (let i = 0; i < 7; i++) {
    const t = i / 6
    ctx.beginPath()
    ctx.moveTo(x + len * (0.615 + t * 0.03), y - len * (0.37 - t * 0.12))
    ctx.lineTo(x + len * (0.7 + t * 0.03), y - len * (0.41 - t * 0.14))
    ctx.stroke()
  }
  // Eye and mouth.
  ctx.fillStyle = 'rgba(30,12,20,0.7)'
  ctx.beginPath()
  ctx.ellipse(x + len * 0.775, y - len * 0.37, len * 0.012, len * 0.006, 0, 0, TAU)
  ctx.fill()
  ctx.fillRect(x + len * 0.78, y - len * 0.305, len * 0.02, len * 0.004)
  // Haunch, shoulder and paw separation.
  ctx.strokeStyle = 'rgba(30,14,24,0.4)'
  ctx.lineWidth = Math.max(1, len * 0.008)
  ctx.beginPath()
  ctx.arc(x + len * 0.13, y - len * 0.04, len * 0.11, Math.PI * 1.05, Math.PI * 1.9)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x + len * 0.84, y - len * 0.045)
  ctx.lineTo(x + len * 0.99, y - len * 0.04)
  ctx.stroke()
  // Weathered stone courses along the body.
  ctx.strokeStyle = 'rgba(40,18,24,0.2)'
  ctx.lineWidth = Math.max(1, len * 0.003)
  for (let i = 1; i < 6; i++) {
    ctx.beginPath()
    ctx.moveTo(x, y - len * 0.03 * i)
    ctx.lineTo(x + len * 0.8, y - len * 0.03 * i)
    ctx.stroke()
  }
  ctx.restore()
  // Hot rim along the head and back.
  ctx.save()
  ctx.strokeStyle = 'rgba(255,225,160,0.85)'
  ctx.shadowColor = 'rgba(255,190,100,0.9)'
  ctx.shadowBlur = len * 0.02
  ctx.lineWidth = Math.max(1.2, len * 0.005)
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let i = 10; i <= 22; i++) {
    const [px, py] = P[i]
    if (i === 10) ctx.moveTo(x + px * len, y + py * len)
    else ctx.lineTo(x + px * len, y + py * len)
  }
  ctx.stroke()
  ctx.restore()
}

function paintObelisk(ctx: CanvasRenderingContext2D, x: number, base: number, hgt: number, glyphFont: string): void {
  const bw = hgt * 0.085
  const tw = bw * 0.68
  const top = base - hgt
  const capH = tw * 1.1
  // Left (shadow) narrow face, right (lit) wide face.
  const split = x - bw * 0.15
  const splitT = x - tw * 0.15
  ctx.fillStyle = '#4a2a48'
  ctx.beginPath()
  ctx.moveTo(x - bw / 2, base)
  ctx.lineTo(split, base)
  ctx.lineTo(splitT, top + capH)
  ctx.lineTo(x - tw / 2, top + capH)
  ctx.closePath()
  ctx.fill()
  const lit = ctx.createLinearGradient(split, 0, x + bw / 2, 0)
  lit.addColorStop(0, '#b9784a')
  lit.addColorStop(0.8, '#e8ac6a')
  lit.addColorStop(1, '#ffe2a8')
  ctx.fillStyle = lit
  ctx.beginPath()
  ctx.moveTo(split, base)
  ctx.lineTo(x + bw / 2, base)
  ctx.lineTo(x + tw / 2, top + capH)
  ctx.lineTo(splitT, top + capH)
  ctx.closePath()
  ctx.fill()
  // Carved glyph column on the lit face.
  ctx.save()
  ctx.font = `${Math.round(tw * 0.42)}px ${glyphFont}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const glyphs = [...'𓂀𓋹𓆣𓅃𓇳𓊽𓃭𓆓𓂻𓏏𓇋𓈖']
  const gx = (split + x + bw / 2) / 2
  let i = 0
  for (let y = top + capH * 1.8; y < base - tw * 0.6; y += tw * 0.55) {
    ctx.fillStyle = 'rgba(70,30,20,0.55)'
    ctx.fillText(glyphs[i++ % glyphs.length], gx, y)
  }
  ctx.restore()
  // Gold pyramidion.
  ctx.fillStyle = '#a8701e'
  ctx.beginPath()
  ctx.moveTo(x - tw / 2, top + capH)
  ctx.lineTo(x - tw * 0.05, top)
  ctx.lineTo(splitT, top + capH)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffe7a0'
  ctx.beginPath()
  ctx.moveTo(splitT, top + capH)
  ctx.lineTo(x - tw * 0.05, top)
  ctx.lineTo(x + tw / 2, top + capH)
  ctx.closePath()
  ctx.fill()
  // Rim light.
  ctx.save()
  ctx.strokeStyle = 'rgba(255,240,200,0.9)'
  ctx.shadowColor = 'rgba(255,190,100,0.9)'
  ctx.shadowBlur = bw * 0.4
  ctx.lineWidth = Math.max(1.2, bw * 0.05)
  ctx.beginPath()
  ctx.moveTo(x + bw / 2, base)
  ctx.lineTo(x + tw / 2, top + capH)
  ctx.lineTo(x - tw * 0.05, top)
  ctx.stroke()
  ctx.restore()
}

function paintPalm(ctx: CanvasRenderingContext2D, x: number, base: number, hgt: number, lean: number, seed: number): void {
  const r = rng(seed)
  const tx = x + lean * hgt
  const ty = base - hgt
  // Trunk: tapered, ringed, backlit.
  const segs = 22
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs
    const t1 = (i + 1) / segs
    const x0 = lerp(x, tx, t0) + Math.sin(t0 * 3) * hgt * 0.03 * lean
    const x1 = lerp(x, tx, t1) + Math.sin(t1 * 3) * hgt * 0.03 * lean
    const y0 = lerp(base, ty, t0)
    const y1 = lerp(base, ty, t1)
    const wd = hgt * lerp(0.05, 0.03, t0)
    ctx.fillStyle = i % 2 ? '#3a2228' : '#4a2c2c'
    ctx.beginPath()
    ctx.moveTo(x0 - wd / 2, y0)
    ctx.lineTo(x0 + wd / 2, y0)
    ctx.lineTo(x1 + wd / 2, y1)
    ctx.lineTo(x1 - wd / 2, y1)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = 'rgba(255,180,110,0.35)'
    ctx.fillRect(x0 + wd * 0.25, y1, wd * 0.25, y0 - y1)
  }
  // Fronds: arching leaves made of many leaflets.
  const fronds = 11
  for (let f = 0; f < fronds; f++) {
    const a = -Math.PI / 2 + (f / (fronds - 1) - 0.5) * 3.4 + (r() - 0.5) * 0.25
    const len = hgt * (0.32 + r() * 0.12)
    const droop = 0.9 + r() * 0.5
    const pts: Array<[number, number]> = []
    for (let k = 0; k <= 14; k++) {
      const t = k / 14
      const ang = a + Math.sign(Math.cos(a)) * t * t * droop
      pts.push([tx + Math.cos(ang) * len * t, ty + Math.sin(ang) * len * t + t * t * len * 0.25])
    }
    ctx.strokeStyle = '#1e2a22'
    ctx.lineWidth = hgt * 0.008
    ctx.beginPath()
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
    ctx.stroke()
    for (let k = 2; k < pts.length; k++) {
      const [px, py] = pts[k]
      const [qx, qy] = pts[k - 1]
      const dir = Math.atan2(py - qy, px - qx)
      const ll = len * 0.26 * Math.sin((k / pts.length) * Math.PI * 0.95 + 0.1)
      for (const side of [-1, 1]) {
        for (const off of [0, 0.5]) {
          const bx = lerp(qx, px, off)
          const byy = lerp(qy, py, off)
          const la = dir + side * 0.75
          const ex = bx + Math.cos(la) * ll
          const ey = byy + Math.sin(la) * ll + ll * 0.35
          const wd = ll * 0.09
          ctx.fillStyle = side > 0 ? '#24362a' : '#162018'
          ctx.beginPath()
          ctx.moveTo(bx - Math.sin(la) * wd, byy + Math.cos(la) * wd)
          ctx.quadraticCurveTo((bx + ex) / 2, (byy + ey) / 2 - ll * 0.12, ex, ey)
          ctx.lineTo(bx + Math.sin(la) * wd, byy - Math.cos(la) * wd)
          ctx.closePath()
          ctx.fill()
          if (side < 0) {
            ctx.strokeStyle = 'rgba(255,170,90,0.28)'
            ctx.lineWidth = Math.max(1, wd * 0.5)
            ctx.beginPath()
            ctx.moveTo(bx, byy)
            ctx.quadraticCurveTo((bx + ex) / 2, (byy + ey) / 2 - ll * 0.12, ex, ey)
            ctx.stroke()
          }
        }
      }
    }
    // Warm rim on the leaf spine.
    ctx.strokeStyle = 'rgba(255,190,110,0.35)'
    ctx.lineWidth = hgt * 0.004
    ctx.beginPath()
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py - hgt * 0.004) : ctx.moveTo(px, py - hgt * 0.004)))
    ctx.stroke()
  }
}

/** A still oasis pond mirroring the sky and a column of sunlight. */
function paintPond(ctx: CanvasRenderingContext2D, x: number, y: number, rw: number, rh: number, g: MenuGeo): void {
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(x, y, rw, rh, 0, 0, TAU)
  ctx.clip()
  const water = ctx.createLinearGradient(0, y - rh, 0, y + rh)
  water.addColorStop(0, '#f6a05a')
  water.addColorStop(0.5, '#a5466a')
  water.addColorStop(1, '#3a1d48')
  ctx.fillStyle = water
  ctx.fillRect(x - rw, y - rh, rw * 2, rh * 2)
  // Sun glitter column.
  const sx = g.sunX
  ctx.globalCompositeOperation = 'lighter'
  const r = rng(77)
  for (let i = 0; i < 60; i++) {
    const yy = y - rh + r() * rh * 2
    const ww = rw * (0.05 + r() * 0.22) * (1 - Math.abs(yy - y) / rh)
    ctx.fillStyle = `rgba(255,220,150,${0.2 + r() * 0.4})`
    ctx.fillRect(sx - ww / 2 + (r() - 0.5) * rw * 0.15, yy, ww, Math.max(1, rh * 0.03))
  }
  ctx.restore()
  ctx.strokeStyle = 'rgba(60,30,30,0.6)'
  ctx.lineWidth = Math.max(1, rh * 0.08)
  ctx.beginPath()
  ctx.ellipse(x, y, rw, rh, 0, 0, TAU)
  ctx.stroke()
}

function dunePath(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  y: number,
  amp: number,
  bottom: number,
  seed: number,
  scale: number,
): (x: number) => number {
  const r = rng(seed)
  const ph1 = r() * TAU
  const ph2 = r() * TAU
  const f = (x: number) =>
    y + Math.sin(x / (scale * 0.27) + ph1) * amp + Math.sin(x / (scale * 0.09) + ph2) * amp * 0.3
  ctx.beginPath()
  ctx.moveTo(x0, bottom)
  for (let x = x0; x <= x1; x += 6) ctx.lineTo(x, f(x))
  ctx.lineTo(x1, f(x1))
  ctx.lineTo(x1, bottom)
  ctx.closePath()
  return f
}

/** Wind ripples: pairs of light/dark curves following the dune crest. */
function ripples(ctx: CanvasRenderingContext2D, f: (x: number) => number, x0: number, x1: number, depth: number, gap: number, alpha: number, seed: number): void {
  const r = rng(seed)
  ctx.save()
  ctx.clip()
  for (let k = 1; k * gap < depth; k++) {
    const off = k * gap
    const ph = r() * TAU
    const fade = alpha * (1 - (off / depth) * 0.6)
    ctx.lineWidth = Math.max(1, gap * 0.16)
    ctx.strokeStyle = `rgba(255,214,160,${fade})`
    ctx.beginPath()
    for (let x = x0; x <= x1; x += 8) {
      const yy = f(x) + off + Math.sin(x / (gap * 9) + ph) * gap * 0.45
      if (x === x0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.stroke()
    ctx.strokeStyle = `rgba(70,28,24,${fade * 0.9})`
    ctx.beginPath()
    for (let x = x0; x <= x1; x += 8) {
      const yy = f(x) + off + gap * 0.22 + Math.sin(x / (gap * 9) + ph) * gap * 0.45
      if (x === x0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.stroke()
  }
  ctx.restore()
}

/** The heroes of the painting: great pyramids, sphinx, obelisk, oasis. */
export function paintMid(ctx: CanvasRenderingContext2D, g: MenuGeo, glyphFont: string): void {
  const { w, h, u, horizon, margin } = g
  ctx.translate(margin, 0)
  const portrait = h > w

  // Middle dune band the monuments stand on.
  const f = dunePath(ctx, -margin, w + margin, horizon + u * 0.03, u * 0.012, h, 31, u)
  const sand = ctx.createLinearGradient(0, horizon, 0, horizon + u * 0.2)
  sand.addColorStop(0, '#d38a52')
  sand.addColorStop(1, '#a35a3a')
  ctx.fillStyle = sand
  ctx.fill()
  ripples(ctx, f, -margin, w + margin, u * 0.2, u * 0.018, 0.12, 4)

  const pyr: PyramidSpec[] = portrait
    ? [
        { x: w * 0.3, base: horizon + u * 0.04, half: u * 0.36, height: u * 0.4, haze: 0.12, seed: 1 },
        { x: w * 0.78, base: horizon + u * 0.035, half: u * 0.22, height: u * 0.22, haze: 0.3, seed: 2 },
      ]
    : [
        { x: w * 0.28, base: horizon + u * 0.035, half: u * 0.36, height: u * 0.4, haze: 0.1, seed: 1 },
        { x: w * 0.56, base: horizon + u * 0.03, half: u * 0.25, height: u * 0.25, haze: 0.28, seed: 2 },
        { x: w * 0.86, base: horizon + u * 0.03, half: u * 0.17, height: u * 0.16, haze: 0.42, seed: 3 },
      ]
  for (const p of pyr) paintPyramid(ctx, p, g)

  // Oasis between the right pyramids: pond mirroring the sun, palms.
  // Obelisk right of the sun, the oasis beyond it, sphinx guarding the left.
  paintObelisk(ctx, w * (portrait ? 0.9 : 0.8), horizon + u * 0.11, u * 0.4, glyphFont)
  const pondX = w * (portrait ? 0.6 : 0.875)
  const pondY = horizon + u * 0.09
  paintPond(ctx, pondX, pondY, u * 0.12, u * 0.02, g)
  paintPalm(ctx, pondX - u * 0.1, pondY + u * 0.012, u * 0.2, -0.16, 3)
  paintPalm(ctx, pondX + u * 0.02, pondY + u * 0.02, u * 0.15, 0.1, 4)
  paintPalm(ctx, pondX + u * 0.12, pondY + u * 0.012, u * 0.23, 0.18, 5)
  paintSphinx(ctx, w * (portrait ? 0.02 : 0.06), horizon + u * 0.13, u * (portrait ? 0.42 : 0.4))
}

// ----------------------------------------------------------- near layer

export function paintNear(ctx: CanvasRenderingContext2D, g: MenuGeo): void {
  const { w, h, u, margin } = g
  ctx.translate(margin, 0)
  const layers: Array<[number, number, string, string, number]> = [
    [h * 0.8, u * 0.025, '#b0643c', '#7a3a2a', 41],
    [h * 0.9, u * 0.03, '#7a3e2c', '#3a1a18', 43],
  ]
  for (const [y, amp, c0, c1, seed] of layers) {
    const f = dunePath(ctx, -margin, w + margin, y, amp, h + 2, seed, u * 1.2)
    const fill = ctx.createLinearGradient(0, y - amp, 0, h)
    fill.addColorStop(0, c0)
    fill.addColorStop(1, c1)
    ctx.fillStyle = fill
    ctx.fill()
    // Slope light: faces turned to the sun (right) glow, the others fall
    // into violet shade. Painted as thin vertical strips under the crest.
    ctx.save()
    ctx.clip()
    const depthPx = (h - y) * 0.9
    for (let x = -margin; x <= w + margin; x += 3) {
      const slope = (f(x + 4) - f(x - 4)) / 8
      const lit = Math.max(-1, Math.min(1, slope * 6))
      const top = f(x)
      const sg = ctx.createLinearGradient(0, top, 0, top + depthPx)
      sg.addColorStop(0, lit > 0 ? `rgba(255,190,120,${lit * 0.35})` : `rgba(50,20,50,${-lit * 0.4})`)
      sg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = sg
      ctx.fillRect(x, top, 3, depthPx)
    }
    ctx.restore()
    dunePath(ctx, -margin, w + margin, y, amp, h + 2, seed, u * 1.2)
    // Sunlit crest.
    ctx.save()
    ctx.strokeStyle = 'rgba(255,200,140,0.55)'
    ctx.lineWidth = Math.max(1.5, u * 0.003)
    ctx.shadowColor = 'rgba(255,170,90,0.7)'
    ctx.shadowBlur = u * 0.01
    ctx.beginPath()
    for (let x = -margin; x <= w + margin; x += 6) {
      if (x === -margin) ctx.moveTo(x, f(x))
      else ctx.lineTo(x, f(x))
    }
    ctx.stroke()
    ctx.restore()
    dunePath(ctx, -margin, w + margin, y, amp, h + 2, seed, u * 1.2)
    ripples(ctx, f, -margin, w + margin, h - y + amp, u * 0.02, 0.22, seed + 1)
  }
}

// ----------------------------------------------------------- overlays

/** Vignette + a gentle teal/orange grade baked into one top overlay. */
export function paintGrade(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const top = ctx.createLinearGradient(0, 0, 0, h * 0.35)
  top.addColorStop(0, 'rgba(10,20,60,0.35)')
  top.addColorStop(1, 'rgba(10,20,60,0)')
  ctx.fillStyle = top
  ctx.fillRect(0, 0, w, h)
  const vig = ctx.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.35, w / 2, h * 0.5, Math.hypot(w, h) * 0.6)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(0.7, 'rgba(8,2,10,0.3)')
  vig.addColorStop(1, 'rgba(8,2,10,0.75)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, w, h)
}

/** Monochrome grain tile: pixels are black or white with a tiny alpha. */
export function paintGrain(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.createImageData(size, size)
  const r = rng(99)
  for (let i = 0; i < size * size; i++) {
    const v = r()
    const light = v > 0.5
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = light ? 255 : 0
    img.data[i * 4 + 3] = Math.round(Math.abs(v - 0.5) * 2 * 60)
  }
  ctx.putImageData(img, 0, 0)
}

/** Soft volumetric light shafts fanning out of a point at the left edge. */
export function paintRays(ctx: CanvasRenderingContext2D, size: number, seed: number): void {
  const r = rng(seed)
  const c = size / 2
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 34; i++) {
    const a = (r() - 0.5) * TAU
    const spread = 0.012 + r() * 0.05
    const len = c * (0.6 + r() * 0.4)
    const g = ctx.createRadialGradient(c, c, 0, c, c, len)
    const al = 0.1 + r() * 0.22
    g.addColorStop(0, `rgba(255,236,190,${al})`)
    g.addColorStop(0.4, `rgba(255,200,140,${al * 0.6})`)
    g.addColorStop(1, 'rgba(255,170,100,0)')
    ctx.fillStyle = g
    // Feathered edges: three nested wedges instead of one hard-edged one.
    for (const k of [1, 0.62, 0.3]) {
      ctx.globalAlpha = 0.45
      ctx.beginPath()
      ctx.moveTo(c, c)
      ctx.arc(c, c, len, a - spread * k, a + spread * k)
      ctx.closePath()
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
}

/** Lens-flare ghost: a hexagonal aperture with a brighter rim. */
export function paintHex(ctx: CanvasRenderingContext2D, size: number): void {
  const c = size / 2
  const hex = (rad: number): void => {
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6
      ctx.lineTo(c + Math.cos(a) * rad, c + Math.sin(a) * rad)
    }
    ctx.closePath()
  }
  const g = ctx.createRadialGradient(c, c, 0, c, c, c * 0.9)
  g.addColorStop(0, 'rgba(255,255,255,0.15)')
  g.addColorStop(0.8, 'rgba(255,255,255,0.35)')
  g.addColorStop(1, 'rgba(255,255,255,0.6)')
  ctx.fillStyle = g
  hex(c * 0.92)
  ctx.fill()
}

/** Flame tongue for additive particles: white core, transparent edges. */
export function paintFlame(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save()
  ctx.translate(w / 2, h * 0.68)
  ctx.scale(1, h / w)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.7)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(0, -w * 0.68)
  ctx.bezierCurveTo(w * 0.45, -w * 0.2, w * 0.5, w * 0.25, 0, w * 0.32)
  ctx.bezierCurveTo(-w * 0.5, w * 0.25, -w * 0.45, -w * 0.2, 0, -w * 0.68)
  ctx.fill()
  ctx.restore()
}

// --------------------------------------------------------------- actors

function limb(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number): void {
  const a = Math.atan2(y1 - y0, x1 - x0)
  const nx = -Math.sin(a)
  const ny = Math.cos(a)
  ctx.beginPath()
  ctx.moveTo(x0 + nx * w0, y0 + ny * w0)
  ctx.lineTo(x1 + nx * w1, y1 + ny * w1)
  ctx.arc(x1, y1, w1, a + Math.PI / 2, a - Math.PI / 2, true)
  ctx.lineTo(x0 - nx * w0, y0 - ny * w0)
  ctx.arc(x0, y0, w0, a - Math.PI / 2, a + Math.PI / 2, true)
  ctx.closePath()
}

export const MUMMY_FRAMES = 8
export const MUMMY_W = 160
export const MUMMY_H = 260

/** One walk frame of a mummy, side view walking right, at `phase` 0..1. */
export function paintMummyFrame(ctx: CanvasRenderingContext2D, phase: number): void {
  const s = Math.sin(phase * TAU)
  const cs = Math.cos(phase * TAU)
  const bob = Math.abs(cs) * 5
  const hipX = 74
  const hipY = 150 - bob
  const shX = 92
  const shY = 78 - bob
  const legLen = 98

  const bandage = (fillTop: string, fillBot: string, dark: boolean, path: () => void): void => {
    ctx.save()
    path()
    const g = ctx.createLinearGradient(40, 0, 130, 0)
    g.addColorStop(0, fillBot)
    g.addColorStop(0.75, fillTop)
    g.addColorStop(1, '#fff2cc')
    ctx.fillStyle = g
    ctx.fill()
    ctx.clip()
    ctx.strokeStyle = dark ? 'rgba(40,24,14,0.5)' : 'rgba(90,64,36,0.45)'
    ctx.lineWidth = 2
    for (let y = -40; y < 300; y += 8) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(160, y + 26)
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(255,240,210,0.35)'
    for (let y = -40; y < 300; y += 13) {
      ctx.beginPath()
      ctx.moveTo(0, y + 30)
      ctx.lineTo(160, y - 6)
      ctx.stroke()
    }
    // Rim light from the sun on the right.
    const rim = ctx.createLinearGradient(60, 0, 140, 0)
    rim.addColorStop(0, 'rgba(0,0,0,0.35)')
    rim.addColorStop(0.6, 'rgba(0,0,0,0)')
    rim.addColorStop(1, 'rgba(255,200,120,0.4)')
    ctx.fillStyle = rim
    ctx.fillRect(0, 0, 160, 260)
    ctx.restore()
    ctx.strokeStyle = '#2a1a10'
    ctx.lineWidth = 2.5
    path()
    ctx.stroke()
  }

  const legAt = (sw: number): [number, number, number, number] => {
    const kx = hipX + Math.sin(sw) * legLen * 0.5
    const ky = hipY + Math.cos(sw) * legLen * 0.5
    const fx = kx + Math.sin(sw * 0.4) * legLen * 0.5
    const fy = Math.min(250, ky + legLen * 0.5)
    return [kx, ky, fx, fy]
  }
  // Far leg and far arm (darker), then torso, then near limbs.
  const far = legAt(-s * 0.45)
  bandage('#a8936c', '#5a4a36', true, () => {
    ctx.beginPath()
    limb(ctx, hipX, hipY, far[0], far[1], 13, 10)
    limb(ctx, far[0], far[1], far[2], far[3], 10, 9)
  })
  bandage('#a8936c', '#5a4a36', true, () => {
    ctx.beginPath()
    limb(ctx, shX - 4, shY + 6, shX + 56, shY + 16 + cs * 4, 10, 8)
  })
  // Torso, hunched forward.
  bandage('#e2cfa4', '#8a7550', false, () => {
    ctx.beginPath()
    limb(ctx, hipX, hipY, shX, shY, 24, 22)
  })
  // Head with a sagging bandage.
  bandage('#eadbb4', '#8a7550', false, () => {
    ctx.beginPath()
    ctx.ellipse(shX + 18, shY - 26, 21, 24, 0.2, 0, TAU)
  })
  ctx.save()
  ctx.shadowColor = '#8dff6a'
  ctx.shadowBlur = 12
  ctx.fillStyle = '#d8ffb0'
  ctx.beginPath()
  ctx.ellipse(shX + 30, shY - 30, 4, 2.6, 0.2, 0, TAU)
  ctx.fill()
  ctx.restore()
  const near = legAt(s * 0.45)
  bandage('#eadbb4', '#8a7550', false, () => {
    ctx.beginPath()
    limb(ctx, hipX, hipY, near[0], near[1], 14, 11)
    limb(ctx, near[0], near[1], near[2], near[3], 11, 10)
  })
  bandage('#eadbb4', '#8a7550', false, () => {
    ctx.beginPath()
    limb(ctx, shX, shY + 8, shX + 58, shY + 12 - cs * 4, 11, 9)
  })
  // A loose bandage trailing behind, swinging with the walk.
  ctx.strokeStyle = '#d8c59a'
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(hipX - 18, hipY - 30)
  ctx.bezierCurveTo(hipX - 40, hipY - 10 + s * 8, hipX - 34, hipY + 30, hipX - 52 - cs * 6, hipY + 52)
  ctx.stroke()
}

export const FALCON_FRAMES = 6
export const FALCON_W = 200
export const FALCON_H = 120

/** Falcon silhouette (Horus), seen from below, wings at `phase`. */
export function paintFalconFrame(ctx: CanvasRenderingContext2D, phase: number): void {
  const cx = 100
  const cy = 62
  const lift = Math.sin(phase * TAU)
  const tipY = cy - lift * 42
  const elbowY = cy - lift * 18 - 6
  ctx.fillStyle = '#1c1024'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(cx, cy - 6)
    ctx.quadraticCurveTo(cx + side * 30, elbowY - 8, cx + side * 52, elbowY)
    ctx.quadraticCurveTo(cx + side * 78, tipY - 6, cx + side * 96, tipY + 2)
    // Primary feather fingers.
    for (let k = 0; k < 4; k++) {
      ctx.lineTo(cx + side * (92 - k * 7), tipY + 8 + k * 3)
      ctx.lineTo(cx + side * (88 - k * 7), tipY + 4 + k * 3)
    }
    ctx.quadraticCurveTo(cx + side * 50, elbowY + 20, cx, cy + 10)
    ctx.closePath()
    ctx.fill()
  }
  // Body, head and tail fan.
  ctx.beginPath()
  ctx.ellipse(cx, cy + 4, 9, 22, 0, 0, TAU)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cx, cy - 18, 7.5, 0, TAU)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(cx - 6, cy + 20)
  ctx.lineTo(cx - 14, cy + 44)
  ctx.lineTo(cx + 14, cy + 44)
  ctx.lineTo(cx + 6, cy + 20)
  ctx.closePath()
  ctx.fill()
  // Warm rim from the sunset below.
  ctx.strokeStyle = 'rgba(255,170,100,0.55)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cx - 90, tipY + 12)
  ctx.quadraticCurveTo(cx - 50, elbowY + 22, cx, cy + 12)
  ctx.quadraticCurveTo(cx + 50, elbowY + 22, cx + 90, tipY + 12)
  ctx.stroke()
}

// ------------------------------------------------------------------ logo

export interface LogoPalette {
  face: Array<[number, string]>
  bevelLight: string
  bevelDark: string
  extrude: [string, string]
  outline: string
}

export const GOLD: LogoPalette = {
  face: [
    [0, '#fffbe6'],
    [0.28, '#ffe07a'],
    [0.5, '#e7a92e'],
    [0.53, '#a8661a'],
    [0.7, '#e9b04a'],
    [1, '#fff0b0'],
  ],
  bevelLight: 'rgba(255,255,240,0.95)',
  bevelDark: 'rgba(90,40,0,0.75)',
  extrude: ['#8a5212', '#2e1404'],
  outline: '#1c0c02',
}

export const LAPIS: LogoPalette = {
  face: [
    [0, '#c9f4ff'],
    [0.3, '#59c4f0'],
    [0.52, '#1f6fc0'],
    [0.56, '#123c82'],
    [0.8, '#2a7ad0'],
    [1, '#8fdcff'],
  ],
  bevelLight: 'rgba(255,250,210,0.95)',
  bevelDark: 'rgba(5,15,50,0.8)',
  extrude: ['#b07a1e', '#3a2004'],
  outline: '#140a02',
}

/** Size of the canvas `paintLogo` needs for `text` at `px`. */
export function logoSize(text: string, font: string, px: number): { w: number; h: number } {
  const [, c] = makeCanvas(4, 4)
  c.font = `900 ${px}px ${font}`
  const m = c.measureText(text)
  return { w: Math.ceil(m.width + px * 0.6), h: Math.ceil(px * 1.55) }
}

/**
 * Carved 3D lettering: a deep extruded body, dark outline, metallic face with
 * a horizon line, and a chiselled bevel (lit upper-left edges, dark lower-right).
 */
export function paintLogo(ctx: CanvasRenderingContext2D, text: string, font: string, px: number, pal: LogoPalette): void {
  const { w, h } = logoSize(text, font, px)
  const x = w / 2
  const y = h * 0.44
  const depth = Math.max(3, Math.round(px * 0.09))
  ctx.font = `900 ${px}px ${font}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'

  // Drop shadow + extrusion.
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.75)'
  ctx.shadowBlur = px * 0.18
  ctx.shadowOffsetY = px * 0.08
  ctx.fillStyle = pal.extrude[1]
  ctx.fillText(text, x, y + depth)
  ctx.restore()
  ctx.strokeStyle = pal.outline
  ctx.lineWidth = px * 0.11
  ctx.strokeText(text, x, y + depth)
  for (let i = depth; i >= 1; i--) {
    ctx.fillStyle = i === depth ? pal.extrude[1] : mixHex(pal.extrude[1], pal.extrude[0], 1 - i / depth)
    ctx.fillText(text, x, y + i)
  }
  ctx.strokeStyle = pal.outline
  ctx.lineWidth = px * 0.1
  ctx.strokeText(text, x, y)

  // Gold rim stroke round the face.
  const rimG = ctx.createLinearGradient(0, y - px * 0.5, 0, y + px * 0.5)
  rimG.addColorStop(0, '#fff6d0')
  rimG.addColorStop(0.5, '#c98a24')
  rimG.addColorStop(1, '#6a3a08')
  ctx.strokeStyle = rimG
  ctx.lineWidth = px * 0.05
  ctx.strokeText(text, x, y)

  // Face on its own layer so the bevel stays inside the letters.
  const [fc, f] = makeCanvas(w, h)
  f.font = ctx.font
  f.textAlign = 'center'
  f.textBaseline = 'middle'
  const face = f.createLinearGradient(0, y - px * 0.42, 0, y + px * 0.42)
  for (const [s, col] of pal.face) face.addColorStop(s, col)
  f.fillStyle = face
  f.fillText(text, x, y)
  const b = Math.max(1.5, px * 0.035)
  const edge = (dx: number, dy: number, color: string): void => {
    const [ec, e] = makeCanvas(w, h)
    e.font = ctx.font
    e.textAlign = 'center'
    e.textBaseline = 'middle'
    e.fillStyle = color
    e.fillText(text, x, y)
    e.globalCompositeOperation = 'destination-out'
    e.fillText(text, x + dx, y + dy)
    f.save()
    f.globalCompositeOperation = 'source-atop'
    f.drawImage(ec, 0, 0)
    f.restore()
  }
  edge(b, b, pal.bevelLight)
  edge(-b, -b, pal.bevelDark)
  // Brushed-metal streaks.
  f.save()
  f.globalCompositeOperation = 'source-atop'
  const r = rng(text.length * 13)
  for (let i = 0; i < 40; i++) {
    f.fillStyle = `rgba(255,255,255,${r() * 0.07})`
    f.fillRect(0, y - px * 0.45 + r() * px * 0.9, w, Math.max(1, px * 0.01))
  }
  f.restore()
  ctx.drawImage(fc, 0, 0)

  // Glints on a few edges.
  const glint = (gx: number, gy: number, s: number): void => {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, s)
    gg.addColorStop(0, 'rgba(255,255,255,0.95)')
    gg.addColorStop(1, 'rgba(255,240,200,0)')
    ctx.fillStyle = gg
    ctx.fillRect(gx - s, gy - s, s * 2, s * 2)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fillRect(gx - s * 1.6, gy - 0.6, s * 3.2, 1.2)
    ctx.fillRect(gx - 0.6, gy - s * 1.6, 1.2, s * 3.2)
    ctx.restore()
  }
  const r2 = rng(text.length)
  for (let i = 0; i < 3; i++) glint(w * (0.2 + r2() * 0.6), y - px * (0.25 + r2() * 0.1), px * 0.07)
}

function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  return mixc(pa, pb, t)
}

/**
 * Winged sun disc (an ancient emblem of protection) with a glass marble as
 * the sun: gold coverts, lapis and turquoise feather rows.
 */
export function paintEmblem(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const cx = W / 2
  const cy = H * 0.52
  const R = H * 0.3
  const rows: Array<[number, number, string, string]> = [
    // [reach (×W/2), feather length (×H), colour, edge]
    [0.86, 0.36, '#1d4f9c', '#7fc8ff'],
    [0.72, 0.3, '#22a59a', '#a8fff0'],
    [0.56, 0.24, '#e0a42e', '#fff0a8'],
  ]
  for (const side of [-1, 1]) {
    rows.forEach(([reach, flen, col, edge], ri) => {
      const n = 11 - ri * 2
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1)
        const fx = cx + side * (R * 0.9 + t * (W / 2 - R * 0.9) * reach)
        const fy = cy - H * 0.04 - Math.sin(t * Math.PI * 0.55) * H * 0.18 * (1 - ri * 0.25) + ri * H * 0.02
        const fl = H * flen * (1 - t * 0.35)
        const fw = (W / 2) * 0.075 * (1 - t * 0.3)
        ctx.save()
        ctx.translate(fx, fy)
        ctx.rotate(side * (0.05 + t * 0.25))
        const g = ctx.createLinearGradient(-fw, 0, fw, 0)
        g.addColorStop(0, shadeHex(col, -0.35))
        g.addColorStop(0.5, col)
        g.addColorStop(1, shadeHex(col, 0.25))
        ctx.fillStyle = g
        ctx.strokeStyle = '#1a0c02'
        ctx.lineWidth = Math.max(1, H * 0.012)
        ctx.beginPath()
        ctx.moveTo(-fw, 0)
        ctx.lineTo(-fw, fl * 0.8)
        ctx.quadraticCurveTo(0, fl * 1.12, fw, fl * 0.8)
        ctx.lineTo(fw, 0)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        ctx.strokeStyle = edge
        ctx.globalAlpha = 0.6
        ctx.lineWidth = Math.max(1, H * 0.008)
        ctx.beginPath()
        ctx.moveTo(-fw * 0.6, fl * 0.1)
        ctx.lineTo(-fw * 0.6, fl * 0.75)
        ctx.stroke()
        ctx.restore()
      }
    })
    // Gold arm band joining the wing to the disc.
    ctx.save()
    const band = ctx.createLinearGradient(0, cy - H * 0.16, 0, cy + H * 0.02)
    band.addColorStop(0, '#fff3c0')
    band.addColorStop(0.5, '#e0a42e')
    band.addColorStop(1, '#7a4a0c')
    ctx.fillStyle = band
    ctx.strokeStyle = '#1a0c02'
    ctx.lineWidth = Math.max(1, H * 0.014)
    ctx.beginPath()
    ctx.moveTo(cx + side * R * 0.7, cy - H * 0.14)
    ctx.quadraticCurveTo(cx + side * W * 0.3, cy - H * 0.3, cx + side * W * 0.44, cy - H * 0.2)
    ctx.lineTo(cx + side * W * 0.42, cy - H * 0.1)
    ctx.quadraticCurveTo(cx + side * W * 0.3, cy - H * 0.16, cx + side * R * 0.7, cy + H * 0.02)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }
  // Gold bezel and the marble sun.
  const bez = ctx.createLinearGradient(0, cy - R * 1.2, 0, cy + R * 1.2)
  bez.addColorStop(0, '#fff6d0')
  bez.addColorStop(0.5, '#d99a2a')
  bez.addColorStop(1, '#6a3a08')
  ctx.fillStyle = bez
  ctx.strokeStyle = '#1a0c02'
  ctx.lineWidth = Math.max(1, H * 0.016)
  ctx.beginPath()
  ctx.arc(cx, cy, R * 1.18, 0, TAU)
  ctx.fill()
  ctx.stroke()
  ctx.save()
  ctx.translate(cx - R, cy - R)
  paintMarble(ctx, R * 2, 0xff4a2a)
  ctx.restore()
}

function shadeHex(hex: string, amount: number): string {
  return shade(parseInt(hex.slice(1), 16), amount)
}

// ---------------------------------------------------------------- plaques

/**
 * Gilded stone plaque: bevelled gold frame, recessed lapis (or, for the hero
 * button, turquoise) panel with a glossy top, a hieroglyph-style trim band and
 * carnelian cabochons at both ends.
 */
/** Stone inlaid in a plaque: lapis (default), turquoise (hero) and friends. */
export type PlaqueTone = 'lapis' | 'turquoise' | 'carnelian' | 'basalt' | 'amethyst' | 'malachite'

const PLAQUE_TONES: Record<PlaqueTone, [string, string, string]> = {
  lapis: ['#3a6ac8', '#1a3a86', '#0c1d4a'],
  turquoise: ['#3fe0c0', '#0f8a78', '#064a44'],
  carnelian: ['#e0643a', '#9a2a14', '#4a0e06'],
  basalt: ['#4a4a52', '#26262e', '#121218'],
  amethyst: ['#9a6ae0', '#5a2a9a', '#24104a'],
  malachite: ['#4ad07a', '#1a7a44', '#0a3a20'],
}

export function paintPlaque(ctx: CanvasRenderingContext2D, w: number, h: number, hero: boolean, tone?: PlaqueTone): void {
  const pad = h * 0.14
  const x = pad
  const y = pad
  const W = w - pad * 2
  const H = h - pad * 2
  const rad = H * 0.22
  const frame = H * 0.12

  // Drop shadow.
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.7)'
  ctx.shadowBlur = pad * 0.9
  ctx.shadowOffsetY = pad * 0.35
  ctx.fillStyle = '#2a1404'
  ctx.beginPath()
  ctx.roundRect(x, y, W, H, rad)
  ctx.fill()
  ctx.restore()

  // Gold frame with a metallic horizon.
  const gold = ctx.createLinearGradient(0, y, 0, y + H)
  gold.addColorStop(0, '#fff6cc')
  gold.addColorStop(0.35, '#f0bf4a')
  gold.addColorStop(0.5, '#9a5e14')
  gold.addColorStop(0.62, '#d9a23a')
  gold.addColorStop(1, '#fff0a8')
  ctx.fillStyle = gold
  ctx.beginPath()
  ctx.roundRect(x, y, W, H, rad)
  ctx.fill()
  ctx.strokeStyle = '#1a0c02'
  ctx.lineWidth = Math.max(1.5, H * 0.03)
  ctx.stroke()
  // Bevel: bright upper edge, dark lower edge of the frame.
  ctx.strokeStyle = 'rgba(255,255,235,0.8)'
  ctx.lineWidth = Math.max(1, H * 0.025)
  ctx.beginPath()
  ctx.roundRect(x + H * 0.03, y + H * 0.03, W - H * 0.06, H - H * 0.06, rad * 0.9)
  ctx.stroke()

  // Recessed panel.
  const ix = x + frame
  const iy = y + frame
  const iW = W - frame * 2
  const iH = H - frame * 2
  const irad = rad * 0.6
  const panel = ctx.createLinearGradient(0, iy, 0, iy + iH)
  const stops = PLAQUE_TONES[tone ?? (hero ? 'turquoise' : 'lapis')]
  panel.addColorStop(0, stops[0])
  panel.addColorStop(0.5, stops[1])
  panel.addColorStop(1, stops[2])
  ctx.fillStyle = panel
  ctx.beginPath()
  ctx.roundRect(ix, iy, iW, iH, irad)
  ctx.fill()
  ctx.save()
  ctx.clip()
  // Stone speckle (lapis has gold pyrite flecks).
  const r = rng(Math.round(w * 7 + h))
  for (let i = 0; i < (iW * iH) / 120; i++) {
    ctx.fillStyle = r() > 0.85 ? 'rgba(255,215,120,0.55)' : `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.12})`
    ctx.fillRect(ix + r() * iW, iy + r() * iH, Math.max(1, H * 0.012), Math.max(1, H * 0.012))
  }
  // Inner shadow from the frame (recess).
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineWidth = H * 0.08
  ctx.shadowColor = 'rgba(0,0,0,0.8)'
  ctx.shadowBlur = H * 0.08
  ctx.shadowOffsetY = H * 0.03
  ctx.beginPath()
  ctx.roundRect(ix - H * 0.03, iy - H * 0.03, iW + H * 0.06, iH + H * 0.06, irad)
  ctx.stroke()
  ctx.shadowColor = 'transparent'
  // Trim bands: small stepped motif along the top and bottom.
  const band = iH * 0.13
  const step = band * 1.6
  ctx.fillStyle = 'rgba(255,214,110,0.4)'
  for (const by of [iy + iH * 0.06, iy + iH - iH * 0.06 - band]) {
    for (let bx = ix + irad; bx < ix + iW - irad - step * 0.5; bx += step) {
      ctx.fillRect(bx, by + band * 0.45, step * 0.55, band * 0.18)
      ctx.beginPath()
      ctx.moveTo(bx + step * 0.7, by + band)
      ctx.lineTo(bx + step * 0.85, by)
      ctx.lineTo(bx + step, by + band)
      ctx.closePath()
      ctx.fill()
    }
  }
  // Glass gloss on the upper half.
  const gloss = ctx.createLinearGradient(0, iy, 0, iy + iH * 0.55)
  gloss.addColorStop(0, 'rgba(255,255,255,0.32)')
  gloss.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gloss
  ctx.beginPath()
  ctx.ellipse(ix + iW / 2, iy, iW * 0.55, iH * 0.5, 0, 0, Math.PI)
  ctx.fill()
  ctx.restore()

  // Carnelian (or, on the hero, ruby) cabochons in gold bezels at both ends.
  const gr = H * 0.2
  for (const gx of [x + frame * 0.5 + gr * 0.1, x + W - frame * 0.5 - gr * 0.1]) {
    const gy = y + H / 2
    ctx.fillStyle = gold
    ctx.strokeStyle = '#1a0c02'
    ctx.lineWidth = Math.max(1, H * 0.025)
    ctx.beginPath()
    ctx.arc(gx, gy, gr * 1.3, 0, TAU)
    ctx.fill()
    ctx.stroke()
    const gem = ctx.createRadialGradient(gx - gr * 0.35, gy - gr * 0.4, gr * 0.05, gx, gy, gr)
    gem.addColorStop(0, hero ? '#ffd0e0' : '#ffd6b0')
    gem.addColorStop(0.45, hero ? '#ff2a5a' : '#e8481e')
    gem.addColorStop(1, hero ? '#5a0418' : '#5a1404')
    ctx.fillStyle = gem
    ctx.beginPath()
    ctx.arc(gx, gy, gr, 0, TAU)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.beginPath()
    ctx.ellipse(gx - gr * 0.35, gy - gr * 0.4, gr * 0.28, gr * 0.16, -0.6, 0, TAU)
    ctx.fill()
  }
}

/** Plaque texture size for an inner (visible) button size. */
export function plaqueCanvasSize(w: number, h: number): { w: number; h: number; pad: number } {
  const pad = (h / (1 - 0.28)) * 0.14
  return { w: w + pad * 2, h: h + pad * 2, pad }
}
