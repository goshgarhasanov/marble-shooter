import Phaser from 'phaser'
import type { Vec2 } from '../core'
import type { ShotMod } from '../core/powers'
import { reducedMotion, type Fx } from './Fx'
import { emitJuice } from './juice/events'
import { frogRig, TEX } from './textures'

/**
 * The frog and its marbles in flight — a VIEW. Every decision (colours,
 * cooldown, projectile flight, hits, gap shots) lives in the deterministic
 * simulation (`src/core/sim/LevelSim.ts`); this class only draws what the
 * simulation says, plus the frog's life: aim rotation, breathing, blinking
 * eyes, the tongue flick and the recoil.
 */
export class Shooter {
  private readonly frog: Phaser.GameObjects.Image

  /**
   * Premium frog presence: a pulsing aura under the frog, a soft glow on its
   * outline (WebGL) and the odd sparkle drifting up. Purely cosmetic.
   */
  addAura(color: number): void {
    const scene = this.frog.scene
    const size = this.frog.displayWidth * 1.9
    const aura = scene.add
      .image(this.frog.x, this.frog.y, TEX.glow)
      .setDisplaySize(size, size)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(this.frog.depth - 1)
      .setAlpha(0.35)
    scene.tweens.add({
      targets: aura,
      alpha: { from: 0.22, to: 0.55 },
      scale: { from: aura.scale * 0.92, to: aura.scale * 1.08 },
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    this.frog.preFX?.addGlow(color, 3, 0, false, 0.1, 10)
    scene.time.addEvent({
      delay: 380,
      loop: true,
      callback: () => {
        const a = Math.random() * Math.PI * 2
        const d = this.frog.displayWidth * (0.25 + Math.random() * 0.3)
        const spark = scene.add
          .image(this.frog.x + Math.cos(a) * d, this.frog.y + Math.sin(a) * d, TEX.spark)
          .setTint(color)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(this.frog.depth + 1)
          .setScale(0.15 + Math.random() * 0.2)
        scene.tweens.add({
          targets: spark,
          y: spark.y - this.frog.displayWidth * 0.35,
          alpha: 0,
          scale: 0,
          duration: 900 + Math.random() * 500,
          onComplete: () => spark.destroy(),
        })
      },
    })
  }
  /**
   * Idle blink: swaps to the eyes-closed frame for a moment every few
   * seconds (frame painted by characters/shooterTextures.ts).
   */
  setBlink(blinkKey: string | undefined): void {
    // The living frog rig blinks with its own lids.
    if (!blinkKey || this.reduced || this.rig) return
    const scene = this.frog.scene
    const open = this.frog.texture.key
    const schedule = (): void => {
      scene.time.delayedCall(2200 + Math.random() * 3200, () => {
        if (!this.frog.active) return
        this.frog.setTexture(blinkKey)
        scene.time.delayedCall(Math.random() < 0.2 ? 90 : 130, () => {
          if (!this.frog.active) return
          this.frog.setTexture(open)
          schedule()
        })
      })
    }
    schedule()
  }

  /** Cosmetic hooks (shop trails / aim-line styles), see cosmetics.ts. */
  trailHook?: (x: number, y: number, color: number) => void
  sightHook?: (g: Phaser.GameObjects.Graphics, x0: number, y0: number, x1: number, y1: number) => void

  private readonly loaded: Phaser.GameObjects.Image
  /** Live frog parts (eyes that look and blink, tongue). Null for visor styles. */
  private readonly rig: {
    eyes: Phaser.GameObjects.Image[]
    pupils: Phaser.GameObjects.Image[]
    glints: Phaser.GameObjects.Image[]
    lids: Phaser.GameObjects.Image[]
    tongue: Phaser.GameObjects.Image
  } | null = null
  /** Frog canvas unit → world. */
  private readonly unit: number
  private readonly baseScale: number
  /** Where the eyes think we're aiming: lags the real aim, so they lead turns. */
  private eyeAngle = -Math.PI / 2
  private look = { x: 0, y: 0.6 }
  private lookTarget = { x: 0, y: 0.6 }
  private lastAimChange = 0
  private nextWander = 0
  private nextBlink = 0
  private blinkStart = -1
  private blinkCount = 1
  private tongueOut = 0
  private readonly nextPreview: Phaser.GameObjects.Image
  /** Distance from the centre where the loaded marble sits in the frog's mouth. */
  private readonly mouthOffset: number
  /** Distance from the centre where the next marble sits on the frog's back. */
  private readonly backOffset: number

  private readonly projectiles = new Map<number, { sprite: Phaser.GameObjects.Image; extras: Phaser.GameObjects.GameObject[]; decor: ((x: number, y: number) => void) | null }>()
  private angle = -Math.PI / 2

  currentColor: number
  nextColor: number

  /** The accuracy power is running (from the simulation). */
  private accuracy = false
  private readonly sight: Phaser.GameObjects.Graphics

  /**
   * The aim line booster: stays on for the whole level.
   *
   * Deliberately SEPARATE from `accuracyUntil`: that power also triples the
   * fire rate, and lasting the whole level the booster would solve the game
   * on its own. The booster gives only the sight, not the tempo.
   */
  private aimLineAlways = false

  /** Called when the frog is tapped; the scene handles the swap there. */
  private swapHandler: (() => void) | null = null

  /** The frog's touch radius (world units); see `hitsSwapZone`. */
  private readonly tapRadius: number

  /** With reduced motion, decorations like the recoil are skipped. */
  private readonly reduced = reducedMotion()

  /** Marble size on screen. */
  private readonly spacing: number

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly fx: Fx,
    readonly x: number,
    readonly y: number,
    spacing: number,
    colors: { current: number; next: number },
    /** The level's frog texture. The theme changes its colour every level. */
    private readonly frogTexture: string = TEX.frog,
  ) {
    this.spacing = spacing
    this.currentColor = colors.current
    this.nextColor = colors.next

    // The frog is drawn facing up; it is rotated while aiming.
    const frogSize = spacing * 3.4
    this.mouthOffset = frogSize * 0.34
    this.backOffset = frogSize * 0.19
    this.frog = scene.add
      .image(x, y, this.frogTexture)
      .setDisplaySize(frogSize, frogSize)
      .setDepth(18)
    this.unit = frogSize / 220
    this.baseScale = this.frog.scaleX

    // The living frog: eyes on top of the marble it holds, so it really
    // sits in the mouth between them.
    const parts = frogRig(scene, this.frogTexture)
    if (parts) {
      this.frog.setTexture(parts.body)
      const u = this.unit
      const mk = (key: string, size: number, depth: number) =>
        scene.add.image(x, y, key).setDisplaySize(size * u, size * u).setDepth(depth)
      this.rig = {
        eyes: [mk(parts.eye, 46, 21), mk(parts.eye, 46, 21)],
        pupils: [mk(parts.pupil, 32, 21.1), mk(parts.pupil, 32, 21.1)],
        glints: [mk(parts.glint, 32, 21.2), mk(parts.glint, 32, 21.2)],
        lids: [mk(parts.lid, 46, 21.3).setOrigin(0.5, 0), mk(parts.lid, 46, 21.3).setOrigin(0.5, 0)],
        tongue: scene.add
          .image(x, y, parts.tongue)
          .setDisplaySize(40 * u, 120 * u)
          .setOrigin(0.5, 1)
          .setDepth(19)
          .setVisible(false),
      }
      for (const lid of this.rig.lids) lid.setVisible(false)
      this.nextBlink = scene.time.now + 1500
    }

    // The frog itself is the SWAP button. Swapping was a basic mechanic of the
    // genre but was bound only to right-click and SPACE: not reachable on touch.
    // The circle is independent of the rotating body, so it does not drift while aiming.
    this.tapRadius = frogSize * 0.55
    this.frog.setInteractive({
      hitArea: new Phaser.Geom.Circle(
        this.frog.width / 2,
        this.frog.height / 2,
        this.frog.width * 0.55,
      ),
      hitAreaCallback: Phaser.Geom.Circle.Contains,
      useHandCursor: true,
    })
    this.frog.on('pointerdown', () => this.swapHandler?.())

    // Alive: a slow breath across the body (scaleX only — the firing recoil
    // squashes scaleY, so the two never fight).
    const baseX = this.frog.scaleX
    scene.tweens.add({
      targets: this.frog,
      scaleX: { from: baseX * 0.985, to: baseX * 1.025 },
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })

    this.loaded = scene.add
      .image(x, y, TEX.marble(this.currentColor))
      .setDisplaySize(this.spacing, this.spacing)
      .setDepth(20)

    this.sight = scene.add.graphics().setDepth(17)

    this.nextPreview = scene.add
      .image(x, y, TEX.marble(this.nextColor))
      .setDisplaySize(this.spacing * 0.62, this.spacing * 0.62)
      .setAlpha(0.9)
      .setDepth(20)

    this.placeCarried()
  }

  /**
   * Places the two carried marbles relative to the frog: the loaded marble
   * in the mouth, the next one on the back. Both turn with the aim.
   *
   * The next marble used to sit at a fixed point (under the frog) that was
   * not updated with rotation; as the frog aimed, the marble came off the
   * body and hung in the air.
   */
  private placeCarried(): void {
    const cos = Math.cos(this.angle)
    const sin = Math.sin(this.angle)

    this.loaded.setPosition(this.x + cos * this.mouthOffset, this.y + sin * this.mouthOffset)
    this.nextPreview.setPosition(this.x - cos * this.backOffset, this.y - sin * this.backOffset)
  }

  aimAt(px: number, py: number): void {
    const a = Math.atan2(py - this.y, px - this.x)
    if (Math.abs(Phaser.Math.Angle.Wrap(a - this.angle)) > 0.002) this.lastAimChange = this.scene.time.now
    this.angle = a
    this.frog.setRotation(this.angle + Math.PI / 2)
    this.placeCarried()
  }

  /** The `aimLine` booster: the sight stays on for the whole level. */
  enableAimLine(): void {
    this.aimLineAlways = true
  }

  /** The simulation's accuracy power (fast fire + laser sight). */
  setAccuracy(on: boolean): void {
    this.accuracy = on
  }

  get hasAccuracy(): boolean {
    return this.accuracy
  }

  /**
   * Frog tap callback. The scene reads it as "swap"; the pause/game-over
   * check lives there because the shooter does not know the game state.
   */
  setSwapHandler(handler: () => void): void {
    this.swapHandler = handler
  }

  /**
   * Is the point inside the frog's touch area? The scene asks for two
   * reasons: so a swap tap does NOT COUNT AS A SHOT, and so the aim angle
   * does not jump with that tap.
   */
  hitsSwapZone(px: number, py: number): boolean {
    return Phaser.Math.Distance.Between(px, py, this.x, this.y) <= this.tapRadius
  }

  /** Shows the loaded and next colours (from the simulation). */
  setColors(current: number, next: number): void {
    if (current === this.currentColor && next === this.nextColor) return
    this.currentColor = current
    this.nextColor = next
    this.loaded.setTexture(TEX.marble(current))
    this.nextPreview.setTexture(TEX.marble(next))
  }

  /** The simulation fired: tongue, recoil and the reload pop. */
  fired(current: number, next: number): void {
    const mouth = this.mouth
    emitJuice(this.scene, { type: 'shot', x: mouth.x, y: mouth.y, angle: this.angle, color: this.currentColor })
    // Tongue flick: out with the marble, straight back in.
    if (this.rig && !this.reduced) {
      this.tongueOut = 1
      this.scene.tweens.add({ targets: this, tongueOut: 0, duration: 190, ease: 'Quad.easeIn' })
    }

    // The frog recoils slightly as it spits the marble. Skipped with reduced
    // motion: it carries no information, it only adds feel.
    if (!this.reduced) {
      this.scene.tweens.add({
        targets: this.frog,
        scaleY: this.frog.scaleY * 0.88,
        duration: 70,
        yoyo: true,
        ease: 'Quad.easeOut',
      })
    }

    this.currentColor = current
    this.nextColor = next
    this.loaded.setTexture(TEX.marble(current)).setScale(0)
    this.nextPreview.setTexture(TEX.marble(next))
    this.placeCarried()
    this.scene.tweens.add({
      targets: this.loaded,
      scaleX: this.spacing / this.loaded.width,
      scaleY: this.spacing / this.loaded.height,
      duration: 140,
      ease: 'Back.easeOut',
    })
  }

  /** Swap the loaded marble with the next one (a genre classic). */
  swapped(current: number, next: number): void {
    this.setColors(current, next)
    this.fx.shockRing(this.x, this.y, current, 0.5)
  }

  /**
   * Marbles in flight, already in screen space. Sprites are pooled by the
   * simulation's projectile id.
   */
  /** Ids drawn this frame (reused: this runs every frame). */
  private readonly seenShots = new Set<number>()

  renderProjectiles(list: ReadonlyArray<{ id: number; color: number; at: Vec2; mod?: ShotMod | null; target?: () => Vec2 | null }>): void {
    if (list.length === 0 && this.projectiles.size === 0) return
    const seen = this.seenShots
    seen.clear()
    for (const p of list) {
      seen.add(p.id)
      let shot = this.projectiles.get(p.id)
      if (!shot) {
        const sprite = this.scene.add
          .image(p.at.x, p.at.y, TEX.marble(p.color))
          .setDisplaySize(this.spacing, this.spacing)
          .setDepth(16)
        shot = { sprite, extras: [], decor: null }
        if (p.mod && this.decorateShot) shot.decor = this.decorateShot(p.mod, sprite, shot.extras, p.target ?? (() => null))
        this.projectiles.set(p.id, shot)
      }
      shot.sprite.setPosition(p.at.x, p.at.y)
      shot.decor?.(p.at.x, p.at.y)
      this.fx.trailAt(p.at.x, p.at.y, p.color)
      this.trailHook?.(p.at.x, p.at.y, p.color)
    }
    for (const [id, shot] of this.projectiles) {
      if (seen.has(id)) continue
      shot.sprite.destroy()
      for (const e of shot.extras) e.destroy()
      this.projectiles.delete(id)
    }
  }

  /** The hero sprite (power cast animations). */
  get body(): Phaser.GameObjects.Image {
    return this.frog
  }

  /**
   * Hero powers: dresses a power shot when its sprite appears (glow, flame,
   * reticle); the painter runs every frame, the extras go with the sprite.
   */
  decorateShot?: (mod: ShotMod, sprite: Phaser.GameObjects.Image, extras: Phaser.GameObjects.GameObject[], target: () => Vec2 | null) => ((x: number, y: number) => void) | null
  /** Bank shot: the aim line with its bounces (screen points), or null. */
  bankSight: Vec2[] | null = null

  /** Mouth position on screen (where a fired marble appears). */
  get mouth(): Vec2 {
    return { x: this.x + Math.cos(this.angle) * this.mouthOffset, y: this.y + Math.sin(this.angle) * this.mouthOffset }
  }

  /** Per frame: the frog's life and the laser sight. */
  update(dt: number): void {
    this.drawSight()
    this.updateRig(dt)
  }

  /**
   * Eyes, lids and tongue follow the frog's rotation and breathing. The eyes
   * lead the turn while the aim swings (they lag the real angle and look
   * into the turn), wander when the player rests, and blink now and then.
   */
  private updateRig(dt: number): void {
    const rig = this.rig
    if (!rig) return
    const now = this.scene.time.now
    const diff = Phaser.Math.Angle.Wrap(this.angle - this.eyeAngle)
    this.eyeAngle += diff * Math.min(1, dt * 5)
    if (now - this.lastAimChange > 2500 && !this.reduced) {
      if (now > this.nextWander) {
        this.nextWander = now + 900 + Math.random() * 1400
        this.lookTarget = { x: (Math.random() * 2 - 1) * 0.8, y: Math.random() * 1.2 - 0.4 }
      }
    } else {
      this.lookTarget = { x: Phaser.Math.Clamp(diff * 3, -1, 1), y: 0.7 }
    }
    const k = Math.min(1, dt * 14)
    this.look.x += (this.lookTarget.x - this.look.x) * k
    this.look.y += (this.lookTarget.y - this.look.y) * k

    // Blinks: single or double, every 2-6 s.
    if (!this.reduced && now >= this.nextBlink && this.blinkStart < 0) {
      this.blinkStart = now
      this.blinkCount = Math.random() < 0.2 ? 2 : 1
    }
    let lidT = 0
    if (this.blinkStart >= 0) {
      const t = (now - this.blinkStart) / 150
      if (t >= this.blinkCount) {
        this.blinkStart = -1
        this.nextBlink = now + 2000 + Math.random() * 4000
      } else lidT = Math.sin((t % 1) * Math.PI)
    }

    const rot = this.angle + Math.PI / 2
    const cos = Math.cos(rot)
    const sin = Math.sin(rot)
    const sx = this.frog.scaleX / this.baseScale
    const sy = this.frog.scaleY / this.baseScale
    const u = this.unit
    const place = (obj: Phaser.GameObjects.Image, lx: number, ly: number): void => {
      const wx = lx * u * sx
      const wy = ly * u * sy
      obj.setPosition(this.x + wx * cos - wy * sin, this.y + wx * sin + wy * cos).setRotation(rot)
    }
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1
      const ex = side * 30
      const ey = 42 - 110
      place(rig.eyes[i], ex, ey)
      // Slight vergence: both pupils turn in a little when looking ahead.
      const px = ex + this.look.x * 3.6 - side * 0.8 * Math.max(0, this.look.y)
      const py = ey - this.look.y * 3
      place(rig.pupils[i], px, py)
      place(rig.glints[i], ex - 5, ey - 7)
      const lid = rig.lids[i]
      if (lidT > 0.02) {
        place(lid, ex, ey - 22)
        lid.setVisible(true).setScale(lid.scaleX, (46 * u * lidT) / lid.height)
      } else lid.setVisible(false)
    }
    if (this.tongueOut > 0.01) {
      place(rig.tongue, 0, 36 - 110 + 8)
      rig.tongue.setVisible(true).setScale(rig.tongue.scaleX, ((120 * u) / rig.tongue.height) * this.tongueOut)
    } else rig.tongue.setVisible(false)
  }

