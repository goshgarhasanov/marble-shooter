import Phaser from 'phaser'
import type { Vec2 } from '../core'
import { tv } from '../i18n/variety'
import { reducedMotion } from './Fx'
import { mechanicIcon } from './mechanicArt'
import { FONT } from './ui'

/**
 * The chapter guardian on screen: a pharaoh mask in a corner of the board
 * with its own HP bar. It flinches when hurt, glows red when enraged,
 * throws bolts at the marbles it petrifies and bursts when it falls.
 * The rules live in core (`Boss`); this only shows them.
 */
export class BossView {
  private readonly mask: Phaser.GameObjects.Image
  private readonly glow: Phaser.GameObjects.Arc
  private readonly barBack: Phaser.GameObjects.Rectangle
  private readonly barFill: Phaser.GameObjects.Rectangle
  private readonly label: Phaser.GameObjects.Text
  private readonly barW: number
  private readonly size: number
  private readonly reduced = reducedMotion()
  private enraged = false
  /** The tablet piece the guardian holds; it drops when the guardian falls. */
  private readonly fragment: Phaser.GameObjects.Container

  constructor(
    private readonly scene: Phaser.Scene,
    readonly x: number,
    readonly y: number,
    size: number,
    ui: number,
  ) {
    this.size = size
    this.glow = scene.add.circle(x, y, size * 0.62, 0xe5484d, 0.18).setDepth(5)
    this.mask = scene.add.image(x, y, mechanicIcon(scene, 'boss', 160)).setDisplaySize(size, size).setDepth(6)
    this.barW = size * 1.3
    const by = y + size * 0.62
    this.barBack = scene.add.rectangle(x - this.barW / 2, by, this.barW, 9 * ui, 0x000000, 0.7).setOrigin(0, 0.5).setDepth(6)
    this.barFill = scene.add.rectangle(x - this.barW / 2, by, this.barW, 9 * ui, 0xe5484d).setOrigin(0, 0.5).setDepth(6)
    this.label = scene.add
      .text(x, by + 14 * ui, tv('guardian'), {
        fontFamily: FONT,
        fontSize: `${Math.round(12 * ui)}px`,
        fontStyle: 'bold',
        color: '#ffb4b4',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0)
      .setDepth(6)

    // The prize, held in plain sight (a visible, closable gap).
    const fw = size * 0.34
    const piece = scene.add.rectangle(0, 0, fw, fw * 1.25, 0xf5c531).setStrokeStyle(2, 0x6b3d12)
    const glyphs = scene.add.graphics()
    glyphs.lineStyle(2, 0x6b3d12, 0.9)
    for (let i = 0; i < 3; i++) glyphs.lineBetween(-fw * 0.3, -fw * 0.35 + i * fw * 0.32, fw * 0.3, -fw * 0.35 + i * fw * 0.32)
    this.fragment = scene.add.container(x - size * 0.62, y + size * 0.18, [piece, glyphs]).setDepth(7).setAngle(-12)

    if (!this.reduced) {
      scene.tweens.add({ targets: this.fragment, angle: 8, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
      scene.tweens.add({ targets: this.mask, y: y - size * 0.05, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
      scene.tweens.add({ targets: this.glow, alpha: 0.32, duration: 1200, yoyo: true, repeat: -1 })
    }
  }

  setHp(fraction: number): void {
    const f = Phaser.Math.Clamp(fraction, 0, 1)
    this.scene.tweens.add({ targets: this.barFill, width: this.barW * f, duration: 200 })
    const enraged = f > 0 && f <= 0.5
    if (enraged && !this.enraged) {
      this.enraged = true
      this.glow.setFillStyle(0xff2a2a, 0.35)
      this.mask.setTint(0xffb0a0)
    }
  }

  /** Flinch on damage. */
  hit(): void {
    if (this.reduced) return
    this.scene.tweens.killTweensOf(this.mask)
    this.mask.setScale(this.mask.scaleX * 0.88)
    this.scene.tweens.add({
      targets: this.mask,
      scaleX: this.size / this.mask.width,
      scaleY: this.size / this.mask.height,
      duration: 220,
      ease: 'Back.easeOut',
    })
  }

  /** Bolts from the mask to each target. */
  strike(targets: Vec2[], color = 0xbfb8ae): void {
    const g = this.scene.add.graphics().setDepth(17)
    g.lineStyle(3, color, 0.95)
    for (const t of targets) {
      const mx = (this.x + t.x) / 2 + (Math.random() - 0.5) * 60
      const my = (this.y + t.y) / 2 + (Math.random() - 0.5) * 60
      g.beginPath()
      g.moveTo(this.x, this.y)
      g.lineTo(mx, my)
      g.lineTo(t.x, t.y)
      g.strokePath()
    }
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 450, onComplete: () => g.destroy() })
    if (!this.reduced) this.scene.cameras.main.shake(180, 0.006)
  }

  /** Defeat: the mask bursts and fades; the tablet piece drops to the centre. */
  die(): void {
    this.scene.tweens.killTweensOf(this.fragment)
    const cam = this.scene.cameras.main
    this.scene.tweens.add({
      targets: this.fragment,
      x: cam.width / 2,
      y: cam.height / 2,
      scale: 2.4,
      angle: 0,
      duration: this.reduced ? 0 : 900,
      ease: 'Cubic.easeInOut',
      onComplete: () => this.scene.tweens.add({ targets: this.fragment, alpha: 0, delay: 500, duration: 400 }),
    })
    this.barFill.width = 0
    const ring = this.scene.add.circle(this.x, this.y, this.size * 0.4, 0xf5c531, 0.6).setDepth(18)
    this.scene.tweens.add({ targets: ring, scale: 4, alpha: 0, duration: 700, onComplete: () => ring.destroy() })
    this.scene.tweens.killTweensOf(this.mask)
    this.scene.tweens.add({
      targets: [this.mask, this.glow, this.barBack, this.barFill, this.label],
      alpha: 0,
      angle: this.reduced ? 0 : 25,
      duration: 800,
    })
  }
}
