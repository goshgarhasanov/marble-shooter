/**
 * Run modes beyond the campaign: the Daily Tomb and friend ghost duels.
 * `RunExtras` is the per-run add-on the GameScene hosts (ghost race bar,
 * the ranked result card, the "challenge a friend" offer).
 *
 * Everything that decides a result lives in the simulation and on the
 * server; this file only pins parameters, keeps the device's own tomb
 * record and draws.
 */
import Phaser from 'phaser'
import { publicTombSeed, scoreGrid, shareCard, tombNumber, tombParams, tombRowReward } from '../core/tomb'
import type { Recorder, SimParams } from '../core/sim'
import { eventById, eventParams, type GameEvent } from '../core/events'
import { starsFor } from '../core/levels'
import { applyServerProgress, progressOf, recordStageLocal } from '../liveEvents'
import { et, eventName, tokenName } from '../i18n/events'
import { platform } from '../platform'
import { t } from '../i18n'
import { tt } from '../i18n/tomb'
import * as net from '../net/server'
import * as storage from '../storage'
import { addCoins } from '../wallet'
import type { Layout } from './layout'
import { copyText } from './ProfileScene'
import { FONT, makeButton, PALETTE } from './ui'
import type { Moment } from '../core/clips'
import { clipButton } from './clips/ClipButton'
import { practiceOf, raceGeometry, type Slot } from './runFlow'

export type RunMode =
  | { kind: 'campaign' }
  /** Daily Tomb: one seed per UTC day; `ranked` is the one attempt that counts. */
  | { kind: 'daily'; day: string; ranked: boolean }
  /** Friend ghost duel: same seed as the challenger, their ghost alongside. */
  | { kind: 'duel'; duelId: string; practice?: boolean }
  /** Live-ops event stage (src/core/events.ts): its world, campaign rules of the stage's level. */
  | { kind: 'event'; eventId: string; stage: number }

/** A sent tomb / duel / event run: what its result card needs (kept across a rotation). */
export interface ModeResult {
  sent: Promise<net.FinishResult | null>
  tokens: Promise<number>
  score: number
  timeline: number[]
}

// ------------------------------------------------------------ caches

/** Practice seeds the server handed out, by day (offline: the public seed). */
const tombSeeds = new Map<string, number>()
/** Duels opened this session, by id (params, ghost score curve). */
const duels = new Map<string, net.DuelInfo>()

export function rememberTombSeed(day: string, seed: number): void {
  tombSeeds.set(day, seed)
}

export function rememberDuel(d: net.DuelInfo): void {
  duels.set(d.duelId, d)
}

// ------------------------------------------------------------ local tomb record

/**
 * The device's own tomb record: the last ranked day (offline builds count
 * it here; online it keeps the score curve for the share card) and the
 * offline reward-row steps (online the server keeps them).
 */
export interface LocalTomb {
  day: string
  score: number
  cleared: boolean
  timeline: number[]
  rank: number | null
  steps: number
}

const TOMB_KEY = 'ms.tomb'

export function localTomb(): LocalTomb | null {
  try {
    const raw = JSON.parse(storage.getItem(TOMB_KEY) ?? 'null') as Partial<LocalTomb> | null
    if (!raw || typeof raw.day !== 'string') return null
    return {
      day: raw.day,
      score: Number(raw.score) || 0,
      cleared: raw.cleared === true,
      timeline: Array.isArray(raw.timeline) ? raw.timeline.filter((n) => Number.isFinite(n)).slice(0, 7200) : [],
      rank: typeof raw.rank === 'number' ? raw.rank : null,
      steps: Math.max(0, Math.floor(Number(raw.steps) || 0)),
    }
  } catch {
    return null
  }
}

function saveLocalTomb(rec: LocalTomb): void {
  // Through storage.ts: kept in memory in a sandboxed portal iframe, and
  // part of the cloud save (SAVE_KEYS has ms.tomb).
  storage.setItem(TOMB_KEY, JSON.stringify(rec))
}

