/**
 * Hero power visuals. Everything here is cosmetic: the rules live in
 * src/core/powers and never wait for an animation. Visual randomness may
 * use Math.random (it never feeds back into the game).
 *
 * One cast = the hero's "super move" (scale punch, flash, rings, the power's
 * name) + the power's own effect (jaws, shockwaves, flames, sand, ...).
 */
import Phaser from 'phaser'
import type { Vec2 } from '../core'
import type { PowerId, ShotMod } from '../core/powers'
import type { Fx } from './Fx'
import { TEX } from './textures'
import { marbleColorOf } from './theme'
import { FONT } from './ui'

const TAU = Math.PI * 2

/** Signature colours of each power (effects, banner, HUD ring). */
export const POWER_COLOR: Record<PowerId, number> = {
  colorPick: 0x7dff9a,
  slowdown: 0x5fe0c8,
  bankShot: 0x8fdcff,
  rapidFire: 0xff8fc8,
  foresight: 0xffc46b,
  stash: 0xff9ad5,
  pickpocket: 0xffc23a,
  pounce: 0xffb05a,
  dam: 0x9fe4ff,
  wildcard: 0x7dffb0,
  venom: 0x5dff6a,
  bombMarble: 0xff7a2a,
  doubleShot: 0xc77dff,
  chomp: 0x6fe09a,
  roar: 0xffc23a,
  colorPurge: 0xf6b8ff,
  lockOn: 0x45f0ff,
  foxFire: 0x8f7dff,
  fireBreath: 0xff6a1f,
  fireShot: 0xff5a1f,
  judgement: 0xffd24a,
  riddle: 0xf2d28a,
  sandstorm: 0xe8c27a,
}

// ------------------------------------------------------------ textures

function canvasTex(scene: Phaser.Scene, key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): string {
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, w, h)
  const ctx = tex?.getContext()
  if (tex && ctx) {
    paint(ctx)
    tex.refresh()
  }
  return key
}

/** Soft teardrop flame, white-hot core (tinted per use). */
function flameTex(scene: Phaser.Scene): string {
  return canvasTex(scene, 'pw_flame', 64, 96, (ctx) => {
    const g = ctx.createRadialGradient(32, 62, 2, 32, 56, 40)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, 'rgba(255,236,200,0.95)')
    g.addColorStop(0.7, 'rgba(255,170,90,0.55)')
    g.addColorStop(1, 'rgba(255,120,40,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(32, 4)
    ctx.bezierCurveTo(46, 30, 60, 48, 58, 66)
    ctx.bezierCurveTo(56, 86, 8, 86, 6, 66)
    ctx.bezierCurveTo(4, 48, 18, 30, 32, 4)
    ctx.fill()
  })
}

/** Sand / dust grain. */
function grainTex(scene: Phaser.Scene): string {
  return canvasTex(scene, 'pw_grain', 16, 16, (ctx) => {
    const g = ctx.createRadialGradient(8, 8, 0, 8, 8, 8)
    g.addColorStop(0, 'rgba(255,245,220,1)')
    g.addColorStop(1, 'rgba(255,230,180,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 16, 16)
  })
}

/** Golden ankh (Anubis). */
function ankhTex(scene: Phaser.Scene): string {
  return canvasTex(scene, 'pw_ankh', 128, 160, (ctx) => {
    ctx.translate(64, 76)
    ctx.lineCap = 'round'
    ctx.shadowColor = '#ffcf40'
    ctx.shadowBlur = 18
    for (const [w, c] of [[22, '#8a5a10'], [14, '#ffd24a'], [5, '#fff3c0']] as const) {
      ctx.strokeStyle = c
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.ellipse(0, -36, 22, 30, 0, 0, TAU)
      ctx.moveTo(0, -6)
      ctx.lineTo(0, 70)
      ctx.moveTo(-40, 8)
      ctx.lineTo(40, 8)
      ctx.stroke()
    }
  })
}

/** Lock-on reticle. */
function reticleTex(scene: Phaser.Scene): string {
  return canvasTex(scene, 'pw_reticle', 96, 96, (ctx) => {
    ctx.translate(48, 48)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(0, 0, 32, 0, TAU)
    ctx.stroke()
    ctx.lineWidth = 5
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2)
      ctx.beginPath()
      ctx.moveTo(0, -44)
      ctx.lineTo(0, -22)
      ctx.stroke()
    }
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(0, 0, 4, 0, TAU)
    ctx.fill()
  })
}

/** Three claw slashes. */
function clawTex(scene: Phaser.Scene): string {
  return canvasTex(scene, 'pw_claw', 128, 128, (ctx) => {
    ctx.lineCap = 'round'
    for (let i = -1; i <= 1; i++) {
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'
      ctx.lineWidth = 9 - Math.abs(i) * 2
      ctx.beginPath()
      ctx.moveTo(28 + i * 26, 14)
      ctx.quadraticCurveTo(64 + i * 22, 64, 98 + i * 18, 116)
      ctx.stroke()
    }
  })
}

