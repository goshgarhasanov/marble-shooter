/**
 * Premium frogs: each one is a different MATERIAL, not a recolour.
 *
 * Every style hooks into the frog painter (textures.ts → drawFrog) at three
 * points:
 *   aura       soft glow behind the whole frog (also pulsed in game)
 *   surface    pattern/material clipped to body + head, before mouth and eyes
 *   accessory  crown, horns, visor … painted last, on top
 * Eyes get their own palette and can glow.
 *
 * Pure canvas code, no Phaser: the shop preview and the game use the same
 * pixels. Geometry matches drawFrog (220×220, facing -Y): body ellipse
 * (cx,112) 58×66, head (cx,68) 48×46, mouth (cx,36), eyes (cx±30,42) r21.
 */

const TAU = Math.PI * 2

export type FrogStyleId = 'king' | 'galaxy' | 'magma' | 'crystal' | 'cyber' | 'prism'

export interface FrogStyle {
  id: FrogStyleId
  /** Base skin colour: shading, legs and outlines derive from it. */
  base: number
  /** Aura colour: texture backdrop and the in-game pulse. */
  aura: number
  /** Iris gradient light → dark, plus an optional glow colour. */
  eyes: [string, string, string]
  eyeGlow?: string
  surface(ctx: CanvasRenderingContext2D, cx: number): void
  accessory?(ctx: CanvasRenderingContext2D, cx: number): void
  /** Replaces the eyes entirely (cyber visor). */
  replacesEyes?: boolean
}

// ------------------------------------------------------------ helpers

/** Deterministic PRNG: the same frog every time, on every device. */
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

/** Clip to body + head (the frog's "skin" area). */
/** Leg ellipses as drawFrog paints them: [x offset, y, rx, ry, rotation per side]. */
export const FROG_LEGS: ReadonlyArray<[number, number, number, number, number]> = [
  [52, 148, 26, 38, 0.62],
  [44, 92, 16, 26, -0.35],
]

function skinPath(ctx: CanvasRenderingContext2D, cx: number, shrink: number): void {
  ctx.beginPath()
  for (const [dx, y, rx, ry, rot] of FROG_LEGS) {
    for (const side of [-1, 1]) {
      ctx.moveTo(cx + side * dx + rx - shrink, y)
      ctx.ellipse(cx + side * dx, y, rx - shrink, ry - shrink, side * rot, 0, TAU)
    }
  }
  ctx.moveTo(cx + 58 - shrink, 112)
  ctx.ellipse(cx, 112, 58 - shrink, 66 - shrink, 0, 0, TAU)
  ctx.moveTo(cx + 48 - shrink, 68)
  ctx.ellipse(cx, 68, 48 - shrink, 46 - shrink, 0, 0, TAU)
}

/** Clip to legs + body + head (the frog's "skin" area). */
export function clipSkin(ctx: CanvasRenderingContext2D, cx: number): void {
  skinPath(ctx, cx, 1)
  ctx.clip('nonzero')
}

/** Re-ink every skin outline after a surface was painted over it. */
export function inkSkin(ctx: CanvasRenderingContext2D, cx: number): void {
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'
  ctx.lineWidth = 4
  for (const [dx, y, rx, ry, rot] of FROG_LEGS) {
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(cx + side * dx, y, rx, ry, side * rot, 0, TAU)
      ctx.stroke()
    }
  }
  ctx.lineWidth = 4.5
  ctx.beginPath()
  ctx.ellipse(cx, 112, 58, 66, 0, 0, TAU)
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(cx, 68, 48, 46, 0, 0, TAU)
  ctx.stroke()
}

