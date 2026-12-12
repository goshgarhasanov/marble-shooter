/** Level-start title card ("LEVEL 3" + theme name) played over the board; skippable, never blocks input. */
import Phaser from 'phaser'
import { t } from '../i18n'
import { reducedMotion } from './Fx'
import type { Layout } from './layout'
import { TEX } from './textures'
import { FONT, PALETTE } from './ui'

/** Above the HUD (56), below the pause layer (70). */
const DEPTH = 65

export class LevelIntro {
  /**
   * Plays a short intro at level start and calls onDone() when finished.
   *
   * It does NOT hold up gameplay: none of its objects are clickable, it is
   * skipped instantly on the first touch and that touch goes to the game.
   * Making the player wait for an intro animation is what makes people quit
   * on a portal before reaching level two.
   */
  static play(
    scene: Phaser.Scene,
    layout: Layout,
    info: { number: number; title: string; note?: string },
    onDone: () => void,
  ): void {
    const ui = layout.ui
    const cx = layout.w / 2
    // With reduced motion there is no slide or flare, just a plain fade.
    const quick = reducedMotion()

    // Flare: a gold blot that grows and fades behind the text.
    const glow = scene.add
      .image(0, 0, TEX.glow)
      .setDisplaySize(Math.min(layout.w * 0.9, 460 * ui), 190 * ui)
      .setTint(PALETTE.goldInt)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)

    const number = scene.add
      .text(0, -20 * ui, `${t('level')} ${info.number}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(46 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 8 * ui,
      })
      .setOrigin(0.5)

    const title = scene.add
      .text(0, 26 * ui, info.title.toUpperCase(), {
        fontFamily: FONT,
        fontSize: `${Math.round(22 * ui)}px`,
        color: PALETTE.text,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 5 * ui,
        align: 'center',
        // A long level name must not overflow a narrow phone; no panel, the screen itself is the limit.
        wordWrap: { width: Math.min(layout.w * 0.86, 420 * ui) },
      })
      .setOrigin(0.5)

    const parts: Phaser.GameObjects.GameObject[] = [glow, number, title]
    // Optional call-out under the title, e.g. "NEW COLOUR!".
    if (info.note) {
      parts.push(
        scene.add
          .text(0, 64 * ui, info.note, {
            fontFamily: FONT,
            fontSize: `${Math.round(20 * ui)}px`,
            color: '#7ee0a0',
            fontStyle: 'bold',
            stroke: '#000000',
            strokeThickness: 5 * ui,
          })
          .setOrigin(0.5),
      )
    }
    const root = scene.add
      .container(cx, layout.play.cy, parts)
      .setDepth(DEPTH)
      .setAlpha(0)

    let done = false

    const cleanup = (): void => {
      scene.tweens.killTweensOf([root, glow, number])
      scene.input.off('pointerdown', skip)
      scene.events.off('shutdown', cleanup)
      root.destroy()
    }

    const finish = (): void => {
      if (done) return
      done = true
      cleanup()
      onDone()
    }

    // `skip` is referenced before cleanup but not called there; hoisting is safe.
    function skip(): void {
      finish()
    }

    scene.input.on('pointerdown', skip)
    scene.events.once('shutdown', cleanup)

    if (quick) {
      scene.tweens.add({
        targets: root,
        alpha: 1,
        duration: 140,
        hold: 620,
        yoyo: true,
        onComplete: finish,
      })
      return
    }

    root.setX(cx - 64 * ui)

    // Slide in + appear.
    scene.tweens.add({
      targets: root,
      x: cx,
      alpha: 1,
      duration: 280,
      ease: 'Cubic.easeOut',
    })
    scene.tweens.add({
      targets: number,
      scale: { from: 0.82, to: 1 },
      duration: 340,
      ease: 'Back.easeOut',
    })
    // Flare up and fade.
    scene.tweens.add({
      targets: glow,
      alpha: { from: 0, to: 0.5 },
      duration: 300,
      hold: 120,
      yoyo: true,
      ease: 'Sine.easeOut',
    })
    // Slide out + disappear. ~1.1 s in total: seen, but not waited for.
    scene.tweens.add({
      targets: root,
      x: cx + 74 * ui,
      alpha: 0,
      delay: 780,
      duration: 300,
      ease: 'Cubic.easeIn',
      onComplete: finish,
    })
  }
}
