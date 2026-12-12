/**
 * In-level pause layer (opened from the HUD menu button or ESC): resume,
 * restart (or "give up" in ranked runs), menu, and an inline settings
 * sub-panel. Owned by GameScene; built once and toggled.
 */
import Phaser from 'phaser'
import { Audio } from '../audio'
import { t } from '../i18n'
import { tt } from '../i18n/tomb'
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
  /** Restart — or, in a ranked run, give up (after a confirmation). */
  onRestart(): void
  onMenu(): void
}

export interface PauseOptions {
  /**
   * The tomb's one attempt or a duel: a restart would burn the server's
   * single ticket, so the second button is "Give up" and both it and
   * "Menu" ask first — either ends the run with the score so far.
   */
  ranked?: boolean
}

/**
 * The game-over panel is at depth 60; pause must sit above it.
 *
 * Exactly 70: makeButton's hover sparkles are also born at 70, and at the
 * same depth whatever is added LATER is drawn on top; at a higher value the
 * sparkles stayed behind the panel and became invisible.
 */
const DEPTH = 70

/**
 * Pause layer: dimmer + panel + four buttons.
 *
 * The objects are built once and hidden (same approach as the HUD's
 * game-over panel): pause opens and closes often, and generating textures
 * and buttons every time causes a visible hitch.
 *
 * The SETTINGS button does not open a separate SCENE but shows a second
 * panel inside this layer. The reason is concrete: `SettingsScene`'s "back"
 * button always returns to the menu, so a player passing through it would
 * lose their unfinished level. Settings must still be reachable mid-game:
 * turning the sound down should not cost a level.
 */
