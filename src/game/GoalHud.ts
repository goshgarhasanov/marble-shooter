import Phaser from 'phaser'
import type { LevelSpec } from '../core'
import { mechanicName, tv } from '../i18n/variety'
import { reducedMotion } from './Fx'
import type { Layout } from './layout'
import { MECHANIC_COLOR, mechanicIcon } from './mechanicArt'
import { FONT } from './ui'

/**
 * The level's goals, top-left under the HUD: one chip per active mechanic
 * (shots left and the clock count down live), plus the 3-star shot goal so
 * the player always knows how close the next star is. Kept out of Hud.ts
 * so the main HUD layout stays untouched.
 */
export class GoalHud {
  private readonly shots?: Phaser.GameObjects.Text
  private readonly clock?: Phaser.GameObjects.Text
  private readonly star: Phaser.GameObjects.Text
  private lastShots = -1
  private lastClock = -1
  private lastStar = ''
  private readonly reduced = reducedMotion()

  constructor(
    private readonly scene: Phaser.Scene,
    l: Layout,
    private readonly spec: LevelSpec,
  ) {
    const ui = l.ui
    const x0 = l.safeLeft + 14 * ui
    // Below the row of life frogs under the score panel.
    let y = l.hudTop + 44 * ui
    const iconSize = Math.round(26 * ui)
    const style = (color: string): Phaser.Types.GameObjects.Text.TextStyle => ({
      fontFamily: FONT,
      fontSize: `${Math.round(15 * ui)}px`,
      fontStyle: 'bold',
      color,
      stroke: '#000000',
      strokeThickness: 4,
    })

    for (const m of spec.mechanics) {
      scene.add.image(x0 + iconSize / 2, y, mechanicIcon(scene, m, 64)).setDisplaySize(iconSize, iconSize).setDepth(55)
      const col = `#${MECHANIC_COLOR[m].toString(16).padStart(6, '0')}`
      const text = scene.add.text(x0 + iconSize + 6 * ui, y, mechanicName(m), style(col)).setOrigin(0, 0.5).setDepth(55)
      if (m === 'shots') this.shots = text
      if (m === 'timer') this.clock = text
      y += iconSize + 6 * ui
    }
    this.star = scene.add.text(x0, y, '', style('#f5d90a')).setOrigin(0, 0.5).setDepth(55)
  }

  /** Called every frame; only redraws what changed. */
  update(shotsFired: number, shotsLeft: number, secondsLeft: number): void {
    if (this.shots && shotsLeft !== this.lastShots) {
      this.lastShots = shotsLeft
      this.shots.setText(`${tv('shotsLeft')} ${shotsLeft}`).setColor(shotsLeft <= 5 ? '#ff6b6b' : '#ffb27a')
      if (shotsLeft <= 5 && !this.reduced) this.pulse(this.shots)
    }
    const whole = Math.ceil(secondsLeft)
    if (this.clock && Number.isFinite(whole) && whole !== this.lastClock) {
      this.lastClock = whole
      const mm = Math.floor(whole / 60)
      const ss = String(whole % 60).padStart(2, '0')
      this.clock.setText(`${tv('timeLeft')} ${mm}:${ss}`).setColor(whole <= 10 ? '#ff6b6b' : '#f5d90a')
      if (whole <= 10 && !this.reduced) this.pulse(this.clock)
    }
    // Live 3-star goal: "★★★ ≤ 36 · 12" — fades once it is out of reach.
    const par = this.spec.parShots
    const star = `${tv('starGoal', { n: par })}  ·  ${shotsFired}`
    if (star !== this.lastStar) {
      this.lastStar = star
      this.star.setText(star).setAlpha(shotsFired > par ? 0.4 : 1)
    }
  }

  private pulse(t: Phaser.GameObjects.Text): void {
    this.scene.tweens.killTweensOf(t)
    t.setScale(1.25)
    this.scene.tweens.add({ targets: t, scale: 1, duration: 260, ease: 'Back.easeOut' })
  }
}