/** One crocodile jaw (upper; the lower one is flipped), teeth inward. */
function jawTex(scene: Phaser.Scene): string {
  return canvasTex(scene, 'pw_jaw', 256, 96, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 96)
    g.addColorStop(0, '#1f5a35')
    g.addColorStop(0.7, '#3fa860')
    g.addColorStop(1, '#2c7a46')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(4, 70)
    ctx.quadraticCurveTo(20, 8, 128, 6)
    ctx.quadraticCurveTo(236, 8, 252, 70)
    ctx.lineTo(4, 70)
    ctx.fill()
    // Scales.
    ctx.fillStyle = 'rgba(15,50,28,0.55)'
    for (let x = 40; x < 220; x += 26) {
      ctx.beginPath()
      ctx.ellipse(x, 34, 9, 6, 0, 0, TAU)
      ctx.fill()
    }
    // Teeth.
    ctx.fillStyle = '#fffbe8'
    for (let x = 14; x < 244; x += 19) {
      ctx.beginPath()
      ctx.moveTo(x, 68)
      ctx.lineTo(x + 9, 68)
      ctx.lineTo(x + 4.5, 94)
      ctx.fill()
    }
  })
}

/** A wooden dam wall: planks with a light rim. */
function damTex(scene: Phaser.Scene): string {
  return canvasTex(scene, 'pw_dam', 64, 192, (ctx) => {
    for (let i = 0; i < 3; i++) {
      const x = 4 + i * 19
      const g = ctx.createLinearGradient(x, 0, x + 18, 0)
      g.addColorStop(0, '#6b4220')
      g.addColorStop(0.5, '#b07a42')
      g.addColorStop(1, '#5a361a')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.roundRect(x, 6 + (i % 2) * 6, 17, 178 - (i % 2) * 8, 7)
      ctx.fill()
    }
    ctx.strokeStyle = 'rgba(200,240,255,0.9)'
    ctx.lineWidth = 3
    ctx.strokeRect(2, 2, 60, 188)
  })
}

// ------------------------------------------------------------ the effects

export interface HeroRef {
  x: number
  y: number
  body: Phaser.GameObjects.Image
  mouth(): Vec2
  /** Hero signature colour (shop item colour). */
  color: number
}

/**
 * Plays power visuals in a scene. Shared by the game (HeroPowers) and the
 * shop's TRY ON stage.
 */