/** Polished-metal reflections: bright bands across the curvature. */
function metalSheen(ctx: CanvasRenderingContext2D, cx: number, strength: number): void {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const g = ctx.createLinearGradient(cx - 60, 30, cx + 60, 190)
  g.addColorStop(0.0, `rgba(255,255,255,0)`)
  g.addColorStop(0.18, `rgba(255,255,255,${0.55 * strength})`)
  g.addColorStop(0.24, `rgba(255,255,255,0)`)
  g.addColorStop(0.46, `rgba(255,255,255,0)`)
  g.addColorStop(0.52, `rgba(255,255,255,${0.3 * strength})`)
  g.addColorStop(0.6, `rgba(255,255,255,0)`)
  g.addColorStop(0.8, `rgba(255,255,255,${0.18 * strength})`)
  g.addColorStop(0.86, `rgba(255,255,255,0)`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 220, 220)
  ctx.restore()
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color = '#ffffff'): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = r * 1.5
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    const rad = i % 2 === 0 ? r : r * 0.22
    ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function gem(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, light: string): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.shadowColor = color
  ctx.shadowBlur = r * 1.2
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r)
  g.addColorStop(0, light)
  g.addColorStop(0.55, color)
  g.addColorStop(1, 'rgba(0,0,0,0.85)')
  ctx.fillStyle = g
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + Math.PI / 6
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.beginPath()
  ctx.ellipse(-r * 0.32, -r * 0.34, r * 0.28, r * 0.16, -0.6, 0, TAU)
  ctx.fill()
  ctx.restore()
}

// ------------------------------------------------------------ styles

const king: FrogStyle = {
  id: 'king',
  base: 0xe2ac1f,
  aura: 0xffd75e,
  eyes: ['#c9ffd8', '#1fbf63', '#08532a'],
  surface(ctx, cx) {
    metalSheen(ctx, cx, 1)
    // Engraved filigree on the back.
    ctx.save()
    ctx.strokeStyle = 'rgba(110,62,0,0.45)'
    ctx.lineWidth = 2
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath()
        ctx.arc(cx + side * (16 + i * 11), 150 - i * 12, 10 + i * 3, side > 0 ? 0.4 : Math.PI - 2.4, side > 0 ? 2.4 : Math.PI - 0.4)
        ctx.stroke()
      }
    }
    ctx.restore()
  },
  accessory(ctx, cx) {
    // Royal cape: velvet from the neck down the back, gold-trimmed.
    ctx.save()
    const cape = ctx.createLinearGradient(cx, 92, cx, 186)
    cape.addColorStop(0, '#c2132f')
    cape.addColorStop(1, '#5c0614')
    ctx.fillStyle = cape
    ctx.beginPath()
    ctx.moveTo(cx - 30, 98)
    ctx.quadraticCurveTo(cx, 90, cx + 30, 98)
    ctx.quadraticCurveTo(cx + 52, 150, cx + 40, 182)
    ctx.quadraticCurveTo(cx, 190, cx - 40, 182)
    ctx.quadraticCurveTo(cx - 52, 150, cx - 30, 98)
    ctx.closePath()
    ctx.fill()
    // Velvet folds.
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'
    ctx.lineWidth = 3
    for (const dx of [-16, 0, 16]) {
      ctx.beginPath()
      ctx.moveTo(cx + dx * 0.6, 104)
      ctx.quadraticCurveTo(cx + dx * 1.3, 145, cx + dx * 1.6, 182)
      ctx.stroke()
    }
    // Ermine collar with gold trim.
    ctx.strokeStyle = '#ffd75e'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(cx - 40, 182)
    ctx.quadraticCurveTo(cx, 190, cx + 40, 182)
    ctx.stroke()
    ctx.fillStyle = '#fbf7ee'
    ctx.beginPath()
    ctx.ellipse(cx, 98, 33, 9, 0, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#1a1a1a'
    for (const dx of [-22, -8, 8, 22]) {
      ctx.beginPath()
      ctx.ellipse(cx + dx, 98, 2, 3.2, 0, 0, TAU)
      ctx.fill()
    }
    ctx.restore()

    // Crown seen from above: a jewelled band with eight points.
    ctx.save()
    ctx.translate(cx, 72)
    ctx.shadowColor = 'rgba(0,0,0,0.5)'
    ctx.shadowBlur = 6
    ctx.shadowOffsetY = 3
    const gold = ctx.createRadialGradient(-6, -6, 2, 0, 0, 26)
    gold.addColorStop(0, '#fff6c2')
    gold.addColorStop(0.5, '#f5c531')
    gold.addColorStop(1, '#9a6a00')
    ctx.fillStyle = gold
    ctx.beginPath()
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU - Math.PI / 2
      const rad = i % 2 === 0 ? 27 : 17
      ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad)
    }
    ctx.closePath()
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.strokeStyle = '#7a5200'
    ctx.lineWidth = 2
    ctx.stroke()
    // Velvet cap inside the band.
    const cap = ctx.createRadialGradient(-3, -3, 1, 0, 0, 13)
    cap.addColorStop(0, '#ff4a64')
    cap.addColorStop(1, '#7a0a1c')
    ctx.fillStyle = cap
    ctx.beginPath()
    ctx.arc(0, 0, 13, 0, TAU)
    ctx.fill()
    ctx.restore()
    gem(ctx, cx, 72, 7, '#e0182f', '#ffc2cb')
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU - Math.PI / 2
      ctx.fillStyle = i % 2 ? '#3fa0ff' : '#ffffff'
      ctx.shadowColor = '#bfe2ff'
      ctx.shadowBlur = 4
      ctx.beginPath()
      ctx.arc(cx + Math.cos(a) * 25, 72 + Math.sin(a) * 25, 2.6, 0, TAU)
      ctx.fill()
    }
    ctx.shadowBlur = 0
    sparkle(ctx, cx + 30, 56, 9)
    sparkle(ctx, cx - 38, 120, 6, '#fff3b0')
  },
}

