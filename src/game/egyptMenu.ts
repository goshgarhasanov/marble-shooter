/**
 * Main menu scenery: Egypt at dusk. Pyramids under a setting sun, a sphinx,
 * hieroglyph pillars, torches, drifting sand and mummies shuffling across
 * the dunes. The first thing a player sees, so it carries the mood.
 *
 * Painted on canvas (no asset files); the living parts are Phaser objects.
 */
import Phaser from 'phaser'
import { reducedMotion } from './Fx'
import { TEX } from './textures'

export const ANCIENT_FONT = '"Cinzel Decorative", "Trajan Pro", Georgia, serif'
export const GLYPH_FONT = '"Noto Sans Egyptian Hieroglyphs", serif'

/** A run of real Unicode hieroglyphs (ankh, eye, scarab, falcon, reed...). */
export const GLYPHS = '𓂀𓋹𓆣𓅃𓇳𓊽𓃭𓆓𓂻𓏏𓇋𓈖𓋴𓁹𓆑𓃀𓄿𓅓𓊪𓍯𓎛𓉐𓌳𓆙'

const TAU = Math.PI * 2

function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Sky, sun, stars, dunes, pyramids and sphinx as one static texture. */
function paintScenery(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const r = rng(7)
  const horizon = h * 0.64

  // Dusk sky: indigo → violet → burning orange at the horizon.
  const sky = ctx.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#0b0a24')
  sky.addColorStop(0.35, '#2a1747')
  sky.addColorStop(0.7, '#a2384a')
  sky.addColorStop(0.9, '#f07a3a')
  sky.addColorStop(1, '#ffc26b')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, horizon + 2)
  // Ground under everything, so no dark seam shows between the dunes.
  ctx.fillStyle = '#c98a4a'
  ctx.fillRect(0, horizon, w, h - horizon)

  // Stars only in the upper sky.
  for (let i = 0; i < 160; i++) {
    const y = r() * horizon * 0.5
    ctx.fillStyle = `rgba(255,240,220,${(0.25 + r() * 0.7) * (1 - y / (horizon * 0.5))})`
    ctx.fillRect(r() * w, y, 1 + r() * 1.5, 1 + r() * 1.5)
  }

  // Setting sun with a wide halo.
  const sx = w * 0.68
  const sy = horizon - h * 0.05
  const sr = Math.min(w, h) * 0.11
  const halo = ctx.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 5)
  halo.addColorStop(0, 'rgba(255,190,90,0.55)')
  halo.addColorStop(1, 'rgba(255,120,60,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, w, horizon)
  const sun = ctx.createRadialGradient(sx, sy - sr * 0.3, sr * 0.1, sx, sy, sr)
  sun.addColorStop(0, '#fff6c8')
  sun.addColorStop(0.6, '#ffc256')
  sun.addColorStop(1, '#ff8a3a')
  ctx.fillStyle = sun
  ctx.beginPath()
  ctx.arc(sx, sy, sr, 0, TAU)
  ctx.fill()

  // Pyramids: lit west face, shadowed east face, stone courses.
  const pyramid = (cx: number, base: number, half: number, height: number, haze: number): void => {
    const apexY = base - height
    ctx.fillStyle = `rgb(${232 - haze * 70},${170 - haze * 50},${96 - haze * 10})`
    ctx.beginPath()
    ctx.moveTo(cx, apexY)
    ctx.lineTo(cx - half, base)
    ctx.lineTo(cx + half * 0.25, base)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = `rgb(${120 - haze * 30},${66 - haze * 15},${58 + haze * 10})`
    ctx.beginPath()
    ctx.moveTo(cx, apexY)
    ctx.lineTo(cx + half * 0.25, base)
    ctx.lineTo(cx + half, base)
    ctx.closePath()
    ctx.fill()
    // Courses.
    ctx.strokeStyle = 'rgba(60,30,20,0.22)'
    ctx.lineWidth = 1
    const rows = Math.round(height / 7)
    for (let i = 1; i < rows; i++) {
      const y = apexY + (height * i) / rows
      const k = (y - apexY) / height
      ctx.beginPath()
      ctx.moveTo(cx - half * k, y)
      ctx.lineTo(cx + half * k, y)
      ctx.stroke()
    }
    // Golden capstone catching the sun.
    ctx.fillStyle = '#ffe08a'
    ctx.beginPath()
    ctx.moveTo(cx, apexY)
    ctx.lineTo(cx - half * 0.06, apexY + height * 0.06)
    ctx.lineTo(cx + half * 0.06, apexY + height * 0.06)
    ctx.closePath()
    ctx.fill()
  }
  const u = Math.min(w, h)
  pyramid(w * 0.16, horizon, u * 0.2, u * 0.22, 0.6)
  pyramid(w * 0.86, horizon, u * 0.17, u * 0.18, 0.7)
  pyramid(w * 0.36, horizon + h * 0.02, u * 0.34, u * 0.36, 0.2)
  pyramid(w * 0.58, horizon + h * 0.03, u * 0.22, u * 0.23, 0.35)

  // Sphinx silhouette on the right.
  const bx = w * 0.74
  const by = horizon + h * 0.05
  const s = u * 0.0016
  ctx.fillStyle = '#4a2a2a'
  ctx.beginPath()
  ctx.moveTo(bx - 120 * s * 100 * 0.01, by)
  ctx.lineTo(bx - 110 * s, by - 18 * s)
  ctx.lineTo(bx - 40 * s, by - 26 * s)
  ctx.lineTo(bx - 20 * s, by - 52 * s)
  ctx.lineTo(bx - 8 * s, by - 70 * s)
  ctx.lineTo(bx + 14 * s, by - 72 * s)
  ctx.lineTo(bx + 22 * s, by - 50 * s)
  ctx.lineTo(bx + 30 * s, by - 26 * s)
  ctx.lineTo(bx + 70 * s, by - 10 * s)
  ctx.lineTo(bx + 78 * s, by)
  ctx.closePath()
  ctx.fill()

  // Dunes: three layers, lighter at the back.
  const dune = (y: number, amp: number, color: string, seed: number): void => {
    const d = rng(seed)
    const ph = d() * TAU
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let x = 0; x <= w; x += 8) {
      ctx.lineTo(x, y + Math.sin(x / (w * 0.22) + ph) * amp + Math.sin(x / (w * 0.07) + ph * 2) * amp * 0.25)
    }
    ctx.lineTo(w, h)
    ctx.closePath()
    ctx.fill()
  }
  dune(horizon + h * 0.04, h * 0.02, '#b8743e', 3)
  dune(horizon + h * 0.12, h * 0.03, '#8e5230', 5)
  const front = ctx.createLinearGradient(0, horizon + h * 0.2, 0, h)
  front.addColorStop(0, '#6a3a24')
  front.addColorStop(1, '#2a160f')
  dune(horizon + h * 0.22, h * 0.035, '#6a3a24', 9)
  ctx.fillStyle = front
  ctx.globalAlpha = 0.6
  ctx.fillRect(0, horizon + h * 0.26, w, h)
  ctx.globalAlpha = 1

  // Vignette.
  const vig = ctx.createRadialGradient(w / 2, h * 0.45, u * 0.3, w / 2, h * 0.5, Math.max(w, h) * 0.8)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(1, 'rgba(0,0,0,0.55)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, w, h)
}