export class PauseOverlay {
  private readonly root: Phaser.GameObjects.Container
  /** Settings sub-panel; never visible together with the main panel. */
  private readonly settingsRoot: Phaser.GameObjects.Container
  /**
   * Mute switch. The HUD's mute button can change the same value, so the
   * panel syncs to the current state every time it opens.
   */
  private muteToggle: ToggleHandle | null = null
  /**
   * The scale animation is applied ONLY to these objects. A button container
   * cannot be scaled: its input Zone breaks (see ui.ts/makeButton).
   */
  private readonly pop: (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[]
  private readonly handleShutdown: () => void

  private open = false
  private destroyed = false
  private settingsOpen = false
  /** "Give up the ranked attempt?" panel, while it is up. */
  private confirmRoot: Phaser.GameObjects.Container | null = null
  private readonly l: Layout

  constructor(
    private readonly scene: Phaser.Scene,
    l: Layout,
    callbacks: PauseCallbacks,
    opts: PauseOptions = {},
  ) {
    this.l = l
    const ranked = opts.ranked === true
    const ui = l.ui
    const btnH = Math.round(54 * ui)
    const gap = 14 * ui
    const padY = 24 * ui
    const titleH = 44 * ui
    const titleGap = 18 * ui
    const ROWS = 4

    // Sizes chosen to match the HUD's game-over panel; even though they never
    // show together, two panels of different sizes look cheap.
    //
    // The panel height is DERIVED from its content, not the screen aspect:
    // on a landscape phone (844x390) a proportional height made buttons overflow.
    const panelW = Math.min(l.w * 0.9, 520 * ui)
    const panelH = padY * 2 + titleH + titleGap + ROWS * btnH + (ROWS - 1) * gap
    const btnW = Math.min(panelW * 0.76, 360 * ui)

    const cx = l.w / 2
    const cy = l.h / 2
    const top = cy - panelH / 2

    const key = `panel_pause_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(scene, key, panelW, panelH, PALETTE.goldInt, { radius: 22 })

    // The dimmer is clickable, so the buttons and marbles under it cannot be pressed.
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
    // Resume is gold (primary action), the other two grey: exactly the colour
    // language of the HUD's game-over panel.
    const resume = makeButton(scene, cx, rowY(0), btnW, btnH, t('resume'), callbacks.onResume, {
      fontSize,
    })
    const restart = makeButton(
      scene,
      cx,
      rowY(1),
      btnW,
      btnH,
      ranked ? tt('giveUp') : t('restart'),
      ranked ? () => this.confirm(tt('giveUpRanked'), tt('giveUp'), callbacks.onRestart) : callbacks.onRestart,
      { fontSize, accent: ranked ? 0xe5484d : 0x8b97ad },
    )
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
    const menu = makeButton(
      scene,
      cx,
      rowY(3),
      btnW,
      btnH,
      t('menu'),
      ranked ? () => this.confirm(tt('leaveRanked'), t('menu'), callbacks.onMenu) : callbacks.onMenu,
      { fontSize, accent: 0x8b97ad },
    )

    // Buttons are built at ABSOLUTE coordinates with the root container at
    // 0,0: makeButton's hover sparkle treats container.x/y as world
    // coordinates, so in a shifted parent the sparkles landed in the screen corner.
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
   * Settings sub-panel: music, sound effects, callouts and MUTE.
   *
   * Mute is deliberately NEXT TO the sliders: the HUD's mute button used to
   * write a separate key that Settings neither showed nor changed. The
   * player muted, turned music all the way up, heard nothing and could not
   * see why on any screen.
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

    // --- Music and sound effect sliders ---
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

    // --- Callout and mute switches ---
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
    // The switch shows "is sound on?", not "is it muted?": the ON/OFF label
    // points the same way as the other rows, so the player does not read it backwards.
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

  /**
   * A small "are you sure" panel over the pause panel: `yes` ends the
   * ranked run, "Keep playing" goes back to the pause panel.
   */
  private confirm(question: string, yesLabel: string, yes: () => void): void {
    if (this.destroyed) return
    this.confirmRoot?.destroy()
    const { scene, l } = this
    const ui = l.ui
    const cx = l.w / 2
    const cy = l.h / 2
    const panelW = Math.min(l.w * 0.9, 520 * ui)
    const btnH = Math.round(52 * ui)
    const panelH = 250 * ui
    const top = cy - panelH / 2
    const key = `panel_confirm_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(scene, key, panelW, panelH, 0xe5484d, { radius: 22 })
    const dim = scene.add.rectangle(0, 0, l.w, l.h, 0x05070d, 0.85).setOrigin(0).setInteractive()
    const panel = scene.add.image(cx, cy, key)
    const text = (y: number, s: string, size: number, color: string): Phaser.GameObjects.Text =>
      scene.add
        .text(cx, y, s, {
          fontFamily: FONT,
          fontSize: `${Math.round(size * ui)}px`,
          color,
          fontStyle: 'bold',
          align: 'center',
          wordWrap: { width: panelW - 48 * ui },
        })
        .setOrigin(0.5)
    const title = text(top + 52 * ui, question, 24, PALETTE.gold)
    const note = text(top + 108 * ui, tt('giveUpNote'), 16, PALETTE.text)
    const bw = Math.min(panelW * 0.44, 210 * ui)
    const by = top + panelH - 26 * ui - btnH / 2
    const close = (): void => {
      this.confirmRoot?.destroy()
      this.confirmRoot = null
      this.root.setVisible(true).setAlpha(1)
    }
    const no = makeButton(scene, cx - bw / 2 - 8 * ui, by, bw, btnH, tt('keepPlaying'), close, { fontSize: Math.round(17 * ui) })
    const ok = makeButton(
      scene,
      cx + bw / 2 + 8 * ui,
      by,
      bw,
      btnH,
      yesLabel,
      () => {
        close()
        yes()
      },
      { fontSize: Math.round(17 * ui), accent: 0xe5484d },
    )
    this.root.setVisible(false)
    this.confirmRoot = scene.add.container(0, 0, [dim, panel, title, note, no.container, ok.container]).setDepth(DEPTH + 2)
  }

  private openSettings(): void {
    if (this.destroyed) return
    this.settingsOpen = true
    // The HUD's mute button may have been used meanwhile: the switch is synced
    // to the real state when the panel opens.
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

  /** Is the settings sub-panel open? Shortcuts like ESC must close it first. */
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
    this.confirmRoot?.destroy()
    this.confirmRoot = null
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
    this.confirmRoot?.destroy()
    this.confirmRoot = null
  }
}
