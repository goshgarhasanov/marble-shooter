/**
 * Live-ops event lobby ('event'): the event's own world as the backdrop,
 * its story, a countdown, the stages and the reward track.
 *
 * Everything shown follows from the calendar (src/core/events.ts) and the
 * player's progress (src/liveEvents.ts); online, the server's clock and
 * counts. Every reward is listed up front: nothing is random.
 */
import Phaser from 'phaser'
import { countdown, isClaimable, stageUnlocked, tokenMultiplier, type GameEvent, type TokenKind } from '../core/events'
import { itemById } from '../core/shop'
import { t } from '../i18n'
import { et, eventName, eventStory, formatLeft, tokenName, worldName } from '../i18n/events'
import { shopT } from '../i18n/shop'
import * as net from '../net/server'
import { claimTier, currentEvent, progressOf, refreshFromServer, serverNow } from '../liveEvents'
import { layoutOf, onResize, type Layout } from './layout'
import type { RunMode } from './runModes'
import { buildScenery } from './scenery'
import { createAllTextures, frogCursorCss } from './textures'
import { fadeInScene, FONT, makeButton, PALETTE, transitionTo } from './ui'
import { Audio } from '../audio'

export const TOKEN_ICON: Record<TokenKind, string> = {
  lantern: '🏮',
  flame: '🔥',
  tulip: '🌷',
  star: '⭐',
  snowflake: '❄️',
  medal: '🏅',
}

/** Accent colour of an event (banner edge, progress fill). */
export const EVENT_ACCENT: Record<GameEvent['theme'], number> = {
  ramadan: 0xffb347,
  novruz: 0xff7a2a,
  kurban: 0xff5a6a,
  zafer: 0x3ac0ff,
  newyear: 0x7adcff,
  weekend: 0xb48cff,
}

function text(scene: Phaser.Scene, x: number, y: number, s: string, size: number, color: string, l: Layout, opts: Phaser.Types.GameObjects.Text.TextStyle = {}): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, s, { fontFamily: FONT, fontSize: `${Math.round(size * l.ui)}px`, fontStyle: 'bold', color, align: 'center', stroke: '#05070c', strokeThickness: 4 * l.ui, ...opts })
    .setOrigin(0.5)
    .setDepth(10)
}

export class EventScene extends Phaser.Scene {
  constructor() {
    super('event')
  }

  create(): void {
    const l = layoutOf(this)
    createAllTextures(this)
    this.input.setDefaultCursor(frogCursorCss(this))
    const cur = currentEvent()
    if (!cur) {
      this.scene.start('menu')
      return
    }
    const ev = cur.event
    buildScenery(this, l, 1, { id: ev.world, variant: ev.variant })
    // The world's music plays in the lobby too.
    const audio = Audio.get()
    audio.menuMusic.stop(1.2)
    if (audio.musicOn) {
      if (!audio.music.isPlaying) audio.music.start()
      audio.music.setLevel(1, { id: ev.world, variant: ev.variant })
    }
    this.events.once('shutdown', () => {
      window.setTimeout(() => {
        if (!this.scene.manager.isActive('game')) audio.music.setLevel(null)
      }, 150)
    })
    fadeInScene(this)
    this.build(l, ev, cur.open)
    // Online: the server's clock and counts, then redraw once.
    if (net.SERVER_MODE && !(this.scene.settings.data as { synced?: boolean })?.synced) {
      void refreshFromServer().then(() => this.sys.isActive() && this.scene.restart({ synced: true }))
    }
    onResize(this, () => this.scene.restart({ synced: true }))
  }