/** A mummy, front-ish, arms out. 120×200 canvas units. */
function paintMummy(ctx: CanvasRenderingContext2D): void {
  const wrap = (path: () => void): void => {
    ctx.save()
    path()
    const g = ctx.createLinearGradient(20, 0, 100, 0)
    g.addColorStop(0, '#e9dcbc')
    g.addColorStop(0.6, '#c9b48a')
    g.addColorStop(1, '#8c7652')
    ctx.fillStyle = g
    ctx.fill()
    ctx.clip()
    // Bandage strips.
    ctx.strokeStyle = 'rgba(90,70,45,0.55)'
    ctx.lineWidth = 2
    for (let y = -20; y < 220; y += 9) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(120, y + 14)
      ctx.stroke()
    }
    ctx.restore()
    ctx.strokeStyle = '#3d2c1c'
    ctx.lineWidth = 3
    path()
    ctx.stroke()
  }
  // Legs.
  wrap(() => {
    ctx.beginPath()
    ctx.roundRect(38, 128, 20, 66, 8)
  })
  wrap(() => {
    ctx.beginPath()
    ctx.roundRect(62, 128, 20, 66, 8)
  })
  // Torso.
  wrap(() => {
    ctx.beginPath()
    ctx.roundRect(32, 58, 56, 80, 18)
  })
  // Arms reaching forward.
  wrap(() => {
    ctx.beginPath()
    ctx.roundRect(4, 68, 40, 16, 8)
  })
  wrap(() => {
    ctx.beginPath()
    ctx.roundRect(76, 64, 40, 16, 8)
  })
  // Head.
  wrap(() => {
    ctx.beginPath()
    ctx.ellipse(60, 36, 22, 26, 0, 0, TAU)
  })
  // Loose trailing bandage.
  ctx.strokeStyle = '#d8c79f'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(84, 120)
  ctx.quadraticCurveTo(108, 140, 100, 172)
  ctx.stroke()
  // Glowing eyes.
  ctx.save()
  ctx.shadowColor = '#7dff6a'
  ctx.shadowBlur = 10
  ctx.fillStyle = '#c8ff9e'
  ctx.beginPath()
  ctx.ellipse(52, 34, 4, 3, 0, 0, TAU)
  ctx.ellipse(68, 34, 4, 3, 0, 0, TAU)
  ctx.fill()
  ctx.restore()
}

