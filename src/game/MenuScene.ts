import Phaser from 'phaser'
import { Audio } from '../audio'
import { LEVEL_COUNT } from '../core'
import { LOCALES, getLocale, setLocale, t } from '../i18n'
import { claimableCount, dailyAvailable } from '../missions'
import { getBestScore, getLevelReached, getProfile, isGuest } from '../profile'
import { coins } from '../wallet'
import { layoutOf, onResize, type Layout } from './layout'
import { ANCIENT_FONT, egyptBackdrop, GLYPH_FONT, GLYPHS } from './egyptMenu'
import { createAllTextures, TEX, frogCursorCss } from './textures'
import {
  appear,
  fadeInScene,
  FONT,
  makeButton,
  makeLanguageRow,
  panelTexture,
  PALETTE,
  reducedMotion,
  transitionTo,
} from './ui'

/** Menü girişi. `hero` olan tek satır tam genişlikte durur. */
interface MenuEntry {
  label: string
  action: () => void
}

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('menu')
  }

  create(): void {
    const l = layoutOf(this)

    createAllTextures(this)
    // Egypt at dusk: pyramids, sphinx, hieroglyph pillars, torches, mummies.
    egyptBackdrop(this, l.w, l.h, l.ui)

    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const titleParts = this.buildTitle(l)

    const cx = l.w / 2
    const reached = getLevelReached()

    // Menü artık dört giriş noktası taşıyor (devam · bölümler · mağaza ·
    // profil...). Eski sabit aralıklı tek sütun dikey telefonda taşıyordu:
    // satırlar içerikten türetiliyor, geniş ekranda ikiye bölünüyor.
    const entries: MenuEntry[] = []
    if (reached > 1) {
      // "Devam et" en üstte ve tek başına: kaydedilmiş ilerlemesi olan oyuncu
      // için doğru düğme bu, "oyna" ise sıfırdan yeni bir koşu demek.
      entries.push({
        label: t('continueGame'),
        action: () => this.startGame(Math.min(reached, LEVEL_COUNT)),
      })
    }
    entries.push({ label: t('play'), action: () => this.startGame() })
    entries.push({ label: t('levels'), action: () => transitionTo(this, 'levels') })
    // Badge: daily reward or finished missions waiting to be claimed.
    const pending = claimableCount() + (dailyAvailable() ? 1 : 0)
    entries.push({
      label: pending > 0 ? `${t('missions')} (${pending})` : t('missions'),
      action: () => transitionTo(this, 'missions'),
    })
    entries.push({ label: t('achievements'), action: () => transitionTo(this, 'achievements') })
    entries.push({ label: t('shop'), action: () => transitionTo(this, 'shop') })
    entries.push({ label: t('profile'), action: () => transitionTo(this, 'profile') })
    entries.push({ label: t('settings'), action: () => transitionTo(this, 'settings') })
    entries.push({ label: t('about'), action: () => transitionTo(this, 'about') })

    const buttons = this.buildMenu(l, cx, entries)

    // Kaydedilmiş ama görünmeyen ilerleme yarım iş: bakiye ve bölüm sayacı
    // ekranın üst köşelerinde, oyunun HUD'ıyla aynı yerde duruyor. Başlıkla
    // düğmeler arasına sıkıştırılınca yatay telefonda alt yazının üstüne
    // biniyorlardı — köşeler her en-boy oranında güvenli.
    const badges = this.buildStatusRow(l, reached)

    // Başlık önce, düğmeler sırayla arkasından: ekran tek hamlede
    // "yapıştırılmak" yerine kurulurken izleniyor.
    appear(this, titleParts, { delay: 40, step: 110, dy: -26, duration: 420 })
    appear(this, badges, { delay: 180, step: 60, dy: -14 })
    appear(this, buttons, { delay: 240, step: 60, dy: 24 })

    // Selamlama + rekor. Adını belirlememiş oyuncuya "Player" yazmak yerine
    // satırı kısaltıyoruz — ad zorunlu değil, o yüzden eksikliği de gösterilmez.
    const best = getBestScore()
    const line = [isGuest() ? '' : getProfile().name, best > 0 ? `${t('best')}: ${best.toLocaleString(getLocale())}` : '']
      .filter(Boolean)
      .join('  ·  ')
    if (line) {
      this.add
        .text(cx, l.h - 74 * l.ui, line, {
          fontFamily: FONT,
          fontSize: `${Math.round(19 * l.ui)}px`,
          color: PALETTE.gold,
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setDepth(10)
    }

    makeLanguageRow(
      this,
      18 * l.ui,
      l.h - 38 * l.ui,
      LOCALES,
      getLocale(),
      (code) => {
        setLocale(code as (typeof LOCALES)[number])
        this.scene.restart()
      },
      l.ui,
    )

    // Müziği menüde başlat; ilk etkileşimde ses kilidi açılır.
    this.input.once('pointerdown', () => {
      Audio.get().unlock()
      Audio.get().music.start()
    })

    // Pencere/yön değişince yerleşimi baştan kur.
    onResize(this, () => this.scene.restart())
  }

  /** Başlık öbeği; giriş animasyonu için parçaları döndürür. */
  private buildTitle(l: Layout): Phaser.GameObjects.Text[] {
    const cx = l.w / 2
    const titleY = l.h * 0.2

    // Başlığın arkasında nabız gibi atan hale.
    const halo = this.add
      .image(cx, titleY + 30 * l.ui, TEX.glow)
      .setDisplaySize(620 * l.ui, 300 * l.ui)
      .setTint(PALETTE.goldInt)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.16)
      .setDepth(9)
    this.tweens.add({
      targets: halo,
      alpha: 0.3,
      scaleX: halo.scaleX * 1.08,
      duration: 2400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })

    const title = this.add
      .text(cx, titleY, 'MARBLE', {
        fontFamily: ANCIENT_FONT,
        fontSize: `${Math.round(84 * l.ui)}px`,
        fontStyle: '900',
        color: '#ffd76a',
        stroke: '#2a1404',
        strokeThickness: 10 * l.ui,
      })
      .setOrigin(0.5)
      .setDepth(10)
    // Burnished gold: bright crown, deep amber base.
    const gold = title.context.createLinearGradient(0, 0, 0, title.height)
    gold.addColorStop(0.15, '#fff4c2')
    gold.addColorStop(0.5, '#ffcf4a')
    gold.addColorStop(0.85, '#b9731c')
    title.setFill(gold)

    const sub = this.add
      .text(cx, titleY + 72 * l.ui, 'SHOOTER', {
        fontFamily: ANCIENT_FONT,
        fontSize: `${Math.round(46 * l.ui)}px`,
        fontStyle: '700',
        color: '#7fe3e8',
        stroke: '#062226',
        strokeThickness: 8 * l.ui,
      })
      .setOrigin(0.5)
      .setDepth(10)

    // A cartouche line of hieroglyphs under the name, slowly glowing.
    const glyphLine = this.add
      .text(cx, titleY - 66 * l.ui, [...GLYPHS].slice(0, 11).join(' '), {
        fontFamily: GLYPH_FONT,
        fontSize: `${Math.round(24 * l.ui)}px`,
        color: '#ffd76a',
        stroke: '#2a1404',
        strokeThickness: 4 * l.ui,
      })
      .setOrigin(0.5)
      .setDepth(10)
      .setAlpha(0.85)
    this.tweens.add({ targets: glyphLine, alpha: 0.45, duration: 2200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })

    // Nabız tweenleri giriş animasyonu bittikten SONRA başlar; aksi hâlde
    // `appear`in getirdiği alfayı aynı karede geri yazıyorlardı.
    this.tweens.add({
      targets: title,
      scale: 1.045,
      duration: 1900,
      delay: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    this.tweens.add({
      targets: sub,
      alpha: { from: 0.82, to: 1 },
      duration: 1600,
      delay: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })

    // Başlığın üzerinde dolaşan parıltılar.
    if (reducedMotion()) return [title, sub]

    this.time.addEvent({
      delay: 260,
      loop: true,
      callback: () => {
        const spark = this.add
          .image(
            cx + Phaser.Math.FloatBetween(-1, 1) * 210 * l.ui,
            titleY + Phaser.Math.FloatBetween(-1, 1) * 44 * l.ui,
            TEX.spark,
          )
          .setTint(0xfff2a8)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(4, 4)
          .setDepth(12)

        this.tweens.add({
          targets: spark,
          displayWidth: 26 * l.ui,
          displayHeight: 26 * l.ui,
          alpha: 0,
          duration: 780,
          ease: 'Quad.easeOut',
          onComplete: () => spark.destroy(),
        })
      },
    })

    return [title, sub]
  }

  /**
   * Düğme yığını.
   *
   * Yedi girişe çıkan menü tek sütun sabit aralıkla dikey telefonda taşıyor,
   * geniş ama BASIK ekranda (yatay telefon) ise üst üste biniyordu. Çözüm iki
   * kademeli: ilk düğme (devam/oyna) her zaman tam genişlikte ve tek başına —
   * en önemli eylem gözle aranmamalı — geri kalanlar dikeyde tek, alçak ve
   * geniş ekranda iki sütuna diziliyor.
   */
  private buildMenu(l: Layout, cx: number, entries: MenuEntry[]): Phaser.GameObjects.Container[] {
    // Alt sınır: bilgi satırı ve dil rozetleri için ayrılan şerit.
    const areaTop = l.h * 0.42
    const areaBottom = l.h - 108 * l.ui - l.safeBottom
    const cols = !l.isPortrait && areaBottom - areaTop < 62 * l.ui * (entries.length - 1) ? 2 : 1

    const rows: MenuEntry[][] = [[entries[0]]]
    for (let i = 1; i < entries.length; i += cols) rows.push(entries.slice(i, i + cols))

    const gap = Math.min(74 * l.ui, (areaBottom - areaTop) / Math.max(rows.length - 1, 1))
    const startY = areaTop + Math.max(0, (areaBottom - areaTop - gap * (rows.length - 1)) / 2)

    const fullW = Math.min(l.w * 0.86, 400 * l.ui)
    const colGap = 14 * l.ui
    const colW = cols === 1 ? fullW : (fullW - colGap) / 2

    const buttons: Phaser.GameObjects.Container[] = []
    rows.forEach((row, r) => {
      const y = startY + r * gap
      const w = r === 0 ? fullW : colW
      const rowW = w * row.length + colGap * (row.length - 1)
      // Son satırda tek düğme kalırsa ortalanır; yarım sütun boş bırakmak
      // yerleşimi bozuk gösteriyordu.
      const x0 = cx - rowW / 2 + w / 2

      row.forEach((entry, c) => {
        const h = Math.min((r === 0 ? 64 : 52) * l.ui, gap * 0.86)
        const btn = makeButton(
          this,
          x0 + c * (w + colGap),
          y,
          w,
          h,
          entry.label,
          entry.action,
          { fontSize: Math.round((r === 0 ? 27 : 19) * l.ui) },
        )
        // Derinlik 10: süzülen mermerler (derinlik 1) düğmelerin ÜSTÜNE
        // çiziliyordu, yazıyı gölgeliyordu.
        buttons.push(btn.container.setDepth(10))
      })
    })

    return buttons
  }

  /** Coin bakiyesi ve bölüm ilerlemesi — üst köşelerde iki küçük rozet. */
  private buildStatusRow(l: Layout, reached: number): Phaser.GameObjects.Container[] {
    // On ikinci bölümden sonra sayaç "15/12" olmasın: ilerleme TUR içinde
    // okunuyor, tur numarası da rozetin yanında duruyor (bkz. LevelSelectScene).
    const progress = `${Phaser.Math.Clamp(reached, 1, LEVEL_COUNT)}/${LEVEL_COUNT}`

    const coinBadge = this.statusBadge(coins().toLocaleString(getLocale()), TEX.coin, l.ui)
    const levelBadge = this.statusBadge(progress, null, l.ui)

    // Çentiğin/yuvarlak köşenin altına girmesinler.
    const y = l.safeTop + Math.max(24, 26 * l.ui)
    const pad = Math.max(14, 16 * l.ui)
    levelBadge.container.setPosition(l.safeLeft + pad + levelBadge.width / 2, y)
    coinBadge.container.setPosition(l.w - l.safeRight - pad - coinBadge.width / 2, y)

    return [levelBadge.container, coinBadge.container]
  }

  private statusBadge(
    value: string,
    iconKey: string | null,
    ui: number,
  ): { container: Phaser.GameObjects.Container; width: number } {
    const text = this.add
      .text(0, 0, value, {
        fontFamily: FONT,
        fontSize: `${Math.round(18 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
      })
      .setOrigin(0, 0.5)

    const iconW = iconKey ? 22 * ui : 0
    const padX = 14 * ui
    const w = Math.round(text.width + iconW + padX * 2)
    const h = Math.round(32 * ui)

    const key = `menu_badge_${w}x${h}`
    panelTexture(this, key, w, h, PALETTE.goldInt, { radius: Math.round(9 * ui), alpha: 0.9 })

    const children: Phaser.GameObjects.GameObject[] = [this.add.image(0, 0, key)]
    let cursor = -w / 2 + padX
    if (iconKey) {
      children.push(this.add.image(cursor + iconW / 2, 0, iconKey).setDisplaySize(18 * ui, 18 * ui))
      cursor += iconW
    }
    text.setPosition(cursor, 0)
    children.push(text)

    return { container: this.add.container(0, 0, children).setDepth(10), width: w }
  }

  /** `level` verilmezse birinci bölümden yeni bir koşu başlar. */
  private startGame(level?: number): void {
    Audio.get().unlock()
    if (!Audio.get().music.isPlaying) Audio.get().music.start()
    transitionTo(this, 'game', level === undefined ? { fresh: true } : { fresh: true, level })
  }
}