  private build(l: Layout, ev: GameEvent, open: boolean): void {
    const cx = l.w / 2
    const now = serverNow()
    const accent = EVENT_ACCENT[ev.theme]
    const accentCss = `#${accent.toString(16).padStart(6, '0')}`
    const prog = progressOf(ev.id)
    const icon = TOKEN_ICON[ev.token]

    // Header: name, world, countdown.
    let y = l.safeTop + 40 * l.ui
    text(this, cx, y, `${icon} ${eventName(ev.theme)} ${icon}`, 36, PALETTE.gold, l)
    y += 38 * l.ui
    const when = open
      ? et('endsIn', { t: formatLeft(countdown(now, ev.end)) })
      : isClaimable(ev, now) && now >= ev.end
        ? et('claimUntil', { t: formatLeft(countdown(now, ev.end + 3 * 86_400_000)) })
        : et('startsIn', { t: formatLeft(countdown(now, ev.start)) })
    text(this, cx, y, `${worldName(ev.world)}  ·  ${when}`, 17, accentCss, l)
    y += 34 * l.ui
    const storyW = Math.min(l.w * 0.9, 640 * l.ui)
    text(this, cx, y, eventStory(ev.theme), 16, PALETTE.text, l, { wordWrap: { width: storyW }, fontStyle: 'normal' }).setOrigin(0.5, 0)
    y += 70 * l.ui
    if (open && tokenMultiplier(ev, now) > 1) {
      text(this, cx, y, et('doubleWeekend', { token: tokenName(ev.token) }), 17, '#7fe0a8', l)
      y += 30 * l.ui
    }

    const wide = !l.isPortrait && l.w > 860 * l.ui
    const colW = wide ? Math.min(l.w * 0.42, 440 * l.ui) : Math.min(l.w * 0.92, 460 * l.ui)
    const leftX = wide ? cx - colW / 2 - 12 * l.ui : cx
    const rightX = wide ? cx + colW / 2 + 12 * l.ui : cx

    // --- stages
    const stagesTop = y
    const n = ev.stages.length
    const perRow = n > 4 ? Math.ceil(n / 2) : n
    const rows = Math.ceil(n / perRow)
    const cell = Math.min(64 * l.ui, (colW - 20 * l.ui) / perRow)
    const stagesH = rows * (cell + 12 * l.ui) + 30 * l.ui
    this.add.rectangle(leftX, stagesTop + stagesH / 2, colW, stagesH, 0x0d1220, 0.82).setStrokeStyle(2, accent, 0.8).setDepth(9)
    text(this, leftX, stagesTop + 16 * l.ui, open ? et('play') : et('comingSoon'), 15, PALETTE.muted, l)
    ev.stages.forEach((_, i) => {
      const stage = i + 1
      const r = Math.floor(i / perRow)
      const c = i % perRow
      const inRow = Math.min(perRow, n - r * perRow)
      const x = leftX - ((inRow - 1) * (cell + 8 * l.ui)) / 2 + c * (cell + 8 * l.ui)
      const sy = stagesTop + 34 * l.ui + r * (cell + 12 * l.ui) + cell / 2
      const done = stage <= prog.stages
      const unlocked = open && stageUnlocked(stage, prog.stages)
      this.stageTile(l, x, sy, cell, stage, done, unlocked, accent, () => this.play(ev, stage))
    })

    // --- reward track
    const trackTop = wide ? stagesTop : stagesTop + stagesH + 14 * l.ui
    const tiers = ev.tiers
    const rowH = 50 * l.ui
    const trackH = 64 * l.ui + tiers.length * rowH
    this.add.rectangle(rightX, trackTop + trackH / 2, colW, trackH, 0x0d1220, 0.82).setStrokeStyle(2, accent, 0.8).setDepth(9)
    const top = tiers[tiers.length - 1].points
    text(this, rightX, trackTop + 16 * l.ui, `${et('track')}  ${icon} ${Math.min(prog.tokens, top)} / ${top}`, 16, PALETTE.gold, l)
    const barW = colW - 40 * l.ui
    const bx = rightX - barW / 2
    const by = trackTop + 40 * l.ui
    const g = this.add.graphics().setDepth(10)
    g.fillStyle(0x1e2638, 1).fillRoundedRect(bx, by, barW, 10 * l.ui, 5 * l.ui)
    g.fillStyle(accent, 1).fillRoundedRect(bx, by, Math.max(10 * l.ui, (barW * Math.min(prog.tokens, top)) / top), 10 * l.ui, 5 * l.ui)
    for (const tier of tiers) {
      const tx = bx + (barW * tier.points) / top
      g.fillStyle(prog.tokens >= tier.points ? 0xffffff : 0x55607a, 1).fillCircle(tx, by + 5 * l.ui, 6 * l.ui)
    }
    tiers.forEach((tier, i) => {
      const ry = trackTop + 64 * l.ui + i * rowH + rowH / 2
      const reached = prog.tokens >= tier.points
      const claimed = prog.claimed.includes(i)
      const reward = tier.reward.item ? `🎁 ${shopT(itemById(tier.reward.item)?.nameKey ?? tier.reward.item)}` : `+${tier.reward.coins} ${t('coins')}`
      text(this, rightX - colW / 2 + 16 * l.ui, ry, `${icon} ${tier.points}`, 16, reached ? PALETTE.text : PALETTE.dim, l).setOrigin(0, 0.5)
      text(this, rightX - colW * 0.12, ry, reward, 15, tier.reward.item ? accentCss : PALETTE.gold, l, { fontStyle: tier.reward.item ? 'bold' : 'normal' }).setOrigin(0.5, 0.5)
      const bw = 110 * l.ui
      const btn = makeButton(this, rightX + colW / 2 - bw / 2 - 10 * l.ui, ry, bw, rowH * 0.78, claimed ? et('claimed') : et('claim'), () => {
        btn.setEnabled(false)
        void claimTier(ev, i).then((got) => {
          if (!this.sys.isActive()) return
          if (got) {
            Audio.get().sfx.win()
            this.scene.restart({ synced: true })
          } else btn.setEnabled(true)
        })
      }, { accent: claimed ? 0x30a46c : accent, fontSize: Math.round(15 * l.ui) })
      btn.container.setDepth(11)
      const can = reached && !claimed && isClaimable(ev, serverNow())
      btn.setEnabled(can)
      if (!can) btn.container.setAlpha(claimed ? 0.7 : 0.4)
    })
    if (tiers.some((x) => x.reward.item)) {
      text(this, rightX, trackTop + trackH + 16 * l.ui, et('eventItem'), 13, PALETTE.muted, l)
    }

    if (!net.SERVER_MODE) text(this, cx, l.h - l.safeBottom - 76 * l.ui, et('offlineNote'), 13, PALETTE.dim, l)

    const back = makeButton(this, cx, l.h - l.safeBottom - 40 * l.ui, Math.min(260 * l.ui, l.w * 0.6), 48 * l.ui, t('back'), () => transitionTo(this, 'menu'), { fontSize: Math.round(18 * l.ui) })
    back.container.setDepth(11)
  }

