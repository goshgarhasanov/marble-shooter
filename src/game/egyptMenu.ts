/**
 * Main menu scenery: Egypt at dusk, staged like a game title screen.
 *
 * A matte painting in four parallax layers (sky, far, mid, near) painted
 * once at device resolution by `egyptPaint.ts`, with live light and life on
 * top: god rays with dust motes, sun bloom and lens flare, heat shimmer,
 * wind-blown sand, layered torch fire with flicker light, walking mummies, a
 * falcon, twinkling stars, a vignette with a colour grade and film grain.
 *
 * Budget: static layers are textures; per frame only a handful of sprites
 * move (one `update` listener drives the camera drift, flare and flicker).
 */
import Phaser from 'phaser'
import { Audio } from '../audio'
import { reducedMotion } from './Fx'
import { TEX } from './textures'
import {
  FALCON_FRAMES,
  FALCON_H,
  FALCON_W,
  GOLD,
  LAPIS,
  MUMMY_FRAMES,
  MUMMY_H,
  MUMMY_W,
  logoSize,
  menuGeo,
  paintEmblem,
  paintFalconFrame,
  paintFar,
  paintFlame,
  paintGrade,
  paintGrain,
  paintHex,
  paintLogo,
  paintMid,
  paintMummyFrame,
  paintNear,
  paintPlaque,
  paintRays,
  paintSky,
  plaqueCanvasSize,
  type LogoPalette,
} from './egyptPaint'

export const ANCIENT_FONT = '"Cinzel Decorative", "Trajan Pro", Georgia, serif'
export const GLYPH_FONT = '"Noto Sans Egyptian Hieroglyphs", serif'

/** A run of real Unicode hieroglyphs (ankh, eye, scarab, falcon, reed...). */
export const GLYPHS = '𓂀𓋹𓆣𓅃𓇳𓊽𓃭𓆓𓂻𓏏𓇋𓈖𓋴𓁹𓆑𓃀𓄿𓅓𓊪𓍯𓎛𓉐𓌳𓆙'

const TAU = Math.PI * 2

function texture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): string {
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
  if (!tex) return key
  paint(tex.getContext())
  tex.refresh()
  return key
}

/** A horizontal strip sprite sheet: `frames` cells of w×h painted by `paint`. */
function sheet(
  scene: Phaser.Scene,
  key: string,
  frames: number,
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D, phase: number) => void,
): string {
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, w * frames, h)
  if (!tex) return key
  const ctx = tex.getContext()
  for (let i = 0; i < frames; i++) {
    ctx.save()
    ctx.translate(i * w, 0)
    paint(ctx, i / frames)
    ctx.restore()
    tex.add(i, 0, i * w, 0, w, h)
  }
  tex.refresh()
  return key
}

type Movable = { x: number }

/** Things the scene animates every frame. */
interface Living {
  layers: Array<{ obj: Movable; depth: number; x0: number }>
  flares: Array<{ obj: Phaser.GameObjects.Image; t: number }>
  flickers: Array<{ obj: Phaser.GameObjects.Image; base: number; amp: number; seed: number }>
  grain?: Phaser.GameObjects.TileSprite
}

