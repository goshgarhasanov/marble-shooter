/**
 * Hero powers in the Phaser scene: the bridge between the pure rules
 * (src/core/powers) and GameScene. It keeps a 60 Hz tick counter, builds
 * the read-only board view, applies the effects the rules return to the
 * chains and the shooter, and plays the visuals (powerFx) and the HUD.
 *
 * The replay sim will call the same rules directly; nothing here decides
 * gameplay on its own.
 */
import Phaser from 'phaser'
import type { Audio } from '../audio'
import type { Ball, ChainSet, GameConfig, HitResult, Polyline, Rng, ShopItem, Vec2 } from '../core'
import {
  ColorQueue,
  TICK_HZ,
  TUNING,
  addPops,
  armedShots,
  bankActive,
  canCast,
  castPower,
  foresightActive,
  isCharged,
  lockTarget,
  magnetActive,
  marchFactorAt,
  meterFraction,
  onFire,
  powersFor,
  reloadScale,
  resolveImpact,
  riddleColor,
  shotSpeedScale,
  stepPowers,
  targetPoint,
  timedLeft,
  type PowerBoard,
  type PowerCast,
  type PowerEffect,
  type PowerId,
  type PowerRuntime,
  type ShotMod,
} from '../core/powers'
import { shopT } from '../i18n/shop'
import type { Fx } from './Fx'
import type { Layout } from './layout'
import { POWER_COLOR, PowerFx, type HeroRef } from './powerFx'
import { PowerHud } from './PowerHud'
import type { Shooter, ShooterPowers } from './Shooter'

/** What the scene lends the powers. */
export interface HeroHost {
  scene: Phaser.Scene
  chain: ChainSet
  paths: Polyline[]
  cfg: GameConfig
  layout: Layout
  shooter: Shooter
  fx: Fx
  audio: Audio
  rng: Rng
  reduced: boolean
  /** Marbles in the level (the meter scales with the level). */
  levelBalls: number
  /** Where the player aims now (world). */
  aim(): Vec2
  /** Play is running (not paused, not finished). */
  live(): boolean
  /** Marbles a power removed: score them, hurt the boss, count them. */
  onPowerPop(balls: Ball[], at: Vec2[], by: PowerId): void
  /** Collects every path coin; returns where they were. */
  grabCoins(): Vec2[]
  banner(text: string): void
}

/** English voice callouts (the announcer stays English, see TECHNICAL.md). */
const VOICE: Partial<Record<PowerId, string>> = {
  roar: 'Roar',
  judgement: 'Judgement',
  sandstorm: 'Sandstorm',
  chomp: 'Chomp',
  fireBreath: 'Fire',
  dam: 'Freeze',
  colorPurge: 'Purge',
}

export class HeroPowers implements ShooterPowers {
  readonly rt: PowerRuntime
  readonly color: number
  private tick = 0
  private acc = 0
  private readonly queue: ColorQueue
  private readonly vis: PowerFx
  private readonly hud: PowerHud
  private wasCharged = false

  constructor(
    private readonly host: HeroHost,
    item: ShopItem | undefined,
    portrait: string,
    carry?: { rt: PowerRuntime; tick: number },
  ) {
    this.rt = carry?.rt ?? powersFor(item?.character, host.levelBalls)
    this.tick = carry?.tick ?? 0
    this.color = POWER_COLOR[this.rt.id]
    // Shooter colours from a seeded queue: Foresight shows what really comes.
    this.queue = new ColorQueue(host.rng)
    host.shooter.colorSource = (active) => this.queue.next(active)
    host.shooter.powers = this

    this.vis = new PowerFx(host.scene, host.fx, host.cfg.spacing, host.reduced)
    const s = host.shooter
    this.hud = new PowerHud(
      host.scene,
      host.layout,
      portrait,
      this.color,
      shopT(`power_${this.rt.id}`),
      this.rt.id === 'stash',
      { x: s.x, y: s.y, size: s.body.displayWidth },
      () => this.cast(),
    )
    this.wasCharged = isCharged(this.rt)
    this.refreshHud()
  }

  get uses(): number {
    return this.rt.uses
  }

  /** Saved across a scene rebuild (resize). */
  snapshot(): { rt: PowerRuntime; tick: number } {
    return { rt: this.rt, tick: this.tick }
  }

