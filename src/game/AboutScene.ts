import Phaser from 'phaser'
import { BALANCE } from '../core'
import { t } from '../i18n'
import { layoutOf, onResize } from './layout'
import { createAllTextures, drawBackground, TEX, frogCursorCss } from './textures'
import {
  appear,
  driftingMarbles,
  fadeInScene,
  FONT,
  makeButton,
  nebula,
  panelTexture,
  PALETTE,
  reducedMotion,
  transitionTo,
  twinkles,
} from './ui'
import { RS } from './dpr'

export class AboutScene extends Phaser.Scene {
  constructor() {
    super('about')
  }

  create(): void {
    const l = layoutOf(this)
    createAllTextures(this)
    drawBackground(this, l.w, l.h)
    nebula(this, l.w, l.h, BALANCE.colors)
    twinkles(this, l.w, l.h, 16)
    driftingMarbles(
      this,
      (i) => TEX.marble(BALANCE.colors[i % BALANCE.colors.length]),
      l.isPortrait ? 7 : 10,
      l.w,
      l.h,
    )

    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const cx = l.w / 2

    const backBtn = makeButton(
      this,
      cx,
      l.h - 54 * l.ui,
      Math.min(l.w * 0.5, 230 * l.ui),
      56 * l.ui,
      t('back'),
      () => transitionTo(this, 'menu'),
      { fontSize: Math.round(22 * l.ui) },
    )
    backBtn.container.setDepth(10)

    const title = this.add
      .text(cx, 0, t('aboutTitle'), {
        fontFamily: FONT,
        fontSize: `${Math.round(42 * l.ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#1a1206',
        strokeThickness: 8 * l.ui,
      })
      .setOrigin(0.5)
      .setDepth(10)

    const panelW = Math.min(l.w * 0.94, 720 * l.ui)
    // Metin ölçeğine alt sınır: `l.ui` dikey telefonda 0.62'ye düşüyor ve imza
    // bloğu (ayırıcı + imza + sürüm) okunmaz biçimde sıkışıyordu. Gövde zaten
    // sarmalandığı için büyük punto taşmaya değil, fazladan satıra yol açar.
    const u = Math.max(l.ui, 0.8)

    // Gövde metni ÖNCE kuruluyor: panel yüksekliği ölçülen metinden türetiliyor.
    // Sabit oranlı panel, dile göre uzayan metinde ya taşıyor ya da altında
    // kocaman boşluk bırakıyordu.
    const body = this.add
      .text(cx, 0, t('aboutBody'), {
        fontFamily: FONT,
        fontSize: `${Math.round(19 * u)}px`,
        color: PALETTE.text,
        align: 'center',
        lineSpacing: 8 * u,
        wordWrap: { width: panelW - 60 * u },
      })
      .setOrigin(0.5)
      .setDepth(10)

    // Gövde + ayırıcı + imza + sürüm.
    const creditBlock = 108 * u
    const pad = 30 * u
    const panelH = pad * 2 + body.height + creditBlock

    const gap = 28 * l.ui
    const areaTop = l.h * 0.06
    const areaBottom = backBtn.container.y - 46 * l.ui
    const blockTop = areaTop + Math.max(0, (areaBottom - areaTop - title.height - gap - panelH) / 2)

    title.setY(blockTop + title.height / 2)
    const panelCy = blockTop + title.height + gap + panelH / 2

    const key = `panel_about_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(this, key, panelW, panelH, PALETTE.goldInt, { radius: 22 })
    const panel = this.add.image(cx, panelCy, key).setDepth(5)

    body.setY(panelCy - panelH / 2 + pad + body.height / 2)

    // --- Geliştirici imzası ---
    const creditY = panelCy + panelH / 2 - 62 * u

    // İnce ayırıcı çizgi, imzayı gövde metninden ayırır.
    this.add
      .rectangle(cx, creditY - 28 * u, panelW * 0.42, 2, PALETTE.goldInt, 0.55)
      .setDepth(10)

    const credit = this.add
      .text(cx, creditY, t('developedBy'), {
        fontFamily: FONT,
        fontSize: `${Math.round(21 * u)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#1a1206',
        strokeThickness: 4 * u,
      })
      .setOrigin(0.5)
      .setDepth(11)

    // İmzanın arkasında yumuşak altın hale + hafif nabız.
    const halo = this.add
      .image(cx, creditY, TEX.glow)
      .setDisplaySize(credit.width * 1.5, 70 * u)
      .setTint(PALETTE.goldInt)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.12)
      .setDepth(10)

    this.tweens.add({
      targets: halo,
      alpha: 0.26,
      duration: 1800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    this.tweens.add({
      targets: credit,
      scale: 1.03,
      duration: 2100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })

    // İmza üzerinde gezinen parıltılar.
    if (!reducedMotion()) {
      this.time.addEvent({
        delay: 420,
        loop: true,
        callback: () => {
          const spark = this.add
            .image(
              cx + Phaser.Math.FloatBetween(-0.5, 0.5) * credit.width,
              creditY + Phaser.Math.FloatBetween(-0.5, 0.5) * 22 * u,
              TEX.spark,
            )
            .setTint(0xfff2a8)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDisplaySize(3 * RS, 3 * RS)
            .setDepth(12)

          this.tweens.add({
            targets: spark,
            displayWidth: 20 * u,
            displayHeight: 20 * u,
            alpha: 0,
            duration: 820,
            ease: 'Quad.easeOut',
            onComplete: () => spark.destroy(),
          })
        },
      })
    }

    const version = this.add
      .text(cx, panelCy + panelH / 2 - 24 * u, `v${__APP_VERSION__}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * u)}px`,
        color: PALETTE.muted,
      })
      .setOrigin(0.5)
      .setDepth(10)

    appear(this, [title], { delay: 0, dy: -18 })
    appear(this, [panel], { delay: 70, dy: 24 })
    appear(this, [body, credit, version], { delay: 180, step: 80, dy: 14 })
    appear(this, [backBtn.container], { delay: 420, dy: 20 })

    onResize(this, () => this.scene.restart())
  }
}
