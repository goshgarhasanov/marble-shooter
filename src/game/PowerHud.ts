/**
 * The hero power button: the hero's portrait in a round badge, a meter
 * ring that fills from pops, and a burst of light when it is ready. Tap it
 * (or press E) to cast. Also shows what a power keeps on screen: the
 * timer of a timed power, armed shots, the stash slot and the Owl's
 * glimpse of the next marbles.
 */
import Phaser from 'phaser'
import { shopT } from '../i18n/shop'
import type { Layout } from './layout'
import { TEX } from './textures'
import { FONT } from './ui'

export interface PowerHudState {
  meter: number
  ready: boolean
  /** 0..1 left on a timed effect. */
  timed: number
  /** Shots still armed (pips). */
  armed: number
  stash: number | null
  /** Upcoming marbles to show (foresight), empty when hidden. */
  upcoming: number[]
}

export class PowerHud {
  readonly x: number
  readonly y: number
  readonly r: number
  private readonly ring: Phaser.GameObjects.Graphics
  private readonly badge: Phaser.GameObjects.Container
  private readonly halo: Phaser.GameObjects.Image
  private readonly hint: Phaser.GameObjects.Text
  private readonly slot: Phaser.GameObjects.Image
  private readonly slotRing: Phaser.GameObjects.Graphics
  private readonly preview: Phaser.GameObjects.Image[] = []
  private wasReady = false
  private shown = -1