// ------------------------------------------------------------ the add-on


const DEPTH = 3000

export class RunExtras {
  private race: Phaser.GameObjects.Graphics | null = null
  private raceText: Phaser.GameObjects.Text[] = []
  private objs: Phaser.GameObjects.GameObject[] = []
  /** The run's best moment (set by the scene before `finish`): the result card offers a clip. */
  moment: Moment | null = null

  constructor(
    readonly scene: Phaser.Scene,
    readonly l: Layout,
    readonly mode: RunMode,
    readonly rec: Recorder,
  ) {
    if (mode.kind === 'duel' && duels.get(mode.duelId)) this.buildRace()
  }

  /** Parameters a mode pins (ranked: no boosters, no continue, no assist). */
  static paramsFor(mode: RunMode, base: SimParams, hero: string | null = null): SimParams {
    if (mode.kind === 'event') {
      const ev = eventById(mode.eventId)
      const p = ev ? eventParams(ev, mode.stage, base.seed, hero) : null
      if (p) return p
    }
    if (mode.kind === 'daily') return tombParams(mode.day, tombSeeds.get(mode.day) ?? publicTombSeed(mode.day))
    if (mode.kind === 'duel') {
      const d = duels.get(mode.duelId)
      if (d) return structuredClone(d.ghost.params)
    }
    return base
  }

  static title(mode: RunMode): string {
    if (mode.kind === 'daily') return `${tt('tombNumber', { n: tombNumber(mode.day) })} · ${mode.ranked ? tt('rankedAttempt') : tt('practice')}`
    if (mode.kind === 'duel') return mode.practice ? `${tt('duelTitle')} · ${tt('practice')}` : tt('duelTitle')
    if (mode.kind === 'event') {
      const ev = eventById(mode.eventId)
      return ev ? `${eventName(ev.theme)} · ${et('stage', { n: mode.stage })}` : ''
    }
    return ''
  }

  /** "Again" after a tomb or duel run is always practice: the ranked try is single. */
  static again(mode: RunMode): RunMode {
    return practiceOf(mode)
  }

  // -------------------------------------------------------- ghost race bar

  private buildRace(): void {
    const { l } = this
    const style = { fontFamily: FONT, fontSize: `${Math.round(13 * l.ui)}px`, fontStyle: 'bold' }
    this.race = this.scene.add.graphics().setDepth(DEPTH - 10)
    this.raceText = [
      this.scene.add.text(0, 0, '', { ...style, color: '#7fe0a8' }).setDepth(DEPTH - 9),
      this.scene.add.text(0, 0, '', { ...style, color: '#c9b8ff' }).setDepth(DEPTH - 9),
    ]
  }

  /** Per frame: the race bar compares the run with the ghost at the same second. */
  update(): void {
    if (!this.race || this.mode.kind !== 'duel') return
    const sim = this.rec.sim
    const curve = duels.get(this.mode.duelId)?.challenger.timeline ?? []
    const sec = Math.floor((sim.tick - sim.attemptStart) / 60)
    const ghost = curve.length ? curve[Math.min(sec, curve.length - 1)] : 0
    const end = Math.max(1, curve[curve.length - 1] ?? 1, sim.levelScore)
    const { l } = this
    const { x, y, w } = raceGeometry(l)
    const h = 7 * l.ui
    const g = this.race
    g.clear()
    const bar = (yy: number, value: number, color: number): void => {
      g.fillStyle(0x0b0f18, 0.7).fillRoundedRect(x, yy, w, h, h / 2)
      g.fillStyle(color, 1).fillRoundedRect(x, yy, Math.max(h, (w * Math.min(value, end)) / end), h, h / 2)
    }
    bar(y, sim.levelScore, 0x30a46c)
    bar(y + h + 5 * l.ui, ghost, 0x8e6cff)
    this.raceText[0].setText(`${tt('you')} ${sim.levelScore}`).setPosition(x + w + 8 * l.ui, y - 4 * l.ui)
    this.raceText[1].setText(`${tt('ghost')} ${ghost}`).setPosition(x + w + 8 * l.ui, y + h + 1 * l.ui)
  }

