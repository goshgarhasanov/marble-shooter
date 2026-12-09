import Phaser from 'phaser'
import { Audio } from '../audio'
import { BALANCE } from '../core'
import { LOCALES, getLocale, setLocale, t } from '../i18n'
import {
  COLOR_MODES,
  getSettings,
  TEXT_SCALES,
  updateSettings,
  type ColorMode,
} from '../settings'
import { layoutOf, onResize } from './layout'
import { createAllTextures, drawBackground, frogCursorCss, TEX } from './textures'
import {
  appear,
  fadeInScene,
  FONT,
  makeButton,
  makeSlider,
  makeToggle,
  nebula,
  panelTexture,
  PALETTE,
  pillTexture,
  transitionTo,
  twinkles,
} from './ui'
import { RS } from './dpr'

/** Satır yükseklikleri (ölçeklenmemiş): kaydırıcı iki katlı, diğerleri tek. */
const SLIDER_ROW = 92
const CONTROL_ROW = 70
/** Etiketi ÜSTTE, rozetleri tam genişlikte olan satır (renk körlüğü modu). */
const PICKER_ROW = 100
/** Altı mermerin önizleme şeridi. */
const PREVIEW_ROW = 52
const PANEL_PAD = 26
/** İki grup arasındaki ayırıcının kapladığı boşluk. */
const GROUP_GAP = 12

/** Panelin ölçeklenmemiş toplam yüksekliği — `contentScale` bununla kırpar. */
const PANEL_CONTENT =
  PANEL_PAD * 2 +
  SLIDER_ROW * 2 +
  GROUP_GAP * 2 +
  CONTROL_ROW * 5 +
  PICKER_ROW +
  PREVIEW_ROW

/**
 * Dokunmatik hedefin en küçük kenarı (CSS pikseli).
 *
 * WCAG 2.5.8 asgarisi 24×24; burada 44 kullanılıyor çünkü rozetler dar bir
 * satırda yan yana ve ui=0,62'de görsel rozet 30×21 px'e iniyor. Görünen
 * rozet küçülse bile TIKLANAN alan bu ölçünün altına inmiyor.
 */
const MIN_TOUCH = 44

export class SettingsScene extends Phaser.Scene {
  /** `contentScale` için geçerli arayüz ölçeği. */
  private uiBase = 1

  constructor() {
    super('settings')
  }

