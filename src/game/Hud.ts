/**
 * The in-level HUD (render-only): score, level badge, marbles left, lives,
 * coins, the meter, the danger strip/vignette, combo callouts, the
 * level-start booster offer and the end-of-level panel with its buttons.
 *
 * GameScene owns one `Hud` and pushes values into it (`setScore`,
 * `setDanger`, `showOverlay`, ...); the HUD never reads the simulation and
 * reports player intent back through the `HudCallbacks` it was given. Many
 * setters run every frame, so they must not allocate or create tweens.
 * All text goes through i18n `t()`.
 */
import Phaser from 'phaser'
import { ads } from '../ads'
import { Audio } from '../audio'
import { getLocale, t } from '../i18n'
import { getBestScore } from '../profile'
import { coins, onCoinsChanged } from '../wallet'
import { equippedShooterKey } from './characters/equipped'
import { reducedMotion } from './Fx'
import { TEX } from './textures'
import type { Layout } from './layout'
import { FONT, makeButton, panelTexture, PALETTE, type ButtonHandle } from './ui'

/** Maximum frog icons shown on screen; the rest becomes "+N". */
const LIFE_ICON_SLOTS = 5

/**
 * Combo tiers. Colour ALONE is not enough (colour blindness), so scale and
 * shake grow at every tier too: the combo level also reads from motion.
 */
const COMBO_TIERS = [
  { color: '#ffffff', scale: 1.0, shake: 3 },
  { color: '#ffe680', scale: 1.14, shake: 5 },
  { color: '#ffb020', scale: 1.28, shake: 7 },
  { color: '#ff6a2a', scale: 1.42, shake: 9 },
  { color: '#ff3355', scale: 1.56, shake: 12 },
] as const

/** Celebration confetti colours, matching the game's gold/jewel palette. */
const CONFETTI = [0xf5d90a, 0xff6a2a, 0x30a46c, 0x7ad6ff, 0xe5484d, 0xffffff]

/** Edge vignette texture: generated white, the user tints it. */
const VIGNETTE_KEY = 'hud_vignette'

/**
 * A soft ring seeping in from the screen edges. Its centre stays fully
 * transparent: the danger warning must FRAME the gameplay, not cover it.
 */
function vignetteTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(VIGNETTE_KEY)) return
  const size = 256
  const tex = scene.textures.createCanvas(VIGNETTE_KEY, size, size)
  if (!tex) return

  const ctx = tex.getContext()
  const r = size / 2
  const g = ctx.createRadialGradient(r, r, 0, r, r, r)
  g.addColorStop(0.0, 'rgba(255,255,255,0)')
  g.addColorStop(0.62, 'rgba(255,255,255,0)')
  g.addColorStop(0.86, 'rgba(255,255,255,0.28)')
  g.addColorStop(1.0, 'rgba(255,255,255,1)')
  ctx.fillStyle = g
  // Beyond the radius it fills with the last stop's colour, so the corners are not empty.
  ctx.fillRect(0, 0, size, size)

  tex.refresh()
}

export interface HudCallbacks {
  /** False in ranked runs: no ad offers there (see src/platform/adPolicy.ts). */
  rewardedAllowed?: () => boolean
  onRetry(): void
  onMenu(): void
  /** Request to watch the rewarded ad and continue the level. */
  onContinue(): void
  /**
   * Swap the held marble with the next one.
   *
   * Right-click and SPACE work on desktop but neither exists on mobile: swap
   * was COMPLETELY unreachable on touch. The HUD button is its only way there.
   */
  onSwap(): void
  /**
   * After a level is won: request to watch an ad and double the coins
   * collected. Fully optional; if not pressed the player gets the coins as usual.
   */
  onDoubleCoins(): void
  /** Level start: request to watch an ad and start with a bomb. Optional. */
  onAdBomb(): void
}

/**
 * The in-game UI. Every position is derived from `Layout`, no fixed
 * coordinates, so it sits at the edges on a portrait phone and on a wide
 * desktop alike.
 *
 * The layout is split into three zones that NEVER overlap:
 *
 *   - the very top edge: the danger strip (full width, thin)
 *   - top row: score (left) . level badge (centre) . marbles left (right)
 *   - bottom row: sound/menu (left) . the meter (centre)
 *
 * Squeezing the danger bar BETWEEN the panels made it unreadable at 390 px
 * width; moved full-width to the top edge it fits on every screen and the
 * "the chain advances left to right" reading comes for free.
 */
export class Hud {
  private readonly scoreValue: Phaser.GameObjects.Text
  private readonly ballsValue: Phaser.GameObjects.Text
  private readonly comboText: Phaser.GameObjects.Text
  private readonly comboRing: Phaser.GameObjects.Image
  private readonly dangerLabel: Phaser.GameObjects.Text
  private readonly barFill: Phaser.GameObjects.Rectangle
  private readonly barHead: Phaser.GameObjects.Rectangle
  private readonly barWidth: number
  private readonly muteButton: Phaser.GameObjects.Text
  private readonly musicButton: Phaser.GameObjects.Text
  /** Red slash drawn over the 🎵 button while music is off. */
  private readonly musicSlash: Phaser.GameObjects.Graphics

  /** Coin balance (top right); refreshed via `setCoins` when the wallet changes. */
  private readonly coinValue: Phaser.GameObjects.Text
  private coins = 0

  private readonly levelValue: Phaser.GameObjects.Text
  private readonly levelChip: Phaser.GameObjects.Image
  private readonly levelBanner: Phaser.GameObjects.Text
  private readonly levelRules: Phaser.GameObjects.Rectangle[]

  private readonly vignette: Phaser.GameObjects.Image
  private readonly pulseVignette: Phaser.GameObjects.Image

  private readonly overlay: Phaser.GameObjects.Container
  private readonly overlayTitle: Phaser.GameObjects.Text
  private readonly overlayScore: Phaser.GameObjects.Text
  private readonly overlayRecord: Phaser.GameObjects.Text

  /** Rewarded ad button and the button row under it; see showOverlay. */
  private readonly continueButton: ButtonHandle
  /** Its label turns into "NEXT LEVEL" when the level is won. */
  private readonly retryButton: ButtonHandle
  private readonly actionRow: Phaser.GameObjects.Container[]
  /** Button row position without an ad button (centres the panel). */
  private readonly actionRowY: number
  /** With an ad button: the row moves down but stays inside the panel. */
  private readonly actionRowOfferY: number

