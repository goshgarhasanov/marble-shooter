/**
 * Renders a stretch of a recorded run for a clip, in its own hidden Phaser
 * game (see ./render.ts). It is the GameScene's picture without the
 * player: the same scenery, track, marbles, frog, effects and hero visuals,
 * driven by the input log instead of the pointer, and nothing that writes
 * to the profile, the server, the ads SDK or the player's speakers.
 *
 * The simulation arrives already fast-forwarded to the window's first tick
 * (invisibly, in ./render.ts). From there it runs at the real 60 Hz on the
 * same accumulator as the game, so effects, tweens and music keep their
 * timing and MediaRecorder captures real time.
 */
import Phaser from 'phaser'
import { BALANCE, type PowerUp, type Vec2 } from '../../core'
import type { Highlight } from '../../core/clips'
import { framingZoom, type ClipWindow } from '../../core/clips'
import { bankActive, targetPoint } from '../../core/powers'
import { itemById } from '../../core/shop'
import { AIM_UNIT, TICK_HZ, type LevelSim, type LogRecord, type SimEvent } from '../../core/sim'
import type { Audio } from '../../audio'
import { t } from '../../i18n'
import { tv } from '../../i18n/variety'
import { getEquippedSkin } from '../../profile'
import { BossView } from '../BossView'
import { ChainView } from '../ChainView'
import { shooterLook } from '../characters/shooterTextures'
import { applyCosmetics } from '../cosmetics'
import { Fx, reducedMotion } from '../Fx'
import { HeroView } from '../heroView'
import { Juice } from '../juice/Juice'
import { emitJuice } from '../juice/events'
import { layoutOf, type Layout } from '../layout'
import { LockView } from '../LockView'
import { animateMarbles } from '../marbles/animate'
import { buildScenery, sceneryTrack } from '../scenery'
import { Shooter } from '../Shooter'
import { fitBoard, screenTrack, toScreen, type ViewXf } from '../simView'
import { createAllTextures, drawTrackTexture, TEX } from '../textures'
import { levelTheme, type Theme } from '../theme'
import type { ClipAudio } from './clipAudio'

const TICK_MS = 1000 / TICK_HZ
const MAX_STEPS = 8

export interface ClipJob {
  sim: LevelSim
  records: readonly LogRecord[]
  /** Index of the first record not applied yet. */
  next: number
  window: ClipWindow
  highlight: Highlight
  aim: ReadonlyArray<[number, number, number]>
  audio: ClipAudio
  /** Most zoom towards the action (1 = none). */
  maxZoom: number
  /** Called once the picture is built (recording may start). */
  onReady: () => void
}

/** What the composition overlays read each frame. */
export interface ClipHud {
  score: number
  combo: { n: number; at: number } | null
  banner: { text: string; at: number } | null
  /** The footage is over (window end, or the attempt ended). */
  ended: boolean
  /** `performance.now()` when it ended. */
  endedAt: number
}

export class ClipScene extends Phaser.Scene {
  job!: ClipJob
  readonly hud: ClipHud = { score: 0, combo: null, banner: null, ended: false, endedAt: 0 }
  private l!: Layout
  private xf!: ViewXf
  private theme!: Theme
  private views: ChainView[] = []
  private lockViews: LockView[] = []
  private fx!: Fx
  private shooter!: Shooter
  private heroView: HeroView | null = null
  private bossView: BossView | null = null
  private coins = new Map<number, Phaser.GameObjects.Image>()
  private acc = 0
  private ready = false
  private frame = { zoom: 1, x: 0, y: 0 }
  private focus: Vec2 = { x: 0, y: 0 }
  private reduced = false

  constructor() {
    super('clip')
  }

  init(job: ClipJob): void {
    this.job = job
  }

  private get sim(): LevelSim {
    return this.job.sim
  }