/** Torch: pole + bowl. 40×140. Flame is a separate live particle stream. */
function paintTorch(ctx: CanvasRenderingContext2D): void {
  const pole = ctx.createLinearGradient(14, 0, 26, 0)
  pole.addColorStop(0, '#5b3a1e')
  pole.addColorStop(0.5, '#a0703a')
  pole.addColorStop(1, '#3a2412')
  ctx.fillStyle = pole
  ctx.fillRect(16, 30, 8, 110)
  const bowl = ctx.createLinearGradient(0, 18, 40, 18)
  bowl.addColorStop(0, '#7a5a1a')
  bowl.addColorStop(0.5, '#ffd36a')
  bowl.addColorStop(1, '#6a4a12')
  ctx.fillStyle = bowl
  ctx.beginPath()
  ctx.moveTo(2, 18)
  ctx.lineTo(38, 18)
  ctx.lineTo(28, 36)
  ctx.lineTo(12, 36)
  ctx.closePath()
  ctx.fill()
}

/** Pillar strip carved with hieroglyphs. */
function paintPillar(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const stone = ctx.createLinearGradient(0, 0, w, 0)
  stone.addColorStop(0, '#5e4022')
  stone.addColorStop(0.35, '#c79a5a')
  stone.addColorStop(0.7, '#a77a40')
  stone.addColorStop(1, '#3e2814')
  ctx.fillStyle = stone
  ctx.fillRect(0, 0, w, h)
  // Capital bands.
  ctx.fillStyle = '#2f7f86'
  ctx.fillRect(0, 0, w, h * 0.035)
  ctx.fillStyle = '#d9a23a'
  ctx.fillRect(0, h * 0.035, w, h * 0.012)
  ctx.fillStyle = '#2f7f86'
  ctx.fillRect(0, h * 0.965, w, h * 0.035)
  // Carved glyphs, top to bottom.
  const glyphs = [...GLYPHS]
  const size = w * 0.55
  ctx.font = `${size}px ${GLYPH_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let i = 0
  for (let y = h * 0.09; y < h * 0.93; y += size * 1.25) {
    const g = glyphs[i++ % glyphs.length]
    ctx.fillStyle = 'rgba(40,20,8,0.75)'
    ctx.fillText(g, w / 2 + 1.5, y + 1.5)
    ctx.fillStyle = i % 3 === 0 ? '#2f9fa8' : '#f3d08a'
    ctx.fillText(g, w / 2, y)
  }
}

function texture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): string {
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, Math.round(w), Math.round(h))
  if (!tex) return key
  paint(tex.getContext())
  tex.refresh()
  return key
}

/** Builds the whole living Egyptian backdrop for the menu. */
export function egyptBackdrop(scene: Phaser.Scene, w: number, h: number, ui: number): void {
  const still = reducedMotion()
  const bg = texture(scene, `egypt_bg_${Math.round(w)}x${Math.round(h)}`, w, h, (c) => paintScenery(c, w, h))
  scene.add.image(0, 0, bg).setOrigin(0).setDepth(0)

  const horizon = h * 0.64

  // Heat shimmer over the sun.
  const shimmer = scene.add
    .image(w * 0.68, horizon - h * 0.05, TEX.glow)
    .setDisplaySize(Math.min(w, h) * 0.6, Math.min(w, h) * 0.6)
    .setTint(0xffb060)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.35)
    .setDepth(1)
  if (!still) {
    scene.tweens.add({ targets: shimmer, alpha: 0.6, scale: shimmer.scale * 1.08, duration: 3200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
  }

  // Hieroglyph pillars at both edges.
  const pw = Math.max(46, 64 * ui)
  const ph = h * 0.86
  const pillar = texture(scene, `egypt_pillar_${Math.round(pw)}x${Math.round(ph)}`, pw, ph, (c) => paintPillar(c, pw, ph))
  for (const x of [pw * 0.5 + 8 * ui, w - pw * 0.5 - 8 * ui]) {
    scene.add.image(x, h - ph / 2, pillar).setDepth(3)
  }

  // Torches in front of the pillars, live flames.
  const torch = texture(scene, 'egypt_torch', 40, 140, paintTorch)
  const th = Math.max(90, 130 * ui)
  for (const x of [pw * 1.5 + 22 * ui, w - pw * 1.5 - 22 * ui]) {
    const y = h - th / 2 - 6 * ui
    scene.add.image(x, y, torch).setDisplaySize(th * (40 / 140), th).setDepth(4)
    const fy = y - th / 2 + th * 0.12
    const glow = scene.add
      .image(x, fy, TEX.glow)
      .setDisplaySize(170 * ui, 170 * ui)
      .setTint(0xff8a2a)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.5)
      .setDepth(4)
    if (still) continue
    scene.tweens.add({ targets: glow, alpha: { from: 0.35, to: 0.65 }, duration: 140, yoyo: true, repeat: -1, ease: 'Stepped' })
    scene.add
      .particles(x, fy, TEX.spark, {
        speedY: { min: -70 * ui, max: -130 * ui },
        speedX: { min: -14 * ui, max: 14 * ui },
        scale: { start: 0.55 * ui, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [0xffe27a, 0xff9a2e, 0xff5a1a],
        lifespan: 520,
        frequency: 28,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(5)
    scene.add
      .particles(x, fy - 26 * ui, TEX.glow, {
        speedY: { min: -26 * ui, max: -44 * ui },
        speedX: { min: 2 * ui, max: 14 * ui },
        scale: { start: 0.05 * ui, end: 0.3 * ui },
        alpha: { start: 0.25, end: 0 },
        tint: [0x3a302c, 0x4a3e38],
        lifespan: 3000,
        frequency: 160,
      })
      .setDepth(4)
  }

  if (still) return

  // Wind-blown sand across the dunes.
  scene.add
    .particles(0, 0, TEX.spark, {
      x: { min: -40, max: 0 },
      y: { min: horizon, max: h },
      speedX: { min: 60 * ui, max: 160 * ui },
      speedY: { min: -8, max: 8 },
      scale: { min: 0.05, max: 0.14 },
      alpha: { start: 0.6, end: 0 },
      tint: [0xffd9a0, 0xe0a868],
      lifespan: { min: 4000, max: 8000 },
      frequency: 60,
    })
    .setDepth(6)

  // God rays fanning out of the setting sun, slowly turning.
  const rays = texture(scene, 'egypt_rays', 512, 512, (c) => {
    const g = c.createRadialGradient(256, 256, 0, 256, 256, 256)
    g.addColorStop(0, 'rgba(255,220,150,0.55)')
    g.addColorStop(1, 'rgba(255,160,80,0)')
    c.fillStyle = g
    for (let i = 0; i < 14; i++) {
      const a0 = (i / 14) * TAU
      c.beginPath()
      c.moveTo(256, 256)
      c.arc(256, 256, 256, a0, a0 + 0.12)
      c.closePath()
      c.fill()
    }
  })
  const sunX = w * 0.68
  const sunY = horizon - h * 0.05
  const ray = scene.add
    .image(sunX, sunY, rays)
    .setDisplaySize(Math.max(w, h) * 1.1, Math.max(w, h) * 1.1)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.35)
    .setDepth(1)
  scene.tweens.add({ targets: ray, angle: 360, duration: 120000, repeat: -1 })
  scene.tweens.add({ targets: ray, alpha: 0.18, duration: 4000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })

  // The Eye of Ra watching from the sky.
  const eye = scene.add
    .text(w / 2, h * 0.07, '𓂀', { fontFamily: GLYPH_FONT, fontSize: `${Math.round(70 * ui)}px`, color: '#ffd76a' })
    .setOrigin(0.5)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0)
    .setDepth(1)
  scene.tweens.add({ targets: eye, alpha: 0.32, duration: 3000, yoyo: true, repeat: -1, hold: 1500, ease: 'Sine.easeInOut' })

  // Thin clouds drifting across the dusk.
  const cloud = texture(scene, 'egypt_cloud', 256, 64, (c) => {
    for (let i = 0; i < 9; i++) {
      const g = c.createRadialGradient(30 + i * 24, 34, 2, 30 + i * 24, 34, 30)
      g.addColorStop(0, 'rgba(255,170,150,0.35)')
      g.addColorStop(1, 'rgba(255,170,150,0)')
      c.fillStyle = g
      c.fillRect(0, 0, 256, 64)
    }
  })
  for (let i = 0; i < 4; i++) {
    const y = h * (0.12 + i * 0.09)
    const cl = scene.add
      .image(Math.random() * w, y, cloud)
      .setDisplaySize(w * (0.3 + Math.random() * 0.2), h * 0.05)
      .setAlpha(0.6)
      .setDepth(1)
    scene.tweens.add({
      targets: cl,
      x: { from: -w * 0.3, to: w * 1.3 },
      duration: 60000 + i * 15000,
      delay: -i * 12000,
      repeat: -1,
    })
  }

  // Shooting stars.
  scene.time.addEvent({
    delay: 3800,
    loop: true,
    callback: () => {
      const x = w * (0.1 + Math.random() * 0.6)
      const y = h * (0.03 + Math.random() * 0.15)
      const star = scene.add
        .image(x, y, TEX.spark)
        .setTint(0xfff3d0)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(90 * ui, 3 * ui)
        .setRotation(0.35)
        .setDepth(1)
      scene.tweens.add({
        targets: star,
        x: x + 260 * ui,
        y: y + 95 * ui,
        alpha: 0,
        duration: 900,
        ease: 'Quad.easeIn',
        onComplete: () => star.destroy(),
      })
    },
  })

  // Fire braziers at the foot of the great pyramid: big flames, embers, smoke.
  const brazier = texture(scene, 'egypt_brazier', 80, 60, (c) => {
    const g = c.createLinearGradient(0, 0, 80, 0)
    g.addColorStop(0, '#6a4612')
    g.addColorStop(0.5, '#ffd36a')
    g.addColorStop(1, '#5a3a0e')
    c.fillStyle = g
    c.beginPath()
    c.moveTo(0, 6)
    c.lineTo(80, 6)
    c.lineTo(62, 34)
    c.lineTo(18, 34)
    c.closePath()
    c.fill()
    c.fillRect(34, 34, 12, 20)
    c.fillRect(20, 52, 40, 8)
  })
  const fires: Array<[number, number, number]> = [
    [w * 0.27, horizon + h * 0.13, 1],
    [w * 0.47, horizon + h * 0.14, 1],
    [w * 0.12, h - 40 * ui, 1.4],
    [w * 0.88, h - 40 * ui, 1.4],
  ]
  for (const [fx, fy, k] of fires) {
    const bw = 60 * ui * k
    scene.add.image(fx, fy, brazier).setDisplaySize(bw, bw * 0.75).setDepth(6)
    const top = fy - bw * 0.3
    const light = scene.add
      .image(fx, top, TEX.glow)
      .setDisplaySize(260 * ui * k, 220 * ui * k)
      .setTint(0xff7a1a)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.45)
      .setDepth(5)
    scene.tweens.add({ targets: light, alpha: { from: 0.3, to: 0.6 }, duration: 110, yoyo: true, repeat: -1, ease: 'Stepped' })
    // Smoke first (behind), then the flame body, then embers.
    scene.add
      .particles(fx, top - 20 * ui * k, TEX.glow, {
        speedY: { min: -30 * ui, max: -55 * ui },
        speedX: { min: 4 * ui, max: 22 * ui },
        scale: { start: 0.08 * k * ui, end: 0.45 * k * ui },
        alpha: { start: 0.28, end: 0 },
        tint: [0x3a302c, 0x4a3e38, 0x2a2420],
        lifespan: 3600,
        frequency: 120,
      })
      .setDepth(6)
    scene.add
      .particles(fx, top, TEX.glow, {
        x: { min: -bw * 0.3, max: bw * 0.3 },
        speedY: { min: -90 * ui * k, max: -160 * ui * k },
        speedX: { min: -10 * ui, max: 10 * ui },
        scale: { start: 0.16 * k * ui, end: 0.02 },
        alpha: { start: 0.95, end: 0 },
        tint: [0xfff1a8, 0xffb43a, 0xff6a1a, 0xff3a0a],
        lifespan: 520,
        frequency: 14,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(7)
    scene.add
      .particles(fx, top, TEX.spark, {
        speedY: { min: -120 * ui, max: -220 * ui },
        speedX: { min: -40 * ui, max: 40 * ui },
        gravityY: 40,
        scale: { start: 0.25 * ui, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [0xffe27a, 0xff8a2e],
        lifespan: 1400,
        frequency: 160,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(7)
  }

  // Mummies shuffling along the front dune, both directions.
  const mummy = texture(scene, 'egypt_mummy', 120, 200, paintMummy)
  const mh = Math.max(70, 110 * ui)
  const walkers: Array<{ dir: 1 | -1; delay: number; y: number }> = [
    { dir: 1, delay: 0, y: h - mh * 0.55 },
    { dir: -1, delay: 9000, y: h - mh * 0.45 - 30 * ui },
  ]
  for (const wk of walkers) {
    const m = scene.add
      .image(wk.dir === 1 ? -mh : w + mh, wk.y, mummy)
      .setDisplaySize(mh * 0.6, mh)
      .setFlipX(wk.dir === -1)
      .setDepth(7)
    // Shamble: rock side to side and bob.
    scene.tweens.add({ targets: m, angle: { from: -6, to: 6 }, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    scene.tweens.add({ targets: m, y: wk.y - 6 * ui, duration: 260, yoyo: true, repeat: -1, ease: 'Quad.easeOut' })
    scene.tweens.add({
      targets: m,
      x: wk.dir === 1 ? w + mh : -mh,
      duration: 26000,
      delay: wk.delay,
      repeat: -1,
      repeatDelay: 6000,
    })
  }

  // Bats crossing the dusk sky now and then.
  scene.time.addEvent({
    delay: 5200,
    loop: true,
    callback: () => {
      const y = h * (0.08 + Math.random() * 0.25)
      const bat = scene.add
        .text(-30, y, '🦇', { fontSize: `${Math.round(18 * ui)}px` })
        .setDepth(2)
        .setAlpha(0.85)
      scene.tweens.add({ targets: bat, x: w + 30, y: y - 40 * ui, duration: 7000, onComplete: () => bat.destroy() })
      scene.tweens.add({ targets: bat, scaleY: 0.6, duration: 140, yoyo: true, repeat: -1 })
    },
  })
}