/** Builds the whole living Egyptian backdrop for the menu. */
export function egyptBackdrop(scene: Phaser.Scene, w: number, h: number, ui: number): void {
  const still = reducedMotion()
  const g = menuGeo(w, h)
  const size = `${Math.round(w)}x${Math.round(h)}`
  const W = w + g.margin * 2
  const live: Living = { layers: [], flares: [], flickers: [] }

  // ---- Painted layers (back to front).
  const sky = texture(scene, `eg_sky_${size}`, w, h, (c) => paintSky(c, g))
  scene.add.image(0, 0, sky).setOrigin(0).setDepth(0)

  // Twinkling stars over the baked ones.
  if (!still) {
    for (let i = 0; i < 46; i++) {
      const y = Math.pow(Math.random(), 1.5) * g.horizon * 0.5
      const star = scene.add
        .image(Math.random() * w, y, TEX.spark)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(Math.random() > 0.7 ? 0xbfd8ff : 0xfff4dc)
        .setDisplaySize(6 * ui, 6 * ui)
        .setAlpha(0.2)
        .setDepth(0.2)
      scene.tweens.add({
        targets: star,
        alpha: { from: 0.1, to: 0.9 * (1 - y / (g.horizon * 0.5)) },
        duration: 600 + Math.random() * 1800,
        delay: Math.random() * 2000,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    }
  }

  // God rays behind the monuments: two counter-rotating fans of shafts.
  const raysKey = texture(scene, 'eg_rays', 1024, 1024, (c) => paintRays(c, 1024, 3))
  const raysKey2 = texture(scene, 'eg_rays2', 1024, 1024, (c) => paintRays(c, 1024, 8))
  const raySize = Math.hypot(w, h) * 1.5
  const rayA = scene.add
    .image(g.sunX, g.sunY, raysKey)
    .setDisplaySize(raySize, raySize)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.7)
    .setDepth(0.5)
  const rayB = scene.add
    .image(g.sunX, g.sunY, raysKey2)
    .setDisplaySize(raySize, raySize)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.55)
    .setDepth(0.5)
  if (!still) {
    scene.tweens.add({ targets: rayA, angle: 360, duration: 240000, repeat: -1 })
    scene.tweens.add({ targets: rayB, angle: -360, duration: 300000, repeat: -1 })
    scene.tweens.add({ targets: rayB, alpha: 0.2, duration: 5200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
  }

  // Falcon gliding across the sky now and then.
  const falcon = sheet(scene, 'eg_falcon', FALCON_FRAMES, FALCON_W, FALCON_H, paintFalconFrame)
  if (!still) {
    const fly = (): void => {
      const dir = Math.random() > 0.5 ? 1 : -1
      const y = h * (0.12 + Math.random() * 0.2)
      const fw = 70 * ui * (0.7 + Math.random() * 0.5)
      const bird = scene.add
        .image(dir > 0 ? -fw : w + fw, y, falcon, 0)
        .setDisplaySize(fw, fw * (FALCON_H / FALCON_W))
        .setDepth(0.8)
        .setAlpha(0.9)
      let f = 0
      const flap = scene.time.addEvent({ delay: 85, loop: true, callback: () => bird.setFrame((f = (f + 1) % FALCON_FRAMES)) })
      scene.tweens.add({ targets: bird, y: y - 40 * ui, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
      scene.tweens.add({
        targets: bird,
        x: dir > 0 ? w + fw : -fw,
        duration: 14000,
        onComplete: () => {
          flap.remove()
          bird.destroy()
        },
      })
    }
    scene.time.delayedCall(2500, fly)
    scene.time.addEvent({ delay: 17000, loop: true, callback: fly })
  }

  const far = texture(scene, `eg_far_${size}`, W, h, (c) => paintFar(c, g))
  const farImg = scene.add.image(-g.margin, 0, far).setOrigin(0).setDepth(1)
  live.layers.push({ obj: farImg, depth: 0.1, x0: -g.margin })

  // Heat shimmer hugging the horizon: soft light bands that breathe.
  if (!still) {
    for (let i = 0; i < 3; i++) {
      const band = scene.add
        .image(w * (0.25 + i * 0.25), g.horizon - g.u * 0.01, TEX.glow)
        .setDisplaySize(w * 0.6, g.u * 0.03)
        .setTint(0xffc890)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.15)
        .setDepth(1.5)
      scene.tweens.add({
        targets: band,
        alpha: 0.4,
        scaleY: band.scaleY * 1.6,
        x: band.x + w * 0.04,
        duration: 1800 + i * 600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    }
  }

  const mid = texture(scene, `eg_mid_${size}`, W, h, (c) => paintMid(c, g, GLYPH_FONT))
  const midImg = scene.add.image(-g.margin, 0, mid).setOrigin(0).setDepth(2)
  live.layers.push({ obj: midImg, depth: 0.25, x0: -g.margin })

  // A fainter copy of the shafts in FRONT of the monuments: light scattering
  // in the dusty air between us and the pyramids.
  const rayFront = scene.add
    .image(g.sunX, g.sunY, raysKey)
    .setDisplaySize(raySize, raySize)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.22)
    .setDepth(2.4)
  if (!still) scene.tweens.add({ targets: rayFront, angle: 360, duration: 240000, repeat: -1 })

  // Dust motes floating in the light shafts.
  if (!still) {
    scene.add
      .particles(0, 0, TEX.spark, {
        x: { min: g.sunX - w * 0.6, max: g.sunX + w * 0.25 },
        y: { min: h * 0.15, max: g.horizon + g.u * 0.1 },
        speedX: { min: -8 * ui, max: 8 * ui },
        speedY: { min: -10 * ui, max: 4 * ui },
        scale: { min: 0.04 * ui, max: 0.14 * ui },
        alpha: { start: 0, end: 0.7, ease: (t: number) => Math.sin(t * Math.PI) },
        tint: [0xffe6b0, 0xffd090, 0xffffff],
        lifespan: { min: 4000, max: 8000 },
        frequency: 90,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(2.5)
  }

  const near = texture(scene, `eg_near_${size}`, W, h, (c) => paintNear(c, g))
  const nearImg = scene.add.image(-g.margin, 0, near).setOrigin(0).setDepth(3)
  live.layers.push({ obj: nearImg, depth: 0.45, x0: -g.margin })

  // ---- Pillars and fire.
  const pw = Math.max(46, 60 * ui)
  const ph = h * 0.8
  const pillar = texture(scene, `eg_pillar_${Math.round(pw)}x${Math.round(ph)}`, pw, ph, (c) => paintPillar(c, pw, ph))
  texture(scene, 'eg_flame', 64, 110, (c) => paintFlame(c, 64, 110))
  for (const side of [-1, 1]) {
    const x = side < 0 ? pw * 0.5 + 6 * ui : w - pw * 0.5 - 6 * ui
    const p = scene.add.image(x, h - ph / 2, pillar).setDepth(4.2)
    live.layers.push({ obj: p, depth: 0.3, x0: x })
  }
  const torch = texture(scene, 'eg_torch', 60, 200, paintTorch)
  const th = Math.max(110, 150 * ui)
  for (const x of [pw * 1.6 + 24 * ui, w - pw * 1.6 - 24 * ui]) {
    const y = h - th / 2 - 4 * ui
    const t = scene.add.image(x, y, torch).setDisplaySize(th * 0.3, th).setDepth(4.4)
    live.layers.push({ obj: t, depth: 0.3, x0: x })
    fireAt(scene, live, x, y - th * 0.4, ui, still, 0.3)
  }

  // Braziers at the foot of the great pyramid (far, so smaller).
  fireAt(scene, live, w * 0.17, g.horizon + g.u * 0.085, ui * 0.5, still, 0.25, true)
  fireAt(scene, live, w * 0.42, g.horizon + g.u * 0.09, ui * 0.5, still, 0.25, true)

  // ---- Life on the dunes.
  if (!still) {
    const mummy = sheet(scene, 'eg_mummy', MUMMY_FRAMES, MUMMY_W, MUMMY_H, paintMummyFrame)
    const mh = Math.max(90, 160 * ui)
    const walkers: Array<{ dir: 1 | -1; delay: number; y: number; scale: number }> = [
      { dir: 1, delay: 0, y: h - mh * 0.5 - 6 * ui, scale: 1 },
      { dir: -1, delay: 11000, y: h * 0.84 - mh * 0.3, scale: 0.6 },
    ]
    for (const wk of walkers) {
      const mH = mh * wk.scale
      const m = scene.add
        .image(wk.dir === 1 ? -mH : w + mH, wk.y, mummy, 0)
        .setDisplaySize(mH * (MUMMY_W / MUMMY_H), mH)
        .setFlipX(wk.dir === -1)
        .setDepth(wk.scale < 1 ? 3.5 : 4.6)
      if (wk.scale < 1) m.setTint(0xc8a090)
      let f = 0
      scene.time.addEvent({ delay: 130, loop: true, callback: () => m.setFrame((f = (f + 1) % MUMMY_FRAMES)) })
      scene.tweens.add({
        targets: m,
        x: wk.dir === 1 ? w + mH : -mH,
        duration: 30000 / wk.scale,
        delay: wk.delay,
        repeat: -1,
        repeatDelay: 5000,
      })
    }

    // Wind: long thin sand streaks and low drifting sand veils.
    scene.add
      .particles(0, 0, TEX.spark, {
        x: { min: -60, max: 0 },
        y: { min: g.horizon, max: h },
        speedX: { min: 260 * ui, max: 520 * ui },
        speedY: { min: -10 * ui, max: 10 * ui },
        scaleX: { min: 1.2 * ui, max: 3 * ui },
        scaleY: { min: 0.03 * ui, max: 0.06 * ui },
        alpha: { start: 0.35, end: 0 },
        tint: [0xffe0b0, 0xf0b070],
        lifespan: { min: 2500, max: 4500 },
        frequency: 70,
      })
      .setDepth(4.8)
    scene.add
      .particles(0, 0, TEX.glow, {
        x: { min: -w * 0.2, max: 0 },
        y: { min: h * 0.78, max: h },
        speedX: { min: 120 * ui, max: 220 * ui },
        scaleX: { min: 2 * ui, max: 4 * ui },
        scaleY: { min: 0.2 * ui, max: 0.4 * ui },
        alpha: { start: 0.12, end: 0 },
        tint: 0xf0b07a,
        lifespan: 9000,
        frequency: 600,
      })
      .setDepth(4.8)

    // Shooting stars.
    scene.time.addEvent({
      delay: 4200,
      loop: true,
      callback: () => {
        const x = w * (0.05 + Math.random() * 0.55)
        const y = h * (0.03 + Math.random() * 0.15)
        const star = scene.add
          .image(x, y, TEX.spark)
          .setTint(0xfff3d0)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(120 * ui, 3 * ui)
          .setRotation(0.35)
          .setDepth(0.3)
        scene.tweens.add({
          targets: star,
          x: x + 300 * ui,
          y: y + 110 * ui,
          alpha: 0,
          duration: 900,
          ease: 'Quad.easeIn',
          onComplete: () => star.destroy(),
        })
      },
    })
  }

  // ---- Sun bloom and lens flare (in front of the scenery).
  const bloom = scene.add
    .image(g.sunX, g.sunY, TEX.glow)
    .setDisplaySize(g.sunR * 9, g.sunR * 9)
    .setTint(0xffd38a)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.55)
    .setDepth(5)
  if (!still) scene.tweens.add({ targets: bloom, alpha: 0.8, scale: bloom.scale * 1.08, duration: 3000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
  const hex = texture(scene, 'eg_hex', 128, 128, (c) => paintHex(c, 128))
  const ghosts: Array<[number, number, number, string]> = [
    [0.35, 0.5, 0xffb070, TEX.glow],
    [0.62, 0.22, 0x9affc8, hex],
    [0.85, 0.12, 0xff8ad0, hex],
    [1.25, 0.4, 0x8ab8ff, hex],
  ]
  for (const [t, s, tint, key] of ghosts) {
    const ghost = scene.add
      .image(0, 0, key)
      .setDisplaySize(g.sunR * 4 * s, g.sunR * 4 * s)
      .setTint(tint)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(key === TEX.glow ? 0.25 : 0.12)
      .setDepth(5)
    live.flares.push({ obj: ghost, t })
  }
  // Anamorphic streak through the sun.
  scene.add
    .image(g.sunX, g.sunY, TEX.glow)
    .setDisplaySize(w * 0.9, g.sunR * 0.35)
    .setTint(0xffc890)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.35)
    .setDepth(5)

  // ---- Grade, vignette and film grain on top of the scenery.
  const grade = texture(scene, `eg_grade_${size}`, w, h, (c) => paintGrade(c, w, h))
  scene.add.image(0, 0, grade).setOrigin(0).setDepth(8)
  const grainKey = texture(scene, 'eg_grain', 256, 256, (c) => paintGrain(c, 256))
  live.grain = scene.add.tileSprite(0, 0, w, h, grainKey).setOrigin(0).setDepth(8.5).setAlpha(0.4)
  live.grain.setTileScale(Math.max(1, ui / 1.4))

  // ---- One update hook drives drift, flare, flicker and grain.
  const start = scene.time.now
  const tick = (): void => {
    const t = (scene.time.now - start) / 1000
    const drift = still ? 0 : Math.sin(t * 0.12) * g.margin * 0.7
    for (const L of live.layers) L.obj.x = L.x0 + drift * L.depth
    const sx = g.sunX + drift * 0.1
    const cx = w / 2
    const cy = h / 2
    for (const f of live.flares) f.obj.setPosition(sx + (cx - sx) * f.t * 2, g.sunY + (cy - g.sunY) * f.t * 2)
    for (const f of live.flickers) {
      const n =
        Math.sin(t * 13 + f.seed) * 0.5 + Math.sin(t * 23.7 + f.seed * 2) * 0.3 + Math.sin(t * 5.1 + f.seed) * 0.2
      f.obj.setAlpha(f.base + n * f.amp)
    }
    if (live.grain && !still) live.grain.setTilePosition(Math.random() * 256, Math.random() * 256)
  }
  tick()
  scene.events.on('update', tick)
  scene.events.once('shutdown', () => scene.events.off('update', tick))
}

/** Layered fire: glow halo, light pool, flame tongues, hot core, embers, smoke. */
function fireAt(
  scene: Phaser.Scene,
  live: Living,
  x: number,
  y: number,
  k: number,
  still: boolean,
  depth: number,
  brazier = false,
): void {
  const d = brazier ? 2.2 : 4.5
  if (brazier) {
    const bowl = texture(scene, 'eg_brazier', 80, 60, (c) => {
      const g = c.createLinearGradient(0, 0, 80, 0)
      g.addColorStop(0, '#4a2a10')
      g.addColorStop(0.7, '#ffd36a')
      g.addColorStop(1, '#5a3a0e')
      c.fillStyle = g
      c.beginPath()
      c.moveTo(0, 6)
      c.lineTo(80, 6)
      c.lineTo(62, 30)
      c.lineTo(18, 30)
      c.closePath()
      c.fill()
      c.fillRect(35, 30, 10, 22)
      c.fillRect(22, 50, 36, 8)
    })
    const b = scene.add.image(x, y + 14 * k, bowl).setDisplaySize(60 * k, 45 * k).setDepth(d)
    live.layers.push({ obj: b, depth, x0: x })
  }
  const halo = scene.add
    .image(x, y, TEX.glow)
    .setDisplaySize(380 * k, 380 * k)
    .setTint(0xff7a1a)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.5)
    .setDepth(d - 0.05)
  live.layers.push({ obj: halo, depth, x0: x })
  live.flickers.push({ obj: halo, base: 0.45, amp: still ? 0 : 0.18, seed: x * 0.01 })
  const pool = scene.add
    .image(x, y + (brazier ? 40 : 110) * k, TEX.glow)
    .setDisplaySize(420 * k, 90 * k)
    .setTint(0xff9a3a)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.3)
    .setDepth(d - 0.05)
  live.layers.push({ obj: pool, depth, x0: x })
  live.flickers.push({ obj: pool, base: 0.28, amp: still ? 0 : 0.1, seed: x * 0.013 + 1 })
  const core = scene.add
    .image(x, y + 4 * k, TEX.glow)
    .setDisplaySize(60 * k, 70 * k)
    .setTint(0xfff0b0)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.9)
    .setDepth(d + 0.15)
  live.layers.push({ obj: core, depth, x0: x })
  if (still) return
  const emitters = [
    scene.add
      .particles(x, y - 20 * k, TEX.glow, {
        speedY: { min: -26 * k, max: -48 * k },
        speedX: { min: 4 * k, max: 20 * k },
        scale: { start: 0.08 * k, end: 0.5 * k },
        alpha: { start: 0.22, end: 0 },
        tint: [0x3a302c, 0x4a3e38],
        lifespan: 3200,
        frequency: 140,
      })
      .setDepth(d - 0.1),
    scene.add
      .particles(x, y + 6 * k, 'eg_flame', {
        x: { min: -8 * k, max: 8 * k },
        speedY: { min: -70 * k, max: -130 * k },
        speedX: { min: -8 * k, max: 8 * k },
        scaleX: { start: 0.42 * k, end: 0.08 * k },
        scaleY: { start: 0.5 * k, end: 0.2 * k },
        rotate: { min: -12, max: 12 },
        alpha: { start: 0.5, end: 0 },
        tint: [0xffb43a, 0xff8a2a, 0xff5a1a, 0xff3a0a],
        lifespan: { min: 380, max: 620 },
        frequency: 16,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(d + 0.1),
    scene.add
      .particles(x, y, TEX.spark, {
        speedY: { min: -120 * k, max: -240 * k },
        speedX: { min: -40 * k, max: 40 * k },
        gravityY: 30,
        scale: { start: 0.22 * k, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [0xffe27a, 0xff8a2e],
        lifespan: 1500,
        frequency: 150,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(d + 0.1),
  ]
  for (const em of emitters) live.layers.push({ obj: em, depth, x0: x })
}

/** Torch: carved pole with a gold bowl. 60×200. */
function paintTorch(ctx: CanvasRenderingContext2D): void {
  const pole = ctx.createLinearGradient(22, 0, 38, 0)
  pole.addColorStop(0, '#2a160a')
  pole.addColorStop(0.6, '#8a5a2a')
  pole.addColorStop(1, '#f0b060')
  ctx.fillStyle = pole
  ctx.fillRect(24, 44, 12, 156)
  for (let y = 60; y < 200; y += 26) {
    ctx.fillStyle = '#e0a83a'
    ctx.fillRect(22, y, 16, 5)
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    ctx.fillRect(22, y + 5, 16, 2)
  }
  const bowl = ctx.createLinearGradient(0, 0, 60, 0)
  bowl.addColorStop(0, '#4a2a08')
  bowl.addColorStop(0.65, '#ffd36a')
  bowl.addColorStop(1, '#fff2c0')
  ctx.fillStyle = bowl
  ctx.strokeStyle = '#1a0c02'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(2, 22)
  ctx.lineTo(58, 22)
  ctx.lineTo(42, 48)
  ctx.lineTo(18, 48)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#ff7a1a'
  ctx.beginPath()
  ctx.ellipse(30, 22, 26, 5, 0, 0, TAU)
  ctx.fill()
}

/** Pillar strip carved with hieroglyphs, lit from the right. */
function paintPillar(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const stone = ctx.createLinearGradient(0, 0, w, 0)
  stone.addColorStop(0, '#2a160c')
  stone.addColorStop(0.35, '#7a5030')
  stone.addColorStop(0.75, '#c08a50')
  stone.addColorStop(1, '#f0c080')
  ctx.fillStyle = stone
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = `rgba(${Math.random() > 0.5 ? '255,230,190' : '30,12,4'},${Math.random() * 0.12})`
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3)
  }
  // Painted capital bands: lapis, gold, turquoise.
  const bands: Array<[number, number, string]> = [
    [0, 0.03, '#1f4a9a'],
    [0.03, 0.012, '#e8b040'],
    [0.042, 0.02, '#1f9a8a'],
    [0.062, 0.008, '#e8b040'],
  ]
  for (const [y, hh, col] of bands) {
    ctx.fillStyle = col
    ctx.fillRect(0, h * y, w, h * hh)
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(0, 0, w * 0.35, h * 0.07)
  // Carved glyphs, top to bottom (shadowed groove + lit edge).
  const glyphs = [...GLYPHS]
  const size = w * 0.55
  ctx.font = `${size}px ${GLYPH_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let i = 0
  for (let y = h * 0.12; y < h * 0.96; y += size * 1.3) {
    const gl = glyphs[i++ % glyphs.length]
    ctx.fillStyle = 'rgba(255,220,160,0.45)'
    ctx.fillText(gl, w / 2 + 1.5, y + 1.5)
    ctx.fillStyle = i % 4 === 0 ? 'rgba(30,110,120,0.9)' : 'rgba(30,12,4,0.8)'
    ctx.fillText(gl, w / 2, y)
  }
  // Edge rim light.
  ctx.fillStyle = 'rgba(255,220,160,0.6)'
  ctx.fillRect(w - Math.max(1, w * 0.04), 0, Math.max(1, w * 0.04), h)
}

// ------------------------------------------------------------------- logo

export interface LogoParts {
  emblem: Phaser.GameObjects.Image
  title: Phaser.GameObjects.Image
  sub: Phaser.GameObjects.Image
  halo: Phaser.GameObjects.Image
  /** Vertical extent of the whole block, for laying out the buttons. */
  bottom: number
}

/**
 * The title: winged-marble emblem over carved gold "MARBLE" and lapis
 * "SHOOTER", with a glow and a specular shine sweep (WebGL FX).
 */
export function buildLogo(scene: Phaser.Scene, cx: number, titleY: number, ui: number, maxW: number): LogoParts {
  let px = Math.round(100 * ui)
  const probe = logoSize('MARBLE', ANCIENT_FONT, px)
  if (probe.w > maxW) px = Math.round((px * maxW) / probe.w)

  const carve = (text: string, size: number, pal: LogoPalette, name: string): Phaser.GameObjects.Image => {
    const s = logoSize(text, ANCIENT_FONT, size)
    const key = texture(scene, `eg_logo_${name}_${size}`, s.w, s.h, (c) => paintLogo(c, text, ANCIENT_FONT, size, pal))
    return scene.add.image(cx, 0, key)
  }

  const halo = scene.add
    .image(cx, titleY + px * 0.2, TEX.glow)
    .setDisplaySize(px * 9, px * 4)
    .setTint(0xffa030)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.3)
    .setDepth(9)

  const ew = Math.round(px * 4.4)
  const eh = Math.round(px * 1.2)
  const emblemKey = texture(scene, `eg_emblem_${ew}`, ew, eh, (c) => paintEmblem(c, ew, eh))
  const emblem = scene.add.image(cx, titleY - px * 0.95, emblemKey).setDepth(10)

  const title = carve('MARBLE', px, GOLD, 'm').setPosition(cx, titleY).setDepth(10)
  const subPx = Math.round(px * 0.5)
  const sub = carve('SHOOTER', subPx, LAPIS, 's').setPosition(cx, titleY + px * 0.86).setDepth(10)

  if (!reducedMotion()) {
    title.preFX?.addGlow(0xffb040, 2, 0, false, 0.1, 10)
    title.preFX?.addShine(0.3, 0.25, 4)
    sub.preFX?.addShine(0.26, 0.3, 4)
  }
  return { emblem, title, sub, halo, bottom: sub.y + sub.displayHeight * 0.35 }
}

// ----------------------------------------------------------------- buttons

/**
 * Gilded plaque button. Hover: glow + lift; press: squash + flash. The hero
 * (PLAY) is bigger, turquoise and breathes.
 */
export function plaqueButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onClick: () => void,
  opts: { hero?: boolean; fontSize: number },
): Phaser.GameObjects.Container {
  const hero = !!opts.hero
  const cs = plaqueCanvasSize(w, h)
  const key = `eg_plaque_${Math.round(w)}x${Math.round(h)}_${hero ? 'h' : 'n'}`
  texture(scene, key, cs.w, cs.h, (c) => paintPlaque(c, cs.w, cs.h, hero))

  const bg = scene.add.image(0, 0, key)
  const glow = scene.add
    .image(0, 0, key)
    .setTint(hero ? 0x7affe0 : 0xffd060)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0)
  const flash = scene.add.image(0, 0, key).setTint(0xffffff).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0)

  const text = scene.add
    .text(0, -h * 0.02, label.toUpperCase(), {
      fontFamily: ANCIENT_FONT,
      fontSize: `${opts.fontSize}px`,
      fontStyle: '900',
      color: '#ffe9a8',
      stroke: '#1a0c02',
      strokeThickness: Math.max(2, opts.fontSize * 0.14),
      shadow: {
        offsetX: 0,
        offsetY: opts.fontSize * 0.08,
        color: 'rgba(0,0,0,0.8)',
        blur: opts.fontSize * 0.15,
        fill: true,
        stroke: true,
      },
    })
    .setOrigin(0.5)
  const grad = text.context.createLinearGradient(0, 0, 0, text.height)
  grad.addColorStop(0.2, '#fffbe6')
  grad.addColorStop(0.55, '#ffd25a')
  grad.addColorStop(0.85, '#c8801e')
  text.setFill(grad)
  const maxTextW = w * 0.72
  if (text.width > maxTextW) text.setScale(maxTextW / text.width)

  const visual = scene.add.container(0, 0, [glow, bg, flash, text])
  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true })
  const container = scene.add.container(x, y, [visual, zone])

  const still = reducedMotion()
  let idle: Phaser.Tweens.Tween | null = null
  if (hero && !still) {
    idle = scene.tweens.add({ targets: visual, scale: 1.035, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    scene.tweens.add({ targets: glow, alpha: { from: 0.05, to: 0.35 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
  }

  zone.on('pointerover', () => {
    Audio.get().sfx.uiHover()
    idle?.pause()
    scene.tweens.add({ targets: visual, scale: 1.07, duration: 140, ease: 'Back.easeOut' })
    scene.tweens.add({ targets: glow, alpha: 0.55, duration: 140 })
  })
  zone.on('pointerout', () => {
    scene.tweens.add({ targets: visual, scale: 1, duration: 150, ease: 'Quad.easeOut', onComplete: () => idle?.resume() })
    scene.tweens.add({ targets: glow, alpha: 0, duration: 200 })
  })
  zone.on('pointerdown', () => {
    Audio.get().unlock()
    Audio.get().sfx.uiClick()
    scene.tweens.add({ targets: visual, scale: 0.94, duration: 70, yoyo: true, ease: 'Quad.easeOut' })
    scene.tweens.add({ targets: flash, alpha: { from: 0.45, to: 0 }, duration: 260, ease: 'Quad.easeOut' })
    scene.time.delayedCall(90, onClick)
  })
  return container
}

// ------------------------------------------------------------------ intro

let introPlayed = false

/**
 * First visit of the session: fade in from black, the logo slams down with a
 * camera shake, a sand burst and a flash. Later visits get a quick fade.
 * Returns the delay (ms) after which the rest of the UI should appear.
 */
export function introSlam(scene: Phaser.Scene, logo: LogoParts, ui: number): number {
  const cam = scene.cameras.main
  if (reducedMotion()) return 0
  if (introPlayed) {
    cam.fadeIn(260, 4, 7, 14)
    for (const o of [logo.emblem, logo.title, logo.sub]) {
      const y = o.y
      o.setAlpha(0).setY(y - 20 * ui)
      scene.tweens.add({ targets: o, alpha: 1, y, duration: 420, ease: 'Back.easeOut' })
    }
    return 120
  }
  cam.fadeIn(900, 0, 0, 0)
  const parts = [logo.title, logo.sub]
  for (const o of parts) o.setAlpha(0).setScale(2.6)
  logo.emblem.setAlpha(0).setScale(0.4)
  logo.halo.setAlpha(0)
  const impact = 950
  scene.tweens.add({ targets: parts, alpha: 1, scale: 1, duration: 420, delay: impact - 420, ease: 'Cubic.easeIn' })
  scene.time.delayedCall(impact, () => {
    // Marked here, not up front: a resize restart during the fade-in must
    // replay the intro rather than skip it.
    introPlayed = true
    cam.shake(260, 0.008)
    cam.flash(220, 255, 220, 160, false)
    const x = logo.title.x
    const y = logo.title.y + logo.title.displayHeight * 0.3
    scene.add
      .particles(x, y, TEX.glow, {
        x: { min: -logo.title.displayWidth * 0.5, max: logo.title.displayWidth * 0.5 },
        speed: { min: 80 * ui, max: 420 * ui },
        angle: { min: -200, max: 20 },
        gravityY: 300 * ui,
        scale: { start: 0.25 * ui, end: 0.02 },
        alpha: { start: 0.8, end: 0 },
        tint: [0xf0c080, 0xd89a5a, 0xfff0c0],
        lifespan: { min: 600, max: 1400 },
        emitting: false,
      })
      .setDepth(11)
      .explode(110)
    scene.tweens.add({ targets: logo.halo, alpha: 0.3, duration: 600 })
    scene.tweens.add({ targets: logo.emblem, alpha: 1, scale: 1, duration: 600, delay: 120, ease: 'Back.easeOut' })
  })
  return impact + 200
}
