/**
 * Daily Tomb lobby ('daily') and the friend-duel intro ('duel').
 *
 * The tomb: one seed per UTC day, the Hero of the Day at a fixed level, one
 * ranked attempt plus unlimited practice, today's board with hero badges,
 * tomorrow's silhouette and its reward, and the 7-step reward row that only
 * ever moves forward. Offline builds play the public seed and keep the
 * record on the device.
 */
import Phaser from 'phaser'
import { itemById } from '../core'
import { shiftDay, TOMB_HERO_LEVEL, TOMB_MIN_CLEARS, TOMB_ROW, tombDayOf, tombHero, tombLevel, tombNumber, tombRowReward } from '../core/tomb'
import { t } from '../i18n'
import { shopT } from '../i18n/shop'
import { tt } from '../i18n/tomb'
import * as net from '../net/server'
import { GUEST_NAME } from '../profile'
import { shooterLook } from './characters/shooterTextures'
import { layoutOf, onResize, type Layout } from './layout'
import { localTomb, rememberDuel, rememberTombSeed, type RunMode } from './runModes'
import { createAllTextures, frogCursorCss } from './textures'
import { gildTitle, tombBackdrop } from './tombUi'
import { fadeInScene, FONT, makeButton, PALETTE, transitionTo } from './ui'

const HERO_COLOR = 0x30a46c

function heroName(hero: string): string {
  const item = itemById(`char_${hero}`)
  return item ? shopT(item.nameKey) : hero
}

function portrait(scene: Phaser.Scene, hero: string, x: number, y: number, size: number): Phaser.GameObjects.Image {
  const look = shooterLook(scene, itemById(`char_${hero}`), HERO_COLOR)
  const img = scene.add.image(x, y, look.key)
  img.setScale(size / Math.max(img.width, img.height))
  return img
}

function label(scene: Phaser.Scene, x: number, y: number, s: string, size: number, color: string, l: Layout): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, s, { fontFamily: FONT, fontSize: `${Math.round(size * l.ui)}px`, fontStyle: 'bold', color, align: 'center' })
    .setOrigin(0.5)
}

/** Today's tomb as the lobby shows it: the server's answer or the offline view. */
interface Lobby {
  day: string
  level: number
  hero: string
  spent: { score: number; cleared: boolean; rank: number | null } | null
  players: number
  top: net.TombInfo['top']
  steps: number
  online: boolean
  /** Why this account may not play ranked yet (online only). */
  locked: string | null
}

/** A board name with the end of the player id: two players never look alike. */
const tagged = (name: string, tag?: string): string => (tag ? `${name} #${tag}` : name)

function offlineLobby(day: string): Lobby {
  const rec = localTomb()
  const spent = rec && rec.day === day ? { score: rec.score, cleared: rec.cleared, rank: null } : null
  return { day, level: tombLevel(day), hero: tombHero(day), spent, players: 0, top: [], steps: rec?.steps ?? 0, online: false, locked: null }
}

export class TombScene extends Phaser.Scene {
  constructor() {
    super('daily')
  }