  /** The "double the coins" rewarded ad button shown after a win. */
  private readonly doubleButton: ButtonHandle
  /** Stars on the end-of-level panel (0-3). Unearned ones stay dim. */
  private readonly starGlyphs: Phaser.GameObjects.Text[]
  /** Level-start offer "watch an ad, start with a bomb". */
  private readonly boosterButton: ButtonHandle
  /** Ranked modes pin `adBomb: false`: no rewarded-bomb offer there. */
  adBombAllowed = true

  /** Coin icon at the end of the score line; moves with the text width. */
  private readonly overlayCoinIcon: Phaser.GameObjects.Image

  /** Last shown values, so the panel text can be rebuilt. */
  private overlayScoreValue = 0
  private overlayCoinsValue = 0

  private displayScore = 0
  private targetScore = 0
  private scoreTween: Phaser.Tweens.Tween | null = null
  private meterTween: Phaser.Tweens.Tween | null = null
  private readonly comboHomeY: number

  private readonly lifeIcons: Phaser.GameObjects.Image[] = []
  private readonly extraLivesLabel: Phaser.GameObjects.Text
  private readonly meterFill: Phaser.GameObjects.Rectangle
  private readonly meterStar: Phaser.GameObjects.Text
  private readonly meterWidth: number
  private readonly banner: Phaser.GameObjects.Text

  /** Starts at -1 so the first setLives call does not count as "you lost a life". */
  private lives = -1
  private lastBalls = -1
  private meterFull = false
  private dangerOn = false
  private readonly reduced: boolean
  private readonly ui: number
  private readonly w: number
  private readonly h: number