  create(): void {
    const l = layoutOf(this)
    this.uiBase = l.ui
    createAllTextures(this)
    drawBackground(this, l.w, l.h)
    nebula(this, l.w, l.h, BALANCE.colors)
    twinkles(this, l.w, l.h, 16)
    fadeInScene(this)

    this.input.setDefaultCursor(frogCursorCss(this))

    const cx = l.w / 2
    const title = this.add
      .text(cx, 0, t('settings'), {
        fontFamily: FONT,
        fontSize: `${Math.round(44 * l.ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#1a1206',
        strokeThickness: 8 * l.ui,
      })
      .setOrigin(0.5)
      .setDepth(10)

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

    // --- Başlık + panel TEK BLOK olarak ortalanıyor ---
    // Panel yüksekliği içerikten türetiliyor: eskiden ekran yüksekliğinin sabit
    // bir oranıydı, dikey telefonda satırlar üstte sıkışıp panelin altında
    // kocaman boşluk kalıyordu. Başlık da ekranın tepesine çivilenmişti;
    // panelle arasında koca bir boşluk açılıyordu. Şimdi ikisi bir blok.
    const gap = 30 * l.ui
    const areaTop = l.h * 0.07
    const areaBottom = backBtn.container.y - 46 * l.ui
    const u = this.contentScale(areaBottom - areaTop - title.height - gap)

    const panelW = Math.min(l.w * 0.94, 660 * l.ui)
    const panelH = PANEL_CONTENT * u

    const blockTop = areaTop + Math.max(0, (areaBottom - areaTop - title.height - gap - panelH) / 2)
    title.setY(blockTop + title.height / 2)
    const panelCy = blockTop + title.height + gap + panelH / 2

    const key = `panel_set_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(this, key, panelW, panelH, PALETTE.goldInt, { radius: 22 })
    const panel = this.add.image(cx, panelCy, key).setDepth(5)

    const settings = getSettings()
    const left = cx - panelW / 2 + 28 * u
    const right = cx + panelW / 2 - 28 * u
    const inner = right - left

    // Satırların üst kenarları; her satır kendi yüksekliğinin içinde yerleşir.
    let top = panelCy - panelH / 2 + PANEL_PAD * u
    const rows: Phaser.GameObjects.Container[] = []

    // --- Ana ses ---
    // Kaydırıcıların ÜSTÜNDE: bu ana anahtar, onlar da altındaki ayrıntı.
    // Sessize alma eskiden yalnız HUD'daki 🔇 düğmesindeydi ve burada hiç
    // görünmüyordu; oyuncu sesi neden duymadığını göremiyordu.
    rows.push(this.soundRow(top, CONTROL_ROW * u, left, inner, u, !Audio.get().muted))
    top += CONTROL_ROW * u

    // --- Müzik ---
    rows.push(
      this.sliderRow(top, SLIDER_ROW * u, left, inner, u, t('music'), settings.music, (v) => {
        updateSettings({ music: v })
        Audio.get().applySettings()
      }),
    )
    top += SLIDER_ROW * u

    // --- Ses efektleri ---
    rows.push(
      this.sliderRow(top, SLIDER_ROW * u, left, inner, u, t('sound'), settings.sfx, (v) => {
        updateSettings({ sfx: v })
        Audio.get().applySettings()
      }),
    )
    top += SLIDER_ROW * u

    // Ses ayarları ile tercihler arasında ince bir ayırıcı: dört satır
    // eşit aralıkla dizilince hepsi tek yığın gibi okunuyordu.
    const dividers = [this.divider(cx, top + 2 * u, inner)]
    top += GROUP_GAP * u

    // --- Anons sesi ---
    rows.push(this.voiceRow(top, CONTROL_ROW * u, left, inner, u, settings.voice))
    top += CONTROL_ROW * u

    // --- Dil ---
    rows.push(this.languageRow(top, CONTROL_ROW * u, left, inner, u))
    top += CONTROL_ROW * u

    // Erişilebilirlik grubu kendi ayırıcısının altında: renk körlüğü ve metin
    // boyutu, ses/dil tercihlerinden ayrı bir karar kümesi.
    dividers.push(this.divider(cx, top + 2 * u, inner))
    top += GROUP_GAP * u

    // --- Toplarda şekil ---
    rows.push(this.symbolRow(top, CONTROL_ROW * u, left, inner, u, settings.symbols))
    top += CONTROL_ROW * u

    // --- Renk körlüğü modu ---
    rows.push(this.colorModeRow(top, PICKER_ROW * u, left, inner, u, settings.colorMode))
    top += PICKER_ROW * u

    // --- Altı mermerin canlı önizlemesi ---
    // Ayarın ne yaptığı ancak topun kendisi görülünce anlaşılıyor; iki ayar da
    // (palet ve şekil) doğrudan burada okunuyor.
    rows.push(this.previewRow(top, PREVIEW_ROW * u, left, inner, u))
    top += PREVIEW_ROW * u

    // --- Yazı boyutu ---
    rows.push(this.textSizeRow(top, CONTROL_ROW * u, left, inner, u, settings.textScale))

    // Panel önce açılır, satırlar sonra sırayla düşer.
    appear(this, [title], { delay: 0, dy: -18 })
    appear(this, [panel], { delay: 60, dy: 26 })
    appear(this, rows, { delay: 150, step: 45, dy: 18 })
    appear(this, dividers, { delay: 280, dy: 0, duration: 260 })
    appear(this, [backBtn.container], { delay: 520, dy: 20 })

    onResize(this, () => this.scene.restart())
  }

  /**
   * İçerik ölçeği. Taban `l.ui`, ama küçük ekranda 0.62'ye kadar düşen bu
   * değer ayar satırlarını okunmaz hâle getiriyordu — bir alt sınır konuldu.
   * Panel dikeyde sığmıyorsa taşmak yerine ölçek kırpılır.
   */
  private contentScale(available: number): number {
    return Math.min(Math.max(this.uiBase, 0.82), available / PANEL_CONTENT)
  }

  private divider(cx: number, y: number, width: number): Phaser.GameObjects.Rectangle {
    return this.add.rectangle(cx, y, width, 1, 0xffffff, 0.14).setDepth(9)
  }

  /** Etiket + değer rozeti + tam genişlik kaydırıcı. */
  private sliderRow(
    top: number,
    height: number,
    left: number,
    width: number,
    u: number,
    label: string,
    value: number,
    onChange: (v: number) => void,
  ): Phaser.GameObjects.Container {
    const labelY = height * 0.3
    const sliderY = height * 0.74

    const text = this.label(0, labelY, label, u, width * 0.58)
    const badge = this.valueBadge(width, labelY, value, u)
    const slider = makeSlider(
      this,
      0,
      sliderY,
      width,
      value,
      (v) => {
        badge.text.setText(`${Math.round(v * 100)}`)
        onChange(v)
      },
      { ui: u },
    )

    // Satır tek container'da toplanıyor: giriş animasyonu ve hizalama tek
    // noktadan yönetilsin, alt öğeler birbirinden kaymasın.
    return this.add
      .container(left, top, [text, badge.bg, badge.text, slider.container])
      .setDepth(10)
  }

  /**
   * Etiket + ana ses anahtarı.
   *
   * Anahtar OLUMLU okunuyor ("Tüm ses: AÇIK"), yani gösterdiği değer
   * `!muted`. "Sessiz: AÇIK" satırı paneldeki diğer satırlarla ters yöne
   * bakıyor ve hangi hâlin ses verdiği okunmuyordu.
   */
  private soundRow(
    top: number,
    height: number,
    left: number,
    width: number,
    u: number,
    value: boolean,
  ): Phaser.GameObjects.Container {
    const cy = height / 2
    const toggleW = Math.round(126 * u)
    const toggleH = Math.round(46 * u)

    const text = this.label(0, cy, t('masterSound'), u, width - toggleW - 24 * u)
    const toggle = makeToggle(
      this,
      width - toggleW / 2,
      cy,
      toggleW,
      toggleH,
      value,
      (next) => Audio.get().setMuted(!next),
      { on: t('on'), off: t('off') },
      { fontSize: Math.round(16 * u) },
    )

    return this.add.container(left, top, [text, toggle.container]).setDepth(10)
  }

  /** Etiket + gerçek açık/kapalı anahtarı. */
  private voiceRow(
    top: number,
    height: number,
    left: number,
    width: number,
    u: number,
    value: boolean,
  ): Phaser.GameObjects.Container {
    const cy = height / 2
    const toggleW = Math.round(126 * u)
    const toggleH = Math.round(46 * u)

    // Etiket anahtarın soluna kadar sarılır: uzun çeviriler (RU/AZ) üst üste
    // binmesin.
    const text = this.label(0, cy, t('voice'), u, width - toggleW - 24 * u)

    const toggle = makeToggle(
      this,
      width - toggleW / 2,
      cy,
      toggleW,
      toggleH,
      value,
      (next) => {
        updateSettings({ voice: next })
        if (next) Audio.get().voice.say('Triple', getSettings().sfx)
      },
      { on: t('on'), off: t('off') },
      { fontSize: Math.round(16 * u) },
    )
    if (!Audio.get().voice.supported) toggle.setEnabled(false)

    return this.add.container(left, top, [text, toggle.container]).setDepth(10)
  }

  /**
   * Etiket + dil rozetleri.
   *
   * `ui.ts`'teki `makeLanguageRow` yerine burada elle çiziliyor: orada
   * `setInteractive` METNİN üstünde ve ui=0,62'de tıklanabilir alan ~16×13 px
   * kalıyor — WCAG 2.5.8'in 24×24 asgarisinin çok altı. Buradaki `pillGroup`
   * hedefi rozetin kendisine, hem de en az 44×44'e büyütüyor. Görüntü aynı
   * (aynı `pillTexture`, aynı renkler), değişen sadece hedefin boyu.
   */
  private languageRow(
    top: number,
    height: number,
    left: number,
    width: number,
    u: number,
  ): Phaser.GameObjects.Container {
    const cy = height / 2
    const pillW = Math.round(48 * u)
    const gap = Math.round(8 * u)
    const rowW = (pillW + gap) * LOCALES.length - gap

    const row = this.add
      .container(left, top, [this.label(0, cy, t('language'), u, width - rowW - 24 * u)])
      .setDepth(10)

    this.pillGroup(row, {
      x: width - rowW,
      y: cy,
      pillW,
      gap,
      u,
      fontSize: Math.round(17 * u),
      items: LOCALES.map((code) => ({
        label: code.toUpperCase(),
        active: code === getLocale(),
        onSelect: () => {
          setLocale(code)
          this.scene.restart()
        },
      })),
    })
    return row
  }

  /** Etiket + toplardaki şekil anahtarı. */
  private symbolRow(
    top: number,
    height: number,
    left: number,
    width: number,
    u: number,
    value: boolean,
  ): Phaser.GameObjects.Container {
    const cy = height / 2
    const toggleW = Math.round(126 * u)
    const toggleH = Math.round(46 * u)

    const text = this.label(0, cy, t('symbols'), u, width - toggleW - 24 * u)
    const toggle = makeToggle(
      this,
      width - toggleW / 2,
      cy,
      toggleW,
      toggleH,
      value,
      (next) => {
        updateSettings({ symbols: next })
        // Dokular ayara göre ÜRETİLİYOR; önizlemenin yenilenmesi için sahne
        // baştan kuruluyor. Anahtarın kendi animasyonu bitsin diye kısa gecikme.
        this.time.delayedCall(200, () => this.scene.restart())
      },
      { on: t('on'), off: t('off') },
      { fontSize: Math.round(16 * u) },
    )

    return this.add.container(left, top, [text, toggle.container]).setDepth(10)
  }

  /**
   * Renk körlüğü modu: etiket ÜSTTE, dört rozet tam genişlikte altta.
   *
   * Tek satıra sıkıştırılmıyor çünkü rozet metinleri uzun ("ДЕЙТЕРАН") ve
   * dört tane — yan yana dizince ya metin taşıyor ya rozet 24 px'in altına
   * iniyor.
   */
  private colorModeRow(
    top: number,
    height: number,
    left: number,
    width: number,
    u: number,
    value: ColorMode,
  ): Phaser.GameObjects.Container {
    const gap = Math.round(8 * u)
    const pillW = Math.floor((width - gap * (COLOR_MODES.length - 1)) / COLOR_MODES.length)
    const labels: Record<ColorMode, string> = {
      default: t('cvNormal'),
      protan: t('cvProtan'),
      deutan: t('cvDeutan'),
      tritan: t('cvTritan'),
    }

    const row = this.add
      .container(left, top, [this.label(0, height * 0.28, t('colorVision'), u, width)])
      .setDepth(10)

    this.pillGroup(row, {
      x: 0,
      y: height * 0.72,
      pillW,
      pillH: Math.round(40 * u),
      gap,
      u,
      fontSize: Math.max(10, Math.round(15 * u)),
      items: COLOR_MODES.map((mode) => ({
        label: labels[mode],
        active: mode === value,
        onSelect: () => {
          updateSettings({ colorMode: mode })
          this.scene.restart()
        },
      })),
    })
    return row
  }

  /**
   * Altı mermerin canlı şeridi — seçilen paleti ve şekilleri gerçek dokularla
   * gösterir. Ayarın etkisini anlatmanın en kısa yolu topun kendisi.
   */
  private previewRow(
    top: number,
    height: number,
    left: number,
    width: number,
    u: number,
  ): Phaser.GameObjects.Container {
    const size = Math.min(Math.round(38 * u), Math.floor(width / BALANCE.colors.length) - 6)
    const step = width / BALANCE.colors.length
    const marbles = BALANCE.colors.map((color, i) =>
      this.add
        .image(step * (i + 0.5), height / 2, TEX.marble(color))
        .setDisplaySize(size, size),
    )
    return this.add.container(left, top, marbles).setDepth(10)
  }

  /** Etiket + metin ölçeği rozetleri (%100 / %125 / %150). */
  private textSizeRow(
    top: number,
    height: number,
    left: number,
    width: number,
    u: number,
    value: number,
  ): Phaser.GameObjects.Container {
    const cy = height / 2
    const pillW = Math.round(62 * u)
    const gap = Math.round(8 * u)
    const rowW = (pillW + gap) * TEXT_SCALES.length - gap

    const row = this.add
      .container(left, top, [this.label(0, cy, t('textSize'), u, width - rowW - 24 * u)])
      .setDepth(10)

    this.pillGroup(row, {
      x: width - rowW,
      y: cy,
      pillW,
      gap,
      u,
      fontSize: Math.round(16 * u),
      items: TEXT_SCALES.map((scale) => ({
        label: `${Math.round(scale * 100)}%`,
        active: Math.abs(scale - value) < 0.01,
        onSelect: () => {
          updateSettings({ textScale: scale })
          this.scene.restart()
        },
      })),
    })
    return row
  }

  /**
   * Yatay rozet grubu. Görsel rozet ölçekle küçülür ama TIKLANAN dikdörtgen
   * asla `MIN_TOUCH`'ın altına inmez; hedef rozetin ortasında büyür, komşu
   * rozetlerle çakışmaz çünkü aynı miktarda büyüyorlar.
   */
  private pillGroup(
    row: Phaser.GameObjects.Container,
    opts: {
      x: number
      y: number
      pillW: number
      pillH?: number
      gap: number
      u: number
      fontSize: number
      items: readonly { label: string; active: boolean; onSelect: () => void }[]
    },
  ): void {
    const pillH = opts.pillH ?? Math.round(34 * opts.u)
    const onKey = `set_pill_on_${opts.pillW}x${pillH}`
    const offKey = `set_pill_off_${opts.pillW}x${pillH}`
    pillTexture(this, onKey, opts.pillW, pillH, {
      fill: PALETTE.gold,
      stroke: '#fff6b0',
      lineWidth: 2,
    })
    pillTexture(this, offKey, opts.pillW, pillH, {
      fill: PALETTE.raised,
      stroke: PALETTE.border,
      lineWidth: 2,
    })

    opts.items.forEach((item, i) => {
      const cx = opts.x + i * (opts.pillW + opts.gap) + opts.pillW / 2
      const bg = this.add.image(cx, opts.y, item.active ? onKey : offKey)
      const text = this.add
        .text(cx, opts.y, item.label, {
          fontFamily: FONT,
          fontSize: `${opts.fontSize}px`,
          fontStyle: 'bold',
          color: item.active ? PALETTE.goldText : PALETTE.text,
        })
        .setOrigin(0.5)

      const hit = this.add
        .rectangle(
          cx,
          opts.y,
          Math.max(opts.pillW, MIN_TOUCH),
          Math.max(pillH, MIN_TOUCH),
          0x000000,
          0,
        )
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => bg.setAlpha(item.active ? 1 : 0.82))
      hit.on('pointerout', () => bg.setAlpha(1))
      hit.on('pointerup', item.onSelect)

      row.add([bg, text, hit])
    })
  }

  private label(
    x: number,
    y: number,
    text: string,
    ui: number,
    maxWidth: number,
  ): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, text, {
        fontFamily: FONT,
        fontSize: `${Math.round(22 * ui)}px`,
        color: PALETTE.text,
        fontStyle: 'bold',
        stroke: '#0a0f1c',
        strokeThickness: 3 * RS,
        wordWrap: { width: maxWidth },
      })
      .setOrigin(0, 0.5)
  }

  /**
   * Değer rozeti: çıplak altın rakam koyu panelde kayboluyordu ve kaydırıcıyla
   * ilişkisi belirsizdi. Kendi rozetinin içinde hem okunuyor hem de "bu satırın
   * değeri" olduğu bir bakışta anlaşılıyor.
   */
  private valueBadge(
    x: number,
    y: number,
    v: number,
    ui: number,
  ): { bg: Phaser.GameObjects.Image; text: Phaser.GameObjects.Text } {
    const w = Math.round(60 * ui)
    const h = Math.round(34 * ui)
    const key = `val_badge_${w}x${h}`
    pillTexture(this, key, w, h, {
      fill: 'rgba(8,12,24,0.95)',
      stroke: PALETTE.gold,
      lineWidth: 2,
      radius: Math.round(9 * ui),
    })

    const bg = this.add.image(x - w / 2, y, key)
    const text = this.add
      .text(x - w / 2, y, `${Math.round(v * 100)}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(20 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)

    return { bg, text }
  }
}