  create(): void {
    const l = layoutOf(this)
    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, l.ui)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)
    const day = tombDayOf(new Date())
    const wait = label(this, l.w / 2, l.h / 2, tt('openingTomb'), 22, PALETTE.muted, l)
    void net.getTomb().then((info) => {
      if (!this.sys.isActive()) return
      wait.destroy()
      let lobby = offlineLobby(day)
      if (info && info.day) {
        rememberTombSeed(info.day, info.seed)
        lobby = {
          day: info.day,
          level: info.level,
          hero: info.hero,
          spent: info.me && info.me.status !== 'open' ? { score: info.me.score, cleared: info.me.cleared, rank: info.me.rank } : null,
          players: info.players,
          top: info.top,
          steps: info.row.steps,
          online: true,
          locked:
            info.ranked && !info.ranked.eligible
              ? info.ranked.reason === 'account_age'
                ? tt('rankedLockedAge')
                : tt('rankedLockedProgress', { n: TOMB_MIN_CLEARS })
              : null,
        }
      }
      this.build(l, lobby)
    })
    onResize(this, () => this.scene.restart())
  }

  private play(lobby: Lobby, ranked: boolean): void {
    const mode: RunMode = { kind: 'daily', day: lobby.day, ranked }
    transitionTo(this, 'game', { fresh: true, level: lobby.level, mode })
  }

  private build(l: Layout, lobby: Lobby): void {
    const cx = l.w / 2
    const wide = !l.isPortrait && l.w > 900 * l.ui
    const colW = wide ? Math.min(l.w * 0.44, 480 * l.ui) : Math.min(l.w * 0.92, 480 * l.ui)
    const leftX = wide ? cx - colW / 2 - 14 * l.ui : cx
    const rightX = wide ? cx + colW / 2 + 14 * l.ui : cx

    const title = label(this, cx, l.safeTop + 40 * l.ui, `${tt('tombTitle')} · ${tt('tombNumber', { n: tombNumber(lobby.day) })}`, 34, PALETTE.gold, l)
    gildTitle(title)

    // Hero of the Day card.
    let y = l.safeTop + 100 * l.ui
    this.add.rectangle(leftX, y + 52 * l.ui, colW, 118 * l.ui, 0x141b2b, 0.9).setStrokeStyle(2, 0x30a46c)
    portrait(this, lobby.hero, leftX - colW / 2 + 60 * l.ui, y + 52 * l.ui, 90 * l.ui)
    const tx = leftX + 40 * l.ui
    label(this, tx, y + 22 * l.ui, tt('heroOfDay'), 16, '#7fe0a8', l)
    label(this, tx, y + 50 * l.ui, heroName(lobby.hero), 24, PALETTE.text, l)
    label(this, tx, y + 80 * l.ui, `${tt('heroLevel', { n: TOMB_HERO_LEVEL })} · ${tt('tombLevel', { n: lobby.level })}`, 15, PALETTE.muted, l)
    y += 130 * l.ui

    // Ranked + practice.
    const bw = colW
    const bh = 56 * l.ui
    if (lobby.spent) {
      label(this, leftX, y + 14 * l.ui, tt('rankedSpent'), 17, PALETTE.muted, l)
      const rank = lobby.spent.rank ? `  ·  ${tt('rankedRank', { rank: lobby.spent.rank, players: lobby.players })}` : ''
      label(this, leftX, y + 40 * l.ui, `${tt('rankedScore', { score: lobby.spent.score.toLocaleString() })}${rank}`, 18, PALETTE.gold, l)
      y += 66 * l.ui
    } else if (lobby.locked) {
      label(this, leftX, y + 14 * l.ui, tt('rankedAttempt'), 17, PALETTE.muted, l)
      label(this, leftX, y + 40 * l.ui, lobby.locked, 15, '#ffb86b', l)
      y += 66 * l.ui
    } else {
      makeButton(this, leftX, y + bh / 2, bw, bh, tt('rankedAttempt'), () => this.play(lobby, true), { fontSize: Math.round(22 * l.ui) })
      label(this, leftX, y + bh + 14 * l.ui, tt('rankedNote'), 14, PALETTE.muted, l)
      y += bh + 34 * l.ui
    }
    makeButton(this, leftX, y + bh / 2, bw, bh * 0.85, tt('practice'), () => this.play(lobby, false), {
      fontSize: Math.round(19 * l.ui),
      accent: 0x30a46c,
    })
    label(this, leftX, y + bh * 0.85 + 12 * l.ui, tt('practiceNote'), 14, PALETTE.muted, l)
    y += bh + 30 * l.ui

    // Reward row: seven steps, cumulative, never reset.
    label(this, leftX, y + 10 * l.ui, tt('rewardRow'), 17, PALETTE.gold, l)
    const cell = Math.min((colW - 6 * 8 * l.ui) / 7, 58 * l.ui)
    const at = lobby.steps % TOMB_ROW.length
    TOMB_ROW.forEach((r, i) => {
      const x = leftX + (i - 3) * (cell + 8 * l.ui)
      const done = i < at
      const next = i === at
      this.add
        .rectangle(x, y + 52 * l.ui, cell, cell, done ? 0x1d3b2c : next ? 0x3a3214 : 0x1a2133, 0.95)
        .setStrokeStyle(next ? 3 : 1, next ? PALETTE.goldInt : done ? 0x30a46c : 0x6a7ea6)
      label(this, x, y + 44 * l.ui, r.gems ? `${r.gems}💎` : `${r.coins}`, 13, done ? '#7fe0a8' : next ? PALETTE.gold : PALETTE.text, l)
      label(this, x, y + 64 * l.ui, done ? '✓' : `${i + 1}`, 12, PALETTE.muted, l)
    })
    label(this, leftX, y + 96 * l.ui, tt('rewardRowNote'), 13, PALETTE.muted, l).setWordWrapWidth(colW)
    y += 120 * l.ui

    // Tomorrow: the hero as a silhouette, and the reward that step pays.
    const tomorrow = shiftDay(lobby.day, 1)
    const ty = wide ? l.safeTop + 100 * l.ui : y
    this.add.rectangle(rightX, ty + 40 * l.ui, colW, 84 * l.ui, 0x141b2b, 0.9).setStrokeStyle(1, 0x6a7ea6)
    portrait(this, tombHero(tomorrow), rightX - colW / 2 + 46 * l.ui, ty + 40 * l.ui, 66 * l.ui).setTintFill(0x05070c).setAlpha(0.9)
    const reward = tombRowReward(lobby.steps + (lobby.spent ? 0 : 1))
    label(this, rightX + 30 * l.ui, ty + 24 * l.ui, `${tt('tomorrow')} · ${tt('tombNumber', { n: tombNumber(tomorrow) })}`, 16, PALETTE.text, l)
    label(this, rightX + 30 * l.ui, ty + 52 * l.ui, `${tt('tomorrowReward')}: ${reward.coins} ${t('coins')}${reward.gems ? ` +${reward.gems}💎` : ''}`, 15, PALETTE.gold, l)

    // Today's board.
    let by = ty + 100 * l.ui
    label(this, rightX, by, `${tt('leaderboard')}${lobby.players ? ` (${lobby.players})` : ''}`, 18, PALETTE.gold, l)
    by += 28 * l.ui
    const bottom = l.h - l.safeBottom - 90 * l.ui
    if (!lobby.top.length) label(this, rightX, by + 10 * l.ui, lobby.online ? tt('noScores') : tt('offlineRanked'), 14, PALETTE.muted, l)
    lobby.top.forEach((row, i) => {
      const ry = by + i * 26 * l.ui
      if (ry > bottom) return
      const left = rightX - colW / 2 + 14 * l.ui
      label(this, left, ry, `${i + 1}.`, 15, i < 3 ? PALETTE.gold : PALETTE.muted, l).setOrigin(0, 0.5)
      if (row.badge && itemById(`char_${row.badge}`)) portrait(this, row.badge, left + 42 * l.ui, ry, 22 * l.ui)
      label(this, left + 60 * l.ui, ry, tagged(row.name, row.tag), 15, PALETTE.text, l).setOrigin(0, 0.5)
      label(this, rightX + colW / 2 - 14 * l.ui, ry, `${row.cleared ? '' : '💀 '}${row.score.toLocaleString()}`, 15, row.cleared ? '#7fe0a8' : PALETTE.muted, l).setOrigin(1, 0.5)
    })

    makeButton(this, cx, l.h - l.safeBottom - 44 * l.ui, Math.min(l.w * 0.5, 230 * l.ui), 52 * l.ui, t('back'), () => transitionTo(this, 'menu'), {
      fontSize: Math.round(20 * l.ui),
    })
  }
}

