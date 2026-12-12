/**
 * Settings screen (scene key `settings`): master sound, music/effects
 * volume, voice callouts, language, marble symbols, colour-blind mode with
 * a live marble preview, and text size. Writes through `updateSettings`
 * (src/settings.ts) and applies audio levels immediately; texture-affecting
 * options restart the scene so the preview repaints.
 */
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
import { createAllTextures, frogCursorCss, TEX } from './textures'
import {
  appear,
  fadeInScene,
  FONT,
  makeButton,
  makeSlider,
  makeToggle,
  panelTexture,
  PALETTE,
  pillTexture,
  transitionTo,
} from './ui'
import { RS } from './dpr'
import { gildTitle, tombBackdrop } from './tombUi'

/** Row heights (unscaled): the slider is two-storey, the others single. */
const SLIDER_ROW = 92
const CONTROL_ROW = 70
/** Row with the label ON TOP and badges at full width (colour-blind mode). */
const PICKER_ROW = 100
/** Preview strip of the six marbles. */
const PREVIEW_ROW = 52
const PANEL_PAD = 26
/** Space taken by the separator between two groups. */
const GROUP_GAP = 12

/** Unscaled total panel height; `contentScale` clamps against it. */
const PANEL_CONTENT =
  PANEL_PAD * 2 +
  SLIDER_ROW * 2 +
  GROUP_GAP * 2 +
  CONTROL_ROW * 5 +
  PICKER_ROW +
  PREVIEW_ROW

/**
 * Smallest side of a touch target (CSS px).
 *
 * The WCAG 2.5.8 minimum is 24x24; 44 is used here because the badges sit
 * side by side in a narrow row and at ui=0.62 the visual badge shrinks to
 * 30x21 px. Even when the visible badge shrinks, the TAPPED area never goes
 * below this size.
 */
const MIN_TOUCH = 44

export class SettingsScene extends Phaser.Scene {
  /** Current UI scale for `contentScale`. */
  private uiBase = 1

  constructor() {
    super('settings')
  }

  create(): void {
    const l = layoutOf(this)
    this.uiBase = l.ui
    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, l.ui)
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
    gildTitle(title)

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

    // --- Title + panel are centred as ONE BLOCK ---
    // The panel height is derived from the content: it used to be a fixed
    // fraction of the screen height, so on a portrait phone the rows were
    // squeezed at the top with a huge gap at the bottom of the panel. The
    // title was nailed to the top of the screen too, leaving a big gap to the
    // panel. Now the two are one block.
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

    // Top edges of the rows; each row lays out within its own height.
    let top = panelCy - panelH / 2 + PANEL_PAD * u
    const rows: Phaser.GameObjects.Container[] = []

    // --- Master sound ---
    // ABOVE the sliders: this is the master switch, they are the detail below.
    // Mute used to exist only as the HUD's mute button and was not visible
    // here at all; the player could not see why they heard nothing.
    rows.push(this.soundRow(top, CONTROL_ROW * u, left, inner, u, !Audio.get().muted))
    top += CONTROL_ROW * u

    // --- Music ---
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

    // A thin separator between sound settings and preferences: with four rows
    // evenly spaced they all read as one pile.
    const dividers = [this.divider(cx, top + 2 * u, inner)]
    top += GROUP_GAP * u

    // --- Anons sesi ---
    rows.push(this.voiceRow(top, CONTROL_ROW * u, left, inner, u, settings.voice))
    top += CONTROL_ROW * u

    // --- Dil ---
    rows.push(this.languageRow(top, CONTROL_ROW * u, left, inner, u))
    top += CONTROL_ROW * u

    // The accessibility group sits under its own separator: colour blindness
    // and text size are a set of decisions apart from sound/language preferences.
    dividers.push(this.divider(cx, top + 2 * u, inner))
    top += GROUP_GAP * u

    // --- Symbols on marbles ---
    rows.push(this.symbolRow(top, CONTROL_ROW * u, left, inner, u, settings.symbols))
    top += CONTROL_ROW * u