export class PowerFx {
  private readonly k: number
  private readonly reduced: boolean

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly fx: Fx | null,
    private readonly spacing: number,
    reduced: boolean,
    /** Container the effects live in (shop overlay), or null for the scene. */
    private readonly layer: Phaser.GameObjects.Container | null = null,
  ) {
    this.k = spacing / 34
    this.reduced = reduced
    flameTex(scene)
    grainTex(scene)
  }

  private add<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.layer?.add(obj)
    return obj
  }

  private img(x: number, y: number, key: string, depth = 35): Phaser.GameObjects.Image {
    return this.add(this.scene.add.image(x, y, key).setDepth(depth))
  }

  private glow(x: number, y: number, size: number, color: number, alpha = 0.9, depth = 35): Phaser.GameObjects.Image {
    return this.img(x, y, TEX.glow, depth).setDisplaySize(size, size).setTint(color).setBlendMode(Phaser.BlendModes.ADD).setAlpha(alpha)
  }

  private ring(x: number, y: number, color: number, to: number, duration = 600, from = 0.1, depth = 34): void {
    const r = this.img(x, y, TEX.ring, depth).setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(from * this.k)
    // On the small TRY ON stage the big shockwaves stay inside the panel.
    const end = this.layer ? Math.min(to, 2.2) : to
    this.scene.tweens.add({
      targets: r,
      scale: end * this.k,
      alpha: 0,
      duration: this.reduced ? duration * 0.5 : duration,
      ease: 'Cubic.easeOut',
      onComplete: () => r.destroy(),
    })
  }

  private shake(ms: number, intensity: number): void {
    if (!this.reduced && !this.layer) this.scene.cameras.main.shake(ms, intensity)
  }

  /** A soft full-screen wash of colour (a camera flash is too harsh at full alpha). */
  private flash(color: number, ms = 180, peak = 0.3): void {
    if (this.reduced || this.layer) return
    const cam = this.scene.cameras.main
    const r = this.scene.add.rectangle(cam.width / 2, cam.height / 2, cam.width * 1.2, cam.height * 1.2, color, peak).setDepth(58).setScrollFactor(0).setBlendMode(Phaser.BlendModes.ADD)
    this.scene.tweens.add({ targets: r, fillAlpha: 0, duration: ms * 2, ease: 'Quad.easeOut', onComplete: () => r.destroy() })
  }

  /** A burst of tinted sparks at a point. */
  private sparks(x: number, y: number, color: number, n: number, speed = 1, key: string = TEX.spark, lifespan = 700): void {
    const e = this.add(
      this.scene.add.particles(x, y, key, {
        speed: { min: 80 * this.k * speed, max: 420 * this.k * speed },
        angle: { min: 0, max: 360 },
        scale: { start: 0.55 * this.k, end: 0 },
        alpha: { start: 1, end: 0 },
        lifespan: { min: lifespan * 0.5, max: lifespan },
        tint: color,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      }),
    ).setDepth(36)
    e.explode(this.reduced ? Math.ceil(n / 3) : n)
    this.scene.time.delayedCall(lifespan + 100, () => e.destroy())
  }

  /** A travelling glowing orb from `a` to `b` (wisps, beams' heads). */
  private orb(a: Vec2, b: Vec2, color: number, ms: number, size = 1, arc = 0, done?: () => void): void {
    const o = this.glow(a.x, a.y, this.spacing * 1.6 * size, color, 1, 37)
    const core = this.glow(a.x, a.y, this.spacing * 0.7 * size, 0xffffff, 1, 38)
    const trail = this.add(
      this.scene.add.particles(0, 0, TEX.spark, {
        follow: o,
        speed: { min: 5, max: 40 * this.k },
        scale: { start: 0.5 * this.k * size, end: 0 },
        alpha: { start: 0.9, end: 0 },
        lifespan: 380,
        tint: color,
        blendMode: Phaser.BlendModes.ADD,
        frequency: 16,
      }),
    ).setDepth(36)
    const mid = { x: (a.x + b.x) / 2 - (b.y - a.y) * arc, y: (a.y + b.y) / 2 + (b.x - a.x) * arc }
    const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(a.x, a.y), new Phaser.Math.Vector2(mid.x, mid.y), new Phaser.Math.Vector2(b.x, b.y))
    const state = { t: 0 }
    this.scene.tweens.add({
      targets: state,
      t: 1,
      duration: ms,
      ease: 'Sine.easeIn',
      onUpdate: () => {
        const p = curve.getPoint(state.t)
        o.setPosition(p.x, p.y)
        core.setPosition(p.x, p.y)
      },
      onComplete: () => {
        o.destroy()
        core.destroy()
        trail.stop()
        this.scene.time.delayedCall(420, () => trail.destroy())
        done?.()
      },
    })
  }

  private beam(a: Vec2, b: Vec2, color: number, width: number, ms = 320): void {
    const g = this.add(this.scene.add.graphics().setDepth(34).setBlendMode(Phaser.BlendModes.ADD))
    g.lineStyle(width * 2.4 * this.k, color, 0.35)
    g.lineBetween(a.x, a.y, b.x, b.y)
    g.lineStyle(width * this.k, 0xffffff, 0.95)
    g.lineBetween(a.x, a.y, b.x, b.y)
    this.scene.tweens.add({ targets: g, alpha: 0, duration: ms, ease: 'Quad.easeIn', onComplete: () => g.destroy() })
  }

  /** Big centred shout ("ROAR!"), in the power's colour. */
  shout(text: string, color: number, x: number, y: number, size: number): void {
    const css = Phaser.Display.Color.IntegerToColor(color).rgba
    const label = this.add(
      this.scene.add
        .text(x, y, text, {
          fontFamily: FONT,
          fontSize: `${Math.round(size)}px`,
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#000000',
          strokeThickness: Math.max(4, size * 0.16),
          shadow: { offsetX: 0, offsetY: 0, color: css, blur: size * 0.5, fill: true, stroke: true },
        })
        .setOrigin(0.5)
        .setDepth(60)
        .setScale(this.reduced ? 1 : 2.2)
        .setAlpha(0),
    )
    this.scene.tweens.add({ targets: label, scale: 1, alpha: 1, duration: this.reduced ? 1 : 260, ease: 'Back.easeOut' })
    this.scene.tweens.add({
      targets: label,
      y: y - size * 0.8,
      alpha: 0,
      delay: 900,
      duration: 500,
      ease: 'Quad.easeIn',
      onComplete: () => label.destroy(),
    })
  }

  /**
   * The hero's super move: crouch-and-spring scale punch, a flash of its
   * colour, two shockwave rings and a spray of sparks; the screen dims for
   * a beat so the move reads.
   */
  heroCast(hero: HeroRef, power: PowerId): void {
    const color = POWER_COLOR[power]
    const body = hero.body
    const sx = body.scaleX
    const sy = body.scaleY
    if (!this.reduced) {
      this.scene.tweens.killTweensOf(body)
      this.scene.tweens.chain({
        targets: body,
        tweens: [
          { scaleX: sx * 1.12, scaleY: sy * 0.82, duration: 90, ease: 'Quad.easeOut' },
          { scaleX: sx * 0.9, scaleY: sy * 1.28, duration: 140, ease: 'Back.easeOut' },
          { scaleX: sx, scaleY: sy, duration: 260, ease: 'Bounce.easeOut' },
        ],
        onComplete: () => {
          // Restore the idle breathing the shooter set up.
          this.scene.tweens.add({ targets: body, scaleX: { from: sx * 0.985, to: sx * 1.025 }, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
        },
      })
    }
    const size = body.displayWidth
    const halo = this.glow(hero.x, hero.y, size * 1.2, color, 1, 17)
    this.scene.tweens.add({ targets: halo, displayWidth: size * 3.2, displayHeight: size * 3.2, alpha: 0, duration: 700, ease: 'Cubic.easeOut', onComplete: () => halo.destroy() })
    this.ring(hero.x, hero.y, color, 2.6, 650)
    this.scene.time.delayedCall(110, () => this.ring(hero.x, hero.y, 0xffffff, 1.8, 500))
    this.sparks(hero.x, hero.y, color, 28, 1.2)
    if (!this.layer && !this.reduced) {
      const cam = this.scene.cameras.main
      const dim = this.scene.add.rectangle(cam.width / 2, cam.height / 2, cam.width * 1.2, cam.height * 1.2, 0x000000, 0).setDepth(16).setScrollFactor(0)
      this.scene.tweens.add({ targets: dim, fillAlpha: 0.32, duration: 120, yoyo: true, hold: 260, onComplete: () => dim.destroy() })
      cam.zoomTo(1.035, 110, 'Quad.easeOut', true)
      this.scene.time.delayedCall(140, () => cam.zoomTo(1, 380, 'Back.easeOut', true))
    }
  }

  // ------------------------------------------------------------ per power

  /** Frog / Sphinx: a beam from the mouth to the chosen colour. */
  colorBeam(hero: HeroRef, target: Vec2 | undefined, color: number): void {
    const m = hero.mouth()
    const tint = marbleColorOf(color)
    if (target) {
      this.beam(m, target, tint, 6)
      this.sparks(target.x, target.y, tint, 14)
    }
    this.ring(m.x, m.y, tint, 1.2, 420)
    this.sparks(m.x, m.y, tint, 18, 0.7)
  }

  /** Turtle: green-teal time ripples out of the hero for the duration. */
  slowdown(hero: HeroRef, ms: number): void {
    this.overlay(0x2fd0b0, 0.1, ms)
    const every = this.reduced ? 1200 : 520
    this.repeat(ms, every, () => this.ring(hero.x, hero.y, 0x5fe0c8, 5.5, 1600, 0.4, 8))
  }

  /** Panda: a wooden dam springs up in front of every chain. */
  dam(fronts: Array<{ at: Vec2; angle: number }>, ms: number): void {
    const key = damTex(this.scene)
    for (const f of fronts) {
      const wall = this.img(f.at.x, f.at.y, key, 26).setRotation(f.angle).setDisplaySize(this.spacing * 0.7, this.spacing * 2.4).setAlpha(0)
      const sy = wall.scaleY
      wall.setScale(wall.scaleX, 0)
      this.scene.tweens.add({ targets: wall, scaleY: sy, alpha: 1, duration: 260, ease: 'Back.easeOut' })
      this.scene.tweens.add({ targets: wall, alpha: 0, delay: ms - 300, duration: 300, onComplete: () => wall.destroy() })
      const cold = this.glow(f.at.x, f.at.y, this.spacing * 3.4, 0x9fe4ff, 0.45, 25)
      this.scene.tweens.add({ targets: cold, alpha: 0.2, duration: 600, yoyo: true, repeat: Math.max(0, Math.floor(ms / 1200) - 1), onComplete: () => cold.destroy() })
      this.sparks(f.at.x, f.at.y, 0xd0f4ff, 22, 0.8)
    }
    this.shake(160, 0.006)
  }

  /** Penguin: the screen edges glow icy (they now bounce shots). */
  bankShot(w: number, h: number, ms: number): void {
    const t = 6 * this.k
    const g = this.add(this.scene.add.graphics().setDepth(45).setBlendMode(Phaser.BlendModes.ADD))
    g.lineStyle(t * 3, 0x3fb8ff, 0.25)
    g.strokeRect(t, t, w - t * 2, h - t * 2)
    g.lineStyle(t * 0.6, 0xd9f6ff, 0.9)
    g.strokeRect(t, t, w - t * 2, h - t * 2)
    g.setAlpha(0)
    this.scene.tweens.add({ targets: g, alpha: 1, duration: 200 })
    this.scene.tweens.add({ targets: g, alpha: 0.45, delay: 200, duration: 700, yoyo: true, repeat: Math.max(0, Math.floor((ms - 600) / 1400)) })
    this.scene.time.delayedCall(ms, () => this.scene.tweens.add({ targets: g, alpha: 0, duration: 300, onComplete: () => g.destroy() }))
  }

  /** Bunny: pink speed streaks fly off the hero while rapid fire lasts. */
  rapidFire(hero: HeroRef, ms: number): void {
    const e = this.add(
      this.scene.add.particles(hero.x, hero.y, TEX.spark, {
        speed: { min: 300 * this.k, max: 620 * this.k },
        angle: { min: 0, max: 360 },
        scaleX: { start: 1.6 * this.k, end: 0 },
        scaleY: { start: 0.18 * this.k, end: 0 },
        alpha: { start: 0.9, end: 0 },
        lifespan: 360,
        tint: [0xff8fc8, 0xffffff, 0xffc6e3],
        blendMode: Phaser.BlendModes.ADD,
        frequency: this.reduced ? 120 : 30,
        emitCallback: (p: Phaser.GameObjects.Particles.Particle) => {
          p.rotation = Math.atan2(p.velocityY, p.velocityX)
        },
      }),
    ).setDepth(17)
    this.scene.time.delayedCall(ms, () => {
      e.stop()
      this.scene.time.delayedCall(400, () => e.destroy())
    })
  }

  /** Owl: golden eye-glow and a glint. */
  foresight(hero: HeroRef): void {
    const a = this.glow(hero.x, hero.y - hero.body.displayHeight * 0.05, hero.body.displayWidth * 1.4, 0xffc46b, 0.9, 21)
    this.scene.tweens.add({ targets: a, alpha: 0, scale: a.scale * 1.6, duration: 800, onComplete: () => a.destroy() })
  }

  /** Axolotl: a bubble carries a marble between the mouth and the slot. */
  stash(from: Vec2, to: Vec2, color: number): void {
    const m = this.img(from.x, from.y, TEX.marble(color), 39).setDisplaySize(this.spacing, this.spacing)
    const bubble = this.glow(from.x, from.y, this.spacing * 1.8, 0xff9ad5, 0.6, 38)
    this.scene.tweens.add({
      targets: [m, bubble],
      x: to.x,
      y: to.y,
      duration: 360,
      ease: 'Cubic.easeInOut',
      onComplete: () => {
        m.destroy()
        bubble.destroy()
        this.ring(to.x, to.y, 0xff9ad5, 1, 380)
        this.sparks(to.x, to.y, 0xffd6ee, 10, 0.5)
      },
    })
  }

  /** Fox: path coins spin into the hero. */
  coinGrab(from: Vec2, hero: HeroRef): void {
    const c = this.img(from.x, from.y, TEX.coin, 39).setDisplaySize(this.spacing * 1.1, this.spacing * 1.1)
    this.scene.tweens.add({
      targets: c,
      x: hero.x,
      y: hero.y,
      angle: 720,
      scale: c.scale * 0.5,
      duration: 520,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        c.destroy()
        this.sparks(hero.x, hero.y, 0xffd24a, 14, 0.6)
      },
    })
  }

  /** Fox: a golden whirl around the hero (the magnet). */
  pickpocket(hero: HeroRef, ms: number): void {
    this.sparks(hero.x, hero.y, 0xffd24a, 30, 1)
    this.repeat(ms, this.reduced ? 1500 : 700, () => this.ring(hero.x, hero.y, 0xffc23a, 1.6, 900, 2.4, 17))
  }

  /** Cat: claw marks where a pounce shot leapt through. */
  pierce(x: number, y: number): void {
    const c = this.img(x, y, clawTex(this.scene), 37).setDisplaySize(this.spacing * 2, this.spacing * 2).setTint(0xffd08a).setBlendMode(Phaser.BlendModes.ADD)
    c.setRotation(Math.random() * TAU)
    this.scene.tweens.add({ targets: c, alpha: 0, scale: c.scale * 1.3, duration: 420, onComplete: () => c.destroy() })
    this.sparks(x, y, 0xffb05a, 10, 0.7)
  }

  /** Octopus: an ink splash at the mouth. */
  ink(at: Vec2): void {
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * TAU
      const d = this.spacing * (0.4 + Math.random() * 0.9)
      const blob = this.img(at.x, at.y, TEX.glow, 36).setTint(0x3a1060).setDisplaySize(this.spacing * 0.9, this.spacing * 0.9).setAlpha(0.9)
      this.scene.tweens.add({ targets: blob, x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d, alpha: 0, duration: 500, ease: 'Cubic.easeOut', onComplete: () => blob.destroy() })
    }
    this.ring(at.x, at.y, 0xc77dff, 1.4, 420)
  }

  /** Sobek: two jaws snap shut on the front of the chain. */
  chomp(at: Vec2, angle: number): void {
    const key = jawTex(this.scene)
    const w = this.spacing * 6.5
    const h = w * (96 / 256)
    const nx = -Math.sin(angle)
    const ny = Math.cos(angle)
    const open = this.spacing * 2.4
    const upper = this.img(at.x - nx * open, at.y - ny * open, key, 41).setDisplaySize(w, h).setRotation(angle)
    const lower = this.img(at.x + nx * open, at.y + ny * open, key, 41).setDisplaySize(w, h).setRotation(angle + Math.PI).setFlipX(true)
    for (const j of [upper, lower]) j.setAlpha(0)
    this.scene.tweens.add({ targets: [upper, lower], alpha: 1, duration: 120 })
    this.scene.tweens.add({ targets: upper, x: at.x - nx * h * 0.42, y: at.y - ny * h * 0.42, duration: 170, delay: 160, ease: 'Back.easeIn' })
    this.scene.tweens.add({
      targets: lower,
      x: at.x + nx * h * 0.42,
      y: at.y + ny * h * 0.42,
      duration: 170,
      delay: 160,
      ease: 'Back.easeIn',
      onComplete: () => {
        this.shake(260, 0.016)
        this.sparks(at.x, at.y, 0xffffff, 26, 1.3)
        this.ring(at.x, at.y, 0x6fe09a, 2.4, 520)
        this.scene.tweens.add({ targets: [upper, lower], alpha: 0, duration: 260, delay: 220, onComplete: () => (upper.destroy(), lower.destroy()) })
      },
    })
  }

  /** Lion: shockwaves roll out of the hero across the board. */
  roar(hero: HeroRef): void {
    for (let i = 0; i < 4; i++) {
      this.scene.time.delayedCall(i * 120, () => {
        this.ring(hero.x, hero.y, i % 2 ? 0xffffff : 0xffc23a, 9 - i, 900, 0.5)
      })
    }
    this.shake(520, 0.02)
    this.flash(0xffc23a, 140)
    const e = this.add(
      this.scene.add.particles(hero.x, hero.y, grainTex(this.scene), {
        speed: { min: 500 * this.k, max: 1100 * this.k },
        angle: { min: 0, max: 360 },
        scale: { start: 1.4 * this.k, end: 0 },
        alpha: { start: 0.9, end: 0 },
        lifespan: 700,
        tint: 0xffe2a0,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      }),
    ).setDepth(36)
    e.explode(this.reduced ? 20 : 70)
    this.scene.time.delayedCall(800, () => e.destroy())
  }

  /** Unicorn: pastel beams from the horn to every purged marble. */
  colorPurge(hero: HeroRef, targets: Vec2[], color: number): void {
    const from = { x: hero.x, y: hero.y - hero.body.displayHeight * 0.4 }
    const pastel = [0xffb8f0, 0xb8e8ff, 0xfff2a8, 0xc8ffb8]
    targets.forEach((p, i) => {
      this.scene.time.delayedCall(i * 45, () => {
        this.beam(from, p, pastel[i % pastel.length], 5, 380)
        this.sparks(p.x, p.y, marbleColorOf(color), 8, 0.6)
      })
    })
    this.ring(from.x, from.y, 0xf6b8ff, 2, 600)
    this.flash(0xf6b8ff, 160)
  }

  /** Robot: a reticle that rides the target until the shot lands. */
  reticle(sprite: Phaser.GameObjects.Image, extras: Phaser.GameObjects.GameObject[], target: () => Vec2 | null): (x: number, y: number) => void {
    const r = this.img(sprite.x, sprite.y, reticleTex(this.scene), 37).setTint(0x45f0ff).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(this.spacing * 1.9, this.spacing * 1.9).setAlpha(0.95)
    const g = this.add(this.scene.add.graphics().setDepth(15).setBlendMode(Phaser.BlendModes.ADD))
    extras.push(r, g)
    const glow = this.glow(sprite.x, sprite.y, this.spacing * 1.8, 0x45f0ff, 0.8, 15)
    extras.push(glow)
    return (x, y) => {
      glow.setPosition(x, y)
      const t = target()
      if (!t) {
        r.setVisible(false)
        g.clear()
        return
      }
      r.setVisible(true).setPosition(t.x, t.y).setRotation(r.rotation + 0.08)
      g.clear()
      g.lineStyle(2 * this.k, 0x45f0ff, 0.55)
      g.lineBetween(x, y, t.x, t.y)
    }
  }

  /** Kitsune: a spirit flame flies to its target and bursts there. */
  wisp(hero: HeroRef, to: Vec2, ms: number, i: number): void {
    const colors = [0x8f7dff, 0x5fd4ff, 0xd07dff]
    this.orb({ x: hero.x, y: hero.y }, to, colors[i % 3], ms, 1.1, (i - 1) * 0.45, () => {
      this.sparks(to.x, to.y, colors[i % 3], 22, 1)
      this.ring(to.x, to.y, colors[i % 3], 1.6, 420)
    })
  }

  /** Dragon: a roaring cone of fire down the aim line. */
  fireBreath(from: Vec2, angle: number, reach: number, ms: number): void {
    const deg = Phaser.Math.RadToDeg(angle)
    const speed = reach / 0.55
    const e = this.add(
      this.scene.add.particles(from.x, from.y, flameTex(this.scene), {
        speed: { min: speed * 0.6, max: speed },
        angle: { min: deg - 12, max: deg + 12 },
        scale: { start: 0.35 * this.k, end: 1.6 * this.k },
        alpha: { start: 0.95, end: 0 },
        rotate: { min: deg + 60, max: deg + 120 },
        lifespan: 550,
        tint: [0xffffff, 0xffd27a, 0xff7a1f, 0xff4a10],
        blendMode: Phaser.BlendModes.ADD,
        frequency: this.reduced ? 40 : 8,
        quantity: 2,
      }),
    ).setDepth(36)
    this.scene.time.delayedCall(ms, () => {
      e.stop()
      this.scene.time.delayedCall(600, () => e.destroy())
    })
    this.shake(ms, 0.006)
  }

  /** A marble catching fire / dissolving / being eaten as it pops. */
  popStyle(by: PowerId, at: Vec2, color: number): void {
    switch (by) {
      case 'fireBreath':
      case 'fireShot': {
        const f = this.img(at.x, at.y, flameTex(this.scene), 37).setTint(0xff7a1f).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(this.spacing * 1.2, this.spacing * 1.8)
        this.scene.tweens.add({ targets: f, y: at.y - this.spacing, scaleX: 0, alpha: 0, duration: 520, onComplete: () => f.destroy() })
        this.sparks(at.x, at.y, 0xff8a2a, 8, 0.6)
        break
      }
      case 'venom': {
        const g = this.glow(at.x, at.y, this.spacing * 1.8, 0x5dff6a, 0.9, 37)
        this.scene.tweens.add({ targets: g, alpha: 0, scale: g.scale * 1.6, duration: 600, onComplete: () => g.destroy() })
        for (let i = 0; i < 4; i++) {
          const b = this.img(at.x, at.y, TEX.glow, 37).setTint(0x3ae04a).setDisplaySize(this.spacing * 0.35, this.spacing * 0.35).setBlendMode(Phaser.BlendModes.ADD)
          this.scene.tweens.add({ targets: b, x: at.x + (Math.random() - 0.5) * this.spacing, y: at.y - this.spacing * (0.6 + Math.random()), alpha: 0, duration: 700 + Math.random() * 300, onComplete: () => b.destroy() })
        }
        break
      }
      case 'colorPurge':
        this.sparks(at.x, at.y, 0xffffff, 6, 0.5)
        break
      default:
        this.sparks(at.x, at.y, marbleColorOf(color), 6, 0.6)
    }
  }

  /** Scarab: the bomb shot goes off. */
  explosion(at: Vec2): void {
    const core = this.glow(at.x, at.y, this.spacing * 2, 0xffffff, 1, 38)
    this.scene.tweens.add({ targets: core, displayWidth: this.spacing * 9, displayHeight: this.spacing * 9, alpha: 0, duration: 420, ease: 'Cubic.easeOut', onComplete: () => core.destroy() })
    const fire = this.glow(at.x, at.y, this.spacing * 3, 0xff7a2a, 1, 37)
    this.scene.tweens.add({ targets: fire, displayWidth: this.spacing * 7, displayHeight: this.spacing * 7, alpha: 0, duration: 650, ease: 'Cubic.easeOut', onComplete: () => fire.destroy() })
    this.ring(at.x, at.y, 0xff7a2a, 3.6, 600)
    this.scene.time.delayedCall(90, () => this.ring(at.x, at.y, 0xffe0a0, 2.4, 500))
    this.sparks(at.x, at.y, 0xffb04a, 40, 1.6, flameTex(this.scene), 800)
    this.shake(360, 0.022)
    this.flash(0xff7a2a, 160)
  }

  /** Phoenix: a fireball bursts on the chain. */
  fireBurst(at: Vec2): void {
    this.ring(at.x, at.y, 0xff5a1f, 2.6, 560)
    this.sparks(at.x, at.y, 0xffa040, 30, 1.2, flameTex(this.scene), 700)
    this.shake(220, 0.012)
  }

  /** Cobra: green splash where the venom shot lands. */
  venomSplash(at: Vec2): void {
    this.ring(at.x, at.y, 0x5dff6a, 2, 500)
    this.sparks(at.x, at.y, 0x5dff6a, 24, 0.9)
  }

  /** Anubis: a golden ankh rises over the hero and light drags the chain back. */
  judgement(hero: HeroRef, w: number, h: number): void {
    const a = this.img(hero.x, hero.y - hero.body.displayHeight * 0.3, ankhTex(this.scene), 45).setDisplaySize(this.spacing * 2.6, this.spacing * 3.25).setAlpha(0)
    this.scene.tweens.add({ targets: a, alpha: 1, y: a.y - this.spacing * 2.2, duration: 420, ease: 'Back.easeOut' })
    this.scene.tweens.add({ targets: a, alpha: 0, scale: a.scale * 1.5, delay: 1100, duration: 400, onComplete: () => a.destroy() })
    const rays = this.glow(hero.x, hero.y, Math.max(w, h) * 0.9, 0xffd24a, 0.55, 15)
    this.scene.tweens.add({ targets: rays, alpha: 0, duration: 1300, ease: 'Quad.easeOut', onComplete: () => rays.destroy() })
    for (let i = 0; i < 3; i++) this.scene.time.delayedCall(i * 160, () => this.ring(hero.x, hero.y, 0xffd24a, 10, 1000, 0.6))
    this.flash(0xffd24a, 260)
    this.shake(600, 0.014)
  }

  /** The chain glows as it is dragged back (Lion, Anubis). */
  pushGlow(points: Vec2[], color: number): void {
    points.forEach((p, i) => {
      if (i % 2) return
      const g = this.glow(p.x, p.y, this.spacing * 1.6, color, 0.7, 26)
      this.scene.tweens.add({ targets: g, alpha: 0, duration: 700, delay: i * 6, onComplete: () => g.destroy() })
    })
  }

  /** Recoloured marbles flash as they change (Pharaoh). */
  recolor(points: Vec2[], color: number): void {
    const tint = marbleColorOf(color)
    points.forEach((p, i) => {
      this.scene.time.delayedCall(i * 40, () => {
        const g = this.glow(p.x, p.y, this.spacing * 2, tint, 1, 27)
        this.scene.tweens.add({ targets: g, alpha: 0, scale: g.scale * 1.5, duration: 500, onComplete: () => g.destroy() })
      })
    })
  }

  /** Pharaoh: a sandstorm sweeps the screen. */
  sandstorm(w: number, h: number, ms: number): void {
    this.overlay(0xc8922a, 0.16, ms)
    const e = this.add(
      this.scene.add.particles(-20, 0, grainTex(this.scene), {
        x: { min: -40, max: 0 },
        y: { min: 0, max: h },
        speedX: { min: 700 * this.k, max: 1300 * this.k },
        speedY: { min: -60 * this.k, max: 120 * this.k },
        scale: { min: 0.4 * this.k, max: 1.4 * this.k },
        alpha: { start: 0.85, end: 0.2 },
        lifespan: (w / (900 * this.k)) * 1000 + 200,
        tint: [0xf2d28a, 0xe8b860, 0xfff0c8],
        frequency: this.reduced ? 30 : 4,
        quantity: this.reduced ? 1 : 3,
      }),
    ).setDepth(44)
    this.scene.time.delayedCall(ms, () => {
      e.stop()
      this.scene.time.delayedCall(1500, () => e.destroy())
    })
    this.shake(ms * 0.6, 0.004)
  }

  /** Projectile decorations for armed shots. */
  decorate(mod: ShotMod, sprite: Phaser.GameObjects.Image, extras: Phaser.GameObjects.GameObject[]): ((x: number, y: number) => void) | null {
    const color: Record<ShotMod, number> = {
      wild: 0xffffff,
      venom: 0x5dff6a,
      bomb: 0xff7a2a,
      pierce: 0xffb05a,
      double: 0xc77dff,
      lock: 0x45f0ff,
      fire: 0xff5a1f,
    }
    const halo = this.glow(sprite.x, sprite.y, this.spacing * (mod === 'fire' ? 2.6 : 2), color[mod], 0.85, 15)
    extras.push(halo)
    if (mod === 'bomb') sprite.setTint(0x3a2a20)
    let hue = 0
    let n = 0
    return (x, y) => {
      halo.setPosition(x, y)
      n++
      if (mod === 'wild') {
        hue = (hue + 0.02) % 1
        const c = Phaser.Display.Color.HSVToRGB(hue, 0.6, 1) as Phaser.Types.Display.ColorObject
        halo.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b))
        sprite.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b))
      } else if ((mod === 'fire' || mod === 'bomb') && n % 2 === 0) {
        const f = this.img(x, y, flameTex(this.scene), 14).setTint(mod === 'bomb' ? 0xffd27a : 0xff6a1f).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(this.spacing * 0.9, this.spacing * 1.3)
        this.scene.tweens.add({ targets: f, alpha: 0, scale: f.scale * 0.3, duration: 320, onComplete: () => f.destroy() })
      } else if (mod === 'venom' && n % 4 === 0) {
        const d = this.img(x, y, TEX.glow, 14).setTint(0x3ae04a).setDisplaySize(this.spacing * 0.4, this.spacing * 0.4).setBlendMode(Phaser.BlendModes.ADD)
        this.scene.tweens.add({ targets: d, y: y + this.spacing * 0.8, alpha: 0, duration: 500, onComplete: () => d.destroy() })
      }
    }
  }

  // ------------------------------------------------------------ helpers

  private overlay(color: number, alpha: number, ms: number): void {
    if (this.layer) return
    const cam = this.scene.cameras.main
    const r = this.scene.add.rectangle(cam.width / 2, cam.height / 2, cam.width * 1.2, cam.height * 1.2, color, 0).setDepth(14).setScrollFactor(0).setBlendMode(Phaser.BlendModes.ADD)
    this.scene.tweens.add({ targets: r, fillAlpha: alpha, duration: 300 })
    this.scene.tweens.add({ targets: r, fillAlpha: 0, delay: Math.max(0, ms - 400), duration: 400, onComplete: () => r.destroy() })
  }

  private repeat(ms: number, every: number, fn: () => void): void {
    const n = Math.max(1, Math.floor(ms / every))
    const ev = this.scene.time.addEvent({ delay: every, repeat: n - 1, callback: fn })
    fn()
    this.scene.events.once('shutdown', () => ev.remove())
  }

  /** Fx passthrough (game only). */
  get base(): Fx | null {
    return this.fx
  }
}
