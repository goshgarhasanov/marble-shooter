import Phaser from 'phaser'
import { Audio } from '../audio'
import { t } from '../i18n'
import { getSettings, updateSettings } from '../settings'
import { reducedMotion } from './Fx'
import type { Layout } from './layout'
import {
  FONT,
  makeButton,
  makeSlider,
  makeToggle,
  panelTexture,
  PALETTE,
  type ToggleHandle,
} from './ui'

export interface PauseCallbacks {
  onResume(): void
  onRestart(): void
  onMenu(): void
}

/**
 * Oyun sonu paneli 60'ta; duraklatma onun da üstünde durmalı.
 *
 * Tam 70: makeButton'ın hover parıltıları da 70'te doğuyor ve aynı derinlikte
 * SONRA eklenen çizilir — daha yüksek bir değerde parıltılar panelin arkasında
 * kalıp görünmez oluyordu.
 */
const DEPTH = 70

/**
 * Duraklatma katmanı: karartma + panel + dört düğme.
 *
 * Nesneler bir kez kurulup gizleniyor (Hud'ın oyun sonu paneliyle aynı
 * yaklaşım): duraklatma sık açılıp kapanır, her seferinde doku ve düğme
 * üretmek görünür bir takılma yaratır.
 *
 * AYARLAR düğmesi ayrı bir SAHNE açmıyor, bu katmanın içinde ikinci bir
 * panel gösteriyor. Sebebi somut: `SettingsScene`'in "geri" düğmesi her
 * durumda menüye dönüyor — oradan geçen oyuncu yarım kalan bölümünü
 * kaybederdi. Ayarların oyunun ortasında ulaşılabilir olması ise şart:
 * sesi kısmak için bölümü feda etmek gerekmemeli.
 */
