/**
 * Hero powers on screen. The rules run inside the simulation (LevelSim
 * calls src/core/powers); this view only reads the sim's power runtime for
 * the badge, turns the sim's power events into visuals and sound, and
 * turns a badge tap into a logged POWER input. Nothing here changes play.
 */
import type Phaser from 'phaser'
import type { Audio } from '../audio'
import type { ShopItem, Vec2 } from '../core'
import { TICK_HZ, armedShots, canCast, isCharged, meterFraction, timedLeft, type PowerCast, type PowerEffect, type PowerId, type ShotMod } from '../core/powers'
import type { LevelSim, SimEvent } from '../core/sim'
import { shopT } from '../i18n/shop'
import type { Fx } from './Fx'
import type { Layout } from './layout'
import { POWER_COLOR, PowerFx, type HeroRef } from './powerFx'
import { PowerHud } from './PowerHud'
import type { Shooter } from './Shooter'

export interface HeroViewHost {
  scene: Phaser.Scene
  layout: Layout
  shooter: Shooter
  fx: Fx
  audio: Audio
  reduced: boolean
  spacing: number
  /** Simulation → screen. */
  scr(p: Vec2): Vec2
  /** Screen scale of one canonical px. */
  scale: number
  /** Screen rectangle of the play field (bank shot walls). */
  field(): { x0: number; y0: number; x1: number; y1: number }
  /** Track tangent angle (screen) at a marble, for chomp / dam visuals. */
  angleAt(track: number, d: number): number
  /** Sends the POWER input (aimed where the player aims); false when refused. */
  cast(): boolean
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

export class HeroView {
  readonly color: number
  private readonly vis: PowerFx
  private readonly hud: PowerHud
  private wasCharged: boolean

  constructor(
    private readonly host: HeroViewHost,
    private readonly sim: LevelSim,
    portrait: string,
  ) {
    const rt = sim.hero
    this.color = POWER_COLOR[rt.id]
    this.vis = new PowerFx(host.scene, host.fx, host.spacing, host.reduced)
    const s = host.shooter
    this.hud = new PowerHud(
      host.scene,
      host.layout,
      portrait,
      this.color,
      shopT(`power_${rt.id}`),
      rt.id === 'stash',
      { x: s.x, y: s.y, size: s.body.displayWidth },
      () => this.tap(),
    )
    this.wasCharged = isCharged(rt)
    this.update()
  }

  /** A pointer at (x, y) belongs to the power badge. */
  hitsBadge(x: number, y: number): boolean {
    return this.hud.hits(x, y)
  }

  /** Badge tap or E / Q. */
  tap(): void {
    if (!this.host.cast()) this.host.audio.sfx.uiClick()
  }

  /** Per frame: the badge follows the sim's meter and timers. */
  update(): void {
    const rt = this.sim.hero
    const charged = isCharged(rt)
    if (charged && !this.wasCharged) {
      this.host.banner(shopT('powerReady'))
      this.host.audio.sfx.powerReady()
    }
    this.wasCharged = charged
    this.hud.draw({
      meter: meterFraction(rt),
      ready: canCast(rt) && this.sim.canAct,
      timed: timedLeft(rt, this.sim.tick),
      armed: armedShots(rt),
      stash: rt.stash,
      upcoming: this.sim.foresight,
    })
  }

  private heroRef(): HeroRef {
    const s = this.host.shooter
    return { x: s.x, y: s.y, body: s.body, mouth: () => s.mouth, color: this.color }
  }

  private ms(ticks: number): number {
    return (ticks * 1000) / TICK_HZ
  }

  /** Dresses a power shot; returns a per-frame painter (see Shooter). */
  decorate(mod: ShotMod, sprite: Phaser.GameObjects.Image, extras: Phaser.GameObjects.GameObject[], target: () => Vec2 | null) {
    if (mod === 'lock') return this.vis.reticle(sprite, extras, target)
    return this.vis.decorate(mod, sprite, extras)
  }

