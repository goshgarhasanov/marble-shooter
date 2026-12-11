import Phaser from 'phaser'
import {
  LEVEL_COUNT,
  chapterLevels,
  chapterOf,
  fragmentsOf,
  levelSpec,
  type NearMiss,
} from '../core'
import { chapterName, chapterSecret, mechanicName, tv } from '../i18n/variety'
import { reducedMotion } from './Fx'
import type { Layout } from './layout'
import { chestTexture, mechanicIcon } from './mechanicArt'
import { FONT, panelTexture } from './ui'

/**
 * The card under the level-end panel.
 *
 * On a win it builds curiosity for the next level (information-gap design:
 * show that something is there, not what it is): the next level's number
 * and chapter, a silhouetted hint of a new mechanic or a guardian, the
 * tablet fragment just found and how far the sealed chapter chest is.
 * Finishing a chapter reveals the tablet's line — which ends on the next
 * question. On a loss it shows an honest near-miss ("so close").
 */
export class NextTeaser {
  private root?: Phaser.GameObjects.Container

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly l: Layout,
  ) {}

  hide(): void {
    this.root?.destroy()
    this.root = undefined
  }

  showWin(level: number, levelReached: number): void {
    this.hide()
    const l = this.l
    const ui = l.ui
    const parts: Phaser.GameObjects.GameObject[] = []
    const w = Math.min(l.w * 0.9, 560 * ui)
    const text = (y: number, s: string, size: number, color: string, wrap = w * 0.84): Phaser.GameObjects.Text => {
      const t = this.scene.add
        .text(0, y, s, {
          fontFamily: FONT,
          fontSize: `${Math.round(size * ui)}px`,
          fontStyle: 'bold',
          color,
          align: 'center',
          stroke: '#000000',
          strokeThickness: 3,
          wordWrap: { width: wrap },
        })
        .setOrigin(0.5, 0)
      parts.push(t)
      return t
    }

    const chapter = chapterOf(level)
    const chapterDone = level === chapterLevels(chapter).last
    let y = 10 * ui

    if (chapterDone) {
      text(y, `${tv('tabletComplete')} — ${chapterName(chapter)}`, 17, '#f5d90a')
      y += 26 * ui
      const secret = text(y, `“${chapterSecret(chapter)}”`, 15, '#eef2f8')
      y += secret.height + 8 * ui
      const chest = this.scene.add.image(-w * 0.32, y + 14 * ui, chestTexture(this.scene, false)).setDisplaySize(40 * ui, 40 * ui)
      parts.push(chest)
      text(y + 4 * ui, tv('chestReady'), 15, '#ffd27a', w * 0.6)
      y += 36 * ui
      if (!reducedMotion()) this.scene.tweens.add({ targets: chest, angle: { from: -8, to: 8 }, duration: 160, yoyo: true, repeat: -1, repeatDelay: 900 })
    }

    if (level < LEVEL_COUNT) {
      const next = levelSpec(level + 1)
      const head = next.chapter !== chapter ? `${tv('chapterN', { n: next.chapter })}: ${chapterName(next.chapter)}` : chapterName(chapter)
      text(y, `${tv('nextLevel', { n: level + 1 })}  ·  ${head}`, 16, '#b6c2d9')
      y += 24 * ui

      // The hook. A new mechanic is shown as a dark silhouette with a "?":
      // the player knows something is coming, not what — a gap to close.
      let hook: string
      let icon: string | undefined
      let silhouette = false
      if (next.intro && next.intro !== 'boss') {
        // F1: a closable gap of one tap: name the novelty, the level shows it.
        hook = tv('teaseNew', { m: mechanicName(next.intro) })
        icon = mechanicIcon(this.scene, next.intro, 64)
      } else if (next.rules.bossHp > 0) {
        hook = tv('teaseBoss')
        icon = mechanicIcon(this.scene, 'boss', 64)
        silhouette = true
      } else if (next.mechanics.length > 0) {
        hook = tv('teaseClassic', { m: next.mechanics.map(mechanicName).join(' + ') })
        icon = mechanicIcon(this.scene, next.mechanics[0], 64)
      } else {
        hook = ''
      }
      if (hook) {
        const isNew = !!next.intro && next.intro !== 'boss'
        const hookText = text(y, hook, 17, silhouette || isNew ? '#ffd27a' : '#eef2f8', w * 0.7)
        if (isNew && !reducedMotion()) {
          this.scene.tweens.add({ targets: hookText, scale: 1.08, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
        }
        if (icon) {
          const img = this.scene.add
            .image(-hookText.width / 2 - 20 * ui, y + hookText.height / 2, icon)
            .setDisplaySize(30 * ui, 30 * ui)
          if (silhouette) img.setTint(0x111111)
          parts.push(img)
          if (silhouette) {
            const q = this.scene.add
              .text(img.x, img.y, '?', { fontFamily: FONT, fontSize: `${Math.round(20 * ui)}px`, fontStyle: 'bold', color: '#f5d90a' })
              .setOrigin(0.5)
            parts.push(q)
            if (!reducedMotion()) this.scene.tweens.add({ targets: q, scale: 1.3, duration: 600, yoyo: true, repeat: -1 })
          }
        }
        y += hookText.height + 8 * ui
      }

      // Tablet fragments of the current chapter and the sealed chest.
      if (!chapterDone) {
        const found = fragmentsOf(chapter, levelReached)
        const segW = 16 * ui
        const gap = 4 * ui
        const total = 10 * segW + 9 * gap
        for (let i = 0; i < 10; i++) {
          const r = this.scene.add
            .rectangle(-total / 2 + i * (segW + gap) - 22 * ui, y + 8 * ui, segW, 12 * ui, i < found ? 0xf5c531 : 0x2f3d59)
            .setOrigin(0, 0.5)
            .setStrokeStyle(1, 0x000000, 0.6)
          parts.push(r)
          if (i === found - 1 && !reducedMotion()) {
            r.setScale(0.2)
            this.scene.tweens.add({ targets: r, scale: 1, duration: 420, delay: 500, ease: 'Back.easeOut' })
          }
        }
        parts.push(
          this.scene.add.image(total / 2 - 6 * ui, y + 6 * ui, chestTexture(this.scene, false)).setDisplaySize(32 * ui, 32 * ui),
        )
        y += 22 * ui
        text(y, `${tv('fragment', { n: found })}  ·  ${tv('chestIn', { n: 10 - found })}`, 14, '#ffd27a')
        y += 22 * ui
      }
    }
    this.place(parts, w, y + 8 * ui)
  }

  /**
   * Loss card: an "almost!" progress bar (how far the level got, always
   * honest) and, when it was genuinely close, a "so close" line.
   */
  showNearMiss(miss: NearMiss, progress: number): void {
    this.hide()
    const ui = this.l.ui
    const w = Math.min(this.l.w * 0.9, 560 * ui)
    const pct = Math.max(0, Math.min(99, Math.floor(progress * 100)))
    const barW = w * 0.7
    const parts: Phaser.GameObjects.GameObject[] = []
    const label = this.scene.add
      .text(0, 8 * ui, tv('almost', { n: pct }), {
        fontFamily: FONT,
        fontSize: `${Math.round(16 * ui)}px`,
        fontStyle: 'bold',
        color: '#eef2f8',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0)
    const back = this.scene.add.rectangle(-barW / 2, 40 * ui, barW, 14 * ui, 0x000000, 0.6).setOrigin(0, 0.5)
    const fill = this.scene.add.rectangle(-barW / 2, 40 * ui, 0, 14 * ui, 0xf5c531).setOrigin(0, 0.5)
    parts.push(label, back, fill)
    this.scene.tweens.add({ targets: fill, width: barW * (pct / 100), duration: reducedMotion() ? 0 : 700, delay: 300, ease: 'Cubic.easeOut' })
    if (!miss) {
      this.place(parts, w, 58 * ui)
      return
    }
    const msg =
      miss.kind === 'balls'
        ? tv('nearBalls', { n: miss.left })
        : miss.kind === 'meter'
          ? tv('nearMeter', { n: miss.percent })
          : tv('nearBoss', { n: miss.percent })
    const t = this.scene.add
      .text(0, 56 * ui, msg, {
        fontFamily: FONT,
        fontSize: `${Math.round(18 * ui)}px`,
        fontStyle: 'bold',
        color: '#ffd27a',
        align: 'center',
        stroke: '#000000',
        strokeThickness: 4,
        wordWrap: { width: w * 0.86 },
      })
      .setOrigin(0.5, 0)
    parts.push(t)
    this.place(parts, w, 56 * ui + t.height + 12 * ui)
    if (!reducedMotion()) this.scene.tweens.add({ targets: t, scale: { from: 0.8, to: 1 }, duration: 380, ease: 'Back.easeOut' })
  }

  /** Puts the card under the result panel, or above it when there is no room. */
  private place(parts: Phaser.GameObjects.GameObject[], w: number, h: number): void {
    const l = this.l
    const ui = l.ui
    const panelH = Math.min(l.h * 0.62, 330 * ui)
    const gap = 10 * ui
    let top = l.h / 2 + panelH / 2 + gap
    if (top + h > l.h - 4) top = Math.max(4, l.h / 2 - panelH / 2 - gap - h)
    const key = `teaser_${Math.round(w)}x${Math.round(h)}`
    panelTexture(this.scene, key, w, h, 0xc98f2a, { radius: Math.round(14 * ui), alpha: 0.92 })
    const bg = this.scene.add.image(0, h / 2, key)
    this.root = this.scene.add.container(l.w / 2, top, [bg, ...parts]).setDepth(61)
    if (!reducedMotion()) {
      this.root.setAlpha(0)
      this.scene.tweens.add({ targets: this.root, alpha: 1, duration: 300, delay: 350 })
    }
  }
}
