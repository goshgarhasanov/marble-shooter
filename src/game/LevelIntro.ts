import Phaser from 'phaser'
import { t } from '../i18n'
import { reducedMotion } from './Fx'
import type { Layout } from './layout'
import { TEX } from './textures'
import { FONT, PALETTE } from './ui'

/** HUD'ın (56) üstünde, duraklatma katmanının (70) altında. */
const DEPTH = 65

export class LevelIntro {
  /**
   * Bölüm başında kısa bir giriş oynatır, bitince onDone() çağırır.
   *
   * Oynanışı BEKLETMEZ: hiçbir nesnesi tıklanabilir değil, ilk dokunuşta
   * anında atlanır ve o dokunuş oyuna geçer. Giriş animasyonu için oyuncuyu
   * bekletmek, portalda ikinci bölüme geçmeden bıraktıran şeydir.
   */
  static play(
    scene: Phaser.Scene,
    layout: Layout,
    info: { number: number; title: string; note?: string },
    onDone: () => void,
  ): void {
    const ui = layout.ui
    const cx = layout.w / 2
    // Hareket azaltma açıkken kayma ve parlama yok, sade bir sönümleme kalır.
    const quick = reducedMotion()

    // Parlama: yazının arkasında büyüyüp sönen altın leke.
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
        // Uzun bölüm adı dar telefonda taşmasın; panel yok, sınır ekranın kendisi.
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

    // `skip` cleanup'tan önce kullanılıyor ama çağrılmıyor — hoisting güvenli.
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

    // İçeri kay + belir.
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
    // Parlayıp sön.
    scene.tweens.add({
      targets: glow,
      alpha: { from: 0, to: 0.5 },
      duration: 300,
      hold: 120,
      yoyo: true,
      ease: 'Sine.easeOut',
    })
    // Dışarı kay + kaybol. Toplam ~1.1 sn: görülür ama beklenmez.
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
