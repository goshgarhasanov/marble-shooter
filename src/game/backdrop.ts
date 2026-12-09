import Phaser from 'phaser'
import { RS } from './dpr'
import { reducedMotion } from './Fx'
import type { Layout } from './layout'
import type { Theme } from './theme'
import { TEX } from './textures'

/**
 * Living background for the game screen.
 *
 * The floor texture (`drawBackground`) is static; this adds motion and light
 * on top of it: drifting aurora glows in the theme's colours, slowly turning
 * light rays behind the play field, rising bokeh lights and the occasional
 * shooting star.
 *
 * Everything here sits BELOW the track (depth < 3) and uses additive blending
 * on the floor only. The marbles ride inside the dark track channel, so a
 * brighter floor does not cost marble contrast.
 */

const RAYS_KEY = 'backdrop_rays'

function raysTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(RAYS_KEY)) return
  const size = 1024
  const tex = scene.textures.createCanvas(RAYS_KEY, size, size)
  if (!tex) return
  const ctx = tex.getContext()
  const c = size / 2

  // Soft wedges fading out from the centre.
  const fade = ctx.createRadialGradient(c, c, 0, c, c, c)
  fade.addColorStop(0, 'rgba(255,255,255,0.9)')
  fade.addColorStop(0.5, 'rgba(255,255,255,0.35)')
  fade.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = fade

  const count = 14
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const spread = (Math.PI / count) * (0.35 + (i % 3) * 0.18)
    ctx.beginPath()
    ctx.moveTo(c, c)
    ctx.arc(c, c, c, a - spread / 2, a + spread / 2)
    ctx.closePath()
    ctx.fill()
  }
  tex.refresh()
}