const galaxy: FrogStyle = {
  id: 'galaxy',
  base: 0x24165a,
  aura: 0x9b5de5,
  eyes: ['#e6ffff', '#36e3ff', '#0a4a8a'],
  eyeGlow: '#36e3ff',
  surface(ctx, cx) {
    const r = rng(7)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    // Nebula clouds.
    for (const [x, y, rad, col] of [
      [cx - 24, 128, 46, 'rgba(255,60,200,0.42)'],
      [cx + 26, 104, 40, 'rgba(60,140,255,0.45)'],
      [cx - 4, 60, 34, 'rgba(140,80,255,0.45)'],
      [cx + 10, 160, 30, 'rgba(0,230,255,0.3)'],
    ] as Array<[number, number, number, string]>) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
      g.addColorStop(0, col)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 220, 220)
    }
    // Spiral arm.
    ctx.strokeStyle = 'rgba(255,220,255,0.35)'
    ctx.lineWidth = 5
    ctx.beginPath()
    for (let t = 0; t < 4.2; t += 0.05) {
      const rad = 4 + t * 9
      ctx.lineTo(cx + 4 + Math.cos(t * 1.6) * rad, 128 + Math.sin(t * 1.6) * rad * 0.8)
    }
    ctx.stroke()
    ctx.restore()
    // Stars.
    for (let i = 0; i < 70; i++) {
      const x = cx - 60 + r() * 120
      const y = 22 + r() * 160
      const s = r() < 0.12 ? 1.8 : 0.9
      ctx.fillStyle = `rgba(255,255,255,${0.5 + r() * 0.5})`
      ctx.beginPath()
      ctx.arc(x, y, s, 0, TAU)
      ctx.fill()
    }
    sparkle(ctx, cx - 30, 140, 6)
    sparkle(ctx, cx + 28, 84, 5, '#bff6ff')
    sparkle(ctx, cx + 6, 168, 4, '#ffc8f5')
  },
  accessory(ctx, cx) {
    // Orbiting ring with a little planet.
    ctx.save()
    ctx.translate(cx, 112)
    ctx.rotate(-0.42)
    ctx.strokeStyle = 'rgba(120,240,255,0.75)'
    ctx.shadowColor = '#36e3ff'
    ctx.shadowBlur = 8
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.ellipse(0, 0, 84, 22, 0, 0.15, Math.PI - 0.15)
    ctx.stroke()
    ctx.shadowBlur = 10
    const p = ctx.createRadialGradient(80, 2, 1, 82, 6, 9)
    p.addColorStop(0, '#ffe7a8')
    p.addColorStop(1, '#d9572b')
    ctx.fillStyle = p
    ctx.beginPath()
    ctx.arc(80, 6, 8, 0, TAU)
    ctx.fill()
    ctx.restore()
  },
}

