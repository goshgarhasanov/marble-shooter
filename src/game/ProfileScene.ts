/**
 * Profile screen (scene key `profile`): avatar, name, join date, the stats
 * grid, and buttons to rename (NameScene), open the account screen
 * (online), reset stats (two-step) and go back.
 */
import Phaser from 'phaser'
import { getLocale, t } from '../i18n'
import { formatPlayTime, getProfile, resetStats } from '../profile'
import { SERVER_MODE } from '../net/server'
import { layoutOf, onResize } from './layout'
import { createAllTextures, frogCursorCss } from './textures'
import { appear, countUp, fadeInScene, FONT, makeButton, panelTexture, PALETTE, transitionTo } from './ui'
import { gildTitle, tombBackdrop } from './tombUi'
import { equippedShooterKey } from './characters/equipped'
import { tc } from '../i18n/clips'

/** Unscaled height of one stats row. */
const STAT_ROW = 42
const PANEL_PAD = 24

/** A stats row with a counter: the raw number is kept because the value counts up. */
interface StatRow {
  label: string
  value: number
  format: (v: number) => string
  highlight: boolean
}

export class ProfileScene extends Phaser.Scene {
  /** Reset is two-step, so stats are not deleted by accident. */
  private confirmingReset = false

  constructor() {
    super('profile')
  }

  create(): void {
    const l = layoutOf(this)
    this.confirmingReset = false

    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, l.ui)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const profile = getProfile()
    const s = profile.stats
    const locale = getLocale()
    const num = (v: number): string => v.toLocaleString(locale)
    /** A stat with no record: a short dash instead of zero, but DIM. */
    const times = (v: number): string => (v > 0 ? `x${v}` : '—')

    const cx = l.w / 2
    const buttons = this.buildButtons(l, cx)

    const rows: StatRow[] = [
      { label: t('statBest'), value: s.bestScore, format: num, highlight: true },
      { label: t('statGames'), value: s.gamesPlayed, format: num, highlight: false },
      { label: t('statCleared'), value: s.levelsCleared, format: num, highlight: false },
      { label: t('statTotalScore'), value: s.totalScore, format: num, highlight: false },
      { label: t('statBalls'), value: s.ballsPopped, format: num, highlight: false },
      { label: t('statCombo'), value: s.longestCombo, format: times, highlight: true },
      { label: t('statStreak'), value: s.longestStreak, format: times, highlight: false },
      { label: t('statPowers'), value: s.powerUpsUsed, format: num, highlight: false },
      { label: t('statCoins'), value: s.coinsCollected, format: num, highlight: false },
      {
        label: t('statTime'),
        value: s.playSeconds,
        format: (v) => formatPlayTime(v, locale),
        highlight: false,
      },
    ]

    // One column on narrow screens, two on wide ones.
    const cols = l.isPortrait || l.w < 620 ? 1 : 2
    const perCol = Math.ceil(rows.length / cols)

    // --- Title group + panel are centred as ONE BLOCK ---
    // The panel height comes from the row count: a fixed fraction left a huge
    // dead gap under the panel on a portrait phone.
    const headerH = 86 * l.ui
    const gap = 26 * l.ui
    const areaTop = l.h * 0.05
    const areaBottom = buttons[0].y - 46 * l.ui
    const needed = PANEL_PAD * 2 + STAT_ROW * perCol
    const u = Math.min(Math.max(l.ui, 0.86), (areaBottom - areaTop - headerH - gap) / needed)

    const panelW = Math.min(l.w * 0.94, 700 * l.ui)
    const panelH = needed * u
    const blockTop = areaTop + Math.max(0, (areaBottom - areaTop - headerH - gap - panelH) / 2)
    const panelCy = blockTop + headerH + gap + panelH / 2