// ------------------------------------------------------------ duel intro

/** `?duel=<id>` on boot (or the menu) lands here: who challenges, which level, accept. */
export class DuelScene extends Phaser.Scene {
  constructor() {
    super('duel')
  }

  create(data: { id?: string }): void {
    const l = layoutOf(this)
    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, l.ui)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)
    const cx = l.w / 2
    const msg = label(this, cx, l.h / 2, tt('openingTomb'), 22, PALETTE.muted, l)
    const back = (): void => transitionTo(this, 'menu')
    makeButton(this, cx, l.h - l.safeBottom - 44 * l.ui, Math.min(l.w * 0.5, 230 * l.ui), 52 * l.ui, t('back'), back, { fontSize: Math.round(20 * l.ui) })
    const id = data?.id ?? ''
    void net.getDuel(id).then((d) => {
      if (!this.sys.isActive()) return
      if (d === 'offline' || d === 'gone') {
        msg.setText(d === 'offline' ? tt('duelOffline') : tt('duelGone'))
        return
      }
      rememberDuel(d)
      msg.destroy()
      gildTitle(label(this, cx, l.safeTop + 50 * l.ui, tt('duelTitle'), 36, PALETTE.gold, l))
      // A guest challenger has no name: "A friend challenges you", never "? challenges you".
      const who = (d.challenger.name ?? '').trim()
      const vs = who && who !== GUEST_NAME ? tt('duelVs', { name: tagged(who, d.challenger.tag) }) : tt('duelVsAnon')
      label(this, cx, l.h * 0.3, vs, 24, PALETTE.text, l)
      if (d.ghost.params.hero) portrait(this, d.ghost.params.hero, cx, l.h * 0.42, 90 * l.ui)
      label(this, cx, l.h * 0.54, tt('duelBeat', { score: d.challenger.score.toLocaleString(), n: d.level }), 20, PALETTE.gold, l)
      const note = d.own ? tt('duelOwn') : d.me && d.me.status !== 'open' ? tt('duelPlayed') : tt('duelOneTry')
      label(this, cx, l.h * 0.61, note, 16, PALETTE.muted, l).setWordWrapWidth(l.w * 0.85)
      const practice = d.own || (d.me !== null && d.me.status !== 'open')
      const mode: RunMode = { kind: 'duel', duelId: d.duelId, practice }
      makeButton(
        this,
        cx,
        l.h * 0.72,
        Math.min(l.w * 0.7, 300 * l.ui),
        60 * l.ui,
        practice ? tt('practice') : tt('accept'),
        () => transitionTo(this, 'game', { fresh: true, level: d.level, mode }),
        { fontSize: Math.round(24 * l.ui), accent: 0x30a46c },
      )
    })
  }
}

/** Reads (and strips) a `?duel=<id>` link parameter. */
export function takeDuelLink(): string | null {
  try {
    const url = new URL(location.href)
    const id = url.searchParams.get('duel')
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null
    url.searchParams.delete('duel')
    history.replaceState(null, '', url.toString())
    return id
  } catch {
    return null
  }
}

/** Reads (and strips) a `?tomb` link parameter (a shared Daily Tomb clip). */
export function takeTombLink(): boolean {
  try {
    const url = new URL(location.href)
    if (!url.searchParams.has('tomb')) return false
    url.searchParams.delete('tomb')
    history.replaceState(null, '', url.toString())
    return true
  } catch {
    return false
  }
}
