/** Chapter story panels on papyrus (`showStory`), shown after a chapter's guardian and replayable from the world map. */
import type Phaser from 'phaser'
import { GREAT_TABLET } from '../core'
import { chapterName, chapterSecret, chapterStory, tv } from '../i18n/variety'
import { reducedMotion } from './Fx'
import type { Layout } from './layout'
import { FONT } from './ui'

/** Papyrus sheet texture (sand body, darker frayed edges, faint fibres). */
function papyrus(scene: Phaser.Scene, w: number, h: number): string {
  const key = `papyrus_${Math.round(w)}x${Math.round(h)}`
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, Math.round(w), Math.round(h))
  if (!tex) return key
  const ctx = tex.getContext()
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.7)
  g.addColorStop(0, '#f1dfae')
  g.addColorStop(1, '#c9a76a')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.roundRect(0, 0, w, h, 10)
  ctx.fill()
  // Fibres: thin horizontal and vertical strokes, like pressed reed.
  ctx.globalAlpha = 0.12
  ctx.strokeStyle = '#7a5a2a'
  for (let y = 4; y < h; y += 7) {
    ctx.beginPath()
    ctx.moveTo(0, y + Math.sin(y) * 1.5)
    ctx.lineTo(w, y)
    ctx.stroke()
  }
  ctx.globalAlpha = 0.06
  for (let x = 6; x < w; x += 11) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + 2, h)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.strokeStyle = '#6b4a1e'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.roundRect(2, 2, w - 4, h - 4, 10)
  ctx.stroke()
  tex.refresh()
  return key
}

/**
 * The tomb story beat of a chapter on papyrus: what the guardian was
 * keeping, then the question that leads into the next chapter. Typewriter
 * text; a tap finishes the line, the next tap moves on; the last tap
 * closes. Also replayed from the world map.
 */
export function showStory(scene: Phaser.Scene, l: Layout, chapter: number, onDone: () => void): void {
  const ui = l.ui
  const w = Math.min(l.w * 0.86, 560 * ui)
  const h = Math.min(l.h * 0.5, 260 * ui)
  const cx = l.w / 2
  const cy = l.h / 2
  const quick = reducedMotion()

  const dim = scene.add.rectangle(0, 0, l.w, l.h, 0x05070d, 0.82).setOrigin(0).setInteractive()
  const sheet = scene.add.image(cx, cy, papyrus(scene, w, h))
  const head = scene.add
    .text(cx, cy - h * 0.38, `${tv('chapterN', { n: chapter })} · ${chapterName(chapter).toUpperCase()}`, {
      fontFamily: FONT,
      fontSize: `${Math.round(15 * ui)}px`,
      fontStyle: 'bold',
      color: '#6b3d12',
    })
    .setOrigin(0.5)
  const body = scene.add
    .text(cx, cy, '', {
      fontFamily: FONT,
      fontSize: `${Math.round(21 * ui)}px`,
      fontStyle: 'bold',
      color: '#2b1a08',
      align: 'center',
      wordWrap: { width: w * 0.84 },
    })
    .setOrigin(0.5)
  const hint = scene.add
    .text(cx, cy + h * 0.4, tv('tapToContinue'), {
      fontFamily: FONT,
      fontSize: `${Math.round(13 * ui)}px`,
      color: '#6b4a1e',
    })
    .setOrigin(0.5)
  const root = scene.add.container(0, 0, [dim, sheet, head, body, hint]).setDepth(80)

  // Story, the reward in plain words (the great tablet grows: one piece per
  // chapter on top of the starting piece), then the question.
  const panels = [
    chapterStory(chapter),
    `${tv('tabletComplete')}\n${tv('greatTablet', { n: chapter + 1, m: GREAT_TABLET })}`,
    chapterSecret(chapter),
  ]
  let index = 0
  let shown = 0
  let timer: Phaser.Time.TimerEvent | null = null

  const type = (): void => {
    const full = panels[index]
    shown = quick ? full.length : 0
    body.setText(full.slice(0, shown)).setFontStyle(index === panels.length - 1 ? 'bold italic' : 'bold')
    timer?.remove()
    if (quick) return
    timer = scene.time.addEvent({
      delay: 28,
      repeat: full.length,
      callback: () => {
        shown = Math.min(full.length, shown + 1)
        body.setText(full.slice(0, shown))
      },
    })
  }

  dim.on('pointerdown', () => {
    const full = panels[index]
    if (shown < full.length) {
      timer?.remove()
      shown = full.length
      body.setText(full)
      return
    }
    index++
    if (index >= panels.length) {
      timer?.remove()
      root.destroy()
      onDone()
      return
    }
    type()
  })
  scene.events.once('shutdown', () => timer?.remove())
  type()
}
