/**
 * The menu's event banner: the running event (or the next one) with its
 * countdown, a dot when a reward is waiting, and a tap to open the lobby.
 */
import Phaser from 'phaser'
import { countdown } from '../core/events'
import { et, eventName, formatLeft } from '../i18n/events'
import { claimableTiers, currentEvent, serverNow } from '../liveEvents'
import { EVENT_ACCENT, TOKEN_ICON } from './EventScene'
import type { Layout } from './layout'
import { FONT, transitionTo } from './ui'

export function addEventBanner(scene: Phaser.Scene, l: Layout, sideBadgesWidth: number): Phaser.GameObjects.Container | null {
  const cur = currentEvent()
  if (!cur) return null
  const ev = cur.event
  const now = serverNow()
  const accent = EVENT_ACCENT[ev.theme]
  const when = cur.open ? et('endsIn', { t: formatLeft(countdown(now, ev.end)) }) : et('startsIn', { t: formatLeft(countdown(now, ev.start)) })
  const label = `${eventName(ev.theme)}  ·  ${when}  ›`
  const fs = Math.round(17 * l.ui)
  const txt = scene.add.text(0, 0, label, { fontFamily: FONT, fontSize: `${fs}px`, fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5)
  const h = 40 * l.ui
  const w = Math.min(l.w - 24 * l.ui, txt.width + h + 36 * l.ui)
  // Between the corner badges when it fits, else just below them.
  const fitsTop = w + sideBadgesWidth * 2 + 40 * l.ui < l.w
  const y = l.safeTop + (fitsTop ? 30 : 76) * l.ui
  const c = scene.add.container(l.w / 2, y).setDepth(20)
  const bg = scene.add.graphics()
  bg.fillStyle(0x0b0f1a, 0.88).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2)
  bg.lineStyle(2.5 * l.ui, accent, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2)
  // A coloured left cap: the event's colour at a glance.
  bg.fillStyle(accent, 0.9).fillRoundedRect(-w / 2, -h / 2, h, h, h / 2)
  const icon = scene.add.text(-w / 2 + h / 2, 0, TOKEN_ICON[ev.token], { fontFamily: FONT, fontSize: `${Math.round(20 * l.ui)}px` }).setOrigin(0.5)
  c.add([bg, icon, txt])
  const room = w - h - 24 * l.ui
  if (txt.width > room) txt.setScale(room / txt.width)
  txt.setX(-w / 2 + h + 12 * l.ui + (txt.width * txt.scaleX) / 2)
  if (cur.open && claimableTiers(ev).length > 0) {
    const dot = scene.add.circle(w / 2 - 6 * l.ui, -h / 2 + 6 * l.ui, 8 * l.ui, 0xff3a4a).setStrokeStyle(2, 0xffffff)
    c.add(dot)
    scene.tweens.add({ targets: dot, scale: { from: 1, to: 1.25 }, duration: 600, yoyo: true, repeat: -1 })
  }
  c.setSize(w, h).setInteractive({ useHandCursor: true })
  c.on('pointerdown', () => transitionTo(scene, 'event'))
  c.on('pointerover', () => c.setScale(1.03))
  c.on('pointerout', () => c.setScale(1))
  return c
}