export function livelyBackdrop(scene: Phaser.Scene, l: Layout, theme: Theme): void {
  const reduced = reducedMotion()
  const { w, h } = l
  const big = Math.max(w, h)
  const colors = theme.nebula

  // --- Aurora: large coloured glows that wander and breathe.
  for (let i = 0; i < 4; i++) {
    const glow = scene.add
      .image(Phaser.Math.Between(0, w), Phaser.Math.Between(0, h), TEX.glow)
      .setDisplaySize(big * Phaser.Math.FloatBetween(0.7, 1.1), big * Phaser.Math.FloatBetween(0.5, 0.8))
      .setTint(colors[i % colors.length])
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.16)
      .setDepth(1)
    if (reduced) continue
    scene.tweens.add({
      targets: glow,
      x: glow.x + Phaser.Math.Between(-260, 260) * RS,
      y: glow.y + Phaser.Math.Between(-180, 180) * RS,
      alpha: { from: 0.1, to: 0.26 },
      angle: Phaser.Math.Between(-25, 25),
      duration: Phaser.Math.Between(7000, 12000),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      delay: i * 900,
    })
  }

  // --- Light rays turning slowly behind the play field.
  raysTexture(scene)
  const rays = scene.add
    .image(l.play.cx, l.play.cy, RAYS_KEY)
    .setDisplaySize(big * 1.6, big * 1.6)
    .setTint(theme.accent)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.07)
    .setDepth(1)
  if (!reduced) {
    scene.tweens.add({ targets: rays, angle: 360, duration: 140000, repeat: -1 })
    scene.tweens.add({
      targets: rays,
      alpha: 0.12,
      duration: 4200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
  }

  if (reduced) return

  // --- Bokeh: soft lights rising across the whole screen.
  scene.add
    .particles(0, 0, TEX.glow, {
      x: { min: 0, max: w },
      y: { min: 0, max: h },
      speedY: { min: -26 * RS, max: -8 * RS },
      speedX: { min: -10 * RS, max: 10 * RS },
      scale: { min: 0.08 * RS, max: 0.3 * RS },
      alpha: { values: [0, 0.45, 0.3, 0] },
      tint: [...colors, theme.accent],
      lifespan: { min: 6000, max: 11000 },
      frequency: 180,
      quantity: 1,
      maxAliveParticles: 70,
      blendMode: Phaser.BlendModes.ADD,
      advance: 9000,
    })
    .setDepth(2)

  themeAmbience(scene, w, h, theme)

  // --- Shooting stars every few seconds.
  const shoot = (): void => {
    if (!scene.sys.isActive()) return
    const fromLeft = Math.random() > 0.5
    const sx = fromLeft ? Phaser.Math.Between(-50, w * 0.4) : Phaser.Math.Between(w * 0.6, w + 50)
    const sy = Phaser.Math.Between(-30, h * 0.35)
    const dist = big * 0.45
    const angle = fromLeft ? Phaser.Math.FloatBetween(0.35, 0.7) : Math.PI - Phaser.Math.FloatBetween(0.35, 0.7)

    const star = scene.add
      .image(sx, sy, TEX.spark)
      .setDisplaySize(90 * RS, 5 * RS)
      .setRotation(angle)
      .setTint(0xffffff)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(2)
    scene.tweens.add({
      targets: star,
      x: sx + Math.cos(angle) * dist,
      y: sy + Math.sin(angle) * dist,
      alpha: { from: 0.95, to: 0 },
      duration: 900,
      ease: 'Quad.easeIn',
      onComplete: () => star.destroy(),
    })
    scene.time.delayedCall(Phaser.Math.Between(2500, 6500), shoot)
  }
  scene.time.delayedCall(1800, shoot)
}

/**
 * Theme-specific ambient particles: snow on ice, embers over the volcano,
 * fireflies in the jungle and at dusk, bubbles in the abyss, gold dust in
 * the temple. Same depth band as the bokeh, below the track.
 */
function themeAmbience(scene: Phaser.Scene, w: number, h: number, theme: Theme): void {
  const base = {
    blendMode: Phaser.BlendModes.ADD,
    maxAliveParticles: 60,
    advance: 6000,
  }
  let config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig
  let texture: string = TEX.spark

  switch (theme.id) {
    case 'ice':
      config = {
        ...base,
        x: { min: -40, max: w + 40 },
        y: -20,
        speedY: { min: 30 * RS, max: 70 * RS },
        speedX: { min: -25 * RS, max: 10 * RS },
        scale: { min: 0.12 * RS, max: 0.32 * RS },
        alpha: { start: 0.85, end: 0.2 },
        tint: [0xffffff, 0xdff4ff],
        lifespan: { min: (h / (50 * RS)) * 1000, max: (h / (30 * RS)) * 1000 },
        frequency: 90,
        maxAliveParticles: 120,
      }
      break
    case 'volcano':
      config = {
        ...base,
        x: { min: 0, max: w },
        y: h + 10,
        speedY: { min: -140 * RS, max: -60 * RS },
        speedX: { min: -30 * RS, max: 30 * RS },
        scale: { start: 0.3 * RS, end: 0 },
        alpha: { values: [0, 1, 0.6, 0] },
        tint: [0xff7a2b, 0xffb648, 0xd93b2b],
        lifespan: { min: 3000, max: 6000 },
        frequency: 70,
        maxAliveParticles: 90,
      }
      break
    case 'abyss':
      texture = TEX.ring
      config = {
        ...base,
        x: { min: 0, max: w },
        y: h + 20,
        speedY: { min: -60 * RS, max: -25 * RS },
        speedX: { min: -8 * RS, max: 8 * RS },
        scale: { min: 0.05 * RS, max: 0.14 * RS },
        alpha: { values: [0, 0.55, 0.4, 0] },
        tint: [0x66e8d8, 0x9fd8ff],
        lifespan: { min: 6000, max: 11000 },
        frequency: 260,
      }
      break
    case 'jungle':
    case 'dusk':
      texture = TEX.glow
      config = {
        ...base,
        x: { min: 0, max: w },
        y: { min: 0, max: h },
        speed: { min: 6 * RS, max: 26 * RS },
        angle: { min: 0, max: 360 },
        scale: { values: [0.02 * RS, 0.1 * RS, 0.04 * RS, 0.09 * RS, 0.02 * RS] },
        alpha: { values: [0, 1, 0.3, 1, 0] },
        tint: theme.id === 'jungle' ? [0xc8e07a, 0x8fd94a, 0xfff2a8] : [0xffc46b, 0xe0a05a],
        lifespan: { min: 4000, max: 8000 },
        frequency: 220,
        maxAliveParticles: 40,
      }
      break
    default:
      config = {
        ...base,
        x: { min: 0, max: w },
        y: { min: 0, max: h },
        speedY: { min: -10 * RS, max: 6 * RS },
        speedX: { min: 4 * RS, max: 18 * RS },
        scale: { min: 0.06 * RS, max: 0.16 * RS },
        alpha: { values: [0, 0.7, 0] },
        tint: [0xe2be60, 0xfff2a8],
        lifespan: { min: 5000, max: 9000 },
        frequency: 160,
      }
  }

  scene.add.particles(0, 0, texture, config).setDepth(2)
}
