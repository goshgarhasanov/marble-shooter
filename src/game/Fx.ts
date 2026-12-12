import Phaser from 'phaser'
import type { Vec2 } from '../core'
import { marbleColorOf } from './theme'
import { TEX } from './textures'
import { FONT } from './ui'

/**
 * The "game feel" layer. Never touches gameplay logic, only produces
 * feedback: sparks, flung marbles, shock rings, screen shake, score pops.
 *
 * In a marble shooter half the taste of the game is here: if the explosion
 * is not satisfying, the game feels dull however correct the mechanics are.
 *
 * Two rules shape this file:
 *  - NO effect generates a texture at runtime. Everything tints the
 *    spark/glow/ring/marble textures `textures.ts` painted once.
 *  - Short-lived objects are POOLED. Creating and destroying dozens of
 *    Image/Text objects per second triggered the garbage collector on
 *    low-end phones and dropped frames.
 */

/**
 * The `prefers-reduced-motion` query. `MediaQueryList` is live: `matches`
 * stays current even if the setting changes while the game is open, no
 * listener needed.
 *
 * Effects are not switched off but TONED DOWN: motion/shake/flash go, colour
 * and position information stay. Switching them off entirely would leave
 * the player without feedback.
 */
const motionQuery =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null

/** True when the OS asks for reduced motion (read live). */
export function reducedMotion(): boolean {
  return motionQuery?.matches ?? false
}

/** Pool cap: anything above peak concurrency would just sit in memory. */
const POOL_LIMIT = 64

/** Per-scene effects: particles, pooled images/texts, shakes and flashes. Render-only. */
export class Fx {
  private readonly bursts = new Map<number, Phaser.GameObjects.Particles.ParticleEmitter>()
  private readonly trail: Phaser.GameObjects.Particles.ParticleEmitter
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter
  private readonly embers: Phaser.GameObjects.Particles.ParticleEmitter

  // Short-lived object pools; see the file header.
  private readonly imagePool: Phaser.GameObjects.Image[] = []
  private readonly labelPool: Phaser.GameObjects.Text[] = []

