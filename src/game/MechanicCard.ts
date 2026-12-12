/**
 * "New mechanic" card shown at the start of a level whose rule the player
 * has never seen (ice, stone, clock...). Seen mechanics are remembered in
 * localStorage key `ms.seenMechanics`. Texts come from src/i18n/variety.ts.
 */
import Phaser from 'phaser'
import type { Mechanic } from '../core'
import { mechanicInfo, mechanicName, tv } from '../i18n/variety'
import * as storage from '../storage'
import { reducedMotion } from './Fx'
import type { Layout } from './layout'
import { MECHANIC_COLOR, mechanicIcon } from './mechanicArt'
import { FONT, makeButton, panelTexture } from './ui'

const KEY = 'ms.seenMechanics'

function seen(): Set<string> {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(raw) ? raw.filter((v) => typeof v === 'string') : [])
  } catch {
    return new Set()
  }
}

/** Mechanics of this level the player has never been shown. */
export function unseenMechanics(mechanics: readonly Mechanic[]): Mechanic[] {
  const s = seen()
  return mechanics.filter((m) => !s.has(m))
}

function markSeen(m: Mechanic): void {
  const s = seen()
  s.add(m)
  storage.setItem(KEY, JSON.stringify([...s]))
}

/**
 * One-time card that introduces a new mechanic: icon, name, one or two
 * lines on how it works, and a "got it" button. Teach by doing: the card
 * is short, and the level that follows carries only this new rule.
 * The scene is paused while it is up.
 */
export function showMechanicCard(scene: Phaser.Scene, l: Layout, m: Mechanic, onClose: () => void): void {
  const ui = l.ui
  const w = Math.min(l.w * 0.86, 460 * ui)
  const h = Math.min(l.h * 0.6, 300 * ui)
  const cx = l.w / 2
  const cy = l.h / 2
  const accent = MECHANIC_COLOR[m]
  const key = `mech_card_${Math.round(w)}x${Math.round(h)}_${accent.toString(16)}`
  panelTexture(scene, key, w, h, accent, { radius: Math.round(20 * ui) })

  const dim = scene.add.rectangle(0, 0, l.w, l.h, 0x05070d, 0.7).setOrigin(0).setInteractive()
  const panel = scene.add.image(cx, cy, key)
  const iconSize = Math.round(76 * ui)
  const icon = scene.add.image(cx, cy - h * 0.3, mechanicIcon(scene, m, 128)).setDisplaySize(iconSize, iconSize)
  const badge = scene.add
    .text(cx + iconSize * 0.55, cy - h * 0.3 - iconSize * 0.4, tv('newMechanic'), {
      fontFamily: FONT,
      fontSize: `${Math.round(15 * ui)}px`,
      fontStyle: 'bold',
      color: '#0b0f1a',
      backgroundColor: '#f5d90a',
      padding: { x: 6 * ui, y: 2 * ui },
    })
    .setOrigin(0, 0.5)
  const title = scene.add
    .text(cx, cy - h * 0.08, mechanicName(m).toUpperCase(), {
      fontFamily: FONT,
      fontSize: `${Math.round(26 * ui)}px`,
      fontStyle: 'bold',
      color: `#${accent.toString(16).padStart(6, '0')}`,
      stroke: '#000000',
      strokeThickness: 6,
    })
    .setOrigin(0.5)
  const body = scene.add
    .text(cx, cy + h * 0.1, mechanicInfo(m), {
      fontFamily: FONT,
      fontSize: `${Math.round(17 * ui)}px`,
      color: '#eef2f8',
      align: 'center',
      wordWrap: { width: w * 0.86 },
    })
    .setOrigin(0.5)

  const parts: Phaser.GameObjects.GameObject[] = [dim, panel, icon, badge, title, body]
  let closed = false
  const close = (): void => {
    if (closed) return
    closed = true
    markSeen(m)
    root.destroy()
    onClose()
  }
  const button = makeButton(scene, cx, cy + h * 0.36, Math.min(w * 0.5, 200 * ui), 48 * ui, tv('gotIt'), close, {
    accent,
    fontSize: Math.round(18 * ui),
  })
  parts.push(button.container)
  const root = scene.add.container(0, 0, parts).setDepth(75)
  scene.events.once('shutdown', () => {
    if (!closed) root.destroy()
  })

  if (!reducedMotion()) {
    root.setAlpha(0)
    scene.tweens.add({ targets: root, alpha: 1, duration: 220 })
    icon.setScale(icon.scale * 0.4)
    scene.tweens.add({ targets: icon, scale: iconSize / icon.width, duration: 420, ease: 'Back.easeOut', delay: 80 })
  }
}
