import Phaser from 'phaser'
import { BALANCE, type Ball, type Chain, type PathGeometry } from '../core'
import { TEX } from './textures'
import { createMarble3D, createSymbol, MARBLE3D, ROLL_FRAMES } from './marble3d'
import { createRollGlint, ROLL_GLINT } from './marbles/rollGlint'
import { equippedMarbleStyle, marbleColorOf, marbleSymbolOf } from './theme'

/**
 * Every visible marble with its interpolated track distance (simulation
 * units): between the previous tick's `pd` and the current `d`.
 */
export function forEachShown(chain: Chain, alpha: number, fn: (ball: Ball, d: number) => void): void {
  for (const seg of chain.segments) {
    for (const ball of seg.balls) {
      if (ball.d < 0) continue
      const from = ball.pd ?? ball.d
      fn(ball, from + (ball.d - from) * alpha)
    }
  }
}

/** A marble's temporary swell animation (the insertion wave). */
interface Pulse {
  start: number
  strength: number
}

/**
 * Draws the chain. It has no state of its own: every frame it reads the
 * core model and positions the sprites (render-only; never writes to the chain).
 *
 * Sprites come from a pool: create/destroy every frame causes garbage
 * collection pauses and visible stutter in mobile browsers. The hot path
 * allocates nothing per frame (see `Polyline.pointAtInto`).
 */