  create(): void {
    const sim = this.sim
    this.reduced = reducedMotion()
    this.l = layoutOf(this)
    const l = this.l
    const level = sim.params.level
    this.theme = levelTheme(sceneryTrack(level), level)
    const skinId = sim.params.hero ? `char_${sim.params.hero}` : getEquippedSkin()
    const skin = skinId ? itemById(skinId) : undefined
    const frogColor = skin?.color ?? this.theme.frog
    createAllTextures(this, { ...this.theme, frog: frogColor })
    buildScenery(this, l, level)

    this.xf = fitBoard(l, sim.params.squash32)
    const s = this.xf.s
    const spacing = BALANCE.spacing * s
    const paths = sim.tracks.map((tr) => screenTrack(this.xf, tr.points))
    for (const tr of paths) {
      const key = drawTrackTexture(this, tr.points, spacing, l.w, l.h, this.theme)
      this.add.image(0, 0, key).setOrigin(0).setDepth(4)
    }
    this.fx = new Fx(this, spacing)
    new Juice(this, spacing)
    this.views = sim.chain.chains.map((c, i) => new ChainView(this, c, spacing, paths[i].geometry, s))
    this.lockViews = sim.chain.chains.map((c, i) => new LockView(this, c, spacing, paths[i].geometry, s))
    for (const tr of paths) this.endpoints(tr.points, spacing)

    if (sim.boss) {
      const size = spacing * 3
      const bx = sim.spec.rules.twin ? l.play.cx : l.w - l.safeRight - size * 1.1
      this.bossView = new BossView(this, bx, l.hudTop + size * 0.85, size, l.ui)
      this.bossView.setHp(sim.boss.hp / sim.boss.maxHp)
    }

    const look = shooterLook(this, skin, frogColor)
    const frogAt = toScreen(this.xf, sim.frog)
    this.shooter = new Shooter(this, this.fx, frogAt.x, frogAt.y, spacing, { current: sim.currentColor, next: sim.nextColor }, look.key)
    if (look.aura !== undefined) this.shooter.addAura(look.aura)
    this.shooter.setBlink(look.blinkKey)
    applyCosmetics(this, this.shooter)
    animateMarbles(this)
    for (const c of sim.coins) this.addCoin(c.id, c.x, c.y)
    if (sim.params.boosters.aimLine || sim.freeHelp) this.shooter.enableAimLine()

    this.heroView = new HeroView(
      {
        scene: this,
        layout: l,
        shooter: this.shooter,
        fx: this.fx,
        // The clip's own engine (recorded, never played aloud).
        audio: this.job.audio as unknown as Audio,
        reduced: this.reduced,
        spacing,
        scale: s,
        scr: (p) => this.scr(p),
        field: () => {
          const b = this.sim.bounds
          const a = this.scr({ x: b.x0, y: b.y0 })
          const c = this.scr({ x: b.x1, y: b.y1 })
          return { x0: Math.min(a.x, c.x), y0: Math.min(a.y, c.y), x1: Math.max(a.x, c.x), y1: Math.max(a.y, c.y) }
        },
        angleAt: (track, d) => {
          const p0 = this.scr(this.sim.paths[track].pointAt(d))
          const p1 = this.scr(this.sim.paths[track].pointAt(d + 1))
          return Math.atan2(p1.y - p0.y, p1.x - p0.x)
        },
        cast: () => false,
        banner: (text) => this.banner(text),
      },
      sim,
      look.key,
    )
    this.shooter.decorateShot = (mod, sprite, extras, target) => this.heroView?.decorate(mod, sprite, extras, target) ?? null
    // Old events from the fast-forward are not shown.
    sim.drainEvents()
    this.focus = this.focusPoint(paths.map((p) => p.points[p.points.length - 1]))
    this.aim()
    this.hud.score = sim.levelScore
    this.ready = true
    this.job.onReady()
  }

  private scr(p: Vec2): Vec2 {
    return toScreen(this.xf, p)
  }

  /** Where the camera leans: the action; for a save, between it and the hole. */
  private focusPoint(holes: Vec2[]): Vec2 {
    const h = this.job.highlight
    const centre = { x: this.l.play.cx, y: this.l.play.cy }
    const at = h.at ? this.scr(h.at) : null
    if (h.kind === 'nearSave') {
      const hole = holes.reduce((best, p) => (at && Math.hypot(p.x - at.x, p.y - at.y) < Math.hypot(best.x - at.x, best.y - at.y) ? p : best), holes[0])
      return at ? { x: (at.x + hole.x) / 2, y: (at.y + hole.y) / 2 } : hole
    }
    if (h.kind === 'boss' && this.bossView) return { x: (centre.x + this.bossView.x) / 2, y: (centre.y + this.bossView.y) / 2 }
    return at ?? centre
  }