    // --- Colour-blind mode ---
    rows.push(this.colorModeRow(top, PICKER_ROW * u, left, inner, u, settings.colorMode))
    top += PICKER_ROW * u

    // --- Live preview of the six marbles ---
    // What the setting does is only understood by seeing the marble itself;
    // both settings (palette and symbols) read directly here.
    rows.push(this.previewRow(top, PREVIEW_ROW * u, left, inner, u))
    top += PREVIEW_ROW * u

    // --- Text size ---
    rows.push(this.textSizeRow(top, CONTROL_ROW * u, left, inner, u, settings.textScale))

    // The panel opens first, then the rows drop in one by one.
    appear(this, [title], { delay: 0, dy: -18 })
    appear(this, [panel], { delay: 60, dy: 26 })
    appear(this, rows, { delay: 150, step: 45, dy: 18 })
    appear(this, dividers, { delay: 280, dy: 0, duration: 260 })
    appear(this, [backBtn.container], { delay: 520, dy: 20 })

    onResize(this, () => this.scene.restart())
  }

  /**
   * Content scale. The base is `l.ui`, but that value, dropping to 0.62 on
   * small screens, made the settings rows unreadable, so there is a floor.
   * If the panel does not fit vertically the scale is clamped instead of overflowing.
   */
  private contentScale(available: number): number {
    return Math.min(Math.max(this.uiBase, 0.82), available / PANEL_CONTENT)
  }

  private divider(cx: number, y: number, width: number): Phaser.GameObjects.Rectangle {
    return this.add.rectangle(cx, y, width, 1, 0xffffff, 0.14).setDepth(9)
  }

  /** Label + value badge + full-width slider. */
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

    // The row is gathered in one container, so the entrance animation and
    // alignment are handled in one place and children do not drift apart.
    return this.add
      .container(left, top, [text, badge.bg, badge.text, slider.container])
      .setDepth(10)
  }

  /**
   * Label + master sound switch.
   *
   * The switch reads POSITIVELY ("All sound: ON"), so the value it shows is
   * `!muted`. A "Mute: ON" row pointed the opposite way to the other rows in
   * the panel, and which state gave sound could not be read.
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

  /** Label + a real on/off switch. */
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

    // The label wraps up to the left of the switch, so long translations
    // (RU/AZ) do not overlap.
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
   * Label + language badges.
   *
   * Drawn by hand here instead of `makeLanguageRow` from `ui.ts`: there
   * `setInteractive` sits ON THE TEXT and at ui=0.62 the clickable area is
   * ~16x13 px, far below WCAG 2.5.8's 24x24 minimum. `pillGroup` here grows
   * the target to the badge itself, and to at least 44x44. The look is the
   * same (same `pillTexture`, same colours); only the target size changes.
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

  /** Label + marble symbols switch. */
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
        // Textures are GENERATED from the setting; the scene is rebuilt so the
        // preview refreshes. A short delay lets the switch's own animation finish.
        this.time.delayedCall(200, () => this.scene.restart())
      },
      { on: t('on'), off: t('off') },
      { fontSize: Math.round(16 * u) },
    )

    return this.add.container(left, top, [text, toggle.container]).setDepth(10)
  }

  /**
   * Colour-blind mode: label ON TOP, four badges at full width below.
   *
   * Not squeezed into one row because the badge texts are long
   * ("ДЕЙТЕРАН") and there are four: side by side either the text spills or
   * the badge drops below 24 px.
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
   * Live strip of the six marbles: shows the chosen palette and symbols with
   * the real textures. The marble itself is the shortest way to explain the setting.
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

  /** Label + text scale badges (100 % / 125 % / 150 %). */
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
   * Horizontal badge group. The visual badge shrinks with scale but the
   * TAPPED rectangle never goes below `MIN_TOUCH`; the target grows around
   * the badge centre and does not collide with neighbours because they grow
   * by the same amount.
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
   * Value badge: a bare gold number got lost on the dark panel and its
   * relation to the slider was unclear. In its own badge it both reads and
   * is understood at a glance as "this row's value".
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
