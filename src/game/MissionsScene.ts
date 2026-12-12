/** Daily missions screen (scene key `missions`): the day's three missions, the all-done bonus, the 7-day login reward and the countdown to the next day. */
import * as net from '../net/server'
import Phaser from 'phaser'
import { ALL_DONE_BONUS, type MissionKind } from '../core/missions'
import { t } from '../i18n'
import {
  allDoneBonusAvailable,
  claimAllDoneBonus,
  claimableCount,
  dailyAvailable,
  claimDaily,
  claimMission,
  dailyInfo,
  dailyMissions,
  isDone,
  msUntilNextDay,
} from '../missions'
import { countdown } from '../core/events'
import { formatLeft } from '../i18n/events'
import { Audio } from '../audio'
import { layoutOf, onResize } from './layout'
import { createAllTextures, frogCursorCss, TEX } from './textures'
import { appear, fadeInScene, FONT, makeButton, panelTexture, PALETTE, transitionTo } from './ui'
import { gildTitle, tombBackdrop } from './tombUi'

type Item = { x: number; y: number; setAlpha(value: number): unknown }

const LABEL: Record<MissionKind, Parameters<typeof t>[0]> = {
  pop: 'missionPop',
  combo: 'missionCombo',
  clear: 'missionClear',
  stars3: 'missionStars3',
  coins: 'missionCoins',
  power: 'missionPower',
  gap: 'missionGap',
  streak: 'missionStreak',
}

/**
 * Daily missions screen: today's login reward on top, the three missions
 * with progress bars and claim buttons, and the all-done bonus.
 */
export class MissionsScene extends Phaser.Scene {
  constructor() {
    super('missions')
  }

  create(): void {
    const l = layoutOf(this)
    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, l.ui)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const u = Math.max(l.ui, 0.8)
    const cx = l.w / 2
    const panelW = Math.min(l.w * 0.94, 640 * l.ui)
    const items: Item[] = []