  onHeroPower(_id: string): void {}

  // -------------------------------------------------------- challenge a friend

  /**
   * Campaign win: offer a duel link. The run must be verified first, so the
   * button waits for the finish request before asking for a link.
   */
  offerChallenge(run: { runId: string; sent: Promise<net.FinishResult | null> } | null, slot: Slot): void {
    if (!run || !net.SERVER_MODE) return
    const { l } = this
    const btn = makeButton(
      this.scene,
      slot.x,
      slot.y,
      slot.w,
      46 * l.ui,
      tt('challenge'),
      () => {
        btn.setEnabled(false)
        void (async () => {
          const res = await run.sent
          const id = res?.accepted ? await net.createDuel(run.runId) : null
          if (!id) {
            btn.setLabel(tt('duelOffline'))
            return
          }
          const url = `${location.origin}${location.pathname}?duel=${id}`
          // The platform shares the way its portal wants (t.me sheet, Poki link...).
          const shared = await platform().share(url, tt('duelTitle'))
          if (!shared) await copyText(url)
          btn.setLabel(tt('linkCopied'))
        })()
      },
      { accent: PALETTE.goldInt, fontSize: Math.round(17 * l.ui) },
    )
    btn.container.setDepth(DEPTH)
    this.objs.push(btn.container)
  }

  /** Campaign win: "Share clip" under the challenge button (or in its place). */
  offerClip(moment: Moment, sent: Promise<net.FinishResult | null> | undefined, slot: Slot): void {
    const { l } = this
    // The slot is next to the result panel, clear of the top HUD (runFlow.endButtonSlots).
    const btn = clipButton(this.scene, slot.x, slot.y, slot.w, 46 * l.ui, moment, {
      sent,
      fontSize: Math.round(17 * l.ui),
    })
    btn.container.setDepth(DEPTH)
    this.objs.push(btn.container)
  }

  // -------------------------------------------------------- result card

  /**
   * End of a tomb or duel run: sends the log (ranked / duel), then shows the
   * result card. `silent`: leaving early, send and show nothing.
   */
  finish(won: boolean, ticket: net.RunTicket | null, onMenu: () => void, onAgain: () => void, silent = false): ModeResult {
    const score = this.rec.sim.levelScore
    const timeline = [...this.rec.timeline]
    const sent = ticket ? net.finishRun(ticket, this.rec) : Promise.resolve(null)
    const mode = this.mode
    if (mode.kind === 'daily' && mode.ranked) {
      void sent.then((res) => {
        const prev = localTomb()
        const fresh = prev?.day !== mode.day
        const steps = (prev?.steps ?? 0) + (fresh ? 1 : 0)
        // Offline the device pays the row itself (coins only, never gems).
        if (fresh && !ticket && !net.SERVER_MODE) addCoins(tombRowReward(prev?.steps ?? 0).coins)
        saveLocalTomb({
          day: mode.day,
          score: res?.tomb?.score ?? score,
          cleared: res?.tomb?.cleared ?? won,
          timeline,
          rank: res?.tomb?.rank ?? null,
          steps,
        })
      })
    }
    if (mode.kind === 'event') {
      const ev = eventById(mode.eventId)
      // Recorded here, not in the card: leaving without the card still counts.
      this.eventEarned = ev ? sent.then((res) => this.eventTokens(ev, mode.stage, won, res)) : Promise.resolve(0)
    }
    const result: ModeResult = { sent, tokens: this.eventEarned, score, timeline }
    if (!silent) this.showCard(won, result, onMenu, onAgain)
    return result
  }