  /** Sim events about powers → visuals and sound. Returns true when handled. */
  handle(ev: SimEvent): boolean {
    switch (ev.e) {
      case 'heroCast':
        this.onCast(ev.cast, ev.balls)
        return true
      case 'heroPop': {
        const pts = ev.points.map((p) => this.host.scr(p))
        pts.forEach((at, i) => this.vis.popStyle(ev.by, at, ev.colors[i]))
        this.host.fx.matchExplosion(pts, ev.colors[0], 2)
        const mid = pts[Math.floor(pts.length / 2)]
        if (mid) this.host.fx.popup(mid.x, mid.y, `+${ev.gain}`, 0xffffff, 30 * this.host.layout.ui)
        this.host.audio.matchFeedback(2, pts.length)
        return true
      }
      case 'heroImpact': {
        const at = this.host.scr(ev.at)
        if (ev.mod === 'bomb') this.vis.explosion(at)
        else if (ev.mod === 'fire') this.vis.fireBurst(at)
        else if (ev.mod === 'venom') this.vis.venomSplash(at)
        else if (ev.mod === 'wild') this.host.fx.shockRing(at.x, at.y, 0xffffff, 1.4)
        return true
      }
      case 'pierce': {
        const at = this.host.scr(ev.at)
        this.vis.pierce(at.x, at.y)
        this.host.audio.sfx.impact()
        return true
      }
      case 'bounce': {
        const at = this.host.scr(ev.at)
        this.host.fx.shockRing(at.x, at.y, 0x9fe7ff, 0.45)
        return true
      }
      case 'coinTaken':
        if (!ev.byHero) return false
        this.vis.coinGrab(this.host.scr(ev), this.heroRef())
        return false
      default:
        return false
    }
  }

  private onCast(cast: PowerCast, balls: Array<{ id: number; x: number; y: number; color: number }>): void {
    const before = new Map(balls.map((b) => [b.id, this.host.scr(b)]))
    const hero = this.heroRef()
    const l = this.host.layout
    const rt = this.sim.hero
    const mouth = this.host.shooter.mouth
    if (cast.paid) {
      this.vis.heroCast(hero, cast.id)
      this.vis.shout(`${shopT(`power_${cast.id}`).toUpperCase()}!`, this.color, l.w / 2, l.hudTop + (l.h - l.hudTop) * 0.28, 46 * l.ui)
      this.host.audio.sfx.powerCast()
      const voice = VOICE[cast.id]
      if (voice) this.host.audio.voice.say(voice, 1)
    }
    const popAt = (e: PowerEffect): Vec2[] =>
      e.kind === 'pop' ? e.ids.map((id) => before.get(id)).filter((p): p is Vec2 => !!p) : []
    const target = cast.target ? this.host.scr(cast.target) : undefined
    const field = this.host.field()
    switch (cast.id) {
      case 'colorPick':
      case 'riddle':
        if (cast.color !== undefined) this.vis.colorBeam(hero, target, cast.color)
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
        if (t?.kind === 'pop' && target) this.vis.chomp(target, this.trackAngle(t.track, t.ids[0]))
        break
      }
      case 'roar':
        this.vis.roar(hero)
        this.vis.pushGlow([...before.values()], 0xffc23a)
        break
      case 'judgement':
        this.vis.judgement(hero, l.w, l.h)
        this.vis.pushGlow([...before.values()], 0xffd24a)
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
        const reach = far ? Math.hypot(far.x - mouth.x, far.y - mouth.y) : (field.y1 - field.y0) * 0.5
        const aim = target ?? far ?? { x: mouth.x, y: mouth.y - 1 }
        this.vis.fireBreath(mouth, Math.atan2(aim.y - mouth.y, aim.x - mouth.x), reach, Math.max(800, last ? this.ms(last.at - cast.tick) + 250 : 0))
        break
      }
      case 'sandstorm': {
        this.vis.sandstorm(l.w, l.h, this.ms(rt.durationTicks))
        const rc = cast.effects.find((e) => e.kind === 'recolor')
        if (rc?.kind === 'recolor') this.vis.recolor(rc.ids.map((id) => before.get(id)).filter((p): p is Vec2 => !!p), rc.color)
        break
      }
    }
  }

  /** Lead marble of every chain, with the track direction there. */
  private fronts(): Array<{ at: Vec2; angle: number }> {
    const out: Array<{ at: Vec2; angle: number }> = []
    this.sim.chain.chains.forEach((c, i) => {
      const lead = c.segments[0]?.balls[0]
      if (!lead || lead.d < 0) return
      const d = lead.d + this.sim.cfg.spacing * 0.95
      out.push({ at: this.host.scr(this.sim.paths[i].pointAt(d)), angle: this.host.angleAt(i, d) })
    })
    return out
  }

  private trackAngle(track: number, id: number | undefined): number {
    for (const seg of this.sim.chain.chains[track]?.segments ?? []) {
      const b = seg.balls.find((x) => x.id === id)
      if (b) return this.host.angleAt(track, b.d)
    }
    return 0
  }
}

/** The hero's shop item for a sim hero id (portrait, look). */
export function heroItemId(hero: string | null): string | undefined {
  return hero ? `char_${hero}` : undefined
}

export type { ShopItem }
