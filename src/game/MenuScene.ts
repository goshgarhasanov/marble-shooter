/**
 * Main menu (scene key `menu`): the Egyptian title backdrop (egyptMenu.ts),
 * continue/play, the Daily Tomb, events, levels, shop, missions, profile,
 * settings and the language row, plus the coin and progress badges.
 * Entry points to every other screen; add a new screen's button here.
 */
import Phaser from 'phaser'
import { Audio } from '../audio'
import { LEVEL_COUNT } from '../core'
import { LOCALES, getLocale, setLocale, t } from '../i18n'
import { claimableCount, dailyAvailable } from '../missions'
import { tt } from '../i18n/tomb'
import { takeDuelLink, takeTombLink } from './TombScene'
import { getBestScore, getGems, getLevelReached, getProfile, isGuest } from '../profile'
import { coins } from '../wallet'
import { layoutOf, onResize, type Layout } from './layout'
import { buildLogo, egyptBackdrop, introSlam, plaqueButton, type LogoParts } from './egyptMenu'
import { addSessionHook } from './sessionHook'
import { addEventBanner } from './eventBanner'
import { singleCurrency } from '../platform'
import { createAllTextures, TEX, frogCursorCss } from './textures'
import {
  appear,
  fadeInScene,
  FONT,
  makeLanguageRow,
  panelTexture,
  PALETTE,
  transitionTo,
} from './ui'