  constructor(
    private readonly scene: Phaser.Scene,
    l: Layout,
    callbacks: HudCallbacks,
  ) {
    const ui = l.ui
    this.ui = ui
    this.w = l.w
    this.h = l.h
    this.reduced = reducedMotion()
    vignetteTexture(scene)

    // Notch / system bar insets (Layout reads them from env(safe-area-inset-*)).
    // The bottom corner buttons and the meter are pulled in by these: on
    // notched phones both ended up under the system bar.
    const { safeTop, safeBottom, safeLeft, safeRight } = l
    /** Common baseline of everything sitting on the bottom edge. */
    const floor = l.h - safeBottom

    const statW = Math.min(210 * ui, l.w * 0.3)
    const statH = 74 * ui
    const statKey = `panel_stat_${Math.round(statW)}x${Math.round(statH)}`
    panelTexture(scene, statKey, statW, statH, PALETTE.goldInt)

    // --- Danger strip (very top edge of the screen, full width) ---
    // Fills left to right with the chain's journey to the skull. It sits not
    // on the panels but on the empty edge ABOVE them: it covers nothing.
    const stripH = Math.max(6, Math.round(7 * ui))
    this.barWidth = l.w
    scene.add.rectangle(0, safeTop, l.w, stripH, 0x05070d, 0.72).setOrigin(0, 0).setDepth(50)
    this.barFill = scene.add
      .rectangle(0, safeTop, 0, stripH, 0x30a46c)
      .setOrigin(0, 0)
      .setDepth(51)
    // Red zone in the strip's last slice: "reach here and you lose".
    scene.add
      .rectangle(l.w * 0.88, safeTop, l.w * 0.12, stripH, 0xe5484d, 0.3)
      .setOrigin(0, 0)
      .setDepth(51)
    // Dolgunun ucundaki parlak kama — konumu hareketten de okunsun diye.
    this.barHead = scene.add
      .rectangle(0, safeTop, Math.max(2, 3 * ui), stripH, 0xffffff, 0.95)
      .setOrigin(0.5, 0)
      .setDepth(52)

    // The vertical inset starts below the strip; horizontal insets account
    // for the notch's side ears (phone in landscape).
    const pad = safeTop + stripH + 10 * ui
    const padL = 10 * ui + safeLeft
    const padR = 10 * ui + safeRight

    // --- Score panel (top left) ---
    scene.add.image(padL, pad, statKey).setOrigin(0, 0).setDepth(50)
    scene.add
      .text(padL + 18 * ui, pad + 10 * ui, t('score'), {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
      })
      .setDepth(51)
    this.scoreValue = scene.add
      .text(padL + 18 * ui, pad + 29 * ui, '0', {
        fontFamily: FONT,
        fontSize: `${Math.round(30 * ui)}px`,
        color: '#ffffff',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setDepth(51)

    // --- Marbles-left panel (top right) ---
    scene.add.image(l.w - padR, pad, statKey).setOrigin(1, 0).setDepth(50)
    scene.add
      .text(l.w - padR - 18 * ui, pad + 10 * ui, t('balls'), {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
      })
      .setOrigin(1, 0)
      .setDepth(51)
    this.ballsValue = scene.add
      .text(l.w - padR - 18 * ui, pad + 29 * ui, '0', {
        fontFamily: FONT,
        fontSize: `${Math.round(30 * ui)}px`,
        color: '#ffffff',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(1, 0)
      .setDepth(51)

    // --- Level badge (top centre) ---
    // The width is measured from the text: in a language where "СЛЕДУЮЩИЙ" is
    // long the badge must not run into the panels, nor be a huge empty box in a short one.
    const levelStyle = {
      fontFamily: FONT,
      fontSize: `${Math.round(17 * ui)}px`,
      fontStyle: 'bold',
      color: PALETTE.gold,
    }
    const probe = scene.add.text(0, 0, `${t('level')} 99`, levelStyle).setVisible(false)
    const freeW = Math.max(l.w - statW * 2 - 26 * ui, 80 * ui)
    const chipW = Math.min(probe.width + 28 * ui, freeW)
    const chipH = 30 * ui
    probe.destroy()

    const chipKey = `panel_level_${Math.round(chipW)}x${Math.round(chipH)}`
    panelTexture(scene, chipKey, chipW, chipH, PALETTE.goldInt, { radius: 10 })
    this.levelChip = scene.add.image(l.w / 2, pad, chipKey).setOrigin(0.5, 0).setDepth(50)
    this.levelValue = scene.add
      .text(l.w / 2, pad + chipH / 2, `${t('level')} 1`, levelStyle)
      .setOrigin(0.5)
      .setDepth(51)

    // The danger warning sits UNDER the badge: it covers nothing in the top row.
    this.dangerLabel = scene.add
      .text(l.w / 2, pad + chipH + 5 * ui, `⚠ ${t('danger')}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        color: '#ff5a3c',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0)
      .setDepth(52)
      .setVisible(false)

    // --- Danger vignette (screen edge) ---
    // ABOVE the play area but BELOW the HUD; its centre is transparent so it
    // does not cover the spiral. Its pulse is driven by hand in `setDanger`:
    // creating a new tween every frame would be expensive.
    this.vignette = scene.add
      .image(l.w / 2, l.h / 2, VIGNETTE_KEY)
      .setDisplaySize(l.w, l.h)
      .setTint(0xe5484d)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(45)

    // A separate vignette for life lost / gained, so it does not clash with the danger pulse.
    this.pulseVignette = scene.add
      .image(l.w / 2, l.h / 2, VIGNETTE_KEY)
      .setDisplaySize(l.w, l.h)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(46)

    // --- Combo display ---
    this.comboHomeY = l.hudTop + 40 * ui
    this.comboRing = scene.add
      .image(l.w / 2, this.comboHomeY, TEX.ring)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(54)
      .setAlpha(0)
    this.comboText = scene.add
      .text(l.w / 2, this.comboHomeY, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(42 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 7,
      })
      .setOrigin(0.5)
      .setDepth(55)
      .setAlpha(0)

    // --- Sound and menu buttons (bottom left) ---
    const iconY = floor - 42 * ui
    // Sound effects and music have separate switches. The pause menu's
    // master mute still silences everything; pressing either button while
    // muted lifts the master mute so the button does what it shows.
    const sfxGlyph = (): string => (Audio.get().muted || !Audio.get().sfxOn ? '🔇' : '🔊')
    this.muteButton = this.iconButton(18 * ui + safeLeft, iconY, sfxGlyph(), ui, () => {
      const audio = Audio.get()
      audio.unlock()
      if (audio.muted) {
        audio.setMuted(false)
        if (!audio.sfxOn) audio.toggleSfx()
      } else {
        audio.toggleSfx()
      }
      this.muteButton.setText(sfxGlyph())
      this.refreshMusicButton()
      if (audio.sfxOn) audio.sfx.uiClick()
    })
    this.iconButton(78 * ui + safeLeft, iconY, '☰', ui, () => {
      Audio.get().sfx.uiClick()
      callbacks.onMenu()
    })

    // Swap button: right-click and SPACE do NOT exist on mobile, so this move,
    // basic to the genre, was not reachable on touch at all.
    //
    // NOT a continuation of the left corner row but the opposite corner: at
    // 390 px width a third icon ran into the meter's left end. The bottom
    // right corner is free and the thumb's natural place; swap is a gameplay
    // move, not a system button.
    const swap = this.iconButton(0, iconY, '⇄', ui, () => {
      Audio.get().unlock()
      callbacks.onSwap()
    })
    swap.setX(l.w - padR - swap.width)

    // Music switch, next to the swap button on the right: a third icon on
    // the left edge would run into the meter bar on narrow phones.
    this.musicButton = this.iconButton(0, iconY, '🎵', ui, () => {
      const audio = Audio.get()
      audio.unlock()
      if (audio.muted) {
        audio.setMuted(false)
        if (!audio.musicOn) audio.toggleMusic()
      } else {
        audio.toggleMusic()
      }
      if (audio.musicOn && !audio.music.isPlaying) audio.music.start()
      this.muteButton.setText(sfxGlyph())
      this.refreshMusicButton()
    })
    this.musicButton.setX(swap.x - 12 * ui - this.musicButton.width)
    this.musicSlash = scene.add.graphics().setDepth(56)
    this.refreshMusicButton()

    // --- Lives display (under the score panel, frog heads) ---
    // An extra life comes every 12,000 points; the icon count must be capped
    // with the rest shown as "+N", or the HUD silently goes wrong.
    const lifeY = pad + statH + 16 * ui
    const lifeKey = equippedShooterKey(scene)
    for (let i = 0; i < LIFE_ICON_SLOTS; i++) {
      const icon = scene.add
        .image(padL + 16 * ui + i * 27 * ui, lifeY, lifeKey)
        .setDisplaySize(25 * ui, 25 * ui)
        .setDepth(52)
        .setVisible(false)
      this.lifeIcons.push(icon)
    }
    this.extraLivesLabel = scene.add
      .text(padL + 16 * ui + LIFE_ICON_SLOTS * 27 * ui, lifeY, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(16 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0, 0.5)
      .setDepth(52)

    // --- Coin balance (top right, mirroring the lives display) ---
    // The economy needs to be visible: a player who does not see coins as
    // something spendable will not watch an ad to double them either.
    scene.add
      .image(l.w - padR - 16 * ui, lifeY, TEX.coin)
      .setDisplaySize(23 * ui, 23 * ui)
      .setDepth(52)
    this.coinValue = scene.add
      .text(l.w - padR - 32 * ui, lifeY, '0', {
        fontFamily: FONT,
        fontSize: `${Math.round(18 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(1, 0.5)
      .setDepth(52)

    // --- The meter (bottom centre): when full the marble feed is cut ---
    // The meter sits in the middle but must not run over the bottom corner
    // buttons: at 150 % text scale (accessibility setting) the icons grow and
    // collided with the bar's ends at 390 px width. The bar shrinks
    // SYMMETRICALLY by the narrower of the two side gaps, so it stays centred.
    const menuRight = 78 * ui + safeLeft + 46 * ui
    const swapLeftEdge = swap.x - 16 * ui // leave room for the star mark too
    const halfRoom = Math.min(l.w / 2 - menuRight, swapLeftEdge - l.w / 2)
    this.meterWidth = Math.max(110 * ui, Math.min(360 * ui, l.w * 0.5, halfRoom * 2))
    const meterY = floor - 26 * ui
    const meterLeft = l.w / 2 - this.meterWidth / 2
    scene.add
      .rectangle(meterLeft, meterY, this.meterWidth, 13 * ui, 0x000000, 0.6)
      .setOrigin(0, 0.5)
      .setDepth(51)
      .setStrokeStyle(2, 0xf5d90a, 0.55)
    this.meterFill = scene.add
      .rectangle(meterLeft, meterY, 0, 13 * ui, 0xf5d90a)
      .setOrigin(0, 0.5)
      .setDepth(52)
    // Target mark: what the bar measures is understood without words.
    this.meterStar = scene.add
      .text(meterLeft + this.meterWidth + 7 * ui, meterY, '★', {
        fontFamily: FONT,
        fontSize: `${Math.round(17 * ui)}px`,
        color: PALETTE.dim,
      })
      .setOrigin(0, 0.5)
      .setDepth(52)

    // --- Notice strip (bonus / power / life) ---
    this.banner = scene.add
      .text(l.w / 2, l.h * 0.72, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(30 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#000000',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(56)
      .setAlpha(0)

    // --- Level announcement (at level start, short) ---
    const bannerY = l.h * 0.34
    this.levelRules = [-1, 1].map((side) =>
      scene.add
        // The width opens through `scaleX`: changing the Shape's `width`
        // does not update the drawing origin, so the line drifted off centre.
        .rectangle(l.w / 2, bannerY + side * 34 * ui, 1, 3 * ui, PALETTE.goldInt)
        .setDepth(57)
        .setAlpha(0),
    )
    this.levelBanner = scene.add
      .text(l.w / 2, bannerY, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(44 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#000000',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(57)
      .setAlpha(0)

    // --- Game-over layer ---
    const panelW = Math.min(l.w * 0.9, 560 * ui)
    const panelH = Math.min(l.h * 0.62, 330 * ui)
    const resultKey = `panel_result_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(scene, resultKey, panelW, panelH, PALETTE.goldInt, { radius: 22 })

    const oy = l.h / 2
    const dim = scene.add.rectangle(0, 0, l.w, l.h, 0x05070d, 0.78).setOrigin(0)
    const panel = scene.add.image(l.w / 2, oy, resultKey)

    // Stars sit ABOVE the title: the band between the panel's top edge and
    // the title was empty anyway, so they fit without moving the score/record
    // lines (and stay inside the panel on narrow screens).
    const starSize = Math.round(24 * ui)
    this.starGlyphs = [-1, 0, 1].map((slot) =>
      scene.add
        .text(l.w / 2 + slot * starSize * 1.35, oy - panelH * 0.41, '★', {
          fontFamily: FONT,
          fontSize: `${starSize}px`,
          color: PALETTE.dim,
          stroke: '#000000',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setVisible(false),
    )

    this.overlayTitle = scene.add
      .text(l.w / 2, oy - panelH * 0.3, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(46 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 8,
      })
      .setOrigin(0.5)

    this.overlayScore = scene.add
      .text(l.w / 2, oy - panelH * 0.08, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(34 * ui)}px`,
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)

    // The coin icon sits at the END of the text (`renderScoreLine` computes
    // its position): the same visual language as the balance icon top right,
    // so what "+12" counts is clear without explanation.
    this.overlayCoinIcon = scene.add
      .image(l.w / 2, oy - panelH * 0.08, TEX.coin)
      .setDisplaySize(26 * ui, 26 * ui)
      .setVisible(false)

    this.overlayRecord = scene.add
      .text(l.w / 2, oy + panelH * 0.06, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(21 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)

    const btnW = Math.min(panelW * 0.44, 200 * ui)
    const btnY = oy + panelH * 0.3

    // Rewarded ad button. ABOVE the other two and wider: it is the most
    // valuable option, but fully optional; if not pressed no ad shows at all.
    // If an ad cannot be shown (no inventory, no provider) it is not drawn.
    //
    // Both rows must stay INSIDE the panel: buttons spilling over the panel
    // edge look cheap and clip the tap area on narrow screens.
    const continueY = oy + panelH * 0.2
    this.continueButton = makeButton(
      scene,
      l.w / 2,
      continueY,
      Math.min(panelW * 0.82, 380 * ui),
      54 * ui,
      t('watchAdContinue'),
      callbacks.onContinue,
      { fontSize: Math.round(17 * ui), accent: 0x30a46c },
    )
    this.continueButton.container.setVisible(false)

    // The rewarded ad AFTER a level is won: the economy's faucet runs
    // through here. It shares the slot of the loss screen's "continue"; the
    // two never show together, so the panel does not have to grow.
    this.doubleButton = makeButton(
      scene,
      l.w / 2,
      continueY,
      Math.min(panelW * 0.82, 380 * ui),
      54 * ui,
      t('doubleCoins'),
      () => {
        // The button locks as soon as it is pressed: pressing again while the
        // ad opens would mean two reward requests.
        this.doubleButton.setEnabled(false)
        callbacks.onDoubleCoins()
      },
      { fontSize: Math.round(17 * ui), accent: 0xf5d90a },
    )
    this.doubleButton.container.setVisible(false)

    this.retryButton = makeButton(
      scene,
      l.w / 2 - btnW * 0.56,
      btnY,
      btnW,
      54 * ui,
      t('retry'),
      callbacks.onRetry,
      { fontSize: Math.round(17 * ui) },
    )
    const menu = makeButton(
      scene,
      l.w / 2 + btnW * 0.56,
      btnY,
      btnW,
      54 * ui,
      t('menu'),
      callbacks.onMenu,
      { fontSize: Math.round(17 * ui), accent: 0x8b97ad },
    )

    this.actionRow = [this.retryButton.container, menu.container]
    this.actionRowY = btnY
    this.actionRowOfferY = continueY + 56 * ui

    // --- Level-start booster offer ---
    // The level is NOT blocked: the offer stays a few seconds, disappears if
    // not pressed, and the game goes on as if nothing happened. Making a
    // rewarded ad a progress gate is a direct rejection reason under portal rules.
    //
    // The POSITION is chosen by screen aspect, not fixed. The spiral's outer
    // bound is `play.outer` (vertical) and `play.outer * play.squash`
    // (horizontal); the offer MUST stay outside it. On a landscape phone
    // (844x390) the spiral reaches almost down to the meter, and a bottom-
    // centre button landed right on the finish hole, where the game's most
    // critical pixels are. On those screens the empty column BESIDE the
    // spiral is used; in landscape it is empty anyway.
    const boosterH = 36 * ui
    const playBottom = l.play.cy + l.play.outer
    const meterTop = meterY - 8 * ui

    let boosterW = Math.min(l.w * 0.62, 340 * ui)
    let boosterX = l.w / 2
    let boosterY = meterY - 44 * ui

    if (meterTop - playBottom < boosterH + 8 * ui) {
      const sideRoom = l.play.cx - l.play.outer * l.play.squash - safeLeft
      const sideW = Math.min(sideRoom - 16 * ui, 240 * ui)
      // If the side column is narrow too (no room below or beside) it stays
      // bottom centre: accepting an overlap beats a negative-width button.
      if (sideW >= 90 * ui) {
        boosterW = sideW
        boosterX = safeLeft + 8 * ui + sideW / 2
        boosterY = l.play.cy
      }
    }

    this.boosterButton = makeButton(
      scene,
      boosterX,
      boosterY,
      boosterW,
      boosterH,
      t('adBomb'),
      () => {
        this.hideBoosterOffer()
        callbacks.onAdBomb()
      },
      { fontSize: Math.round(13 * ui), accent: 0x30a46c },
    )
    this.boosterButton.container.setVisible(false).setDepth(58)

    this.overlay = scene.add
      .container(0, 0, [
        dim,
        panel,
        this.overlayTitle,
        this.overlayScore,
        this.overlayCoinIcon,
        this.overlayRecord,
        ...this.starGlyphs,
        this.continueButton.container,
        this.doubleButton.container,
        this.retryButton.container,
        menu.container,
      ])
      .setDepth(60)
      .setVisible(false)

    // The HUD listens to the balance itself: if the scene had to relay every
    // change, it would be forgotten somewhere and the HUD would silently go stale.
    this.setCoins(coins())
    const unsubscribe = onCoinsChanged((balance) => this.setCoins(balance))
    scene.events.once('shutdown', unsubscribe)

    // The offer appears after the level announcement and disappears by
    // itself; the player does not have to do anything.
    if (ads().rewardedAvailable() && callbacks.rewardedAllowed?.() !== false) {
      scene.time.delayedCall(1500, () => this.showBoosterOffer())
    }
  }

  /**
   * Level-start rewarded ad offer. Opens by itself; GameScene may close it
   * with `hideBoosterOffer` on the first shot.
   */
  showBoosterOffer(): void {
    if (this.overlay.visible || !this.adBombAllowed) return
    const c = this.boosterButton.container
    if (c.visible) return

    c.setVisible(true).setAlpha(0)
    this.scene.tweens.add({ targets: c, alpha: 1, duration: 220 })
    // When time is up it quietly withdraws: a permanent ad button on screen
    // would look like part of the gameplay.
    this.scene.time.delayedCall(9000, () => this.hideBoosterOffer())
  }

  hideBoosterOffer(): void {
    const c = this.boosterButton.container
    if (!c.visible) return
    this.scene.tweens.killTweensOf(c)
    this.scene.tweens.add({
      targets: c,
      alpha: 0,
      duration: 180,
      onComplete: () => c.setVisible(false),
    })
  }

  /** Wallet balance. Its source is `wallet`; the HUD sets up its own subscription. */
  setCoins(value: number): void {
    const gain = value - this.coins
    this.coins = value
    this.coinValue.setText(value.toLocaleString(getLocale()))
    if (gain <= 0 || this.reduced) return

    this.scene.tweens.killTweensOf(this.coinValue)
    this.coinValue.setScale(1)
    this.scene.tweens.add({
      targets: this.coinValue,
      scale: 1.3,
      duration: 130,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => this.coinValue.setScale(1),
    })
  }

  private refreshMusicButton(): void {
    const audio = Audio.get()
    const on = audio.musicOn && !audio.muted
    const b = this.musicButton
    b.setAlpha(on ? 1 : 0.55)
    this.musicSlash.clear()
    if (on) return
    const pad = b.height * 0.22
    this.musicSlash.lineStyle(Math.max(2, b.height * 0.09), 0xe5484d, 1)
    this.musicSlash.lineBetween(b.x + pad, b.y + b.height - pad, b.x + b.width - pad, b.y + pad)
  }

  private iconButton(
    x: number,
    y: number,
    glyph: string,
    ui: number,
    onClick: () => void,
  ): Phaser.GameObjects.Text {
    const btn = this.scene.add
      .text(x, y, glyph, {
        fontFamily: FONT,
        fontSize: `${Math.round(24 * ui)}px`,
        backgroundColor: 'rgba(14,19,30,0.8)',
        padding: { x: 10 * ui, y: 6 * ui },
      })
      .setDepth(55)
      .setInteractive({ useHandCursor: true })

    btn.on('pointerover', () => {
      Audio.get().sfx.uiHover()
      this.scene.tweens.add({ targets: btn, scale: 1.15, duration: 120, ease: 'Back.easeOut' })
    })
    btn.on('pointerout', () => {
      this.scene.tweens.add({ targets: btn, scale: 1, duration: 130 })
    })
    btn.on('pointerdown', onClick)
    return btn
  }

  /** A short colour wave from the edges, for moments like losing or gaining a life. */
  private flashVignette(color: number, peak: number, duration: number): void {
    this.scene.tweens.killTweensOf(this.pulseVignette)
    this.pulseVignette.setTint(color).setAlpha(0)
    this.scene.tweens.add({
      targets: this.pulseVignette,
      alpha: peak,
      duration: duration * 0.25,
      yoyo: true,
      hold: duration * 0.15,
      ease: 'Quad.easeOut',
    })
  }

  /**
   * Counts the score up instead of writing it directly. A small detail, but
   * it is what makes the size of a gain felt. On a big gain the number
   * "pops" harder: how much came in is felt before the digits are read.
   */
  setScore(value: number, instant = false): void {
    const gain = value - this.targetScore
    this.targetScore = value

    // With overlapping gains the old counter tween raced the new one.
    this.scoreTween?.remove()
    this.scoreTween = null

    const write = (n: number): void => {
      this.displayScore = n
      this.scoreValue.setText(n.toLocaleString(getLocale()))
    }

    if (this.reduced || instant) {
      write(value)
    } else {
      this.scoreTween = this.scene.tweens.addCounter({
        from: this.displayScore,
        to: value,
        duration: Phaser.Math.Clamp(240 + gain * 0.12, 240, 620),
        ease: 'Cubic.easeOut',
        onUpdate: (tween) => write(Math.round(tween.getValue() ?? 0)),
        onComplete: () => {
          this.scoreTween = null
          write(this.targetScore)
        },
      })
    }

    if (gain <= 0) return

    // Scale grows with the gain but is capped, so the HUD does not jump around unreadably.
    const pop = 1 + Phaser.Math.Clamp(gain / 2400, 0.06, 0.42)
    this.scene.tweens.killTweensOf(this.scoreValue)
    this.scoreValue.setScale(1)
    this.scene.tweens.add({
      targets: this.scoreValue,
      scale: this.reduced ? 1.06 : pop,
      duration: this.reduced ? 90 : 120,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => this.scoreValue.setScale(1),
    })

    // On a big gain the digits turn gold for a moment; there is a brightness
    // difference too, so the signal does not rely on colour for colour-blind players.
    if (gain >= 900) {
      this.scoreValue.setColor(PALETTE.gold)
      this.scene.time.delayedCall(260, () => this.scoreValue.setColor('#ffffff'))
    }
  }

  /** Level number in the HUD. */
  setLevel(n: number): void {
    this.levelValue.setText(`${t('level')} ${n}`)
    if (this.reduced) return

    this.scene.tweens.killTweensOf([this.levelValue, this.levelChip])
    this.levelValue.setScale(1)
    this.levelChip.setScale(1)
    this.scene.tweens.add({
      targets: [this.levelValue, this.levelChip],
      scale: 1.12,
      duration: 150,
      yoyo: true,
      ease: 'Back.easeOut',
    })
  }

  /**
   * The big announcement at level start. Short: it is gone completely after
   * 1.6 s because the chain already starts marching meanwhile; an
   * announcement that covers the screen for long steals a turn from the player.
   */
  showLevelBanner(text: string): void {
    const rules = this.levelRules
    this.scene.tweens.killTweensOf([this.levelBanner, ...rules])

    this.levelBanner.setText(text).setAlpha(0).setScale(this.reduced ? 1 : 0.7)
    for (const rule of rules) rule.setAlpha(0).setScale(0, 1)

    this.scene.tweens.add({
      targets: this.levelBanner,
      alpha: 1,
      scale: 1,
      duration: this.reduced ? 160 : 300,
      ease: 'Back.easeOut',
    })
    this.scene.tweens.add({
      targets: rules,
      alpha: 0.9,
      scaleX: this.levelBanner.width + 60 * this.ui,
      duration: this.reduced ? 160 : 340,
      ease: 'Cubic.easeOut',
    })

    this.scene.tweens.add({
      targets: [this.levelBanner, ...rules],
      alpha: 0,
      duration: 380,
      delay: 1200,
    })
  }

  setLives(value: number): void {
    const previous = this.lives
    this.lives = value

    const shown = Math.min(value, LIFE_ICON_SLOTS)
    this.lifeIcons.forEach((icon, i) => icon.setVisible(i < shown))
    this.extraLivesLabel.setText(value > LIFE_ICON_SLOTS ? `+${value - LIFE_ICON_SLOTS}` : '')

    if (previous < 0 || previous === value) return

    const slot = Phaser.Math.Clamp(
      (value > previous ? value : previous) - 1,
      0,
      LIFE_ICON_SLOTS - 1,
    )
    const anchor = this.lifeIcons[slot]

    if (value < previous) {
      this.flashVignette(0xe5484d, 0.85, 520)
      // Ghost of the lost life: shows where it was taken from.
      const ghost = this.scene.add
        .image(anchor.x, anchor.y, anchor.texture.key)
        .setDisplaySize(anchor.displayWidth, anchor.displayHeight)
        .setTint(0xff4d4d)
        .setDepth(53)
      this.scene.tweens.add({
        targets: ghost,
        scale: ghost.scale * (this.reduced ? 1.2 : 2.1),
        angle: this.reduced ? 0 : 40,
        alpha: 0,
        duration: 460,
        ease: 'Quad.easeOut',
        onComplete: () => ghost.destroy(),
      })
      return
    }

    this.flashVignette(0xf5d90a, 0.7, 520)
    this.ring(anchor.x, anchor.y, 0xf5d90a, 1.1)
    if (this.reduced) return
    this.scene.tweens.add({
      targets: anchor,
      scale: { from: anchor.scale * 0.2, to: anchor.scale },
      duration: 320,
      ease: 'Back.easeOut',
    })
  }

  /** The meter: 0..1. When full no new marbles come. */
  setMeter(fraction: number): void {
    this.meterTween?.remove()
    this.meterTween = this.scene.tweens.add({
      targets: this.meterFill,
      width: this.meterWidth * fraction,
      duration: this.reduced ? 80 : 260,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.meterTween = null
      },
    })

    const full = fraction >= 1
    if (full === this.meterFull) return
    this.meterFull = full
    this.meterStar.setColor(full ? PALETTE.gold : PALETTE.dim)
    if (!full || this.reduced) return

    this.scene.tweens.add({
      targets: this.meterStar,
      scale: 1.7,
      duration: 220,
      yoyo: true,
      repeat: 2,
      ease: 'Quad.easeOut',
    })
    this.ring(this.meterStar.x, this.meterStar.y, 0xf5d90a, 0.8)
  }

  /** Short notice: bonus, power name, life lost. */
  showBanner(text: string): void {
    this.banner.setText(text).setAlpha(1).setScale(this.reduced ? 1 : 0.6)
    this.scene.tweens.killTweensOf(this.banner)
    if (!this.reduced) {
      this.scene.tweens.add({ targets: this.banner, scale: 1, duration: 220, ease: 'Back.easeOut' })
    }
    this.scene.tweens.add({ targets: this.banner, alpha: 0, duration: 420, delay: 900 })
  }

  setBallsLeft(value: number): void {
    // Called every frame: do no work at all if nothing changed.
    if (value === this.lastBalls) return
    const previous = this.lastBalls
    this.lastBalls = value

    this.ballsValue.setText(String(value))

    // The last marbles turn red; the number warns with both COLOUR and a "pop".
    const low = value > 0 && value <= 10
    this.ballsValue.setColor(low ? '#ff8a6a' : '#ffffff')
    if (previous < 0 || value >= previous || this.reduced) return

    this.scene.tweens.killTweensOf(this.ballsValue)
    this.ballsValue.setScale(1)
    this.scene.tweens.add({
      targets: this.ballsValue,
      scale: low ? 1.24 : 1.1,
      duration: 100,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => this.ballsValue.setScale(1),
    })
  }

  /**
   * `progress` 0..1: how much of the track the chain has covered.
   *
   * Called every frame, so not a single tween is created here: the pulse is
   * computed by hand from `scene.time.now`. Creating tweens would produce
   * garbage every frame.
   */
  setDanger(progress: number): void {
    this.barFill.width = this.barWidth * progress
    this.barHead.x = this.barWidth * progress

    const from = progress < 0.5 ? 0x30a46c : 0xf5d90a
    const to = progress < 0.5 ? 0xf5d90a : 0xe5484d
    const local = progress < 0.5 ? progress / 0.5 : (progress - 0.5) / 0.5
    const blend = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.IntegerToColor(from),
      Phaser.Display.Color.IntegerToColor(to),
      100,
      Math.round(local * 100),
    )
    this.barFill.fillColor = Phaser.Display.Color.GetColor(blend.r, blend.g, blend.b)

    // The vignette starts seeping in from 0.72 and grows stronger. Capped at
    // 0.34: it paints the edges, not the play area.
    const heat = Phaser.Math.Clamp((progress - 0.72) / 0.28, 0, 1)
    const pulse = this.reduced ? 0.75 : 0.58 + 0.42 * Math.sin(this.scene.time.now / 160)
    this.vignette.setAlpha(heat * 0.34 * pulse)
    this.barHead.setAlpha(progress > 0.02 ? 0.55 + 0.45 * pulse : 0)

    const danger = progress > 0.78
    if (danger !== this.dangerOn) {
      this.dangerOn = danger
      this.dangerLabel.setVisible(danger).setAlpha(1)
    }
    if (danger && !this.reduced) this.dangerLabel.setAlpha(0.35 + 0.65 * pulse)
  }

  /**
   * Combo callout. As the tier rises the colour HEATS UP, the text GROWS and
   * SHAKES more: three channels at once, so the message gets through if one is lost.
   */
  showCombo(combo: number): void {
    if (combo < 2) return

    const tier = COMBO_TIERS[Phaser.Math.Clamp(combo - 2, 0, COMBO_TIERS.length - 1)]
    const scale = this.reduced ? 1 : tier.scale

    this.scene.tweens.killTweensOf([this.comboText, this.comboRing])

    this.comboText
      .setText(`${t('combo')} x${combo}`)
      .setColor(tier.color)
      .setAlpha(1)
      .setScale(scale * 0.5)
      .setAngle(this.reduced ? 0 : -tier.shake * 0.6)
      .setY(this.comboHomeY)

    this.scene.tweens.add({
      targets: this.comboText,
      scale,
      angle: 0,
      duration: 240,
      ease: 'Back.easeOut',
    })

    // A ring passing behind the text, so the moment the combo "hits" is not missed.
    this.comboRing
      .setPosition(this.comboText.x, this.comboHomeY)
      .setTint(Phaser.Display.Color.HexStringToColor(tier.color).color)
      .setScale(0.4)
      .setAlpha(0.85)
    this.scene.tweens.add({
      targets: this.comboRing,
      scale: 1.1 + combo * 0.22,
      alpha: 0,
      duration: this.reduced ? 260 : 520,
      ease: 'Cubic.easeOut',
    })

    this.scene.tweens.add({
      targets: this.comboText,
      alpha: 0,
      y: this.comboHomeY - (this.reduced ? 10 : 30),
      duration: 520,
      delay: 620,
    })
  }

  /**
   * @param offerContinue Offer to continue with a rewarded ad? If true the
   *   button row moves down and an ad button appears above it; the layout
   *   covers nothing else.
   * @param stars Stars earned in the level (0-3). Shown only for a won level;
   *   the parameters have defaults, so old calls work unchanged.
   * @param coinsEarned Coins collected this run. Above 0 it is written on the
   *   panel and enables the "double" rewarded ad button.
   */
  showOverlay(
    kind: 'lose' | 'win',
    score: number,
    isRecord: boolean,
    offerContinue = false,
    stars = 0,
    coinsEarned = 0,
    opts: { campaign?: boolean; noDouble?: boolean } = {},
  ): void {
    this.hideBoosterOffer()
    this.overlayScoreValue = score
    this.overlayCoinsValue = coinsEarned
    const campaign = opts.campaign !== false

    // "Double the coins" only makes sense for a WON level with actual coins.
    // It shares the slot with the loss screen's "continue"; the two never
    // show together.
    // Online the offer waits for the server's payout (`offerDouble`).
    const offerDouble = kind === 'win' && coinsEarned > 0 && !opts.noDouble && ads().rewardedAvailable()
    this.continueButton.container.setVisible(offerContinue)
    this.doubleButton.container.setVisible(offerDouble)
    this.doubleButton.setEnabled(true)
    if (offerDouble) this.doubleButton.setLabel(`${t('doubleCoins')}  +${coinsEarned}`)

    const rowY = offerContinue || offerDouble ? this.actionRowOfferY : this.actionRowY
    for (const c of this.actionRow) c.setY(rowY)

    // While a rewarded "continue" is on offer the record is DEFERRED and
    // stars/coins arrive as 0. Drawing zero stars as three dim stars would say
    // "you earned none", but the level is not over yet. So the row is not shown at all.
    this.showStars(stars, kind === 'win' && stars > 0)

    // If the level was won the same button becomes "next level": the
    // callback is the same, only what is promised to the player changes.
    this.retryButton.setLabel(kind === 'win' ? t('nextLevel') : t('retry'))
    // After a win "Next" is the default move: bigger, with a slow pulse.
    const next = this.retryButton.container
    this.scene.tweens.killTweensOf(next)
    next.setScale(kind === 'win' ? 1.12 : 1)
    if (kind === 'win' && !this.reduced) {
      this.scene.tweens.add({ targets: next, scale: 1.18, duration: 700, delay: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    }

    this.overlayTitle.setText(kind === 'lose' ? t('gameOver') : t('levelClear'))
    this.overlayTitle.setColor(kind === 'lose' ? PALETTE.red : PALETTE.gold)
    this.renderScoreLine()
    // Event / practice runs have no campaign record line.
    this.overlayRecord.setText(
      !campaign ? '' : isRecord ? t('newRecord') : `${t('best')}: ${getBestScore().toLocaleString(getLocale())}`,
    )

    this.vignette.setAlpha(0)
    this.overlay.setVisible(true).setAlpha(0)
    this.scene.tweens.add({ targets: this.overlay, alpha: 1, duration: 280 })

    if (kind === 'win') {
      this.overlayTitle.setScale(this.reduced ? 1 : 0.6)
      this.scene.tweens.add({
        targets: this.overlayTitle,
        scale: 1,
        duration: 420,
        delay: 160,
        ease: 'Back.easeOut',
      })
      this.confetti(this.reduced ? 10 : 34)
    }

    if (isRecord) {
      this.scene.tweens.add({
        targets: this.overlayRecord,
        scale: { from: 0.7, to: this.reduced ? 1 : 1.12 },
        duration: 420,
        yoyo: !this.reduced,
        repeat: this.reduced ? 0 : -1,
        ease: 'Sine.easeInOut',
      })
    }
  }

  /**
   * Score line. Collected coins are not a separate line but a continuation
   * of the same line: the panel is full already and a new line ran into the
   * buttons on narrow screens.
   */
  private renderScoreLine(): void {
    const score = `${t('score')}: ${this.overlayScoreValue.toLocaleString(getLocale())}`
    const coins = this.overlayCoinsValue

    this.overlayScore.setText(coins > 0 ? `${score}   +${coins}` : score)
    this.overlayCoinIcon.setVisible(coins > 0)
    if (coins <= 0) return

    // The text is centred: the icon can only be placed correctly with the
    // width measured AFTER it is written.
    this.overlayCoinIcon.setX(this.overlayScore.x + this.overlayScore.width / 2 + 18 * this.ui)
  }

  /** Earned stars are drawn full and golden, unearned ones dim. */
  private showStars(stars: number, visible: boolean): void {
    this.starGlyphs.forEach((glyph, i) => {
      const earned = i < stars
      glyph
        .setVisible(visible)
        .setText(earned ? '★' : '☆')
        .setColor(earned ? PALETTE.gold : PALETTE.dim)
        .setScale(1)
      if (!visible || !earned || this.reduced) return

      // Stars are "stamped" one after another: how many were earned is
      // understood from the motion before reading the number.
      this.scene.tweens.killTweensOf(glyph)
      glyph.setScale(0.2)
      this.scene.tweens.add({
        targets: glyph,
        scale: 1,
        duration: 320,
        delay: 260 + i * 180,
        ease: 'Back.easeOut',
      })
    })
  }

  /**
   * Result of the "double the coins" ad.
   *
   * @param total If rewarded, the player's NEW total from this run. Pass
   *   `null` if the ad was not watched: the button reopens and the player may
   *   try again (losing nothing).
   */
  /** Online: the server verified the run and paid `coins` for it; now "x2" is offered. */
  offerDouble(coins: number): void {
    if (!this.overlay.visible || coins <= 0 || !ads().rewardedAvailable()) return
    this.overlayCoinsValue = coins
    this.renderScoreLine()
    this.doubleButton.setLabel(`${t('doubleCoins')}  +${coins}`)
    this.doubleButton.setEnabled(true)
    this.doubleButton.container.setVisible(true)
    if (!this.continueButton.container.visible) for (const c of this.actionRow) c.setY(this.actionRowOfferY)
  }

  resolveDoubleCoins(total: number | null): void {
    if (total === null) {
      this.doubleButton.setEnabled(true)
      return
    }

    this.overlayCoinsValue = total
    this.renderScoreLine()
    this.doubleButton.container.setVisible(false)
    // When the ad button goes, the row must move back to the middle, or a gap
    // is left at the bottom of the panel.
    if (!this.continueButton.container.visible) {
      for (const c of this.actionRow) c.setY(this.actionRowY)
    }
    this.showBanner(t('coinsDoubled'))
  }

  /** Removes the panel when going back to the game after a rewarded ad. */
  hideOverlay(): void {
    this.scene.tweens.killTweensOf(this.overlayRecord)
    this.overlayRecord.setScale(1)
    this.overlay.setVisible(false)
  }

  // ------------------------------------------------------------ small effects

  /** One-off expanding ring, for in-HUD celebrations. */
  private ring(x: number, y: number, color: number, scale: number): void {
    const ring = this.scene.add
      .image(x, y, TEX.ring)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.15)
      .setDepth(53)

    this.scene.tweens.add({
      targets: ring,
      scale,
      alpha: 0,
      duration: this.reduced ? 240 : 440,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    })
  }

  /**
   * Level celebration. Uses `Rectangle`, not a texture: generating a separate
   * texture for confetti is unnecessary, a rectangle is the engine's cheap primitive.
   */
  private confetti(count: number): void {
    const ui = this.ui
    for (let i = 0; i < count; i++) {
      const piece = this.scene.add
        .rectangle(
          Phaser.Math.Between(0, this.w),
          -20 * ui,
          Phaser.Math.Between(5, 11) * ui,
          Phaser.Math.Between(9, 18) * ui,
          CONFETTI[i % CONFETTI.length],
        )
        .setDepth(62)
        .setAngle(Phaser.Math.Between(0, 360))

      this.scene.tweens.add({
        targets: piece,
        y: this.h + 40 * ui,
        x: piece.x + Phaser.Math.Between(-90, 90) * ui,
        angle: piece.angle + (this.reduced ? 0 : Phaser.Math.Between(-540, 540)),
        duration: Phaser.Math.Between(1400, 2600),
        delay: Phaser.Math.Between(0, 900),
        ease: 'Sine.easeIn',
        onComplete: () => piece.destroy(),
      })
    }
  }
}