const magma: FrogStyle = {
  id: 'magma',
  base: 0x2b1a1c,
  aura: 0xff6a1a,
  eyes: ['#fffbe0', '#ffb31a', '#c22a00'],
  eyeGlow: '#ff8c1a',
  surface(ctx, cx) {
    const r = rng(23)
    // Cracks glowing from inside: dark rock with molten seams.
    const crack = (x: number, y: number, a: number, len: number, w: number, depth: number): void => {
      let px = x
      let py = y
      ctx.beginPath()
      ctx.moveTo(px, py)
      for (let i = 0; i < len; i++) {
        a += (r() - 0.5) * 0.9
        px += Math.cos(a) * 7
        py += Math.sin(a) * 7
        ctx.lineTo(px, py)
      }
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.shadowColor = '#ff5a00'
      ctx.shadowBlur = 12
      ctx.strokeStyle = '#ff6a00'
      ctx.lineWidth = w + 2
      ctx.stroke()
      ctx.shadowBlur = 0
      ctx.strokeStyle = '#ffd34d'
      ctx.lineWidth = Math.max(1, w * 0.45)
      ctx.stroke()
      ctx.restore()
      if (depth > 0) crack(px, py, a + (r() < 0.5 ? 0.9 : -0.9), Math.floor(len * 0.6), w * 0.7, depth - 1)
    }
    crack(cx, 70, Math.PI / 2, 9, 3.5, 2)
    crack(cx - 30, 120, 2.3, 6, 3, 1)
    crack(cx + 26, 118, 0.7, 6, 3, 1)
    crack(cx - 10, 150, 1.9, 5, 2.5, 1)
    crack(cx + 6, 60, -0.4, 5, 2.5, 1)
    // Heat haze at the bottom.
    const heat = ctx.createLinearGradient(0, 180, 0, 90)
    heat.addColorStop(0, 'rgba(255,90,0,0.35)')
    heat.addColorStop(1, 'rgba(255,90,0,0)')
    ctx.fillStyle = heat
    ctx.fillRect(0, 0, 220, 220)
  },
  accessory(ctx, cx) {
    // Obsidian horns swept back from behind the eyes.
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(cx + side * 34, 66)
      const g = ctx.createLinearGradient(0, 0, side * 22, 28)
      g.addColorStop(0, '#4a3436')
      g.addColorStop(1, '#0b0607')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(-side * 8, -6)
      ctx.quadraticCurveTo(side * 26, 0, side * 24, 34)
      ctx.quadraticCurveTo(side * 12, 10, side * 7, 9)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,110,20,0.8)'
      ctx.lineWidth = 1.6
      ctx.shadowColor = '#ff5a00'
      ctx.shadowBlur = 6
      ctx.stroke()
      ctx.restore()
    }
    // Embers.
    const r = rng(99)
    for (let i = 0; i < 12; i++) {
      const x = cx - 70 + r() * 140
      const y = 20 + r() * 180
      ctx.fillStyle = r() < 0.5 ? '#ffd34d' : '#ff6a00'
      ctx.shadowColor = '#ff6a00'
      ctx.shadowBlur = 6
      ctx.beginPath()
      ctx.arc(x, y, 1.2 + r() * 1.6, 0, TAU)
      ctx.fill()
    }
    ctx.shadowBlur = 0
  },
}