  /** A pointer at (x, y) belongs to the power badge. */
  hitsBadge(x: number, y: number): boolean {
    return this.hud.hits(x, y)
  }

  // ------------------------------------------------------------ board

  board(): PowerBoard {
    const { chain, paths, cfg, shooter, layout } = this.host
    return {
      tracks: chain.chains.map((c, i) => ({
        segments: c.segments,
        length: paths[i].length,
        pointAt: (d: number) => paths[i].pointAt(d),
      })),
      spacing: cfg.spacing,
      shooter: { x: shooter.x, y: shooter.y },
      loaded: shooter.currentColor,
      next: shooter.nextColor,
      bounds: { x0: 0, y0: 0, x1: layout.w, y1: layout.h },
    }
  }

  private heroRef(): HeroRef {
    const s = this.host.shooter
    return { x: s.x, y: s.y, body: s.body, mouth: () => s.mouth, color: this.color }
  }

  // ------------------------------------------------------------ charge

  /** The player popped marbles (not a power): fill the meter. */
  charge(count: number, combo: number): void {
    addPops(this.rt, count, combo)
    this.refreshHud()
  }

  // ------------------------------------------------------------ per frame

  /** Advances the power clock and applies due effects. Call before chain.update. */
  update(dt: number): void {
    this.acc += dt * TICK_HZ
    while (this.acc >= 1) {
      this.acc -= 1
      this.tick++
      for (const e of stepPowers(this.rt, this.tick)) this.apply(e)
    }
    const factor = marchFactorAt(this.rt, this.tick)
    for (const c of this.host.chain.chains) c.marchScale = factor

    // Riddle: the mouth colour follows whatever the aim touches.
    if (this.rt.riddleShots > 0) {
      const c = riddleColor(this.board(), this.host.aim())
      if (c !== null && c !== this.host.shooter.currentColor) this.host.shooter.setLoaded(c)
    }
    // Pickpocket's magnet: coins fly in the moment they appear.
    if (magnetActive(this.rt, this.tick)) {
      for (const at of this.host.grabCoins()) this.vis.coinGrab(at, this.heroRef())
    }
    this.refreshHud()
  }

  private refreshHud(): void {
    const charged = isCharged(this.rt)
    if (charged && !this.wasCharged) {
      this.host.banner(shopT('powerReady'))
      this.host.audio.sfx.powerReady()
    }
    this.wasCharged = charged
    const upcoming = foresightActive(this.rt, this.tick)
      ? this.queue.peek(TUNING.foresightCount, this.host.chain.activeColors())
      : []
    this.hud.draw({
      meter: meterFraction(this.rt),
      ready: canCast(this.rt),
      timed: timedLeft(this.rt, this.tick),
      armed: armedShots(this.rt),
      stash: this.rt.stash,
      upcoming,
    })
  }

  // ------------------------------------------------------------ cast

  /** The POWER input (badge tap or E). */
  cast(): PowerCast | null {
    if (!this.host.live()) return null
    const board = this.board()
    const aim = this.host.aim()
    // Visual inputs that the effects are about to change.
    const before = this.snapshotPositions()
    const cast = castPower(this.rt, this.tick, board, aim, this.host.rng)
    if (!cast) {
      this.host.audio.sfx.uiClick()
      return null
    }
    const hero = this.heroRef()
    if (cast.paid) {
      this.vis.heroCast(hero, cast.id)
      const l = this.host.layout
      this.vis.shout(`${shopT(`power_${cast.id}`).toUpperCase()}!`, this.color, l.w / 2, l.hudTop + (l.h - l.hudTop) * 0.28, 46 * l.ui)
      this.host.audio.sfx.powerCast()
      const voice = VOICE[cast.id]
      if (voice) this.host.audio.voice.say(voice, 1)
    }
    this.castVisual(cast, before)
    for (const e of cast.effects) this.apply(e)
    this.refreshHud()
    return cast
  }

  private snapshotPositions(): Map<number, { at: Vec2; color: number }> {
    const out = new Map<number, { at: Vec2; color: number }>()
    for (const c of this.host.chain.chains) c.forEachBall((b, p) => out.set(b.id, { at: p, color: b.color }))
    return out
  }

  private ms(ticks: number): number {
    return (ticks * 1000) / TICK_HZ
  }