  /** World scale: marble spacing relative to the reference 34 px. */
  private readonly k: number
  /** Slow, twinkling glitter left hanging after a match. */
  private readonly glitter: Phaser.GameObjects.Particles.ParticleEmitter

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly spacing: number,
  ) {
    const reduced = reducedMotion()
    const k = (this.k = spacing / 34)

    this.trail = scene.add
      .particles(0, 0, TEX.spark, {
        speed: { min: 6 * k, max: 40 * k },
        scale: { start: 0.6 * k, end: 0 },
        alpha: { start: 0.9, end: 0 },
        lifespan: 340,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(24)

    // Impact spark: white-hot core, fast and sharp.
    this.sparks = scene.add
      .particles(0, 0, TEX.spark, {
        speed: { min: 220 * k, max: 760 * k },
        angle: { min: 0, max: 360 },
        scale: { start: 0.6 * k, end: 0 },
        alpha: { start: 1, end: 0 },
        lifespan: { min: 160, max: 420 },
        gravityY: 520 * k,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(32)

    // Embers drifting in the air after an explosion.
    this.embers = scene.add
      .particles(0, 0, TEX.spark, {
        speed: { min: 30 * k, max: 140 * k },
        angle: { min: 0, max: 360 },
        scale: { start: 0.42 * k, end: 0 },
        alpha: { start: 0.95, end: 0 },
        lifespan: { min: 800, max: 1700 },
        gravityY: -40 * k,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(31)

    this.glitter = scene.add
      .particles(0, 0, TEX.spark, {
        speed: { min: 40 * k, max: 220 * k },
        angle: { min: 0, max: 360 },
        scale: { values: [0.05 * k, 0.4 * k, 0.12 * k, 0.32 * k, 0] },
        alpha: { values: [1, 0.4, 1, 0.5, 0] },
        lifespan: { min: 900, max: 1900 },
        gravityY: 60 * k,
        maxVelocityX: 400 * k,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(31)

    // With reduced motion particles live shorter: less flies around the
    // screen, but where the hit was is still visible.
    if (reduced) {
      this.sparks.lifespan = { min: 90, max: 180 }
      this.embers.lifespan = { min: 300, max: 600 }
    }

    scene.events.once('shutdown', () => {
      this.imagePool.length = 0
      this.labelPool.length = 0
      this.bursts.clear()
    })
  }

  // ------------------------------------------------------------------ havuz

  /**
   * Takes an Image from the pool. A pooled object keeps its OLD state, so
   * every property in use is reset here; a single forgotten property (e.g.
   * angle) becomes a hard-to-explain bug in the next effect.
   */
  private takeImage(texture: string, depth: number): Phaser.GameObjects.Image {
    const img = this.imagePool.pop() ?? this.scene.add.image(0, 0, texture)
    return img
      .setTexture(texture)
      .setActive(true)
      .setVisible(true)
      .setDepth(depth)
      .setAngle(0)
      .setAlpha(1)
      .setScale(1)
      .setBlendMode(Phaser.BlendModes.NORMAL)
      .clearTint()
  }

  private freeImage(img: Phaser.GameObjects.Image): void {
    img.setActive(false).setVisible(false)
    if (this.imagePool.length < POOL_LIMIT) this.imagePool.push(img)
    else img.destroy()
  }

  private takeLabel(): Phaser.GameObjects.Text {
    const label = this.labelPool.pop()
    if (label) return label.setActive(true).setVisible(true).setAngle(0).setAlpha(1)
    return this.scene.add.text(0, 0, '', { fontFamily: FONT }).setOrigin(0.5)
  }

  private freeLabel(label: Phaser.GameObjects.Text): void {
    label.setActive(false).setVisible(false)
    if (this.labelPool.length < 24) this.labelPool.push(label)
    else label.destroy()
  }

  /**
   * Effect colours must go through the colour-blind palette too.
   *
   * The marble texture is translated when drawn (`textures.drawMarble`), but
   * tints and the camera flash used the raw colour id: in colour-blind mode
   * the explosion's colour did not match the popped marble's colour.
   */
  private burstFor(color: number): Phaser.GameObjects.Particles.ParticleEmitter {
    let emitter = this.bursts.get(color)
    if (emitter) return emitter

    emitter = this.scene.add
      .particles(0, 0, TEX.spark, {
        speed: { min: 90 * this.k, max: 520 * this.k },
        angle: { min: 0, max: 360 },
        scale: { start: 1.15 * this.k, end: 0 },
        alpha: { start: 1, end: 0 },
        lifespan: { min: 320, max: 900 },
        gravityY: 340 * this.k,
        blendMode: Phaser.BlendModes.ADD,
        tint: marbleColorOf(color),
        emitting: false,
      })
      .setDepth(30)

    this.bursts.set(color, emitter)
    return emitter
  }

  // ------------------------------------------------------------------ effects

  /**
   * The moment a shot touches the chain: a white spark spray + coloured embers.
   * Short but hard; this is what gives the hit its feeling of "contact".
   */
  impactSparks(x: number, y: number, color: number): void {
    const reduced = reducedMotion()

    this.sparks.setParticleTint(0xffffff)
    this.sparks.explode(reduced ? 5 : 10, x, y)

    this.embers.setParticleTint(marbleColorOf(color))
    this.embers.explode(reduced ? 3 : 6, x, y)

    // White flash: so the "I hit" signal is BRIGHTNESS, not COLOUR, for
    // colour-blind players too, it is always white.
    const flash = this.takeImage(TEX.glow, 33)
    flash
      .setPosition(x, y)
      .setDisplaySize(this.spacing * 2.4, this.spacing * 2.4)
      .setTint(0xffffff)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.9)

    this.scene.tweens.add({
      targets: flash,
      alpha: 0,
      scaleX: flash.scaleX * 1.7,
      scaleY: flash.scaleY * 1.7,
      duration: 190,
      ease: 'Quad.easeOut',
      onComplete: () => this.freeImage(flash),
    })

    if (!reduced) this.scene.cameras.main.shake(60, 0.0022)
  }

  /**
   * Explosion. Marbles do not just vanish; they fly outwards and fade
   * spinning. Disappearing at once made the game look cheap.
   *
   * Readability comes through three channels at once: the colour itself, a
   * white core flash and rings expanding outwards. A colour-blind player who
   * loses the colour channel still has motion and brightness.
   */
  matchExplosion(positions: Vec2[], color: number, combo: number): void {
    const reduced = reducedMotion()
    const k = this.k
    const center = positions[Math.floor(positions.length / 2)]
    const burst = this.burstFor(color)
    const tint = marbleColorOf(color)
    const power = 1 + Math.min(combo, 6) * 0.22

    for (const pos of positions) {
      // Each marble flashes in its own colour as it bursts.
      const pop = this.takeImage(TEX.glow, 27)
      pop
        .setPosition(pos.x, pos.y)
        .setDisplaySize(this.spacing * 2.6, this.spacing * 2.6)
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(1)
      this.scene.tweens.add({
        targets: pop,
        alpha: 0,
        scaleX: pop.scaleX * 1.9,
        scaleY: pop.scaleY * 1.9,
        duration: 340,
        ease: 'Cubic.easeOut',
        onComplete: () => this.freeImage(pop),
      })

      const shard = this.takeImage(TEX.marble(color), 28)
      shard.setPosition(pos.x, pos.y).setDisplaySize(this.spacing, this.spacing)

      const angle =
        Math.atan2(pos.y - center.y, pos.x - center.x) + Phaser.Math.FloatBetween(-0.6, 0.6)
      const distance = reduced ? 0 : Phaser.Math.Between(80, 220) * k * power

      this.scene.tweens.add({
        targets: shard,
        x: pos.x + Math.cos(angle) * distance,
        y: pos.y + Math.sin(angle) * distance + (reduced ? 0 : 70 * k),
        angle: reduced ? 0 : Phaser.Math.Between(-420, 420),
        scaleX: shard.scaleX * 0.15,
        scaleY: shard.scaleY * 0.15,
        alpha: 0,
        duration: reduced ? 220 : Phaser.Math.Between(420, 700),
        ease: 'Quad.easeIn',
        onComplete: () => this.freeImage(shard),
      })

      burst.explode(reduced ? 4 : 12, pos.x, pos.y)
    }

    this.sparks.setParticleTint(0xffffff)
    this.sparks.explode((reduced ? 8 : 18) + combo * (reduced ? 2 : 6), center.x, center.y)
    this.embers.setParticleTint(tint)
    this.embers.explode((reduced ? 6 : 16) + combo * 4, center.x, center.y)
    if (!reduced) {
      this.glitter.setParticleTint(0xffffff)
      this.glitter.explode(10 + combo * 4, center.x, center.y)
      this.glitter.setParticleTint(tint)
      this.glitter.explode(14 + combo * 5, center.x, center.y)
    }

    // Big coloured bloom under a white-hot core.
    const bloom = this.takeImage(TEX.glow, 26)
    bloom
      .setPosition(center.x, center.y)
      .setDisplaySize(this.spacing * 5 * power, this.spacing * 5 * power)
      .setTint(tint)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.85)
    this.scene.tweens.add({
      targets: bloom,
      alpha: 0,
      scaleX: bloom.scaleX * 1.8,
      scaleY: bloom.scaleY * 1.8,
      duration: 520 + combo * 60,
      ease: 'Cubic.easeOut',
      onComplete: () => this.freeImage(bloom),
    })

    const core = this.takeImage(TEX.glow, 33)
    core
      .setPosition(center.x, center.y)
      .setDisplaySize(this.spacing * 3.2, this.spacing * 3.2)
      .setTint(0xffffff)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(1)
    this.scene.tweens.add({
      targets: core,
      alpha: 0,
      scaleX: core.scaleX * (2.2 + combo * 0.3),
      scaleY: core.scaleY * (2.2 + combo * 0.3),
      duration: 280 + combo * 40,
      ease: 'Cubic.easeOut',
      onComplete: () => this.freeImage(core),
    })

    // Light streaks shooting out from the centre.
    if (!reduced) {
      const streaks = 8 + Math.min(combo, 6) * 2
      const offset = Math.random() * Math.PI * 2
      for (let i = 0; i < streaks; i++) {
        const a = offset + (i / streaks) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.15, 0.15)
        const len = Phaser.Math.FloatBetween(1.6, 2.6) * this.spacing * power
        const streak = this.takeImage(TEX.spark, 32)
        streak
          .setPosition(center.x, center.y)
          .setDisplaySize(len, this.spacing * 0.22)
          .setRotation(a)
          .setTint(i % 2 === 0 ? 0xffffff : tint)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(1)
        const reach = Phaser.Math.FloatBetween(2.2, 3.6) * this.spacing * power
        this.scene.tweens.add({
          targets: streak,
          x: center.x + Math.cos(a) * reach,
          y: center.y + Math.sin(a) * reach,
          scaleY: 0,
          alpha: 0,
          duration: Phaser.Math.Between(260, 420),
          ease: 'Quad.easeOut',
          onComplete: () => this.freeImage(streak),
        })
      }
    }

    // Rings, staggered: one ring says "pop", several say "big pop".
    this.shockRing(center.x, center.y, color, 1 + combo * 0.22)
    this.scene.time.delayedCall(80, () =>
      this.shockRing(center.x, center.y, 0xffffff, 0.75 + combo * 0.18),
    )
    if (combo >= 2) {
      this.scene.time.delayedCall(170, () =>
        this.shockRing(center.x, center.y, color, 1.5 + combo * 0.25),
      )
    }

    if (reduced) return

    // Combo light pulse: a big coloured light swells over the board around
    // the burst and fades, so chains visibly light up the scene.
    if (combo >= 2) {
      const light = this.takeImage(TEX.glow, 7)
      const reach = this.spacing * (9 + Math.min(combo, 6) * 2.5)
      light
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(tint)
        .setPosition(center.x, center.y)
        .setDisplaySize(reach * 0.5, reach * 0.5)
        .setAlpha(0.2 + Math.min(combo, 6) * 0.06)
      this.scene.tweens.add({
        targets: light,
        scaleX: light.scaleX * 2,
        scaleY: light.scaleY * 2,
        alpha: 0,
        duration: 520 + combo * 70,
        ease: 'Sine.easeOut',
        onComplete: () => this.freeImage(light),
      })
    }

    // Shake, hit-stop and the screen flash come from the juice layer
    // (juice/Juice.ts), which reacts to the 'match' event.
  }

  /**
   * Lightning power: jagged bolts from the struck marble to every marble of
   * the same colour, each target bursting as the bolt lands.
   */
  lightning(from: Vec2, targets: Vec2[], color: number): void {
    const tint = marbleColorOf(color)
    const g = this.scene.add.graphics().setDepth(34).setBlendMode(Phaser.BlendModes.ADD)
    const jag = this.spacing * 0.45
    const bolt = (a: Vec2, b: Vec2, width: number, c: number, alpha: number): void => {
      g.lineStyle(width, c, alpha)
      g.beginPath()
      g.moveTo(a.x, a.y)
      const steps = Math.max(3, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / (this.spacing * 0.9)))
      for (let i = 1; i < steps; i++) {
        const t = i / steps
        g.lineTo(
          a.x + (b.x - a.x) * t + Phaser.Math.FloatBetween(-jag, jag),
          a.y + (b.y - a.y) * t + Phaser.Math.FloatBetween(-jag, jag),
        )
      }
      g.lineTo(b.x, b.y)
      g.strokePath()
    }
    for (const p of targets) {
      bolt(from, p, this.spacing * 0.28, tint, 0.55)
      bolt(from, p, this.spacing * 0.1, 0xffffff, 1)
    }
    this.scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: 420,
      ease: 'Quad.easeIn',
      onComplete: () => g.destroy(),
    })
    // Burst every target, then one big blast at the origin.
    targets.forEach((p, i) => {
      this.scene.time.delayedCall(Math.min(i * 25, 300), () => this.matchExplosion([p], color, 1))
    })
    this.shockRing(from.x, from.y, 0xffffff, 2)
    if (!reducedMotion()) {
      const c = Phaser.Display.Color.IntegerToColor(tint)
      this.scene.cameras.main.flash(140, c.red, c.green, c.blue, false)
    }
  }

  shockRing(x: number, y: number, color: number, scale = 1): void {
    const ring = this.takeImage(TEX.ring, 29)
    ring
      .setPosition(x, y)
      .setTint(marbleColorOf(color))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.18 * this.k)
      .setAlpha(1)

    this.scene.tweens.add({
      targets: ring,
      scale: 1.35 * scale * this.k,
      alpha: 0,
      duration: reducedMotion() ? 260 : 520,
      ease: 'Cubic.easeOut',
      onComplete: () => this.freeImage(ring),
    })
  }

  /**
   * The trail a shot leaves behind. A white core goes in the middle of the
   * coloured trail, so on dark floors and under colour blindness the trail
   * does not rely on colour alone.
   */
  trailAt(x: number, y: number, color: number): void {
    this.trail.setParticleTint(marbleColorOf(color))
    this.trail.emitParticleAt(x, y, 1)
    if (Math.random() < 0.34) {
      this.trail.setParticleTint(0xffffff)
      this.trail.emitParticleAt(x, y, 1)
    }
  }

  /** Score/combo text that rises and fades. */
  popup(x: number, y: number, text: string, color: number, size = 30): void {
    const reduced = reducedMotion()
    const label = this.takeLabel()
    label
      .setPosition(x, y)
      .setText(text)
      .setStyle({
        fontFamily: FONT,
        fontSize: `${Math.round(size)}px`,
        fontStyle: 'bold',
        color: Phaser.Display.Color.IntegerToColor(color).rgba,
        stroke: '#000000',
        strokeThickness: Math.max(4 * this.k, size * 0.18),
      })
      .setOrigin(0.5)
      .setDepth(40)
      .setScale(reduced ? 1 : 0.5)

    if (!reduced) {
      this.scene.tweens.add({ targets: label, scale: 1, duration: 180, ease: 'Back.easeOut' })
    }
    this.scene.tweens.add({
      targets: label,
      y: y - (reduced ? 24 : 70) * this.k,
      alpha: 0,
      duration: reduced ? 520 : 900,
      delay: 160,
      ease: 'Cubic.easeIn',
      onComplete: () => this.freeLabel(label),
    })
  }
}