/** A menu entry. The single `hero` row stands at full width. */
interface MenuEntry {
  label: string
  action: () => void
  /** Drawn with the gilded main-action plaque (the Daily Tomb). */
  premium?: boolean
}

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('menu')
  }

  create(): void {
    // A friend's duel link opens the duel intro first.
    const duel = takeDuelLink()
    if (duel) {
      this.scene.start('duel', { id: duel })
      return
    }
    // A shared Daily Tomb clip links today's tomb.
    if (takeTombLink()) {
      this.scene.start('daily')
      return
    }
    const l = layoutOf(this)

    createAllTextures(this)
    // Egypt at dusk: pyramids, sphinx, hieroglyph pillars, torches, mummies.
    egyptBackdrop(this, l.w, l.h, l.ui)

    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const logo = this.buildTitle(l)
    const uiDelay = introSlam(this, logo, l.ui)

    const cx = l.w / 2
    const reached = getLevelReached()

    // The menu now carries many entry points (continue . levels . shop .
    // profile...). The old fixed-spacing single column overflowed on a
    // portrait phone: rows are derived from content and split in two on wide screens.
    const entries: MenuEntry[] = []
    if (reached > 1) {
      // "Continue" at the top and on its own: for a player with saved progress
      // this is the right button; "play" means a fresh run from scratch.
      entries.push({
        label: t('continueGame'),
        action: () => this.startGame(Math.min(reached, LEVEL_COUNT)),
      })
    }
    entries.push({ label: t('play'), action: () => this.startGame() })
    // Daily Tomb: the premium entry, right under the main action.
    entries.push({ label: tt('tombTitle'), action: () => transitionTo(this, 'daily'), premium: true })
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

    const buttons = this.buildMenu(l, cx, entries, logo.bottom)

    // Saved but invisible progress is half a job: the balance and level
    // counter sit in the top corners, the same place as the game HUD. Squeezed
    // between the title and the buttons they ran over the subtitle on a
    // landscape phone; corners are safe at every aspect ratio.
    const badges = this.buildStatusRow(l, reached)
    // Live-ops: the running (or next) event, with its countdown.
    const banner = addEventBanner(this, l, this.sideWidth)
    if (banner) badges.push(banner)

    // The title first, the buttons one after another behind it: the screen is
    // seen being built instead of "slapped" on in one go.
    appear(this, badges, { delay: uiDelay + 100, step: 45, dy: -14 })
    appear(this, buttons, { delay: uiDelay, step: 45, dy: 30, duration: 380 })
    this.skippableIntro(uiDelay + 45 * Math.max(buttons.length, badges.length + 2) + 380)

    // Greeting + record. Instead of writing "Player" for someone who has not
    // set a name, the line is shortened: a name is optional, so its absence is not shown.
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

    // Title theme: game music (if any) gives way to it. Browsers keep audio
    // locked until the first interaction, so it may only start on a tap.
    const audio = Audio.get()
    const playTheme = (): void => {
      audio.unlock()
      if (audio.music.isPlaying) audio.music.stop()
      if (audio.musicOn) audio.menuMusic.start()
    }
    if (audio.engine.ctx.state === 'running') playTheme()
    else this.input.once('pointerdown', playTheme)

    // End-of-session hook: one concrete open thread (src/game/sessionHook.ts).
    addSessionHook(this, l)

    // Rebuild the layout when the window/orientation changes.
    onResize(this, () => this.scene.restart())
  }

  /**
   * The intro (logo slam, staggered buttons) can be skipped with one tap:
   * a full-screen catcher swallows that tap (so it never lands on a button
   * that is still fading in) and fast-forwards every timeline to the end.
   */
  private skippableIntro(totalMs: number): void {
    if (totalMs <= 200) return
    const l = layoutOf(this)
    const catcher = this.add.zone(0, 0, l.w, l.h).setOrigin(0).setDepth(1000).setInteractive()
    const done = this.time.delayedCall(totalMs, () => catcher.destroy())
    catcher.once('pointerdown', () => {
      done.remove()
      catcher.destroy()
      this.cameras.main.resetFX()
      // Run the clocks fast for a moment: tweens and delayed calls finish in
      // order, loops simply move on.
      this.tweens.timeScale = 40
      this.time.timeScale = 40
      window.setTimeout(() => {
        if (!this.sys.isActive()) return
        this.tweens.timeScale = 1
        this.time.timeScale = 1
      }, 120)
    })
  }

  /** Carved logo; returns where the button area may start. */
  private buildTitle(l: Layout): LogoParts {
    const titleY = l.safeTop + Math.max(l.h * 0.2, 150 * l.ui)
    return buildLogo(this, l.w / 2, titleY, l.ui, l.w * 0.86)
  }

  /**
   * The button stack.
   *
   * With seven entries a fixed-spacing single column overflowed on portrait
   * phones and overlapped on wide but SHORT screens (landscape phones). The
   * fix has two tiers: the first button (continue/play) is always full width
   * and alone (the most important action must not be searched for); the rest
   * go in one column on portrait screens and two on short wide ones.
   */
  private buildMenu(l: Layout, cx: number, entries: MenuEntry[], logoBottom: number): Phaser.GameObjects.Container[] {
    // Bottom limit: the strip reserved for the info line and language badges.
    const areaTop = Math.max(l.h * 0.42, logoBottom + 56 * l.ui)
    const areaBottom = l.h - 108 * l.ui - l.safeBottom
    const cols = !l.isPortrait && areaBottom - areaTop < 62 * l.ui * (entries.length - 1) ? 2 : 1

    const rows: MenuEntry[][] = [[entries[0]]]
    for (let i = 1; i < entries.length; i += cols) rows.push(entries.slice(i, i + cols))

    const gap = Math.min(74 * l.ui, (areaBottom - areaTop) / Math.max(rows.length - 1, 1))
    const startY = areaTop + Math.max(0, (areaBottom - areaTop - gap * (rows.length - 1)) / 2)

    const fullW = Math.min(l.w * 0.86, 400 * l.ui)
    const colGap = 30 * l.ui
    const colW = cols === 1 ? fullW : (fullW - colGap) / 2

    const buttons: Phaser.GameObjects.Container[] = []
    rows.forEach((row, r) => {
      const y = startY + r * gap
      const w = r === 0 ? fullW : colW
      const rowW = w * row.length + colGap * (row.length - 1)
      // A single button left on the last row is centred; leaving half a
      // column empty made the layout look broken.
      const x0 = cx - rowW / 2 + w / 2

      row.forEach((entry, c) => {
        const h = Math.min((r === 0 ? 70 : 54) * l.ui, gap * 0.86)
        const btn = plaqueButton(this, x0 + c * (w + colGap), y, w, h, entry.label, entry.action, {
          hero: r === 0 || entry.premium === true,
          fontSize: Math.round((r === 0 ? 30 : 19) * l.ui),
        })
        // Depth 10: the drifting marbles (depth 1) were drawn ON TOP of the
        // buttons and shaded the text.
        buttons.push(btn.setDepth(10))
      })
    })

    return buttons
  }

  /** Coin balance and level progress: two small badges in the top corners. */
  private buildStatusRow(l: Layout, reached: number): Phaser.GameObjects.Container[] {
    // After level twelve the counter must not read "15/12": progress is read
    // within the PAGE, and the page number sits next to the badge (see LevelSelectScene).
    const progress = `${Phaser.Math.Clamp(reached, 1, LEVEL_COUNT)}/${LEVEL_COUNT}`

    const coinBadge = this.statusBadge(coins().toLocaleString(getLocale()), TEX.coin, l.ui)
    const gemBadge = this.statusBadge(getGems().toLocaleString(getLocale()), TEX.gem, l.ui, '#e4c8ff')
    const levelBadge = this.statusBadge(progress, null, l.ui)

    // Keep them out from under the notch/rounded corner.
    const y = l.safeTop + Math.max(24, 26 * l.ui)
    const pad = Math.max(14, 16 * l.ui)
    levelBadge.container.setPosition(l.safeLeft + pad + levelBadge.width / 2, y)
    coinBadge.container.setPosition(l.w - l.safeRight - pad - coinBadge.width / 2, y)
    gemBadge.container.setPosition(coinBadge.container.x - coinBadge.width / 2 - 10 * l.ui - gemBadge.width / 2, y)

    this.sideWidth = pad + coinBadge.width + 10 * l.ui + gemBadge.width
    if (singleCurrency()) {
      gemBadge.container.setVisible(false)
      this.sideWidth = pad + coinBadge.width
    }
    return [levelBadge.container, gemBadge.container, coinBadge.container]
  }

  /** Width the right-hand badges take (the event banner sits between the corners). */
  private sideWidth = 0

  private statusBadge(
    value: string,
    iconKey: string | null,
    ui: number,
    color: string = PALETTE.gold,
  ): { container: Phaser.GameObjects.Container; width: number } {
    const text = this.add
      .text(0, 0, value, {
        fontFamily: FONT,
        fontSize: `${Math.round(18 * ui)}px`,
        fontStyle: 'bold',
        color,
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

  /** Without `level` a new run starts from level one. */
  private startGame(level?: number): void {
    Audio.get().unlock()
    // Crossfade: the theme fades out while the level music starts.
    Audio.get().menuMusic.stop(1.8)
    if (!Audio.get().music.isPlaying) Audio.get().music.start()
    transitionTo(this, 'game', level === undefined ? { fresh: true } : { fresh: true, level })
  }
}