  constructor(
    private readonly scene: Phaser.Scene,
    l: Layout,
    portrait: string,
    private readonly color: number,
    name: string,
    hasStash: boolean,
    private readonly shooter: { x: number; y: number; size: number },
    onCast: () => void,
  ) {
    const ui = l.ui
    this.r = 34 * ui
    this.x = l.w - l.safeRight - this.r - 22 * ui
    this.y = l.h - l.hudBottom - this.r - 18 * ui

    this.halo = scene.add
      .image(this.x, this.y, TEX.glow)
      .setDisplaySize(this.r * 4.4, this.r * 4.4)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(54)
    const disc = scene.add.circle(0, 0, this.r, 0x0b1020, 0.92).setStrokeStyle(2 * ui, 0x000000, 0.6)
    const face = scene.add.image(0, 0, portrait).setDisplaySize(this.r * 1.75, this.r * 1.75)
    this.badge = scene.add.container(this.x, this.y, [disc, face]).setDepth(55)
    this.badge.setSize(this.r * 2.4, this.r * 2.4)
    this.badge.setInteractive({ useHandCursor: true })
    this.badge.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e?.stopPropagation?.()
      onCast()
    })

    this.ring = scene.add.graphics().setDepth(56)
    scene.add
      .text(this.x, this.y - this.r - 12 * ui, name.toUpperCase(), {
        fontFamily: FONT,
        fontSize: `${Math.round(11 * ui)}px`,
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 3 * ui,
      })
      .setOrigin(0.5)
      .setDepth(56)
    this.hint = scene.add
      .text(this.x, this.y + this.r + 11 * ui, shopT('powerTap'), {
        fontFamily: FONT,
        fontSize: `${Math.round(11 * ui)}px`,
        fontStyle: 'bold',
        color: '#ffe08a',
        stroke: '#000000',
        strokeThickness: 3 * ui,
      })
      .setOrigin(0.5)
      .setDepth(56)
      .setAlpha(0)

    // Stash slot: a bubble to the left of the badge.
    const sx = this.x - this.r * 2.2
    this.slotRing = scene.add.graphics().setDepth(55).setVisible(hasStash)
    this.slotRing.fillStyle(0x1a0f1e, 0.85)
    this.slotRing.fillCircle(sx, this.y, this.r * 0.62)
    this.slotRing.lineStyle(2.5 * ui, 0xff9ad5, 0.9)
    this.slotRing.strokeCircle(sx, this.y, this.r * 0.62)
    this.slot = scene.add.image(sx, this.y, TEX.glow).setDisplaySize(this.r * 0.95, this.r * 0.95).setDepth(56).setVisible(false)

    for (let i = 0; i < 3; i++) {
      this.preview.push(scene.add.image(0, 0, TEX.glow).setDepth(21).setVisible(false))
    }
    this.draw({ meter: 0, ready: false, timed: 0, armed: 0, stash: null, upcoming: [] })
  }

  /** Where the stash slot is (for the bubble animation). */
  get slotPoint(): { x: number; y: number } {
    return { x: this.slot.x, y: this.slot.y }
  }

  /** Did a pointer land on the badge (the scene must not fire then)? */
  hits(x: number, y: number): boolean {
    return Phaser.Math.Distance.Between(x, y, this.x, this.y) <= this.r * 1.2
  }

  draw(s: PowerHudState): void {
    const g = this.ring
    const r = this.r
    const lw = Math.max(3, r * 0.16)
    g.clear()
    g.lineStyle(lw, 0x000000, 0.55)
    g.strokeCircle(this.x, this.y, r + lw * 0.2)
    // Meter: fills clockwise from the top; gold when ready.
    const meterColor = s.ready ? 0xffe08a : this.color
    if (s.meter > 0) {
      g.lineStyle(lw, meterColor, 1)
      g.beginPath()
      g.arc(this.x, this.y, r + lw * 0.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, s.meter), false)
      g.strokePath()
    }
    // Timed effect: an inner white ring running down.
    if (s.timed > 0) {
      g.lineStyle(lw * 0.55, 0xffffff, 0.9)
      g.beginPath()
      g.arc(this.x, this.y, r - lw * 0.7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * s.timed, false)
      g.strokePath()
    }
    // Armed shots: pips under the badge.
    for (let i = 0; i < Math.min(s.armed, 6); i++) {
      const px = this.x + (i - (Math.min(s.armed, 6) - 1) / 2) * r * 0.36
      g.fillStyle(this.color, 1)
      g.fillCircle(px, this.y + r + lw * 1.6, r * 0.12)
      g.lineStyle(1.5, 0xffffff, 0.9)
      g.strokeCircle(px, this.y + r + lw * 1.6, r * 0.12)
    }

    if (s.ready !== this.wasReady) {
      this.wasReady = s.ready
      this.scene.tweens.killTweensOf([this.halo, this.badge, this.hint])
      if (s.ready) {
        this.halo.setAlpha(0.9).setScale(this.halo.scale * 0.6)
        this.scene.tweens.add({ targets: this.halo, alpha: 0.4, scale: (this.r * 4.4) / this.halo.width, duration: 500, ease: 'Cubic.easeOut' })
        this.scene.tweens.add({ targets: this.halo, alpha: { from: 0.25, to: 0.6 }, duration: 650, delay: 500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
        this.scene.tweens.add({ targets: this.badge, scale: 1.12, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
        this.scene.tweens.add({ targets: this.hint, alpha: 1, duration: 200 })
      } else {
        this.halo.setAlpha(0)
        this.badge.setScale(1)
        this.hint.setAlpha(0)
      }
    }

    // Stash slot.
    if (s.stash !== null) {
      this.slot.setTexture(TEX.marble(s.stash)).setDisplaySize(this.r * 0.95, this.r * 0.95).setVisible(true)
    } else this.slot.setVisible(false)

    // Foresight: the next marbles in an arc beside the hero.
    const key = s.upcoming.join(',')
    const n = s.upcoming.length
    if (this.shown !== n || key) {
      this.shown = n
      this.preview.forEach((img, i) => {
        if (i >= n) {
          img.setVisible(false)
          return
        }
        const a = -0.9 + i * 0.55
        const d = this.shooter.size * 0.95
        const size = this.shooter.size * (0.38 - i * 0.05)
        img
          .setTexture(TEX.marble(s.upcoming[i]))
          .setPosition(this.shooter.x + Math.cos(a) * d, this.shooter.y + Math.sin(a) * d)
          .setDisplaySize(size, size)
          .setAlpha(0.95 - i * 0.15)
          .setVisible(true)
      })
    }
  }
}