    const key = `panel_profile_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(this, key, panelW, panelH, PALETTE.goldInt, { radius: 22 })
    const panel = this.add.image(cx, panelCy, key).setDepth(5)

    const header = this.buildHeader(profile, locale, cx, blockTop + headerH / 2, panelW, l.ui)

    // --- Stats grid ---
    const colW = (panelW - 56 * u) / cols
    const startX = cx - panelW / 2 + 28 * u
    const startY = panelCy - panelH / 2 + PANEL_PAD * u

    const cells = rows.map((row, i) => {
      const col = Math.floor(i / perCol)
      const line = i % perCol
      const x = startX + col * colW
      const y = startY + line * STAT_ROW * u + STAT_ROW * u * 0.5

      const cell = this.add.container(x, y).setDepth(10)

      cell.add(
        this.add
          .text(0, 0, row.label, {
            fontFamily: FONT,
            fontSize: `${Math.round(17 * u)}px`,
            // Eski `dim` gri koyu panelde neredeyse okunmuyordu.
            color: PALETTE.muted,
          })
          .setOrigin(0, 0.5),
      )

      const value = this.add
        .text(colW - 24 * u, 0, row.format(row.value), {
          fontFamily: FONT,
          fontSize: `${Math.round((row.highlight ? 22 : 19) * u)}px`,
          fontStyle: 'bold',
          // A zero value gets no gold accent: "no longest combo" is not an
          // achievement, it is an empty box.
          color: row.highlight && row.value > 0 ? PALETTE.gold : PALETTE.text,
        })
        .setOrigin(1, 0.5)
      cell.add(value)

      // Numbers count up from 0 to the target, so stats feel "earned".
      countUp(this, value, row.value, row.format, { delay: 320 + i * 45, duration: 780 })

      // Thin separator; the old 0.07 alpha was invisible on the dark panel.
      if (line < perCol - 1) {
        cell.add(
          this.add.rectangle(colW / 2 - 12 * u, STAT_ROW * u * 0.5, colW - 24 * u, 1, 0xffffff, 0.13),
        )
      }
      return cell
    })

    appear(this, header, { delay: 0, step: 60, dy: -20 })
    appear(this, [panel], { delay: 120, dy: 24 })
    appear(this, cells, { delay: 210, step: 26, dy: 14, duration: 260 })
    appear(this, buttons, { delay: 420, step: 70, dy: 22 })

    onResize(this, () => this.scene.restart())
  }

  /** Avatar + name + join date. */
  private buildHeader(
    profile: ReturnType<typeof getProfile>,
    locale: string,
    cx: number,
    cy: number,
    panelW: number,
    ui: number,
  ): Array<Phaser.GameObjects.Image | Phaser.GameObjects.Text> {
    const avatar = this.add
      .image(cx - panelW * 0.28, cy, equippedShooterKey(this))
      .setDisplaySize(74 * ui, 74 * ui)
      .setDepth(10)

    const name = this.add
      .text(cx - panelW * 0.18, cy - 14 * ui, profile.name, {
        fontFamily: FONT,
        fontSize: `${Math.round(34 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#1a1206',
        strokeThickness: 6 * ui,
      })
      .setOrigin(0, 0.5)
      .setDepth(10)
    gildTitle(name)