    const title = this.add
      .text(cx, l.h * 0.07 + 20 * l.ui, t('missions'), {
        fontFamily: FONT,
        fontSize: `${Math.round(40 * l.ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#1a1206',
        strokeThickness: 8 * l.ui,
      })
      .setOrigin(0.5)
      .setDepth(10)
    gildTitle(title)

    // Claim everything ready in one tap: daily reward, finished missions,
    // then the all-done bonus (it needs the missions claimed first; the
    // server calls are queued in the same order).
    const pending = (dailyAvailable() ? 1 : 0) + claimableCount()
    const btnW = Math.min(l.w * 0.44, 230 * l.ui)
    const btnGap = 14 * l.ui
    const back = makeButton(
      this,
      pending ? cx - btnW / 2 - btnGap / 2 : cx,
      l.h - 50 * l.ui,
      btnW,
      54 * l.ui,
      t('back'),
      () => transitionTo(this, 'menu'),
      { fontSize: Math.round(22 * l.ui) },
    )
    back.container.setDepth(10)
    const bottomButtons = [back.container]
    if (pending) {
      const all = makeButton(
        this,
        cx + btnW / 2 + btnGap / 2,
        l.h - 50 * l.ui,
        btnW,
        54 * l.ui,
        `${t('claimAll')} (${pending})`,
        () => {
          if (claimDaily() > 0) net.claimDaily()
          dailyMissions().forEach((m, i) => {
            if (isDone(m) && !m.claimed && claimMission(i) > 0) net.claimMission(i)
          })
          if (claimAllDoneBonus() > 0) net.claimBonus()
          Audio.get().sfx.win()
          this.scene.restart()
        },
        { fontSize: Math.round(20 * l.ui), accent: 0x30a46c },
      )
      all.container.setDepth(10)
      bottomButtons.push(all.container)
    }

    // When missions and the daily reward roll over: the server's UTC day
    // online, local midnight offline (src/missions.ts, `today`).
    const nextDay = this.add
      .text(cx, title.y + 34 * l.ui, '', { fontFamily: FONT, fontSize: `${Math.round(14 * l.ui)}px`, color: PALETTE.muted })
      .setOrigin(0.5)
      .setDepth(10)
    const tick = (): void => {
      const left = msUntilNextDay()
      nextDay.setText(t('newDayIn').replace('{t}', formatLeft(countdown(0, left))))
    }
    tick()
    // The day turns while the screen is open: new missions, a new reward.
    this.time.delayedCall(msUntilNextDay() + 1500, () => this.scene.restart())
    this.time.addEvent({ delay: 30_000, loop: true, callback: tick })
    items.push(nextDay)

    const top = title.y + 54 * l.ui
    const bottom = back.container.y - 44 * l.ui
    const rows = 5 // daily + 3 missions + bonus
    const gap = 10 * l.ui
    const rowH = Math.min(92 * u, (bottom - top - gap * (rows - 1)) / rows)
    let y = top + rowH / 2

    const restart = (): void => {
      Audio.get().sfx.uiClick()
      this.scene.restart()
    }

    // --- Daily login reward ---
    const daily = dailyInfo()
    items.push(
      ...this.row(cx, y, panelW, rowH, u, 0xf5c531, `${t('dailyReward')} · ${t('day')} ${daily.day}/7`, null, daily.coins, {
        enabled: !daily.claimedToday,
        label: daily.claimedToday ? t('claimed') : t('claim'),
        onClick: () => {
          if (claimDaily() > 0) {
            net.claimDaily()
            restart()
          }
        },
      }),
    )
    y += rowH + gap

    // --- Missions ---
    dailyMissions().forEach((m, i) => {
      const text = t(LABEL[m.kind]).replace('{n}', String(m.target))
      const done = isDone(m)
      items.push(
        ...this.row(cx, y, panelW, rowH, u, done ? 0x30a46c : PALETTE.goldInt, text, m.progress / m.target, m.reward, {
          enabled: done && !m.claimed,
          label: m.claimed ? t('claimed') : done ? t('claim') : `${m.progress}/${m.target}`,
          onClick: () => {
            if (claimMission(i) > 0) {
              net.claimMission(i)
              restart()
            }
          },
        }),
      )
      y += rowH + gap
    })

    // --- All-done bonus ---
    const bonusReady = allDoneBonusAvailable()
    const allClaimed = dailyMissions().every((m) => m.claimed)
    items.push(
      ...this.row(cx, y, panelW, rowH, u, 0x8e4ec6, t('allDoneBonus'), null, ALL_DONE_BONUS, {
        enabled: bonusReady,
        label: bonusReady ? t('claim') : allClaimed ? t('claimed') : '—',
        onClick: () => {
          if (claimAllDoneBonus() > 0) {
            net.claimBonus()
            restart()
          }
        },
      }),
    )

    appear(this, [title], { delay: 0, dy: -18 })
    appear(this, items, { delay: 80, step: 30, dy: 14 })
    appear(this, bottomButtons, { delay: 380, dy: 18 })
    onResize(this, () => this.scene.restart())
  }

  /** One card: label, optional progress bar, coin reward, action button. */
  private row(
    cx: number,
    y: number,
    w: number,
    h: number,
    u: number,
    accent: number,
    label: string,
    progress: number | null,
    reward: number,
    action: { enabled: boolean; label: string; onClick: () => void },
  ): Item[] {
    const out: Item[] = []
    const key = `mission_row_${Math.round(w)}x${Math.round(h)}_${accent.toString(16)}`
    panelTexture(this, key, w, h, accent, { radius: Math.round(14 * u) })
    out.push(this.add.image(cx, y, key).setDepth(5))

    const left = cx - w / 2 + 20 * u
    const btnW = Math.min(150 * u, w * 0.3)
    const textW = w - btnW - 60 * u
    const hasBar = progress !== null

    out.push(
      this.add
        .text(left, hasBar ? y - h * 0.16 : y, label, {
          fontFamily: FONT,
          fontSize: `${Math.round(19 * u)}px`,
          fontStyle: 'bold',
          color: PALETTE.text,
          wordWrap: { width: textW - 70 * u },
        })
        .setOrigin(0, 0.5)
        .setDepth(10),
    )

    if (hasBar) {
      const barW = textW - 70 * u
      const barY = y + h * 0.22
      out.push(this.add.rectangle(left, barY, barW, 8 * u, 0x0b0f18).setOrigin(0, 0.5).setDepth(10))
      out.push(
        this.add
          .rectangle(left, barY, Math.max(2, barW * Phaser.Math.Clamp(progress, 0, 1)), 8 * u, accent)
          .setOrigin(0, 0.5)
          .setDepth(11),
      )
    }

    // Reward: coin icon + amount, right of the text column.
    const rewardX = cx + w / 2 - btnW - 34 * u
    out.push(this.add.image(rewardX - 30 * u, y, TEX.coin).setDisplaySize(24 * u, 24 * u).setDepth(10))
    out.push(
      this.add
        .text(rewardX - 14 * u, y, `${reward}`, {
          fontFamily: FONT,
          fontSize: `${Math.round(19 * u)}px`,
          fontStyle: 'bold',
          color: PALETTE.gold,
        })
        .setOrigin(0, 0.5)
        .setDepth(10),
    )

    const btn = makeButton(
      this,
      cx + w / 2 - btnW / 2 - 12 * u,
      y,
      btnW,
      Math.min(46 * u, h * 0.62),
      action.label,
      action.onClick,
      { fontSize: Math.round(16 * u), accent: action.enabled ? 0x30a46c : PALETTE.goldInt },
    )
    btn.setEnabled(action.enabled)
    btn.container.setDepth(12)
    out.push(btn.container)
    return out
  }
}