const crystal: FrogStyle = {
  id: 'crystal',
  base: 0x7fd6f5,
  aura: 0xbff0ff,
  eyes: ['#ffffff', '#b8e6ff', '#2a6fb0'],
  eyeGlow: '#d8f4ff',
  surface(ctx, cx) {
    const r = rng(41)
    // Facets: a jittered triangle mesh, each face lit differently.
    const pts: Array<[number, number]> = []
    for (let y = 16; y <= 196; y += 22) {
      for (let x = cx - 66; x <= cx + 66; x += 22) {
        pts.push([x + (r() - 0.5) * 12, y + (r() - 0.5) * 12])
      }
    }
    const cols = Math.round(132 / 22) + 1
    for (let i = 0; i + cols + 1 < pts.length; i++) {
      if ((i + 1) % cols === 0) continue
      const a = pts[i]
      const b = pts[i + 1]
      const c = pts[i + cols]
      const d = pts[i + cols + 1]
      for (const [p, q, s] of [
        [a, b, c],
        [b, d, c],
      ] as Array<[[number, number], [number, number], [number, number]]>) {
        const light = r()
        ctx.fillStyle = light > 0.6 ? `rgba(255,255,255,${0.12 + light * 0.25})` : `rgba(10,60,120,${0.08 + light * 0.18})`
        ctx.beginPath()
        ctx.moveTo(p[0], p[1])
        ctx.lineTo(q[0], q[1])
        ctx.lineTo(s[0], s[1])
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'
        ctx.lineWidth = 0.8
        ctx.stroke()
      }
    }
    metalSheen(ctx, cx, 0.9)
    // Frost rim.
    const frost = ctx.createRadialGradient(cx, 112, 40, cx, 112, 66)
    frost.addColorStop(0, 'rgba(255,255,255,0)')
    frost.addColorStop(1, 'rgba(255,255,255,0.45)')
    ctx.fillStyle = frost
    ctx.fillRect(0, 0, 220, 220)
  },
  accessory(ctx, cx) {
    // Brilliant-cut diamond set in the head.
    ctx.save()
    ctx.translate(cx, 74)
    ctx.shadowColor = '#e6fbff'
    ctx.shadowBlur = 16
    const outer = 15
    ctx.fillStyle = '#eaffff'
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8
      ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer)
    }
    ctx.closePath()
    ctx.fill()
    ctx.shadowBlur = 0
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * TAU + Math.PI / 8
      const a1 = ((i + 1) / 8) * TAU + Math.PI / 8
      ctx.fillStyle = i % 2 ? 'rgba(120,200,255,0.55)' : 'rgba(255,255,255,0.9)'
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(Math.cos(a0) * outer, Math.sin(a0) * outer)
      ctx.lineTo(Math.cos(a1) * outer, Math.sin(a1) * outer)
      ctx.closePath()
      ctx.fill()
    }
    ctx.strokeStyle = 'rgba(40,110,170,0.7)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8
      ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer)
    }
    ctx.closePath()
    ctx.stroke()
    ctx.restore()
    sparkle(ctx, cx + 12, 62, 10)
    sparkle(ctx, cx - 36, 138, 7, '#e6fbff')
    sparkle(ctx, cx + 34, 160, 5, '#e6fbff')
  },
}

const cyber: FrogStyle = {
  id: 'cyber',
  base: 0x3b4452,
  aura: 0x00e5ff,
  eyes: ['#e6ffff', '#00e5ff', '#005a70'],
  eyeGlow: '#00e5ff',
  replacesEyes: true,
  surface(ctx, cx) {
    metalSheen(ctx, cx, 0.7)
    // Armour plate seams.
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'
    ctx.lineWidth = 2.5
    for (const y of [92, 128, 160]) {
      ctx.beginPath()
      ctx.moveTo(cx - 70, y)
      ctx.quadraticCurveTo(cx, y + 10, cx + 70, y)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(cx, 92)
    ctx.lineTo(cx, 180)
    ctx.stroke()
    // Neon circuit traces with nodes.
    ctx.save()
    ctx.strokeStyle = '#00e5ff'
    ctx.fillStyle = '#c8fbff'
    ctx.shadowColor = '#00e5ff'
    ctx.shadowBlur = 8
    ctx.lineWidth = 2
    const traces: Array<Array<[number, number]>> = [
      [[cx - 8, 100], [cx - 8, 116], [cx - 30, 116], [cx - 30, 146]],
      [[cx + 8, 100], [cx + 8, 136], [cx + 34, 136], [cx + 34, 152]],
      [[cx - 14, 168], [cx - 4, 168], [cx - 4, 150], [cx + 14, 150]],
      [[cx - 36, 78], [cx - 20, 78], [cx - 20, 64]],
      [[cx + 36, 78], [cx + 20, 78], [cx + 20, 64]],
    ]
    for (const tr of traces) {
      ctx.beginPath()
      tr.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.stroke()
      for (const [x, y] of [tr[0], tr[tr.length - 1]]) {
        ctx.beginPath()
        ctx.arc(x, y, 3.2, 0, TAU)
        ctx.fill()
      }
    }
    ctx.restore()
    // Rivets.
    for (const [x, y] of [
      [cx - 44, 104], [cx + 44, 104], [cx - 48, 140], [cx + 48, 140], [cx - 30, 172], [cx + 30, 172],
    ]) {
      const g = ctx.createRadialGradient(x - 1, y - 1, 0, x, y, 3.5)
      g.addColorStop(0, '#f2f6fa')
      g.addColorStop(1, '#4a5260')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, 3.2, 0, TAU)
      ctx.fill()
    }
  },
  accessory(ctx, cx) {
    // Wrap-around visor in place of the eyes.
    ctx.save()
    ctx.fillStyle = '#0b1016'
    ctx.strokeStyle = 'rgba(0,0,0,0.7)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(cx - 52, 50)
    ctx.quadraticCurveTo(cx, 22, cx + 52, 50)
    ctx.quadraticCurveTo(cx + 50, 64, cx + 40, 62)
    ctx.quadraticCurveTo(cx, 46, cx - 40, 62)
    ctx.quadraticCurveTo(cx - 50, 64, cx - 52, 50)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.clip()
    const glass = ctx.createLinearGradient(cx - 52, 0, cx + 52, 0)
    glass.addColorStop(0, 'rgba(0,229,255,0.15)')
    glass.addColorStop(0.5, 'rgba(0,229,255,0.55)')
    glass.addColorStop(1, 'rgba(0,229,255,0.15)')
    ctx.fillStyle = glass
    ctx.fillRect(0, 0, 220, 220)
    // Scan line + two "eye" readouts.
    ctx.shadowColor = '#00e5ff'
    ctx.shadowBlur = 12
    ctx.fillStyle = '#b8fcff'
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(cx + side * 28, 48, 11, 4, side * 0.18, 0, TAU)
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.fillRect(cx - 50, 40, 100, 1.5)
    ctx.restore()
  },
}

