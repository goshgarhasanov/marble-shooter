/**
 * "My best moments": the last 10 epic highlights kept on this device (input
 * logs, a few KB each), newest first. Each row can become a clip again.
 */
import Phaser from 'phaser'
import type { Moment } from '../core/clips'
import { getLocale, t } from '../i18n'
import { tc, type ClipKey } from '../i18n/clips'
import { clipButton } from './clips/ClipButton'
import { levelLabel, myMoments } from './clips/share'
import { layoutOf } from './layout'
import { createAllTextures, frogCursorCss } from './textures'
import { gildTitle, tombBackdrop } from './tombUi'
import { fadeInScene, FONT, makeButton, PALETTE, transitionTo } from './ui'

const KIND: Record<Moment['highlight']['kind'], ClipKey> = {
  nearSave: 'kindNearSave',
  boss: 'kindBoss',
  combo: 'kindCombo',
  power: 'kindPower',
  gap: 'kindGap',
  win: 'kindWin',
}

const KIND_COLOR: Record<Moment['highlight']['kind'], string> = {
  nearSave: '#7fe0a8',
  boss: '#ff8a8a',
  combo: '#ffd25a',
  power: '#c9b8ff',
  gap: '#7ad6ff',
  win: '#f3e2b3',
}

export class MomentsScene extends Phaser.Scene {
  constructor() {
    super('moments')
  }

  create(): void {
    const l = layoutOf(this)
    const ui = l.ui
    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, ui)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)
    const cx = l.w / 2

    const title = this.add
      .text(cx, l.safeTop + 40 * ui, tc('moments'), { fontFamily: FONT, fontSize: `${Math.round(34 * ui)}px`, fontStyle: 'bold', color: PALETTE.gold })
      .setOrigin(0.5)
      .setDepth(10)
    gildTitle(title)
    this.add
      .text(cx, title.y + 36 * ui, tc('momentsNote'), {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        color: PALETTE.muted,
        align: 'center',
        wordWrap: { width: l.w * 0.9 },
      })
      .setOrigin(0.5)
      .setDepth(10)

    const back = makeButton(this, cx, l.h - l.safeBottom - 44 * ui, Math.min(l.w * 0.5, 220 * ui), 52 * ui, t('back'), () => transitionTo(this, 'profile'), {
      fontSize: Math.round(17 * ui),
      accent: PALETTE.borderInt,
    })
    back.container.setDepth(10)

    const list = myMoments()
    const top = title.y + 70 * ui
    const bottom = back.container.y - 46 * ui
    if (list.length === 0) {
      this.add
        .text(cx, (top + bottom) / 2, tc('momentsEmpty'), {
          fontFamily: FONT,
          fontSize: `${Math.round(19 * ui)}px`,
          color: PALETTE.text,
          align: 'center',
          wordWrap: { width: Math.min(l.w * 0.8, 520 * ui) },
        })
        .setOrigin(0.5)
        .setDepth(10)
      return
    }

    const rowH = Math.min(66 * ui, (bottom - top) / list.length)
    const panelW = Math.min(l.w * 0.94, 680 * ui)
    const x0 = cx - panelW / 2
    const btnW = Math.min(panelW * 0.28, 160 * ui)
    const fs = Math.max(11, Math.round(Math.min(17 * ui, rowH * 0.3)))
    const locale = getLocale()
    list.forEach((m, i) => {
      const y = top + rowH * (i + 0.5)
      this.add.rectangle(cx, y, panelW, rowH - 6 * ui, i % 2 ? 0x141b2b : 0x18213a, 0.9).setStrokeStyle(1, 0x2d3a58).setDepth(9)
      const kind = tc(KIND[m.highlight.kind], { n: m.highlight.value })
      this.add
        .text(x0 + 16 * ui, y - rowH * 0.16, kind, { fontFamily: FONT, fontSize: `${fs + 2}px`, fontStyle: 'bold', color: KIND_COLOR[m.highlight.kind] })
        .setOrigin(0, 0.5)
        .setDepth(10)
      const when = new Date(m.at).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
      this.add
        .text(x0 + 16 * ui, y + rowH * 0.2, `${levelLabel(m)} · ${m.score.toLocaleString(locale)} · ${when}`, {
          fontFamily: FONT,
          fontSize: `${fs - 1}px`,
          color: PALETTE.muted,
        })
        .setOrigin(0, 0.5)
        .setDepth(10)
      const btn = clipButton(this, x0 + panelW - btnW / 2 - 22 * ui, y, btnW, rowH * 0.72, m, { fontSize: fs, label: `🎬 ${tc('share')}` })
      btn.container.setDepth(11)
    })
  }
}