  private endpoints(points: Vec2[], spacing: number): void {
    const size = spacing * 2.8
    const start = points[0]
    this.add.image(start.x, start.y, TEX.hole).setDepth(5).setDisplaySize(size, size).setTint(0x5a6a8a).setAlpha(0.85)
    const end = points[points.length - 1]
    this.add.image(end.x, end.y, TEX.hole).setDepth(6).setDisplaySize(size, size)
    this.add
      .image(end.x, end.y, TEX.glow)
      .setDisplaySize(size * 0.75, size * 0.75)
      .setTint(0xff6a2a)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.45)
      .setDepth(6)
    const ring = this.add
      .image(end.x, end.y, TEX.ring)
      .setTint(0xff6a3c)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(size * 1.15, size * 1.15)
      .setAlpha(0.5)
      .setDepth(6)
    if (!this.reduced) this.tweens.add({ targets: ring, angle: 360, duration: 9000, repeat: -1 })
  }

  private addCoin(id: number, x: number, y: number): void {
    const at = this.scr({ x, y })
    const size = BALANCE.spacing * this.xf.s * 1.1
    const sprite = this.add.image(at.x, at.y, TEX.coin).setDisplaySize(size, size).setDepth(15)
    if (!this.reduced) this.tweens.add({ targets: sprite, scaleX: sprite.scaleX * 0.25, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    this.coins.set(id, sprite)
  }

  private dropCoin(id: number): void {
    this.coins.get(id)?.destroy()
    this.coins.delete(id)
  }

  private end(): void {
    if (this.hud.ended) return
    this.hud.ended = true
    this.hud.endedAt = performance.now()
  }

  private banner(text: string): void {
    this.hud.banner = { text, at: performance.now() }
  }

  /** Inputs recorded at the current tick (applied before the next step, as in play). */
  private applyInputs(): void {
    const { records } = this.job
    while (this.job.next < records.length && records[this.job.next].tick === this.sim.tick) {
      this.sim.apply(records[this.job.next++].input)
    }
  }

  /**
   * The frog follows the recorded aim: telemetry samples (~10 Hz while the
   * pointer moved) and every shot or cast. Between two aim points it holds,
   * then turns during the last 24 ticks before the next one.
   */
  private aim(): void {
    const tick = this.sim.tick
    type Point = [number, number, number]
    const at: { prev: Point | null; next: Point | null } = { prev: null, next: null }
    const consider = (p: Point): void => {
      if (p[0] <= tick) {
        if (!at.prev || p[0] >= at.prev[0]) at.prev = p
      } else if (!at.next || p[0] < at.next[0]) at.next = p
    }
    for (const s of this.job.aim) {
      consider(s)
      if (s[0] > tick) break
    }
    const { records } = this.job
    for (let i = Math.max(0, this.job.next - 6); i < records.length; i++) {
      const r = records[i]
      if (r.input.t === 'fire' || r.input.t === 'power') {
        consider([r.tick, r.input.ax, r.input.ay])
        if (r.tick > tick) break
      }
    }
    const from = at.prev ?? at.next
    if (!from) return
    let ax = from[1]
    let ay = from[2]
    const to = at.next
    if (at.prev && to) {
      const turn = Math.min(24, to[0] - from[0])
      const k = Math.min(1, Math.max(0, (tick - (to[0] - turn)) / Math.max(1, turn)))
      ax += (to[1] - ax) * k
      ay += (to[2] - ay) * k
    }
    const p = this.scr({ x: this.sim.frog.x + ax / AIM_UNIT, y: this.sim.frog.y + ay / AIM_UNIT })
    this.shooter.aimAt(p.x, p.y)
  }

  override update(_time: number, delta: number): void {
    if (!this.ready) return
    const sim = this.sim
    const w = this.job.window
    if (!this.hud.ended) {
      this.acc += Math.min(delta, 120)
      let steps = 0
      while (this.acc >= TICK_MS && steps < MAX_STEPS) {
        this.applyInputs()
        if (sim.tick >= w.to || sim.finished) {
          this.end()
          break
        }
        sim.step()
        this.acc -= TICK_MS
        steps++
        this.handle(sim.drainEvents())
        if (this.hud.ended) break
      }
      if (steps === MAX_STEPS) this.acc = Math.min(this.acc, TICK_MS)
    }
    this.hud.score = sim.levelScore
    const alpha = this.hud.ended ? 1 : Math.min(1, this.acc / TICK_MS)
    for (const v of this.views) v.render(alpha)
    for (const v of this.lockViews) v.render(alpha)
    this.aim()
    this.shooter.setAccuracy(sim.hasAccuracy)
    // Bank shot: no aim sight in a clip (the replay has no live pointer).
    if (bankActive(sim.hero, sim.tick)) this.shooter.bankSight = null
    this.shooter.update(Math.min(delta / 1000, 0.05))
    this.shooter.renderProjectiles(
      sim.projectiles.map((p) => ({
        id: p.id,
        color: p.color,
        at: this.scr({ x: p.px + (p.x - p.px) * alpha, y: p.py + (p.y - p.py) * alpha }),
        mod: p.mod,
        target: () => {
          if (!p.lock) return null
          const to = targetPoint(sim.powerBoard(), p.lock.track, p.lock.id)
          return to ? this.scr(to) : null
        },
      })),
    )
    this.heroView?.update()
    this.job.audio.music.setIntensity(Math.max(0, (sim.chain.progress - 0.35) / 0.65))
    this.frameCamera()
  }

  /**
   * Push-in towards the action. Composes with Juice's own camera offsets
   * (both add their change to what the camera already has).
   */
  private frameCamera(): void {
    const cam = this.cameras.main
    const w = this.job.window
    const z = framingZoom(w, this.sim.tick, this.job.maxZoom)
    const W = this.l.w
    const H = this.l.h
    const k = this.job.maxZoom > 1 ? (z - 1) / (this.job.maxZoom - 1) : 0
    const limX = W / 2 - W / (2 * z)
    const limY = H / 2 - H / (2 * z)
    const ox = Phaser.Math.Clamp((this.focus.x - W / 2) * k, -limX, limX)
    const oy = Phaser.Math.Clamp((this.focus.y - H / 2) * k, -limY, limY)
    cam.setZoom((cam.zoom / this.frame.zoom) * z)
    cam.scrollX += ox - this.frame.x
    cam.scrollY += oy - this.frame.y
    this.frame = { zoom: z, x: ox, y: oy }
  }

  private handle(events: SimEvent[]): void {
    const ui = this.l.ui
    const sim = this.sim
    const audio = this.job.audio
    for (const ev of events) {
      if (this.heroView?.handle(ev)) continue
      switch (ev.e) {
        case 'match': {
          const at = this.scr(ev.at)
          this.fx.matchExplosion(ev.points.map((p) => this.scr(p)), ev.color, ev.combo)
          this.fx.popup(at.x, at.y, `+${ev.gain}`, ev.color, (28 + ev.combo * 4) * ui)
          emitJuice(this, { type: 'match', x: at.x, y: at.y, color: ev.color, combo: ev.combo, count: ev.count })
          if (ev.combo >= 2) this.hud.combo = { n: ev.combo, at: performance.now() }
          audio.matchFeedback(ev.combo, ev.count)
          break
        }
        case 'bomb': {
          const at = this.scr(ev.at)
          this.fx.matchExplosion(ev.points.map((p) => this.scr(p)), ev.color, 3)
          this.fx.popup(at.x, at.y, `+${ev.gain}`, 0xffffff, 30 * ui)
          emitJuice(this, { type: 'match', x: at.x, y: at.y, color: ev.color, combo: 3, count: ev.points.length })
          audio.sfx.match(3, ev.points.length)
          break
        }
        case 'lightning': {
          const at = this.scr(ev.at)
          this.fx.lightning(at, ev.points.map((p) => this.scr(p)), ev.color)
          this.fx.popup(at.x, at.y, `+${ev.gain}`, 0xffffff, 30 * ui)
          audio.sfx.stinger(3)
          break
        }
        case 'golden': {
          const at = this.scr(ev.at)
          this.fx.shockRing(at.x, at.y, 0xf5c531, 2.2)
          audio.sfx.stinger(4)
          break
        }
        case 'crack': {
          const at = this.scr(ev.at)
          this.fx.impactSparks(at.x, at.y, ev.freed ? 0xdff6ff : 0xbfb8ae)
          break
        }
        case 'power': {
          const label: Record<PowerUp, string> = {
            bomb: t('powerBomb'),
            slow: t('powerSlow'),
            backwards: t('powerBackwards'),
            accuracy: t('powerAccuracy'),
            lightning: t('powerLightning'),
          }
          const at = this.scr(ev.at)
          this.fx.shockRing(at.x, at.y, 0xffffff, 1.6)
          this.banner(label[ev.power])
          audio.sfx.stinger(3)
          break
        }
        case 'streak':
          this.banner(`${t('streak')} x${ev.streak}  +${ev.bonus}`)
          break
        case 'insert': {
          const at = this.scr(ev.at)
          this.views[0].popAt(at.x, at.y, ev.color)
          this.fx.impactSparks(at.x, at.y, ev.color)
          emitJuice(this, { type: 'hit', x: at.x, y: at.y, color: ev.color, fromX: this.shooter.x, fromY: this.shooter.y })
          const ids = sim.chain.neighborIds(ev.ballId, 3)
          for (const v of this.views) v.ripple(ids)
          audio.sfx.impact()
          if (ev.gaps > 0) {
            this.fx.popup(at.x, at.y - BALANCE.spacing * this.xf.s, `${t('gapShot')} +${ev.gapBonus}`, 0x7ad6ff, 26 * ui)
            audio.sfx.stinger(2)
          }
          break
        }
        case 'fire':
          this.shooter.fired(sim.currentColor, sim.nextColor)
          audio.sfx.shoot()
          break
        case 'swap':
          this.shooter.swapped(sim.currentColor, sim.nextColor)
          audio.sfx.swap()
          break
        case 'coinSpawn':
          this.addCoin(ev.id, ev.x, ev.y)
          break
        case 'coinTaken': {
          const at = this.scr(ev)
          this.fx.popup(at.x, at.y, `+${ev.gain}`, 0xf5c531, 30 * ui)
          this.fx.shockRing(at.x, at.y, 0xf5c531, 0.8)
          audio.sfx.coin(0)
          this.dropCoin(ev.id)
          break
        }
        case 'coinGone':
          this.dropCoin(ev.id)
          break
        case 'extraLife':
          this.banner(t('extraLife'))
          break
        case 'lastBalls':
          this.banner(t('lastBalls'))
          break
        case 'bossHit':
          this.bossView?.setHp(ev.hp / ev.max)
          this.bossView?.hit()
          break
        case 'bossDead':
          this.bossView?.die()
          if (ev.points.length > 0) this.fx.matchExplosion(ev.points.map((p) => this.scr(p)), ev.color, 4)
          this.banner(tv('bossDefeated'))
          audio.sfx.win()
          if (!this.reduced) this.cameras.main.shake(400, 0.012)
          break
        case 'bossAttack':
          if (ev.kind === 'petrify') this.bossView?.strike(ev.hits.map((p) => this.scr(p)))
          else this.bossView?.strike([], 0xe5484d)
          audio.sfx.danger()
          break
        case 'win':
          emitJuice(this, { type: 'win', x: this.l.play.cx, y: this.l.play.cy })
          audio.sfx.win()
          this.banner(`${t('levelBonus')} +${ev.bonus}`)
          break
        case 'lifeLost':
        case 'gameOver':
        case 'attempt':
          // The clip is about this attempt; a lost life ends the footage.
          this.end()
          return
        default:
          break
      }
    }
  }
}
