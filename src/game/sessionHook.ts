/**
 * End-of-session hook (research F11, docs/research/curiosity.md): after a
 * few levels or on leaving, a card teases what is next (a novelty, a
 * tablet piece, a chest) to bring the player back. The choice is the pure
 * `pickSessionHook` in src/core/meta.ts.
 */
import Phaser from 'phaser'
import { GREAT_TABLET, greatTabletPieces, pickSessionHook } from '../core'
import { mechanicName, tv } from '../i18n/variety'
import { getLevelReached, getLevelStars, getProfile } from '../profile'
import { reducedMotion } from './Fx'
import type { Layout } from './layout'
import { chestTexture, mechanicIcon } from './mechanicArt'
import { FONT, panelTexture, transitionTo } from './ui'

/** This session's play, for the end-of-session hook (F11). */
const session = { levels: 0, startedAt: Date.now(), gameOver: false }

/** GameScene reports every finished level here. */
export function noteLevelPlayed(gameOver: boolean): void {
  session.levels++
  session.gameOver = gameOver
}

/**
 * End-of-session hook in the menu: after 3+ levels this session, 20 minutes
 * of play or when the run ended on a game over, one small card names the
 * most concrete open thread (a chest to open, a new mechanic next level, a
 * chest a few levels away, stars to win). One line, a tap opens the map,
 * never a guilt message and never a blocking modal.
 */
export function addSessionHook(scene: Phaser.Scene, l: Layout): void {
  const due = session.levels >= 3 || Date.now() - session.startedAt >= 20 * 60_000 || session.gameOver
  const p = getProfile()
  const reached = getLevelReached()
  const hook = pickSessionHook({ levelReached: reached, chestsOpened: p.chests, stars: getLevelStars })
  if (!hook || (!due && hook.kind !== 'chestReady')) return

  let text: string
  let icon: string
  switch (hook.kind) {
    case 'chestReady':
      text = tv('hookChestReady')
      icon = chestTexture(scene, false)
      break
    case 'novelty':
      text = hook.boss
        ? tv('hookBoss', { n: hook.level })
        : tv('hookNovelty', { n: hook.level, m: mechanicName(hook.mechanic!) })
      icon = mechanicIcon(scene, hook.boss ? 'boss' : hook.mechanic!, 64)
      break
    case 'chest':
      text = tv('hookChest', { c: hook.chapter, n: hook.levelsLeft })
      icon = chestTexture(scene, false)
      break
    case 'stars':
      text = tv('hookStars', { n: hook.level, s: hook.missing })
      icon = mechanicIcon(scene, 'timer', 64)
      break
  }

  const ui = l.ui
  const label = scene.add
    .text(0, 0, text, {
      fontFamily: FONT,
      fontSize: `${Math.round(15 * ui)}px`,
      fontStyle: 'bold',
      color: '#ffe7a8',
      wordWrap: { width: Math.min(l.w * 0.5, 320 * ui) },
    })
    .setOrigin(0, 0.5)
  const sub = scene.add
    .text(0, 0, tv('greatTablet', { n: greatTabletPieces(reached), m: GREAT_TABLET }), {
      fontFamily: FONT,
      fontSize: `${Math.round(12 * ui)}px`,
      color: '#b6c2d9',
    })
    .setOrigin(0, 0.5)
  const iconSize = 34 * ui
  const pad = 10 * ui
  const w = Math.round(iconSize + label.width + pad * 3)
  const h = Math.round(Math.max(iconSize, label.height + sub.height) + pad * 1.6)
  const key = `hook_${w}x${h}`
  panelTexture(scene, key, w, h, 0xc98f2a, { radius: Math.round(12 * ui), alpha: 0.92 })
  const bg = scene.add.image(0, 0, key)
  const img = scene.add.image(-w / 2 + pad + iconSize / 2, 0, icon).setDisplaySize(iconSize, iconSize)
  label.setPosition(-w / 2 + pad * 2 + iconSize, -sub.height / 2)
  sub.setPosition(label.x, label.y + label.height / 2 + sub.height / 2)
  const x = l.w - l.safeRight - w / 2 - 12 * ui
  // Below the coin/gem badges in the top-right corner.
  const y = l.safeTop + h / 2 + 64 * ui
  const card = scene.add.container(x, y, [bg, img, label, sub]).setDepth(20)
  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true })
  card.add(zone)
  zone.on('pointerdown', () => transitionTo(scene, 'levels'))
  if (!reducedMotion()) {
    card.setAlpha(0)
    scene.tweens.add({ targets: card, alpha: 1, x: { from: x + 30 * ui, to: x }, duration: 420, delay: 700, ease: 'Cubic.easeOut' })
    if (hook.kind === 'chestReady') {
      scene.tweens.add({ targets: img, angle: { from: -8, to: 8 }, duration: 150, yoyo: true, repeat: -1, repeatDelay: 1000 })
    }
  }
}
