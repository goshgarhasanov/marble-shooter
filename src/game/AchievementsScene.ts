/** Achievements screen (scene key `achievements`): one row per family of src/core/achievements.ts, the next goal with its progress bar, unlocked tiers marked. */
import Phaser from 'phaser'
import { valueOf, type Achievement, type AchievementFamily } from '../core/achievements'
import { ACHIEVEMENTS, currentStats, unlockedIds } from '../achievements'
import { t } from '../i18n'
import { layoutOf, onResize } from './layout'
import { createAllTextures, frogCursorCss, TEX } from './textures'
import { appear, fadeInScene, FONT, makeButton, panelTexture, PALETTE, transitionTo } from './ui'
import { gildTitle, tombBackdrop } from './tombUi'

type Item = { x: number; y: number; setAlpha(value: number): unknown }

const ORDER: readonly AchievementFamily[] = ['clear', 'reach', 'stars', 'pop', 'combo', 'streak', 'power', 'coins']

function labelOf(a: Achievement): string {
  if (a.family === 'reach' && a.target > 100) return t('achAllLevels')
  const key = {
    clear: 'missionClear',
    reach: 'achReach',
    stars: 'achStars',
    pop: 'missionPop',
    combo: 'missionCombo',
    streak: 'missionStreak',
    power: 'missionPower',
    coins: 'missionCoins',
  }[a.family] as Parameters<typeof t>[0]
  return t(key).replace('{n}', String(a.target))
}

/**
 * One row per achievement family: the next goal with its progress bar and
 * reward, plus tier pips showing how many tiers are done.
 */
export class AchievementsScene extends Phaser.Scene {
  constructor() {
    super('achievements')
  }

  create(): void {
    const l = layoutOf(this)
    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, l.ui)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const u = Math.max(l.ui, 0.75)
    const cx = l.w / 2
    const panelW = Math.min(l.w * 0.94, 640 * l.ui)
    const stats = currentStats()
    const done = unlockedIds()
    const items: Item[] = []

    const title = this.add
      .text(cx, l.h * 0.06 + 18 * l.ui, t('achievements'), {
        fontFamily: FONT,
        fontSize: `${Math.round(36 * l.ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#1a1206',
        strokeThickness: 8 * l.ui,
      })
      .setOrigin(0.5)
      .setDepth(10)
    gildTitle(title)

    const back = makeButton(
      this,
      cx,
      l.h - 46 * l.ui,
      Math.min(l.w * 0.5, 230 * l.ui),
      50 * l.ui,
      t('back'),
      () => transitionTo(this, 'menu'),
      { fontSize: Math.round(22 * l.ui) },
    )
    back.container.setDepth(10)

    const top = title.y + 38 * l.ui
    const bottom = back.container.y - 38 * l.ui
    const gap = 8 * l.ui
    const rowH = Math.min(70 * u, (bottom - top - gap * (ORDER.length - 1)) / ORDER.length)
    let y = top + rowH / 2

    for (const family of ORDER) {
      const tiers = ACHIEVEMENTS.filter((a) => a.family === family)
      const next = tiers.find((a) => !done.has(a.id))
      const shown = next ?? tiers[tiers.length - 1]
      const complete = !next
      const accent = complete ? 0x30a46c : PALETTE.goldInt

      const key = `ach_row_${Math.round(panelW)}x${Math.round(rowH)}_${accent.toString(16)}`
      panelTexture(this, key, panelW, rowH, accent, { radius: Math.round(12 * u) })
      items.push(this.add.image(cx, y, key).setDepth(5))

      const left = cx - panelW / 2 + 18 * u
      const fontPx = Math.round(Math.min(18 * u, rowH * 0.3))
      items.push(
        this.add
          .text(left, y - rowH * 0.17, `${complete ? '🏆 ' : ''}${labelOf(shown)}`, {
            fontFamily: FONT,
            fontSize: `${fontPx}px`,
            fontStyle: 'bold',
            color: complete ? '#7ee0a0' : PALETTE.text,
          })
          .setOrigin(0, 0.5)
          .setDepth(10),
      )

      const barW = panelW * 0.55
      const value = Math.min(valueOf(family, stats), shown.target)
      const barY = y + rowH * 0.24
      items.push(this.add.rectangle(left, barY, barW, 7 * u, 0x0b0f18).setOrigin(0, 0.5).setDepth(10))
      items.push(
        this.add
          .rectangle(left, barY, Math.max(2, (barW * value) / shown.target), 7 * u, accent)
          .setOrigin(0, 0.5)
          .setDepth(11),
      )

      // Tier pips.
      const pipsX = left + barW + 18 * u
      tiers.forEach((a, i) => {
        items.push(
          this.add
            .circle(pipsX + i * 16 * u, barY, 5 * u, done.has(a.id) ? 0xf5d90a : 0x2f3d59)
            .setDepth(10),
        )
      })

      // Reward / progress on the right.
      const right = cx + panelW / 2 - 18 * u
      items.push(
        this.add
          .text(right, y - rowH * 0.17, complete ? '✓' : `${value}/${shown.target}`, {
            fontFamily: FONT,
            fontSize: `${fontPx}px`,
            color: PALETTE.dim,
          })
          .setOrigin(1, 0.5)
          .setDepth(10),
      )
      if (!complete) {
        items.push(
          this.add
            .text(right, barY, `+${shown.reward}`, {
              fontFamily: FONT,
              fontSize: `${fontPx}px`,
              fontStyle: 'bold',
              color: PALETTE.gold,
            })
            .setOrigin(1, 0.5)
            .setDepth(10),
        )
        items.push(
          this.add
            .image(right - 46 * u, barY, TEX.coin)
            .setDisplaySize(18 * u, 18 * u)
            .setDepth(10),
        )
      }
      y += rowH + gap
    }

    appear(this, [title], { delay: 0, dy: -18 })
    appear(this, items, { delay: 60, step: 6, dy: 10 })
    appear(this, [back.container], { delay: 320, dy: 18 })
    onResize(this, () => this.scene.restart())
  }
}