  /** A round stage medallion: green when cleared, the event colour when playable, grey when locked. */
  private stageTile(l: Layout, x: number, y: number, size: number, stage: number, done: boolean, unlocked: boolean, accent: number, onTap: () => void): void {
    const r = size / 2
    const c = this.add.container(x, y).setDepth(11)
    const g = this.add.graphics()
    const fill = done ? 0x2f8f5b : unlocked ? accent : 0x2a3142
    g.fillStyle(0x05070c, 0.6).fillCircle(0, 3 * l.ui, r)
    g.fillStyle(fill, 1).fillCircle(0, 0, r)
    g.lineStyle(3 * l.ui, unlocked || done ? 0xffffff : 0x55607a, unlocked ? 1 : 0.6).strokeCircle(0, 0, r - 1.5 * l.ui)
    const label = this.add
      .text(0, 0, done ? '✓' : `${stage}`, { fontFamily: FONT, fontSize: `${Math.round(r * 0.9)}px`, fontStyle: 'bold', color: unlocked || done ? '#ffffff' : '#7c869c', stroke: '#05070c', strokeThickness: 3 * l.ui })
      .setOrigin(0.5)
    c.add([g, label])
    if (!unlocked) return
    c.setSize(size, size).setInteractive({ useHandCursor: true })
    c.on('pointerover', () => c.setScale(1.08))
    c.on('pointerout', () => c.setScale(1))
    c.on('pointerdown', onTap)
  }

  private play(ev: GameEvent, stage: number): void {
    const mode: RunMode = { kind: 'event', eventId: ev.id, stage }
    transitionTo(this, 'game', { fresh: true, mode })
  }
}
