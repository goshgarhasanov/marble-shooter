import type Phaser from 'phaser'
import type { Chain, PathGeometry } from '../core'
import { forEachShown } from './ChainView'
import { chameleonRing, goldenRing, lockOverlay } from './mechanicArt'

/**
 * Draws ice/stone locks and chameleon rings over a chain's marbles. Runs
 * after ChainView each frame and only touches its own pooled sprites, so it
 * stays independent of how the marbles themselves are painted.
 */
export class LockView {
  private readonly pool: Phaser.GameObjects.Image[] = []

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly chain: Chain,
    private readonly spacing: number,
    /** The track on screen and screen pixels per simulation pixel. */
    private readonly path: PathGeometry,
    private readonly k = 1,
  ) {
    lockOverlay(scene, 'ice')
    lockOverlay(scene, 'stone')
    lockOverlay(scene, 'cracked')
    chameleonRing(scene)
    goldenRing(scene)
  }

  /** Scratch vector for the per-marble position. */
  private readonly pos = { x: 0, y: 0 }

  render(alpha = 1): void {
    let used = 0
    const spin = this.scene.time.now / 600
    forEachShown(this.chain, alpha, (ball, d) => {
      if (!ball.lock && !ball.chameleon && !ball.golden) return
      const pos = this.path.pointAtInto ? this.path.pointAtInto(d * this.k, this.pos) : this.path.pointAt(d * this.k)
      const img = this.obtain(used++)
      if (ball.lock) {
        const key = ball.lock >= 2 ? 'lock_stone_96' : ball.lock === 1 && ball.wasStone ? 'lock_cracked_96' : 'lock_ice_96'
        img.setTexture(key).setRotation(0).setDisplaySize(this.spacing * 1.04, this.spacing * 1.04)
      } else if (ball.golden) {
        const pulse = 1.35 + 0.12 * Math.sin(spin * 4)
        img.setTexture('golden_ring_96').setRotation(spin).setDisplaySize(this.spacing * pulse, this.spacing * pulse)
      } else {
        img.setTexture('chameleon_ring_96').setRotation(spin).setDisplaySize(this.spacing * 1.18, this.spacing * 1.18)
      }
      img.setPosition(pos.x, pos.y).setVisible(true)
    })
    for (let i = used; i < this.pool.length; i++) this.pool[i].setVisible(false)
  }

  private obtain(i: number): Phaser.GameObjects.Image {
    if (!this.pool[i]) this.pool[i] = this.scene.add.image(0, 0, 'lock_ice_96').setDepth(13)
    return this.pool[i]
  }
}