export class PauseOverlay {
  private readonly root: Phaser.GameObjects.Container
  /** Ayarlar alt paneli — ana panelle asla aynı anda görünmez. */
  private readonly settingsRoot: Phaser.GameObjects.Container
  /**
   * Sessizlik anahtarı. HUD'daki 🔇 düğmesi aynı değeri değiştirebildiği
   * için panel her açılışta buradan güncel duruma eşitleniyor.
   */
  private muteToggle: ToggleHandle | null = null
  /**
   * Ölçek animasyonu SADECE bu nesnelere uygulanır. Düğme container'ı
   * ölçeklenemez: içindeki girdi Zone'u bozulur (bkz. ui.ts/makeButton).
   */
  private readonly pop: (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[]
  private readonly handleShutdown: () => void

  private open = false
  private destroyed = false
  private settingsOpen = false

  constructor(
    private readonly scene: Phaser.Scene,
    l: Layout,
    callbacks: PauseCallbacks,
  ) {
    const ui = l.ui
    const btnH = Math.round(54 * ui)
    const gap = 14 * ui
    const padY = 24 * ui
    const titleH = 44 * ui
    const titleGap = 18 * ui
    const ROWS = 4

    // Ölçüler Hud'ın oyun sonu paneliyle aynı büyüklükte dursun diye seçildi;
    // aynı anda görünmeseler de iki panelin farklı boyda olması ucuz durur.
    //
    // Panel yüksekliği içeriğinden TÜRETİLİYOR, ekranın oranından değil:
    // yatay telefonda (844x390) oransal bir yükseklik düğmeleri taşırıyor.
    const panelW = Math.min(l.w * 0.9, 520 * ui)
    const panelH = padY * 2 + titleH + titleGap + ROWS * btnH + (ROWS - 1) * gap
    const btnW = Math.min(panelW * 0.76, 360 * ui)

    const cx = l.w / 2
    const cy = l.h / 2
    const top = cy - panelH / 2

    const key = `panel_pause_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(scene, key, panelW, panelH, PALETTE.goldInt, { radius: 22 })

    // Karartma tıklanabilir: altındaki düğme ve topların üstüne basılmasın.
    const dim = scene.add.rectangle(0, 0, l.w, l.h, 0x05070d, 0.8).setOrigin(0)
    dim.setInteractive()

    const panel = scene.add.image(cx, cy, key)

    const title = scene.add
      .text(cx, top + padY + titleH / 2, t('paused'), {
        fontFamily: FONT,
        fontSize: `${Math.round(38 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 6,
      })
      .setOrigin(0.5)

    const rowY = (i: number): number =>
      top + padY + titleH + titleGap + btnH / 2 + i * (btnH + gap)

    const fontSize = Math.round(19 * ui)
    // Devam et altın (birincil eylem), diğer ikisi gri — Hud'daki oyun sonu
    // panelinin renk dili birebir aynı.
    const resume = makeButton(scene, cx, rowY(0), btnW, btnH, t('resume'), callbacks.onResume, {
      fontSize,
    })
    const restart = makeButton(scene, cx, rowY(1), btnW, btnH, t('restart'), callbacks.onRestart, {
      fontSize,
      accent: 0x8b97ad,
    })
    const settings = makeButton(
      scene,
      cx,
      rowY(2),
      btnW,
      btnH,
      t('settings'),
      () => this.openSettings(),
      { fontSize, accent: 0x8b97ad },
    )
    const menu = makeButton(scene, cx, rowY(3), btnW, btnH, t('menu'), callbacks.onMenu, {
      fontSize,
      accent: 0x8b97ad,
    })

    // Düğmeler MUTLAK koordinatlarla kuruluyor ve kök container 0,0'da:
    // makeButton'ın hover parıltısı container.x/y'yi dünya koordinatı
    // sayıyor, kaydırılmış bir ebeveynde parıltılar ekranın köşesine düşerdi.
    this.root = scene.add
      .container(0, 0, [
        dim,
        panel,
        title,
        resume.container,
        restart.container,
        settings.container,
        menu.container,
      ])
      .setDepth(DEPTH)
      .setVisible(false)

    this.pop = [panel, title]
    this.settingsRoot = this.buildSettings(l, panelW)

    this.handleShutdown = () => this.destroy()
    scene.events.once('shutdown', this.handleShutdown)
  }

  /**
   * Ayarlar alt paneli: müzik, ses efekti, anons ve SESSİZLİK.
   *
   * Sessizlik bilerek kaydırıcıların YANINDA: eskiden HUD'daki 🔇 düğmesi
   * ayrı bir anahtara yazıyordu ve Ayarlar bunu ne gösteriyor ne
   * değiştiriyordu. Oyuncu sessize alıp müziği sonuna kadar açıyor, hiç ses
   * duymuyor ve sebebini hiçbir ekranda göremiyordu.
   */
  private buildSettings(l: Layout, panelW: number): Phaser.GameObjects.Container {
    const scene = this.scene
    const ui = l.ui
    const cx = l.w / 2
    const cy = l.h / 2

    const padY = 24 * ui
    const titleH = 44 * ui
    const titleGap = 16 * ui
    const sliderRow = 82 * ui
    const controlRow = 62 * ui
    const btnH = Math.round(50 * ui)
    const panelH = padY * 2 + titleH + titleGap + 2 * sliderRow + 2 * controlRow + 16 * ui + btnH
    const top = cy - panelH / 2

    const key = `panel_pauseset_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(scene, key, panelW, panelH, PALETTE.goldInt, { radius: 22 })

    const dim = scene.add.rectangle(0, 0, l.w, l.h, 0x05070d, 0.8).setOrigin(0)
    dim.setInteractive()
    const panel = scene.add.image(cx, cy, key)

    const title = scene.add
      .text(cx, top + padY + titleH / 2, t('settings'), {
        fontFamily: FONT,
        fontSize: `${Math.round(30 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 5,
      })
      .setOrigin(0.5)

    const left = cx - panelW / 2 + 28 * ui
    const inner = panelW - 56 * ui
    const settings = getSettings()
    const items: Phaser.GameObjects.GameObject[] = [dim, panel, title]

    const rowLabel = (y: number, text: string, maxWidth: number): Phaser.GameObjects.Text =>
      scene.add
        .text(left, y, text, {
          fontFamily: FONT,
          fontSize: `${Math.round(17 * ui)}px`,
          color: PALETTE.text,
          wordWrap: { width: maxWidth },
        })
        .setOrigin(0, 0.5)

    let y = top + padY + titleH + titleGap

    // --- Müzik ve ses efekti kaydırıcıları ---
    for (const row of [
      { label: t('music'), value: settings.music, apply: (v: number) => updateSettings({ music: v }) },
      { label: t('sound'), value: settings.sfx, apply: (v: number) => updateSettings({ sfx: v }) },
    ]) {
      items.push(rowLabel(y + sliderRow * 0.3, row.label, inner * 0.7))
      items.push(
        makeSlider(
          scene,
          left,
          y + sliderRow * 0.72,
          inner,
          row.value,
          (v) => {
            row.apply(v)
            Audio.get().applySettings()
          },
          { ui },
        ).container,
      )
      y += sliderRow
    }

    y += 16 * ui

    // --- Anons sesi ve sessizlik anahtarları ---
    const toggleW = Math.round(120 * ui)
    const toggleH = Math.round(42 * ui)
    const labels = { on: t('on'), off: t('off') }

    items.push(rowLabel(y + controlRow / 2, t('voice'), inner - toggleW - 24 * ui))
    const voiceToggle = makeToggle(
      scene,
      left + inner - toggleW / 2,
      y + controlRow / 2,
      toggleW,
      toggleH,
      settings.voice,
      (next) => updateSettings({ voice: next }),
      labels,
      { fontSize: Math.round(15 * ui) },
    )
    if (!Audio.get().voice.supported) voiceToggle.setEnabled(false)
    items.push(voiceToggle.container)
    y += controlRow

    items.push(rowLabel(y + controlRow / 2, t('masterSound'), inner - toggleW - 24 * ui))
    // Anahtar "sessiz mi?" değil "ses açık mı?" gösteriyor: AÇIK/KAPALI
    // etiketi diğer satırlarla aynı yöne baksın, oyuncu ters okumasın.
    this.muteToggle = makeToggle(
      scene,
      left + inner - toggleW / 2,
      y + controlRow / 2,
      toggleW,
      toggleH,
      !Audio.get().muted,
      (next) => Audio.get().setMuted(!next),
      labels,
      { fontSize: Math.round(15 * ui) },
    )
    items.push(this.muteToggle.container)
    y += controlRow

    const back = makeButton(
      scene,
      cx,
      top + panelH - padY - btnH / 2,
      Math.min(panelW * 0.76, 360 * ui),
      btnH,
      t('back'),
      () => this.closeSettings(),
      { fontSize: Math.round(19 * ui) },
    )
    items.push(back.container)

    return scene.add.container(0, 0, items).setDepth(DEPTH + 1).setVisible(false)
  }

  private openSettings(): void {
    if (this.destroyed) return
    this.settingsOpen = true
    // HUD'daki 🔇 düğmesi arada kullanılmış olabilir: anahtar açılırken
    // gerçek duruma eşitleniyor.
    this.muteToggle?.setValue(!Audio.get().muted)
    this.root.setVisible(false)
    this.settingsRoot.setVisible(true).setAlpha(0)
    this.scene.tweens.add({
      targets: this.settingsRoot,
      alpha: 1,
      duration: reducedMotion() ? 80 : 140,
    })
  }

  private closeSettings(): void {
    if (this.destroyed) return
    this.settingsOpen = false
    this.settingsRoot.setVisible(false)
    this.root.setVisible(true).setAlpha(1)
  }

  get isOpen(): boolean {
    return this.open
  }

  /** Ayarlar alt paneli açık mı? ESC gibi kısayollar önce onu kapatmalı. */
  get isSettingsOpen(): boolean {
    return this.settingsOpen
  }

  show(): void {
    if (this.open || this.destroyed) return
    this.open = true

    const quick = reducedMotion()
    this.settingsOpen = false
    this.settingsRoot.setVisible(false)
    this.scene.tweens.killTweensOf(this.root)
    this.root.setVisible(true).setAlpha(0)

    this.scene.tweens.add({
      targets: this.root,
      alpha: 1,
      duration: quick ? 90 : 150,
    })

    if (quick) return

    this.scene.tweens.killTweensOf(this.pop)
    for (const obj of this.pop) obj.setScale(0.92)
    this.scene.tweens.add({
      targets: this.pop,
      scale: 1,
      duration: 200,
      ease: 'Back.easeOut',
    })
  }

  hide(): void {
    if (!this.open || this.destroyed) return
    this.open = false
    this.settingsOpen = false
    this.scene.tweens.killTweensOf(this.settingsRoot)
    this.settingsRoot.setVisible(false)

    this.scene.tweens.killTweensOf(this.root)
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: reducedMotion() ? 70 : 120,
      onComplete: () => this.root.setVisible(false),
    })
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.open = false

    this.scene.tweens.killTweensOf(this.root)
    this.scene.tweens.killTweensOf(this.settingsRoot)
    this.scene.tweens.killTweensOf(this.pop)
    this.scene.events.off('shutdown', this.handleShutdown)
    this.root.destroy()
    this.settingsRoot.destroy()
  }
}
