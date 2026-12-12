/**
 * Phaser side of the gilded Egyptian UI kit for secondary screens (levels,
 * missions, achievements, profile, settings, about, account, shop, name):
 * the living tomb-wall backdrop and the carved-gold screen title.
 *
 * The painted wall is cached per screen size; per frame only two torch
 * flames and a few dust motes move.
 */
import Phaser from 'phaser'
import { ANCIENT_FONT, GLYPH_FONT, GLYPHS } from './egyptMenu'
import { paintFlame } from './egyptPaint'
import { paintTombWall, tombTorches } from './gildedPaint'
import { reducedMotion } from './Fx'
import { TEX } from './textures'

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): string {
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
  if (!tex) return key
  paint(tex.getContext())
  tex.refresh()
  return key
}

/** Bronze wall sconce for the torches. 64×96 logical px. */
function paintSconce(ctx: CanvasRenderingContext2D): void {
  const g = ctx.createLinearGradient(8, 0, 56, 0)
  g.addColorStop(0, '#3a220c')
  g.addColorStop(0.55, '#e0a84a')
  g.addColorStop(1, '#4a2c0e')
  ctx.fillStyle = g
  ctx.strokeStyle = '#1a0c02'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(4, 10)
  ctx.lineTo(60, 10)
  ctx.lineTo(46, 34)
  ctx.lineTo(18, 34)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillRect(28, 34, 8, 44)
  ctx.strokeRect(28, 34, 8, 44)
  ctx.beginPath()
  ctx.arc(32, 82, 9, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#1a0c02'
  ctx.fillRect(10, 8, 44, 4)
}

/**
 * Tomb interior backdrop with two live torches and drifting dust.
 * Depth 0..2; screen content goes on top at depth >= 5.
 */
export function tombBackdrop(scene: Phaser.Scene, w: number, h: number, ui: number): void {
  const W = Math.round(w)
  const H = Math.round(h)
  const wall = canvasTexture(scene, `tomb_wall_${W}x${H}`, W, H, (c) => paintTombWall(c, W, H, GLYPH_FONT, GLYPHS))
  scene.add.image(0, 0, wall).setOrigin(0).setDepth(0)
  const flameKey = canvasTexture(scene, 'eg_flame', 64, 110, (c) => paintFlame(c, 64, 110))
  const sconceKey = canvasTexture(scene, 'tomb_sconce', 64, 96, paintSconce)
  const still = reducedMotion()
  const k = Math.max(0.6, ui)
  const halos: Phaser.GameObjects.Image[] = []

  for (const t of tombTorches(W, H)) {
    scene.add.image(t.x, t.y + 34 * k, sconceKey).setDisplaySize(44 * k, 66 * k).setDepth(1)
    const halo = scene.add
      .image(t.x, t.y, TEX.glow)
      .setDisplaySize(300 * k, 300 * k)
      .setTint(0xff7a1a)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.35)
      .setDepth(1.1)
    halos.push(halo)
    scene.add
      .image(t.x, t.y + 4 * k, TEX.glow)
      .setDisplaySize(46 * k, 56 * k)
      .setTint(0xfff0b0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.85)
      .setDepth(1.3)
    if (still) continue
    scene.add
      .particles(t.x, t.y + 8 * k, flameKey, {
        x: { min: -6 * k, max: 6 * k },
        speedY: { min: -60 * k, max: -110 * k },
        speedX: { min: -6 * k, max: 6 * k },
        scaleX: { start: 0.34 * k, end: 0.06 * k },
        scaleY: { start: 0.42 * k, end: 0.16 * k },
        alpha: { start: 0.5, end: 0 },
        tint: [0xffb43a, 0xff8a2a, 0xff5a1a],
        lifespan: { min: 340, max: 560 },
        frequency: 22,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(1.2)
    scene.add
      .particles(t.x, t.y, TEX.spark, {
        speedY: { min: -90 * k, max: -180 * k },
        speedX: { min: -30 * k, max: 30 * k },
        scale: { start: 0.18 * k, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [0xffe27a, 0xff8a2e],
        lifespan: 1300,
        frequency: 260,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(1.2)
  }

  if (still) return
  // Dust motes catching the torchlight.
  scene.add
    .particles(0, 0, TEX.glow, {
      x: { min: 0, max: W },
      y: { min: 0, max: H },
      speedX: { min: -6 * k, max: 6 * k },
      speedY: { min: -10 * k, max: 4 * k },
      scale: { min: 0.015 * k, max: 0.045 * k },
      alpha: { start: 0, end: 0, ease: (v: number) => Math.sin(v * Math.PI) * 4 },
      tint: 0xffd9a0,
      lifespan: 6000,
      frequency: 220,
      blendMode: Phaser.BlendModes.ADD,
    })
    .setDepth(2)

  // Torch flicker: two noisy sines per halo.
  const tick = (time: number): void => {
    halos.forEach((halo, i) => {
      const s = time / 1000 + i * 7.3
      halo.setAlpha(0.32 + Math.sin(s * 9.1) * 0.05 + Math.sin(s * 23.7) * 0.03)
    })
  }
  scene.events.on('update', tick)
  scene.events.once('shutdown', () => scene.events.off('update', tick))
}

/** Gives an existing title Text the carved-gold look of the main menu logo. */
export function gildTitle(text: Phaser.GameObjects.Text): Phaser.GameObjects.Text {
  const size = parseFloat(String(text.style.fontSize)) || 32
  text.setFontFamily(ANCIENT_FONT).setFontStyle('900')
  text.setStroke('#1a0c02', Math.max(3, size * 0.14))
  text.setShadow(0, size * 0.08, 'rgba(0,0,0,0.85)', size * 0.18, true, true)
  return applyGoldFill(text)
}

/** Vertical metallic gold fill on a Text (re-apply after setText). */
export function applyGoldFill(text: Phaser.GameObjects.Text): Phaser.GameObjects.Text {
  const grad = text.context.createLinearGradient(0, 0, 0, text.height)
  grad.addColorStop(0.15, '#fffbe6')
  grad.addColorStop(0.5, '#ffd25a')
  grad.addColorStop(0.85, '#c8801e')
  text.setFill(grad)
  return text
}