  private castVisual(cast: PowerCast, before: Map<number, { at: Vec2; color: number }>): void {
    const hero = this.heroRef()
    const l = this.host.layout
    const rt = this.rt
    const mouth = this.host.shooter.mouth
    const popAt = (e: PowerEffect): Vec2[] =>
      e.kind === 'pop' ? e.ids.map((id) => before.get(id)?.at).filter((p): p is Vec2 => !!p) : []
    switch (cast.id) {
      case 'colorPick':
      case 'riddle':
        if (cast.color !== undefined) this.vis.colorBeam(hero, cast.target, cast.color)
        break
      case 'slowdown':
        this.vis.slowdown(hero, this.ms(rt.durationTicks))
        break
      case 'dam':
        this.vis.dam(this.fronts(), this.ms(rt.durationTicks))
        break
      case 'bankShot':
        this.vis.bankShot(l.w, l.h, this.ms(rt.durationTicks))
        break
      case 'rapidFire':
        this.vis.rapidFire(hero, this.ms(rt.durationTicks))
        break
      case 'foresight':
        this.vis.foresight(hero)
        break
      case 'pickpocket':
        this.vis.pickpocket(hero, this.ms(rt.magnetUntil - cast.tick))
        break
      case 'stash': {
        const slot = this.hud.slotPoint
        const store = cast.effects.some((e) => e.kind === 'stash' && e.action === 'store')
        if (cast.color !== undefined) this.vis.stash(store ? mouth : slot, store ? slot : mouth, cast.color)
        if (store) this.host.banner(shopT('powerStashed'))
        break
      }
      case 'doubleShot':
        this.vis.ink(mouth)
        this.host.banner(shopT('powerArmed'))
        break
      case 'wildcard':
      case 'venom':
      case 'bombMarble':
      case 'pounce':
      case 'lockOn':
      case 'fireShot':
        this.host.fx.shockRing(mouth.x, mouth.y, this.color, 1.2)
        this.host.banner(shopT('powerArmed'))
        break
      case 'chomp': {
        const t = cast.scheduled[0]?.effect
        if (t?.kind === 'pop' && cast.target) this.vis.chomp(cast.target, this.angleAt(t.track, t.ids[0]))
        break
      }
      case 'roar':
        this.vis.roar(hero)
        this.vis.pushGlow([...before.values()].map((b) => b.at), 0xffc23a)
        break
      case 'judgement':
        this.vis.judgement(hero, l.w, l.h)
        this.vis.pushGlow([...before.values()].map((b) => b.at), 0xffd24a)
        break
      case 'colorPurge':
        this.vis.colorPurge(hero, cast.effects.flatMap(popAt), cast.color ?? 0xffffff)
        break
      case 'foxFire':
        cast.scheduled.forEach((s, i) => {
          const at = popAt(s.effect)[0]
          if (at) this.vis.wisp(hero, at, this.ms(s.at - cast.tick), i)
        })
        break
      case 'fireBreath': {
        const last = cast.scheduled[cast.scheduled.length - 1]
        const far = last ? popAt(last.effect)[0] : undefined
        const reach = far ? Math.hypot(far.x - mouth.x, far.y - mouth.y) : l.h * 0.5
        const aim = this.host.aim()
        this.vis.fireBreath(mouth, Math.atan2(aim.y - mouth.y, aim.x - mouth.x), reach, Math.max(800, last ? this.ms(last.at - cast.tick) + 250 : 0))
        break
      }
      case 'sandstorm': {
        this.vis.sandstorm(l.w, l.h, this.ms(rt.durationTicks))
        const rc = cast.effects.find((e) => e.kind === 'recolor')
        if (rc?.kind === 'recolor') this.vis.recolor(rc.ids.map((id) => before.get(id)?.at).filter((p): p is Vec2 => !!p), rc.color)
        break
      }
    }
  }

  /** Lead marble of every chain, with the track direction there. */
  private fronts(): Array<{ at: Vec2; angle: number }> {
    const out: Array<{ at: Vec2; angle: number }> = []
    this.host.chain.chains.forEach((c, i) => {
      const lead = c.segments[0]?.balls[0]
      if (!lead || lead.d < 0) return
      const path = this.host.paths[i]
      const d = lead.d + this.host.cfg.spacing * 0.95
      const t = path.tangentAt(d)
      out.push({ at: path.pointAt(d), angle: Math.atan2(t.y, t.x) })
    })
    return out
  }

