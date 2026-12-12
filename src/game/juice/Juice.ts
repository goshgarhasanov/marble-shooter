/**
 * The game-feel layer: listens to `JuiceEvent`s and turns them into camera
 * trauma, directional kicks, hit-stop, punch zoom, screen flashes, shot
 * stretch, the coin flourish and the win/lose sequences.
 *
 * It only touches presentation (camera, tweens/particles time scale, its
 * own sprites). The chain simulation keeps running at its own pace, so the
 * game stays deterministic whatever the effects do.
 *
 * Reduced motion: no shake, kick, zoom, slow motion or stretch; flashes are
 * kept (softer) so every moment still reads.
 */
import Phaser from 'phaser'
import { Audio } from '../../audio'
import { reducedMotion } from '../Fx'
import { marbleColorOf } from '../theme'
import { TEX } from '../textures'
import { JUICE_EVENT, type JuiceEvent } from './events'
import { addTrauma, coinSemitones, decayTrauma, flashAlpha, hitStopMs, matchTrauma, punchZoom, shakeOffset } from './feel'

interface Stretch {
  sprite: Phaser.GameObjects.Image
  lastX: number
  lastY: number
  sx: number
  sy: number
}

export class Juice {
  private trauma = 0
  private readonly kick = { x: 0, y: 0 }
  private applied = { x: 0, y: 0, roll: 0, zoom: 1 }
  private zoomFactor = 1
  private zoomTween?: Phaser.Tweens.Tween
  private readonly stretches: Stretch[] = []
  private readonly flash: Phaser.GameObjects.Rectangle
  private frozenUntil = 0
  private freezeTimer = 0
  private coinStreak = 0
  private lastCoinAt = 0
  private coinIcon?: Phaser.GameObjects.Image | null
  private grade?: Phaser.FX.ColorMatrix
  private readonly reduced = reducedMotion()
  private readonly onEvent = (e: JuiceEvent): void => this.handle(e)
  private readonly onUpdate = (_t: number, delta: number): void => this.update(delta)