export class ChainView {
  private readonly marbles: Phaser.GameObjects.Image[] = []
  /** Rolling mode only: the lighting overlay and the colour-blind mark. */
  private readonly shades: Phaser.GameObjects.Image[] = []
  private readonly symbols: Phaser.GameObjects.Image[] = []
  private readonly shadows: Phaser.GameObjects.Image[] = []
  /**
   * The default set rolls (tinted albedo frames + fixed shade). Premium sets
   * paint their own material into one still texture and keep that path.
   */
  private readonly rolling: boolean
  private readonly radius: number
  private readonly icons: Phaser.GameObjects.Image[] = []
  /** Power marbles: a wide soft halo and a tight hot core (cheap two-size bloom). */
  private readonly halos: Phaser.GameObjects.Image[] = []
  private readonly cores: Phaser.GameObjects.Image[] = []
  private readonly pulses = new Map<number, Pulse>()
  private used = 0

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly chain: Chain,
    private readonly spacing: number,
    /** The track geometry ON SCREEN: the roll direction is its tangent. */
    private readonly path: PathGeometry,
    /** Screen pixels per simulation pixel (the chain's `d` is in simulation units). */
    private readonly k = 1,
  ) {
    const style = equippedMarbleStyle()
    this.rolling = !style || style === 'classic'
    this.radius = spacing / 2
    if (this.rolling) createMarble3D(scene)
    else createRollGlint(scene)
  }

  private obtain(index: number): void {
    if (this.marbles[index]) return

    this.shadows[index] = this.scene.add
      .image(0, 0, this.rolling ? MARBLE3D.shadow : TEX.glow)
      .setDepth(8)
    if (!this.rolling) this.shadows[index].setTint(0x000000).setAlpha(0.34)

    this.marbles[index] = this.scene.add
      .image(0, 0, this.rolling ? MARBLE3D.roll : TEX.marble(BALANCE.colors[0]), 0)
      .setDisplaySize(this.spacing, this.spacing)
      .setDepth(12)
    if (this.rolling) {
      this.symbols[index] = this.scene.add.image(0, 0, MARBLE3D.shade).setDepth(12.1).setVisible(false)
      this.shades[index] = this.scene.add.image(0, 0, MARBLE3D.shade).setDepth(12.2)
    } else {
      // Premium sets: a faint rolling seam over the still material.
      this.shades[index] = this.scene.add.image(0, 0, ROLL_GLINT, 0).setDepth(12.2)
    }

    const glow = (depth: number): Phaser.GameObjects.Image =>
      this.scene.add.image(0, 0, TEX.glow).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth).setVisible(false)
    this.halos[index] = glow(11)
    this.cores[index] = glow(12.3)

    // The power icon sits on the marble; hidden on marbles without a power.
    this.icons[index] = this.scene.add
      .image(0, 0, TEX.power('bomb'))
      .setDisplaySize(this.spacing * 0.78, this.spacing * 0.78)
      .setDepth(14)
      .setVisible(false)
  }

  /**
   * Briefly swells a marble and its neighbours. Looks as if the inserted shot
   * sent a physical wave through the chain; gives the hit weight.
   */
  ripple(ballIds: number[], strength = 1): void {
    const now = this.scene.time.now
    ballIds.forEach((id, i) => {
      this.pulses.set(id, { start: now + i * 28, strength: strength / (1 + i * 0.8) })
    })
  }

  /**
   * @param alpha How far the display is between the last two simulation
   *   ticks (0..1): marbles are drawn between their previous and current
   *   position, so motion stays smooth on 120/144 Hz screens.
   */
  render(alpha = 1): void {
    this.used = 0
    this.now = this.scene.time.now
    forEachShown(this.chain, alpha, this.drawBall)

    for (let i = this.used; i < this.marbles.length; i++) {
      this.marbles[i].setVisible(false)
      this.shadows[i].setVisible(false)
      this.shades[i]?.setVisible(false)
      this.symbols[i]?.setVisible(false)
      this.icons[i].setVisible(false)
      this.halos[i].setVisible(false)
      this.cores[i].setVisible(false)
    }
  }

  /** Frame time for `drawBall` (set by `render`). */
  private now = 0
  /** Scratch vectors: no allocation per marble per frame. */
  private readonly pos = { x: 0, y: 0 }
  private readonly tan = { x: 0, y: 0 }

  private pointAt(d: number): { x: number; y: number } {
    const p = this.path
    if (p.pointAtInto) return p.pointAtInto(d, this.pos)
    const v = p.pointAt(d)
    this.pos.x = v.x
    this.pos.y = v.y
    return this.pos
  }

  private tangentAt(d: number): { x: number; y: number } {
    const p = this.path
    return p.tangentAtInto ? p.tangentAtInto(d, this.tan) : p.tangentAt(d)
  }

  /** One marble's sprites; created once, so `render` allocates no closure. */
  private readonly drawBall = (ball: Ball, d: number): void => {
    const now = this.now
    const pos = this.pointAt(d * this.k)
    const i = this.used++
    this.obtain(i)

    // Damped pulse: 1 + k * e^(-t), swells fast and settles back.
    let scale = 1
    const pulse = this.pulses.get(ball.id)
    if (pulse) {
      const elapsed = (now - pulse.start) / 1000
      if (elapsed < 0) {
        scale = 1
      } else if (elapsed > 0.5) {
        this.pulses.delete(ball.id)
      } else {
        scale = 1 + 0.38 * pulse.strength * Math.exp(-elapsed * 9) * Math.cos(elapsed * 26)
      }
    }

    // A power-up marble pulses: the player must hit it in time.
    const icon = this.icons[i]
    if (ball.power) {
      const beat = 1 + 0.12 * Math.sin(now / 110)
      icon
        .setTexture(TEX.power(ball.power))
        .setPosition(pos.x, pos.y)
        .setDisplaySize(this.spacing * 0.78 * beat, this.spacing * 0.78 * beat)
        .setVisible(true)
      const tint = marbleColorOf(ball.color)
      const wave = 0.5 + 0.5 * Math.sin(now / 220 + ball.id)
      this.halos[i]
        .setTint(tint)
        .setPosition(pos.x, pos.y)
        .setDisplaySize(this.spacing * (2.6 + 0.5 * wave), this.spacing * (2.6 + 0.5 * wave))
        .setAlpha(0.32 + 0.22 * wave)
        .setVisible(true)
      this.cores[i]
        .setTint(0xffffff)
        .setPosition(pos.x, pos.y)
        .setDisplaySize(this.spacing * 1.15, this.spacing * 1.15)
        .setAlpha(0.12 + 0.12 * wave)
        .setVisible(true)
    } else {
      icon.setVisible(false)
      this.halos[i].setVisible(false)
      this.cores[i].setVisible(false)
    }

    const size = this.spacing * scale
    const marble = this.marbles[i]
    if (this.rolling) {
      // Shadow texture is 2× the marble (it holds the offset cast shadow).
      this.shadows[i].setPosition(pos.x, pos.y).setDisplaySize(size * 2, size * 2).setVisible(true)
      // Roll: frame from the distance travelled, sprite turned to the
      // direction of travel. Backwards motion rolls backwards for free.
      const turns = (d * this.k) / (Math.PI * 2 * this.radius)
      const frame = ((Math.floor(turns * ROLL_FRAMES) % ROLL_FRAMES) + ROLL_FRAMES) % ROLL_FRAMES
      const tan = this.tangentAt(d * this.k)
      marble
        .setFrame(frame)
        .setTint(marbleColorOf(ball.color))
        .setRotation(Math.atan2(tan.y, tan.x))
        .setPosition(pos.x, pos.y)
        .setDisplaySize(size, size)
        .setVisible(true)
      const symbol = marbleSymbolOf(ball.color)
      const sym = this.symbols[i]
      if (symbol !== 'none') {
        sym.setTexture(createSymbol(this.scene, symbol)).setPosition(pos.x, pos.y).setDisplaySize(size, size).setVisible(true)
      } else sym.setVisible(false)
      this.shades[i].setPosition(pos.x, pos.y).setDisplaySize(size, size).setVisible(true)
    } else {
      this.shadows[i]
        .setPosition(pos.x + size * 0.08, pos.y + size * 0.16)
        .setDisplaySize(size * 1.5, size * 1.5)
        .setVisible(true)
      marble.setTexture(TEX.marble(ball.color)).setPosition(pos.x, pos.y).setDisplaySize(size, size).setVisible(true)
      const turns = (d * this.k) / (Math.PI * 2 * this.radius)
      const frame = ((Math.floor(turns * ROLL_FRAMES) % ROLL_FRAMES) + ROLL_FRAMES) % ROLL_FRAMES
      const tan = this.tangentAt(d * this.k)
      this.shades[i]
        .setFrame(frame)
        .setRotation(Math.atan2(tan.y, tan.x))
        .setPosition(pos.x, pos.y)
        .setDisplaySize(size, size)
        .setVisible(true)
    }
  }

  /** Yeni giren topun oturma animasyonu. */
  popAt(x: number, y: number, color: number): void {
    const pop = this.scene.add
      .image(x, y, TEX.marble(color))
      .setDisplaySize(this.spacing, this.spacing)
      .setDepth(13)

    this.scene.tweens.add({
      targets: pop,
      scaleX: pop.scaleX * 1.6,
      scaleY: pop.scaleY * 1.6,
      alpha: 0,
      duration: 260,
      ease: 'Quad.easeOut',
      onComplete: () => pop.destroy(),
    })
  }
}