  private angleAt(track: number, id: number | undefined): number {
    const c = this.host.chain.chains[track]
    for (const seg of c?.segments ?? []) {
      const b = seg.balls.find((x) => x.id === id)
      if (b) {
        const t = this.host.paths[track].tangentAt(b.d)
        return Math.atan2(t.y, t.x)
      }
    }
    return 0
  }

  // ------------------------------------------------------------ effects

  private apply(e: PowerEffect): void {
    const { chain, shooter } = this.host
    switch (e.kind) {
      case 'pop': {
        const c = chain.chains[e.track]
        if (!c) return
        const at: Vec2[] = []
        const want = new Set(e.ids)
        c.forEachBall((b, p) => {
          if (want.has(b.id)) at.push(p)
        })
        const removed = c.removeIds(e.ids)
        if (removed.length === 0) return
        removed.forEach((b, i) => at[i] && this.vis.popStyle(e.by, at[i], b.color))
        this.host.fx.matchExplosion(at, removed[0].color, 2)
        this.host.onPowerPop(removed, at, e.by)
        return
      }
      case 'recolor': {
        const want = new Set(e.ids)
        for (const seg of chain.chains[e.track]?.segments ?? []) for (const b of seg.balls) if (want.has(b.id)) b.color = e.color
        return
      }
      case 'push':
        chain.chains[e.track]?.pushBack(e.distance, e.pauseTicks / TICK_HZ)
        return
      case 'load':
        shooter.setLoaded(e.color)
        return
      case 'stash':
        if (e.action === 'store') shooter.advance()
        else {
          shooter.setNext(shooter.currentColor)
          shooter.setLoaded(e.color)
        }
        return
      case 'grabCoins':
        for (const at of this.host.grabCoins()) this.vis.coinGrab(at, this.heroRef())
        return
    }
  }

  // ------------------------------------------------------------ ShooterPowers

  takeMod(): ShotMod | null {
    const mod = onFire(this.rt)
    this.refreshHud()
    return mod
  }

  reloadScale(): number {
    return reloadScale(this.rt, this.tick)
  }

  speedScale(): number {
    return shotSpeedScale(this.rt, this.tick)
  }

  bounces(): number {
    return bankActive(this.rt, this.tick) ? TUNING.bankBounces : 0
  }

  lockOn(color: number): { track: number; id: number } | null {
    const t = lockTarget(this.board(), color)
    return t ? { track: t.track, id: t.id } : null
  }

  targetPoint(track: number, id: number): Vec2 | null {
    return targetPoint(this.board(), track, id)
  }

  ballOf(hit: HitResult): Ball | undefined {
    return this.host.chain.chains[hit.track ?? 0]?.segments[hit.segIndex]?.balls[hit.ballIndex]
  }

  impact(mod: ShotMod, hit: HitResult, color: number): number | null {
    const board = this.board()
    const struck = this.ballOf(hit)
    const at = struck ? this.host.paths[hit.track ?? 0].pointAt(struck.d) : null
    const imp = resolveImpact(mod, board, { track: hit.track ?? 0, segIndex: hit.segIndex, ballIndex: hit.ballIndex, side: hit.side }, color, this.rt.magnitude)
    if (at) {
      if (mod === 'bomb') this.vis.explosion(at)
      else if (mod === 'fire') this.vis.fireBurst(at)
      else if (mod === 'venom') this.vis.venomSplash(at)
      else if (mod === 'wild') this.host.fx.shockRing(at.x, at.y, 0xffffff, 1.4)
    }
    for (const e of imp.effects) this.apply(e)
    return imp.insertColor
  }

  decorate(
    mod: ShotMod,
    sprite: Phaser.GameObjects.Image,
    extras: Phaser.GameObjects.GameObject[],
    target: () => Vec2 | null,
  ): ((x: number, y: number) => void) | null {
    if (mod === 'lock') return this.vis.reticle(sprite, extras, target)
    return this.vis.decorate(mod, sprite, extras)
  }

  onPierce(x: number, y: number): void {
    this.vis.pierce(x, y)
    this.host.audio.sfx.impact()
  }
}