    const joined = new Date(profile.createdAt).toLocaleDateString(locale)
    const since = this.add
      .text(cx - panelW * 0.18, cy + 18 * ui, `${t('joined')}: ${joined}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        color: PALETTE.muted,
      })
      .setOrigin(0, 0.5)
      .setDepth(10)

    // Player code: what support / an operator needs to find this account.
    const idText = this.add
      .text(cx - panelW * 0.18, cy + 40 * ui, profile.id ? `${t('playerId')}: ${profile.id}` : '', {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        fontStyle: 'bold',
        color: '#bfe9ff',
      })
      .setOrigin(0, 0.5)
      .setDepth(10)

    // "My best moments": the last epic highlights, each one a clip away.
    const moments = this.add
      .text(since.x + since.width + 12 * ui, since.y, `🎬 ${tc('moments')}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(13 * ui)}px`,
        fontStyle: 'bold',
        color: '#0b1020',
        backgroundColor: '#7fe0a8',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0, 0.5)
      .setDepth(10)
      .setInteractive({ useHandCursor: true })
    moments.on('pointerdown', () => transitionTo(this, 'moments'))

    const parts: Array<Phaser.GameObjects.Image | Phaser.GameObjects.Text> = [avatar, name, since, moments, idText]
    if (profile.id) {
      const id = profile.id
      const copy = this.add
        .text(idText.x + idText.width + 10 * ui, idText.y, `⧉ ${t('copy')}`, {
          fontFamily: FONT,
          fontSize: `${Math.round(13 * ui)}px`,
          fontStyle: 'bold',
          color: '#0b1020',
          backgroundColor: '#bfe9ff',
          padding: { x: 8, y: 3 },
        })
        .setOrigin(0, 0.5)
        .setDepth(10)
        .setInteractive({ useHandCursor: true })
      copy.on('pointerdown', () => {
        void copyText(id).then((ok) => {
          if (!ok) return
          copy.setText(`✓ ${t('copied')}`).setBackgroundColor('#8dffb0')
          this.time.delayedCall(1400, () => copy.setText(`⧉ ${t('copy')}`).setBackgroundColor('#bfe9ff'))
        })
      })
      parts.push(copy)

      // Online: login code and switching to another account.
      if (SERVER_MODE) {
        const account = this.add
          .text(copy.x + copy.width + 8 * ui, idText.y, `🔑 ${t('account')}`, {
            fontFamily: FONT,
            fontSize: `${Math.round(13 * ui)}px`,
            fontStyle: 'bold',
            color: '#0b1020',
            backgroundColor: '#f5d90a',
            padding: { x: 8, y: 3 },
          })
          .setOrigin(0, 0.5)
          .setDepth(10)
          .setInteractive({ useHandCursor: true })
        account.on('pointerdown', () => transitionTo(this, 'account'))
        parts.push(account)
      }
    }
    return parts
  }

  /** Bottom row: rename . reset . back. */
  private buildButtons(
    l: ReturnType<typeof layoutOf>,
    cx: number,
  ): Phaser.GameObjects.Container[] {
    const btnW = Math.min(l.w * 0.28, 190 * l.ui)
    const btnY = l.h - 52 * l.ui

    // Online the stats are the server's: a local reset was silently undone by
    // the next sync, so the button is not offered there.
    const canReset = !SERVER_MODE
    const side = canReset ? 1.1 : 0.55
    const rename = makeButton(
      this,
      cx - btnW * side,
      btnY,
      btnW,
      52 * l.ui,
      t('changeName'),
      () => transitionTo(this, 'name'),
      { fontSize: Math.round(16 * l.ui) },
    )

    const resetBtn = makeButton(
      this,
      cx,
      btnY,
      btnW,
      52 * l.ui,
      t('resetStats'),
      () => {
        if (!this.confirmingReset) {
          this.confirmingReset = true
          resetBtn.setLabel(t('confirm'))
          // If the confirmation closes, no accidental deletion risk remains.
          this.time.delayedCall(3000, () => {
            if (!this.scene.isActive()) return
            this.confirmingReset = false
            resetBtn.setLabel(t('resetStats'))
          })
          return
        }
        resetStats()
        this.scene.restart()
      },
      { fontSize: Math.round(16 * l.ui), accent: 0xe5484d },
    )

    const back = makeButton(
      this,
      cx + btnW * side,
      btnY,
      btnW,
      52 * l.ui,
      t('back'),
      () => transitionTo(this, 'menu'),
      { fontSize: Math.round(16 * l.ui), accent: PALETTE.borderInt },
    )

    // Depth 10: the drifting marbles (depth 1) were drawn over the buttons.
    resetBtn.container.setVisible(canReset)
    if (!canReset) resetBtn.setEnabled(false)
    return [rename.container, resetBtn.container, back.container].map((c) => c.setDepth(10))
  }
}

/**
 * Clipboard with a fallback: `navigator.clipboard` exists only in secure
 * contexts, and the dev build is often opened over plain http on the LAN.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  const area = document.createElement('textarea')
  area.value = text
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  return ok
}