const prism: FrogStyle = {
  id: 'prism',
  base: 0xc9b6ff,
  aura: 0xff8fe0,
  eyes: ['#fff0fb', '#ff5fc8', '#7a1060'],
  eyeGlow: '#ff9fe0',
  surface(ctx, cx) {
    // Holographic foil: a rainbow sweep plus diagonal shimmer bands.
    ctx.save()
    ctx.globalCompositeOperation = 'overlay'
    const make = (ctx as CanvasRenderingContext2D & { createConicGradient?: (a: number, x: number, y: number) => CanvasGradient }).createConicGradient
    const holo = make
      ? make.call(ctx, 0, cx, 104)
      : ctx.createLinearGradient(cx - 60, 20, cx + 60, 200)
    const stops = ['#ff4d6d', '#ffb84d', '#f9f871', '#4dff9b', '#4dd2ff', '#8a5cff', '#ff4dd8', '#ff4d6d']
    stops.forEach((c, i) => holo.addColorStop(i / (stops.length - 1), c))
    ctx.fillStyle = holo
    ctx.globalAlpha = 0.95
    ctx.fillRect(0, 0, 220, 220)
    ctx.restore()
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = -4; i < 6; i++) {
      const x = cx + i * 26
      const g = ctx.createLinearGradient(x, 0, x + 14, 0)
      g.addColorStop(0, 'rgba(255,255,255,0)')
      g.addColorStop(0.5, 'rgba(255,255,255,0.22)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.save()
      ctx.translate(x, 110)
      ctx.rotate(0.5)
      ctx.fillRect(-7, -140, 14, 280)
      ctx.restore()
    }
    ctx.restore()
    metalSheen(ctx, cx, 0.6)
  },
  accessory(ctx, cx) {
    // Halo floating over the head.
    ctx.save()
    ctx.shadowColor = '#fff2a8'
    ctx.shadowBlur = 14
    ctx.strokeStyle = '#ffe680'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.ellipse(cx, 76, 26, 14, 0, 0, TAU)
    ctx.stroke()
    ctx.shadowBlur = 0
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.ellipse(cx, 74.5, 26, 14, 0, Math.PI * 1.1, Math.PI * 1.9)
    ctx.stroke()
    ctx.restore()
    sparkle(ctx, cx - 34, 98, 7, '#fff')
    sparkle(ctx, cx + 36, 140, 6, '#ffe0f6')
    sparkle(ctx, cx - 14, 170, 5, '#e0f0ff')
  },
}

export const FROG_STYLES: Record<FrogStyleId, FrogStyle> = { king, galaxy, magma, crystal, cyber, prism }

/** Backdrop glow so the frog reads as "special" even when it stands still. */
export function paintAura(ctx: CanvasRenderingContext2D, cx: number, color: number): void {
  const r = (color >> 16) & 0xff
  const g = (color >> 8) & 0xff
  const b = color & 0xff
  const grad = ctx.createRadialGradient(cx, 104, 30, cx, 104, 108)
  grad.addColorStop(0, `rgba(${r},${g},${b},0.55)`)
  grad.addColorStop(0.55, `rgba(${r},${g},${b},0.18)`)
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 220, 220)
}