  /** The result card of a sent run (again after a rotation: nothing is sent twice). */
  showCard(won: boolean, result: ModeResult, onMenu: () => void, onAgain: () => void): void {
    this.eventEarned = result.tokens
    void this.card(won, result.score, result.timeline, result.sent, onMenu, onAgain)
  }

  private async card(
    won: boolean,
    score: number,
    timeline: number[],
    sent: Promise<net.FinishResult | null>,
    onMenu: () => void,
    onAgain: () => void,
  ): Promise<void> {
    const { l, scene, mode } = this
    const res = await sent
    if (!scene.sys.isActive()) return
    // The server's replay decides (it is the same simulation; a desync shows here).
    won = res?.tomb?.cleared ?? res?.result?.cleared ?? won
    score = res?.tomb?.score ?? res?.result?.levelScore ?? score
    const cx = l.w / 2
    const pw = Math.min(l.w * 0.9, 460 * l.ui)
    const ph = Math.min(l.h * 0.84, 440 * l.ui)
    const top = l.h / 2 - ph / 2
    const shade = scene.add.rectangle(0, 0, l.w, l.h, 0x05070c, 0.72).setOrigin(0).setDepth(DEPTH).setInteractive()
    const panel = scene.add.rectangle(cx, l.h / 2, pw, ph, 0x141b2b, 0.97).setStrokeStyle(2, 0x6a7ea6).setDepth(DEPTH)
    this.objs.push(shade, panel)
    const text = (y: number, s: string, size: number, color: string): void => {
      const o = scene.add
        .text(cx, y, s, {
          fontFamily: FONT,
          fontSize: `${Math.round(size * l.ui)}px`,
          fontStyle: 'bold',
          color,
          align: 'center',
          wordWrap: { width: pw - 30 * l.ui },
        })
        .setOrigin(0.5)
        .setDepth(DEPTH + 1)
      this.objs.push(o)
    }

    let heading: string
    let headColor = PALETTE.gold
    const lines: Array<[string, string]> = []
    if (mode.kind === 'duel') {
      const them = res?.duel?.them ?? duels.get(mode.duelId)?.challenger.score ?? 0
      const you = res?.duel?.you ?? score
      heading = you > them ? tt('duelWon') : you < them ? tt('duelLost') : tt('duelDraw')
      headColor = you > them ? '#7fe0a8' : you < them ? '#ff8a8a' : PALETTE.gold
      lines.push([`${tt('you')} ${you.toLocaleString()}  ·  ${tt('ghost')} ${them.toLocaleString()}`, PALETTE.text])
      if (mode.practice) lines.push([tt('practiceResult'), PALETTE.dim])
    } else if (mode.kind === 'daily') {
      heading = mode.ranked ? tt('rankedResult') : tt('practiceResult')
      lines.push([`${tt('tombNumber', { n: tombNumber(mode.day) })} · ${won ? tt('cleared') : tt('fallen')}`, won ? '#7fe0a8' : '#ff8a8a'])
      lines.push([tt('rankedScore', { score: score.toLocaleString() }), PALETTE.text])
      if (mode.ranked && res?.tomb) {
        lines.push([`${tt('rank')} ${res.tomb.rank}`, '#9fd0ff'])
        const r = res.tomb.reward
        if (r.coins || r.gems) lines.push([`+${r.coins} ${t('coins')}${r.gems ? `  +${r.gems} 💎` : ''}`, PALETTE.gold])
      } else if (mode.ranked && !net.SERVER_MODE) lines.push([tt('offlineRanked'), PALETTE.dim])
      lines.push([scoreGrid(timeline), PALETTE.text])
    } else if (mode.kind === 'event') {
      const ev = eventById(mode.eventId)
      if (!ev) return
      const tokens = await this.eventEarned
      if (!scene.sys.isActive()) return
      heading = won ? `${et('stage', { n: mode.stage })} ✓` : et('stage', { n: mode.stage })
      headColor = won ? '#7fe0a8' : PALETTE.gold
      lines.push([eventName(ev.theme), PALETTE.text])
      lines.push([tokens > 0 ? et('earned', { n: tokens, token: tokenName(ev.token) }) : et('noTokens', { token: tokenName(ev.token) }), tokens > 0 ? PALETTE.gold : PALETTE.dim])
      const top = ev.tiers[ev.tiers.length - 1].points
      lines.push([et('reached', { n: Math.min(progressOf(ev.id).tokens, top), max: top }) + ` ${tokenName(ev.token)}`, '#9fd0ff'])
    } else return

    let y = top + 46 * l.ui
    text(y, heading, 30, headColor)
    y += 56 * l.ui
    for (const [s, c] of lines) {
      text(y, s, 19, c)
      y += 36 * l.ui
    }

    const bw = Math.min(pw * 0.44, 190 * l.ui)
    const bh = 50 * l.ui
    const by = top + ph - 44 * l.ui
    const fs = Math.round(17 * l.ui)
    const again = makeButton(scene, cx - bw / 2 - 8 * l.ui, by, bw, bh, mode.kind === 'event' ? t('retry') : tt('again'), onAgain, { fontSize: fs })
    const backLabel = mode.kind === 'daily' ? tt('toTomb') : mode.kind === 'event' ? et('toEvent') : t('menu')
    const back = makeButton(scene, cx + bw / 2 + 8 * l.ui, by, bw, bh, backLabel, onMenu, { fontSize: fs })
    this.objs.push(again.container.setDepth(DEPTH + 2), back.container.setDepth(DEPTH + 2))
    // Share row: the spoiler-free result text (tomb) and the clip, side by side.
    const shareY = by - bh - 12 * l.ui
    const twoShares = mode.kind === 'daily' && this.moment !== null
    if (this.moment) {
      const clip = clipButton(scene, twoShares ? cx + bw / 2 + 8 * l.ui : cx, shareY, twoShares ? bw : Math.min(pw * 0.8, bw * 1.5), bh, this.moment, {
        fontSize: fs,
      })
      this.objs.push(clip.container.setDepth(DEPTH + 2))
    }
    if (mode.kind === 'daily') {
      const share = makeButton(
        scene,
        twoShares ? cx - bw / 2 - 8 * l.ui : cx,
        shareY,
        twoShares ? bw : Math.min(pw * 0.8, bw * 1.5),
        bh,
        tt('share'),
        () => {
          const text = shareCard({
            day: mode.day,
            score,
            cleared: won,
            rank: mode.ranked ? (res?.tomb?.rank ?? null) : null,
            timeline,
            words: { title: tt('shareTitle'), cleared: tt('cleared'), fallen: tt('fallen'), rank: tt('rank') },
            url: `${location.origin}${location.pathname}`,
          })
          void copyText(text).then((ok) => ok && share.setLabel(tt('copied')))
        },
        { fontSize: fs, accent: 0x30a46c },
      )
      this.objs.push(share.container.setDepth(DEPTH + 2))
    }
  }

  private eventEarned: Promise<number> = Promise.resolve(0)

  /**
   * Tokens of a finished event stage: the server's count when it replayed
   * the run, else counted on the device by the same rules. Called once.
   */
  private eventTokens(ev: GameEvent, stage: number, won: boolean, res: net.FinishResult | null): number {
    if (res?.event) {
      applyServerProgress(res.event.eventId, res.event.progress)
      return res.event.tokens
    }
    if (net.SERVER_MODE) return 0
    const s = this.rec.sim.summary()
    return recordStageLocal(ev, stage, starsFor(this.rec.sim.params.level, s.shots, won), won)
  }

  destroy(): void {
    this.race?.destroy()
    this.race = null
    for (const o of this.raceText) o.destroy()
    this.raceText = []
    for (const o of this.objs) o.destroy()
    this.objs = []
  }
}