  /** `unit` = marble spacing; distances scale with it. */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly unit: number,
  ) {
    const cam = scene.cameras.main
    this.flash = scene.add
      .rectangle(0, 0, cam.width * 3, cam.height * 3, 0xffffff, 1)
      .setScrollFactor(0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(45)
      .setAlpha(0)
      .setVisible(false)
    scene.events.on(JUICE_EVENT, this.onEvent)
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate)
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy())
  }

  destroy(): void {
    this.scene.events.off(JUICE_EVENT, this.onEvent)
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate)
    window.clearTimeout(this.freezeTimer)
    this.scene.tweens.timeScale = 1
    this.stretches.length = 0
    // Leave the camera as we found it (scene restarts reuse it).
    const cam = this.scene.cameras.main
    if (cam) {
      cam.scrollX -= this.applied.x
      cam.scrollY -= this.applied.y
      cam.setZoom(cam.zoom / this.applied.zoom)
      if (this.grade) cam.postFX?.remove(this.grade as unknown as Phaser.FX.Controller)
    }
    this.applied = { x: 0, y: 0, roll: 0, zoom: 1 }
  }

  // ------------------------------------------------------------ events

  private handle(e: JuiceEvent): void {
    switch (e.type) {
      case 'shot':
        this.onShot(e.x, e.y, e.angle, e.color, e.sprite)
        break
      case 'hit': {
        const a = Math.atan2(e.y - e.fromY, e.x - e.fromX)
        this.push(Math.cos(a) * 3, Math.sin(a) * 3)
        this.trauma = addTrauma(this.trauma, 0.08)
        break
      }
      case 'match':
        this.onMatch(e.x, e.y, e.color, e.combo, e.count)
        break
      case 'coin':
        this.onCoin(e.x, e.y)
        break
      case 'power':
        this.trauma = this.reduced ? this.trauma : addTrauma(this.trauma, e.trauma)
        if (e.flash) this.flashScreen(e.color, this.reduced ? e.flash * 0.5 : e.flash, 260)
        if (this.reduced) break
        if (e.stopMs) this.freeze(e.stopMs)
        if (e.punch && e.punch > 1) this.punch(e.punch, 110, 380)
        break
      case 'win':
        this.onWin()
        break
      case 'lose':
        this.onLose(e.x, e.y)
        break
    }
  }

  private onShot(x: number, y: number, angle: number, color: number, sprite?: Phaser.GameObjects.Image): void {
    // Muzzle glow: a quick bright bloom at the mouth.
    const glow = this.scene.add
      .image(x, y, TEX.glow)
      .setDisplaySize(this.unit * 2.4, this.unit * 2.4)
      .setTint(marbleColorOf(color))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.8)
      .setDepth(17)
    this.scene.tweens.add({ targets: glow, alpha: 0, scale: glow.scale * 1.6, duration: 160, ease: 'Quad.easeOut', onComplete: () => glow.destroy() })
    if (this.reduced) return
    // Recoil: the view kicks back against the shot, a hair.
    this.push(-Math.cos(angle) * 2.2, -Math.sin(angle) * 2.2)
    if (sprite) this.stretches.push({ sprite, lastX: sprite.x, lastY: sprite.y, sx: sprite.scaleX, sy: sprite.scaleY })
  }

  private onMatch(x: number, y: number, color: number, combo: number, count: number): void {
    this.trauma = addTrauma(this.trauma, matchTrauma(combo, count))
    const flash = flashAlpha(combo)
    if (flash > 0) this.flashScreen(marbleColorOf(color), this.reduced ? flash * 0.5 : flash, 120 + combo * 40)
    if (this.reduced) return
    const stop = hitStopMs(combo, count)
    if (stop > 0) this.freeze(stop)
    const punch = punchZoom(combo)
    if (punch > 1) this.punch(punch, 90, 320)
    void x
    void y
  }

  private onCoin(x: number, y: number): void {
    const now = this.scene.time.now
    this.coinStreak = now - this.lastCoinAt < 1200 ? this.coinStreak + 1 : 0
    this.lastCoinAt = now
    Audio.get().sfx.coin(coinSemitones(this.coinStreak))
    const target = this.findCoinIcon()
    const tx = target?.x ?? this.scene.scale.width - 40
    const ty = target?.y ?? 60
    const size = this.unit * 0.9
    const coin = this.scene.add.image(x, y, TEX.coin).setDisplaySize(size, size).setDepth(60)
    if (this.reduced) {
      this.scene.tweens.add({ targets: coin, alpha: 0, duration: 300, onComplete: () => coin.destroy() })
      this.bounceIcon(target)
      return
    }
    // Bezier flight to the HUD counter, spinning (scaleX = cos), easing in.
    const cx = (x + tx) / 2 + (Math.random() - 0.5) * this.unit * 4
    const cy = Math.min(y, ty) - this.unit * 3
    const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(x, y), new Phaser.Math.Vector2(cx, cy), new Phaser.Math.Vector2(tx, ty))
    const base = coin.scaleY
    const p = { t: 0 }
    this.scene.tweens.add({
      targets: p,
      t: 1,
      duration: 620,
      ease: 'Cubic.easeIn',
      onUpdate: () => {
        const pt = curve.getPoint(p.t)
        coin.setPosition(pt.x, pt.y)
        const s = base * (1 + Math.sin(p.t * Math.PI) * 0.5) * (1 - p.t * 0.4)
        coin.setScale(Math.abs(Math.cos(p.t * Math.PI * 4)) * s + s * 0.08, s)
      },
      onComplete: () => {
        coin.destroy()
        this.bounceIcon(target)
        const ring = this.scene.add.image(tx, ty, TEX.glow).setDisplaySize(size * 2, size * 2).setTint(0xf5c531).setBlendMode(Phaser.BlendModes.ADD).setDepth(59)
        this.scene.tweens.add({ targets: ring, alpha: 0, scale: ring.scale * 1.8, duration: 260, onComplete: () => ring.destroy() })
      },
    })
  }

  private onWin(): void {
    this.flashScreen(0xffffff, this.reduced ? 0.25 : 0.55, 420)
    if (this.reduced) return
    this.trauma = addTrauma(this.trauma, 0.4)
    this.punch(1.04, 120, 700)
    // Slow motion that eases back to real time.
    const t = { s: 0.25 }
    this.scene.tweens.timeScale = t.s
    const ramp = this.scene.time.addEvent({
      delay: 30,
      repeat: 24,
      callback: () => {
        t.s = Math.min(1, t.s + 0.035)
        this.scene.tweens.timeScale = t.s
      },
    })
    this.scene.time.delayedCall(800, () => {
      ramp.remove()
      this.scene.tweens.timeScale = 1
    })
    // Gold shower from the top of the screen.
    const w = this.scene.scale.width
    this.scene.add
      .particles(0, -10, TEX.spark, {
        x: { min: 0, max: w },
        speedY: { min: 160, max: 420 },
        speedX: { min: -60, max: 60 },
        gravityY: 260,
        rotate: { min: 0, max: 360 },
        scale: { start: (this.unit / 34) * 0.7, end: 0.1 },
        alpha: { start: 1, end: 0 },
        tint: [0xffe27a, 0xfff6cc, 0xffb02e, 0xffffff],
        lifespan: 2200,
        quantity: 6,
        frequency: 30,
        duration: 900,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(44)
  }

  private onLose(x: number, y: number): void {
    this.flashScreen(0xe5484d, this.reduced ? 0.2 : 0.35, 520)
    if (this.reduced) return
    this.trauma = addTrauma(this.trauma, 0.6)
    // Drain the colour from the world and lean in towards the hole.
    const cam = this.scene.cameras.main
    const fx = cam.postFX?.addColorMatrix()
    this.grade = fx ?? undefined
    if (fx) {
      const g = { v: 0 }
      this.scene.tweens.add({ targets: g, v: 0.75, duration: 900, ease: 'Sine.easeOut', onUpdate: () => fx.grayscale(g.v) })
    }
    this.punch(1.035, 900, 0, true)
    void x
    void y
  }

  // ------------------------------------------------------------ primitives

  private push(dx: number, dy: number): void {
    if (this.reduced) return
    const k = this.unit / 34
    this.kick.x += dx * k
    this.kick.y += dy * k
  }

  private flashScreen(color: number, alpha: number, duration: number): void {
    this.scene.tweens.killTweensOf(this.flash)
    this.flash.setFillStyle(color, 1).setAlpha(Math.max(this.flash.alpha, alpha)).setVisible(true)
    this.scene.tweens.add({
      targets: this.flash,
      alpha: 0,
      duration,
      ease: 'Quad.easeOut',
      onComplete: () => this.flash.setVisible(false),
    })
  }

  /**
   * Hit-stop: effects (tweens and particles) nearly stop for `ms` of real
   * time, then resume. Real time, so a stop can never stack into a stall.
   */
  private freeze(ms: number): void {
    const now = performance.now()
    if (now + ms <= this.frozenUntil) return
    this.frozenUntil = now + ms
    this.setEffectsTimeScale(0.06)
    window.clearTimeout(this.freezeTimer)
    this.freezeTimer = window.setTimeout(() => this.setEffectsTimeScale(1), ms)
  }

  private setEffectsTimeScale(s: number): void {
    if (!this.scene.sys.isActive()) return
    this.scene.tweens.timeScale = s
    for (const obj of this.scene.children.list) {
      if (obj instanceof Phaser.GameObjects.Particles.ParticleEmitter) obj.timeScale = s
    }
  }

  /** Camera punch-in to `factor`, holding, then back (or staying, `hold`). */
  private punch(factor: number, inMs: number, outMs: number, hold = false): void {
    this.zoomTween?.stop()
    const z = { f: this.zoomFactor }
    this.zoomTween = this.scene.tweens.chain({
      targets: z,
      tweens: hold
        ? [{ f: factor, duration: inMs, ease: 'Sine.easeInOut' }]
        : [
            { f: factor, duration: inMs, ease: 'Quad.easeOut' },
            { f: 1, duration: outMs, ease: 'Sine.easeInOut' },
          ],
      onUpdate: () => (this.zoomFactor = z.f),
    }) as unknown as Phaser.Tweens.Tween
  }

  private findCoinIcon(): Phaser.GameObjects.Image | null {
    if (this.coinIcon !== undefined && this.coinIcon?.active !== false) return this.coinIcon
    this.coinIcon = null
    for (const obj of this.scene.children.list) {
      if (obj instanceof Phaser.GameObjects.Image && obj.texture.key === TEX.coin && obj.depth >= 50 && obj.y < this.scene.scale.height * 0.4) {
        this.coinIcon = obj
        break
      }
    }
    return this.coinIcon
  }

  private bounceIcon(icon: Phaser.GameObjects.Image | null | undefined): void {
    if (!icon) return
    const sx = (icon.getData('juiceSx') as number | undefined) ?? icon.scaleX
    const sy = (icon.getData('juiceSy') as number | undefined) ?? icon.scaleY
    icon.setData('juiceSx', sx).setData('juiceSy', sy)
    this.scene.tweens.killTweensOf(icon)
    icon.setScale(sx * 1.45, sy * 0.75)
    this.scene.tweens.add({ targets: icon, scaleX: sx, scaleY: sy, duration: this.reduced ? 120 : 380, ease: 'Elastic.easeOut', easeParams: [1.1, 0.4] })
  }

  // ------------------------------------------------------------ per frame

  private update(delta: number): void {
    const dt = Math.min(delta, 50) / 1000
    const cam = this.scene.cameras.main
    // Undo last frame's offsets so other code's camera changes compose.
    cam.scrollX -= this.applied.x
    cam.scrollY -= this.applied.y
    const baseZoom = cam.zoom / this.applied.zoom

    this.trauma = decayTrauma(this.trauma, dt)
    const spring = Math.exp(-dt * 16)
    this.kick.x *= spring
    this.kick.y *= spring
    const maxPx = this.unit * 0.42
    const s = this.reduced ? { x: 0, y: 0, roll: 0 } : shakeOffset(this.trauma, this.scene.time.now / 1000, maxPx)
    this.applied = { x: s.x + this.kick.x, y: s.y + this.kick.y, roll: s.roll, zoom: this.reduced ? 1 : this.zoomFactor }
    cam.scrollX += this.applied.x
    cam.scrollY += this.applied.y
    cam.setZoom(baseZoom * this.applied.zoom)

    // Shot stretch: long along the flight, thin across it (volume kept).
    for (let i = this.stretches.length - 1; i >= 0; i--) {
      const st = this.stretches[i]
      const spr = st.sprite
      if (!spr.active || !spr.visible) {
        this.stretches.splice(i, 1)
        continue
      }
      const dx = spr.x - st.lastX
      const dy = spr.y - st.lastY
      st.lastX = spr.x
      st.lastY = spr.y
      const speed = Math.hypot(dx, dy) / Math.max(dt, 0.001)
      if (speed < 1) continue
      const k = 1 + Math.min(0.22, (speed / this.unit) * 0.008)
      spr.setRotation(Math.atan2(dy, dx)).setScale(st.sx * k, st.sy / k)
    }
  }
}