  /** Laser line showing the shot's path while the accuracy power or the booster is on. */
  private drawSight(): void {
    this.sight.clear()
    const pts = this.bankSight
    if (pts && pts.length > 1) {
      // Bank shot: the aim line with its bounces, icy blue.
      for (const [width, color, alpha] of [[7, 0x3fb8ff, 0.18], [2.5, 0xd9f6ff, 0.85]] as const) {
        this.sight.lineStyle(width * (this.spacing / 34), color, alpha)
        this.sight.beginPath()
        this.sight.moveTo(pts[0].x, pts[0].y)
        for (const q of pts.slice(1)) this.sight.lineTo(q.x, q.y)
        this.sight.strokePath()
      }
      for (const q of pts.slice(1, -1)) {
        this.sight.fillStyle(0xd9f6ff, 0.9)
        this.sight.fillCircle(q.x, q.y, this.spacing * 0.16)
      }
      return
    }
    if (!this.hasAccuracy && !this.aimLineAlways) return

    const length = Math.max(this.scene.scale.width, this.scene.scale.height)
    const ex = this.x + Math.cos(this.angle) * length
    const ey = this.y + Math.sin(this.angle) * length

    const x0 = this.x + Math.cos(this.angle) * this.mouthOffset
    const y0 = this.y + Math.sin(this.angle) * this.mouthOffset
    if (this.sightHook) return this.sightHook(this.sight, x0, y0, ex, ey)
    this.sight.lineStyle(2, 0xff4d4d, 0.55)
    this.sight.beginPath()
    this.sight.moveTo(this.x + Math.cos(this.angle) * this.mouthOffset, this.y + Math.sin(this.angle) * this.mouthOffset)
    this.sight.lineTo(ex, ey)
    this.sight.strokePath()
  }

}
