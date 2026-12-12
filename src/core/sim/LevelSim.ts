/**
 * The deterministic level simulation: everything that decides a result.
 *
 * Pure TypeScript — no Phaser, no DOM, no clocks, no Math.random and no
 * engine-dependent maths. It runs bit-identically in the browser (driving
 * the GameScene renderer), in Node and in the server's replay workers:
 *
 *     same params + same seed + same input log  →  same state hash
 *
 * Time is an integer tick count at a fixed 60 Hz. Space is the canonical
 * board (centre 0,0, outer radius 244 = BALANCE scale 1); the screen only
 * scales the picture. All randomness comes from named sfc32 streams of
 * the run seed (./rng.ts). Inputs are applied between ticks and are the
 * only way the outside world changes the run, so a log of
 * `(tick, input)` pairs reproduces it exactly.
 *
 * Owns: the chains (one per track), the frog (colours, cooldown, the
 * accuracy power, projectiles, gap shots, coins), the power and coin
 * schedules, scoring (meter, streaks, extra lives, the distance bonus),
 * level rules (timer, shot limit, boss), lives and attempts (a lost life
 * starts the next attempt from the same seed's chain stream) and the
 * rewarded continue / ad bomb.
 *
 * Renderers read the state and drain `events` after each step; they never
 * write to the simulation.
 */
import { BALANCE } from '../balance'
import { type Ball, Chain, type ChainEvents } from '../Chain'
import { scaledConfig, type GameConfig } from '../config'
import { RULES, levelSpec, type LevelSpec } from '../levels'
import { Boss, ChainSet, planMarbles, shotsLeft, splitPlan, timeLeft, type BossAttack } from '../mechanics'
import { GOLDEN_BONUS, nextWinStreak } from '../meta'
import type { Polyline } from '../Polyline'
import { POWER_CONFIG, POWER_UPS, type PowerUp } from '../powerups'
import { pick } from '../rng'
import type { Vec2 } from '../types'
import { buildLevelPath, buildTwinPaths, CANON_OUTER, CANON_SQUASH32, canonicalOptions, FROG_OFFSET_Y, type LevelPath } from './paths'
import { Fnv, makeStreams, type Streams } from './rng'
import { SIM_VERSION } from './version'
import {
  ColorQueue,
  TUNING,
  addPops,
  bankActive,
  canCast,
  castPower,
  foresightActive,
  lockTarget,
  magnetActive,
  marchFactorAt,
  onFire,
  powersFor,
  reloadScale,
  resolveImpact,
  riddleColor,
  shotSpeedScale,
  stepPowers,
  targetPoint,
  vSpread,
  bounce,
  type PowerBoard,
  type PowerCast,
  type PowerEffect,
  type PowerId,
  type PowerRuntime,
  type ShotMod,
} from '../powers'

/** Fixed simulation rate. Every duration in the sim is an integer tick count at this rate. */
export const TICK_HZ = 60
export const DT = 1 / TICK_HZ
/** Fire cooldown in ticks: 300 ms normally, ~110 ms with the accuracy power. */
export const FIRE_TICKS = 18
/** Fire cooldown with the accuracy power (ticks). */
export const FIRE_TICKS_FAST = 7
/** Aim vectors travel as integers in 1/8 canonical px (int16 range). */
export const AIM_UNIT = 8
/** Largest aim component that fits the log's int16 encoding. */
export const AIM_MAX = 32767
/** Ticks between a lost life and the next attempt (the old 1.5 s restart). */
export const BETWEEN_TICKS = 90
/** Deterministic cap: no run is longer than 20 minutes of play. */
export const MAX_TICKS = 72_000
/** State hashes are recorded every this many ticks (desync diagnosis). */
export const CHECKPOINT_EVERY = 300

const SECONDS = (s: number): number => Math.round(s * TICK_HZ)
const POWER_EVERY = SECONDS(POWER_CONFIG.spawnInterval)
const POWER_RETRY = SECONDS(1.5)
const FIRST_COIN = SECONDS(6.5)
const COIN_LIFE = SECONDS(9.4)
const ACCURACY_TICKS = SECONDS(POWER_CONFIG.accuracySeconds)
/** Ticks the chain may keep rolling after the last shot before "out of shots" is declared. */
const OUT_OF_SHOTS_GRACE = SECONDS(2.2)
/**
 * Hidden rubber band: each failed attempt slows the march by 6 %, at most
 * 18 % (`1 - min(ASSIST_MAX, fails * ASSIST_STEP)`). Ranked modes pin it off.
 */
const ASSIST_STEP = 0.06
const ASSIST_MAX = 0.18
/** `winStreak` (previous wins) from which a level starts with a free bomb: the third win in a row. */
const STREAK_BOMB_FROM = 2
/** Failed attempts after which the aim line is given for free (`freeHelp`, render only). */
const FREE_HELP_AFTER = 3

/** Boosters bought before the level (the server grants them on the ticket). */
export interface SimBoosters {
  startBomb: boolean
  aimLine: boolean
  extraLife: boolean
}

/**
 * Everything a run depends on besides the inputs. In server mode the
 * server issues these with the ticket (and caps what the client may ask
 * for); offline builds make them locally. Ranked modes (Daily Tomb, duels)
 * pin them: no boosters, no continue, no assist.
 */
export interface SimParams {
  level: number
  /** Run seed (uint32). */
  seed: number
  /**
   * Board aspect ×32. Always `CANON_SQUASH32`: the board is the same on
   * every screen. Kept in the wire format; the simulation ignores any other
   * value (an old client's ticket cannot change the board).
   */
  squash32: number
  /** Lives at the start of this level (carried over from the last level). */
  lives: number
  /** Session score before this level (extra lives every 12 000). */
  scoreBefore: number
  /** Next session score that grants an extra life. */
  nextLifeAt: number
  /** Failed attempts on this level so far (hidden rubber band). */
  assistFails: number
  /** Session win streak (a free bomb from the third win in a row). */
  winStreak: number
  boosters: SimBoosters
  /** This level carries the golden marble. */
  golden: boolean
  /** Rewarded continues allowed (0 or 1). */
  continues: number
  /** Rewarded "start with a bomb" allowed. */
  adBomb: boolean
  /** Hero power (src/core/powers/), null for none. */
  hero: string | null
  heroLevel: number
}

/** Offline/test defaults for `SimParams`: starting lives, no boosters, one continue. */
export function defaultParams(level: number, seed: number): SimParams {
  return {
    level,
    seed: seed >>> 0,
    squash32: CANON_SQUASH32,
    lives: BALANCE.startingLives,
    scoreBefore: 0,
    nextLifeAt: BALANCE.extraLifeEvery,
    assistFails: 0,
    winStreak: 0,
    boosters: { startBomb: false, aimLine: false, extraLife: false },
    golden: false,
    continues: 1,
    adBomb: true,
    hero: null,
    heroLevel: 1,
  }
}

/**
 * Everything the player can do. Aim vectors are integers from the frog in
 * `1/AIM_UNIT` px (canonical board coordinates, not screen). Recorded at
 * tick t, applied before step t+1.
 */
export type SimInput =
  | { t: 'fire'; ax: number; ay: number }
  | { t: 'swap' }
  | { t: 'continue' }
  | { t: 'adBomb' }
  /** Hero power, aimed like a shot (integer vector from the frog, 1/8 px). */
  | { t: 'power'; ax: number; ay: number }

/** Why an attempt was lost: the chain reached the hole, the clock ran out, the shots ran out. */
export type LoseReason = 'hole' | 'time' | 'shots'

/**
 * Everything renderers react to. Drained from `LevelSim.events` after each
 * step; positions are canonical board px. Events never feed back into the
 * simulation.
 */
export type SimEvent =
  | { e: 'match'; track: number; points: Vec2[]; color: number; combo: number; at: Vec2; gain: number; count: number }
  | { e: 'bomb'; points: Vec2[]; color: number; at: Vec2; gain: number }
  | { e: 'lightning'; points: Vec2[]; color: number; at: Vec2; gain: number }
  | { e: 'golden'; at: Vec2; gain: number }
  | { e: 'crack'; at: Vec2; color: number; freed: boolean }
  | { e: 'power'; power: PowerUp; at: Vec2 }
  | { e: 'streak'; streak: number; bonus: number }
  | { e: 'insert'; at: Vec2; color: number; ballId: number; gaps: number; gapBonus: number }
  | { e: 'fire'; id: number; color: number }
  | { e: 'swap' }
  | { e: 'coinSpawn'; id: number; x: number; y: number }
  | { e: 'coinTaken'; id: number; x: number; y: number; gain: number; byHero?: boolean }
  | { e: 'coinGone'; id: number }
  | { e: 'extraLife'; lives: number }
  | { e: 'lastBalls' }
  | { e: 'bossHit'; hp: number; max: number }
  | { e: 'bossDead'; points: Vec2[]; color: number; gain: number }
  | { e: 'bossAttack'; kind: BossAttack; hits: Vec2[] }
  | { e: 'outOfShots' }
  | { e: 'lifeLost'; reason: LoseReason; lives: number }
  | { e: 'attempt'; index: number }
  | { e: 'win'; bonus: number }
  | { e: 'gameOver'; reason: LoseReason }
  | { e: 'revive' }
  | { e: 'powerAttached'; source: 'booster' | 'streak' | 'ad' }
  /** A hero power was cast. `balls`: every visible marble just before (for the visuals). */
  | { e: 'heroCast'; cast: PowerCast; balls: Array<{ id: number; x: number; y: number; color: number }> }
  /** Marbles a hero power removed (scored, never charging the meter). */
  | { e: 'heroPop'; by: PowerId; points: Vec2[]; colors: number[]; gain: number }
  /** A power shot struck the chain. */
  | { e: 'heroImpact'; mod: ShotMod; at: Vec2 }
  /** A pounce shot leapt through a marble. */
  | { e: 'pierce'; at: Vec2 }
  /** A bank shot bounced off a wall. */
  | { e: 'bounce'; at: Vec2 }

/** A flying shot (canonical px, px per tick). */
export interface SimProjectile {
  id: number
  x: number
  y: number
  /** Position one tick ago (render interpolation). */
  px: number
  py: number
  vx: number
  vy: number
  color: number
  gaps: number
  overTrack: boolean
  nearBalls: boolean
  /** Hero power riding on this shot. */
  mod: ShotMod | null
  /** Pounce: marbles still to leap through, and the ones already passed. */
  pierce: number
  skip: number[]
  /** Lock-on: the marble this shot homes in on. */
  lock: { track: number; id: number } | null
  /** Bank shot: walls left to bounce off. */
  bounces: number
  speed: number
}

/** A collectible coin on the board; `expires` is a tick. */
export interface SimCoin {
  id: number
  x: number
  y: number
  expires: number
}

/** `play` an attempt runs; `between` the pause after a lost life; `won`/`over` final. */
export type SimPhase = 'play' | 'between' | 'won' | 'over'

/** What a finished run reports (the server pays from its own copy). */
export interface SimSummary {
  simVersion: number
  cleared: boolean
  levelScore: number
  score: number
  shots: number
  ballsPopped: number
  longestCombo: number
  longestStreak: number
  powerUpsUsed: number
  coinsCollected: number
  gapShots: number
  lives: number
  attempts: number
  continuesUsed: number
  /** Ticks of the counted (last) attempt, and of the whole run. */
  attemptTicks: number
  ticks: number
  illegalInputs: number
  /** Paid hero power casts in the counted attempt (Pickpocket pays +25% coins). */
  heroPowers: number
  /** The golden marble was popped in the counted attempt (0 or 1). */
  goldenPopped: number
  hash: number
}

interface RunStats {
  ballsPopped: number
  longestCombo: number
  longestStreak: number
  powerUpsUsed: number
  coinsCollected: number
  gapShots: number
  /** Golden marbles popped (0 or 1): pays `economy.goldenCoins`. */
  goldenPopped: number
}

const freshStats = (): RunStats => ({
  ballsPopped: 0,
  longestCombo: 0,
  longestStreak: 0,
  powerUpsUsed: 0,
  coinsCollected: 0,
  gapShots: 0,
  goldenPopped: 0,
})

/**
 * One level run, start to finish (all attempts). Build it with params,
 * feed inputs with `apply()`, advance with `step()`; read state, drain
 * `events`. Must stay deterministic: see the file header and
 * docs/DEVELOPING.md "Changing the simulation safely".
 */
export class LevelSim {
  readonly params: SimParams
  readonly spec: LevelSpec
  cfg: GameConfig
  readonly tracks: LevelPath[]
  readonly paths: Polyline[]
  /** Frog position (canonical space). */
  readonly frog: Vec2
  readonly mouthOffset: number

  /** Steps done since the run began. */
  tick = 0
  phase: SimPhase = 'play'
  attempt = 0
  attemptStart = 0
  chain!: ChainSet
  boss: Boss | null = null

  currentColor = 0
  nextColor = 0
  shots = 0
  lastShotTick = Number.NEGATIVE_INFINITY
  accuracyUntil = 0
  readonly projectiles: SimProjectile[] = []
  readonly coins: SimCoin[] = []

  score: number
  levelScore = 0
  lives: number
  nextLifeAt: number
  streak = 0
  run: RunStats = freshStats()
  continuesUsed = 0
  /** Shot-limit / clock bonus after a rewarded continue (0 or 1). */
  continueBonus = 0
  adBombUsed = false
  outOfShotsAt = -1
  /** Room left before the skull, measured before the chain emptied (level bonus). */
  lastDistanceToEnd = 0
  illegalInputs = 0
  /** Hero power runtime (meter, timers, armed shots), fresh every attempt. */
  hero!: PowerRuntime
  /** Shooter colours, drawn ahead (Foresight shows them). */
  queue!: ColorQueue
  /** Upcoming shooter colours while Foresight runs (refreshed every tick, empty otherwise). */
  foresight: number[] = []
  /** Win streak at the current attempt (a lost life steps it back). */
  winStreak: number
  /** Failures on this level counted for the assist, current attempt. */
  fails: number

  /** Events since the last `drainEvents()`. */
  events: SimEvent[] = []
  /** Off on the server: nobody renders, so events are not collected. */
  collectEvents = true
  /**
   * Sees every event as it happens, whether or not events are collected
   * (highlight detection, src/core/clips/). Read-only: it never changes the run.
   */
  listener: ((e: SimEvent) => void) | null = null

  private readonly rng: Streams
  private nextPowerAt = 0
  private nextCoinAt = 0
  private nextProjectileId = 1
  private nextCoinId = 1
  private betweenUntil = 0
  private pendingLose: LoseReason | null = null

  constructor(params: SimParams) {
    this.params = { ...params, squash32: CANON_SQUASH32, boosters: { ...params.boosters } }
    this.spec = levelSpec(params.level)
    this.rng = makeStreams(params.seed)
    const o = canonicalOptions()
    this.tracks = this.spec.rules.twin
      ? buildTwinPaths(o, BALANCE.spacing * 4.2)
      : [buildLevelPath(this.spec.path, o)]
    this.paths = this.tracks.map((t) => t.geometry)
    this.frog = { x: 0, y: FROG_OFFSET_Y }
    this.mouthOffset = BALANCE.spacing * 3.4 * 0.34
    this.score = Math.max(0, Math.floor(params.scoreBefore))
    this.nextLifeAt = Math.max(BALANCE.extraLifeEvery, Math.floor(params.nextLifeAt))
    this.lives = Math.max(1, Math.floor(params.lives)) + (params.boosters.extraLife ? 1 : 0)
    this.winStreak = Math.max(0, Math.floor(params.winStreak))
    this.fails = Math.max(0, Math.floor(params.assistFails))
    this.cfg = this.configFor(this.fails)
    this.startAttempt()
  }

  // ------------------------------------------------------------ queries

  /** Seconds of play in the current attempt. */
  get elapsed(): number {
    return (this.tick - this.attemptStart) / TICK_HZ
  }

  get finished(): boolean {
    return this.phase === 'won' || this.phase === 'over'
  }

  /** The player may fire / swap right now. */
  get canAct(): boolean {
    return this.phase === 'play'
  }

  get fireInterval(): number {
    return Math.round((this.hasAccuracy ? FIRE_TICKS_FAST : FIRE_TICKS) * reloadScale(this.hero, this.tick))
  }

  get canFire(): boolean {
    return this.phase === 'play' && this.shotsRemaining > 0 && this.tick - this.lastShotTick >= this.fireInterval
  }

  get hasAccuracy(): boolean {
    return this.tick < this.accuracyUntil
  }

  get shotsRemaining(): number {
    return shotsLeft(this.spec, this.shots - this.continueBonus * RULES.continueShots)
  }

  get secondsLeft(): number {
    return timeLeft(this.spec, this.elapsed - this.continueBonus * RULES.continueSeconds)
  }

  /** Aim line given for free after repeated failures (render only). */
  get freeHelp(): boolean {
    return this.fails >= FREE_HELP_AFTER
  }

  get canContinue(): boolean {
    return this.phase === 'over' && this.continuesUsed < this.params.continues
  }

  /** Zuma meter (or the guardian's lost HP on a boss level), 0..1. */
  get meter(): number {
    if (this.boss) return 1 - this.boss.hp / this.boss.maxHp
    return Math.min(this.levelScore / this.spec.meterTarget, 1)
  }

  // ------------------------------------------------------------ inputs

  /**
   * Applies one input at the current tick. Returns false (and counts it)
   * when the rules refuse it: an honest client never sends such an input,
   * so `illegalInputs > 0` is a strong cheat signal.
   */
  apply(input: SimInput): boolean {
    const ok = this.applyInner(input)
    if (!ok) this.illegalInputs++
    return ok
  }

  private applyInner(input: SimInput): boolean {
    switch (input.t) {
      case 'fire':
        return this.fire(input.ax, input.ay)
      case 'swap':
        if (this.phase !== 'play') return false
        ;[this.currentColor, this.nextColor] = [this.nextColor, this.currentColor]
        this.emit({ e: 'swap' })
        return true
      case 'continue':
        return this.revive()
      case 'adBomb':
        if (!this.params.adBomb || this.adBombUsed || this.phase !== 'play') return false
        this.adBombUsed = true
        if (this.chain.attachPower('bomb')) this.emit({ e: 'powerAttached', source: 'ad' })
        return true
      case 'power':
        return this.castHero(input.ax, input.ay)
      default:
        return false
    }
  }

  /** Integer aim vector (1/8 px) from the frog → unit direction, no trig. */
  static aimOf(ax: number, ay: number): Vec2 | null {
    if (!Number.isInteger(ax) || !Number.isInteger(ay)) return null
    if (Math.abs(ax) > AIM_MAX || Math.abs(ay) > AIM_MAX) return null
    const len = Math.sqrt(ax * ax + ay * ay)
    if (len < 1) return null
    return { x: ax / len, y: ay / len }
  }

  private fire(ax: number, ay: number): boolean {
    const dir = LevelSim.aimOf(ax, ay)
    if (!dir || !this.canFire) return false
    this.lastShotTick = this.tick
    this.shots++
    // Riddle: the marble takes the colour of whatever the aim touches.
    if (this.hero.riddleShots > 0) {
      const c = riddleColor(this.powerBoard(), this.aimPoint(ax, ay))
      if (c !== null) this.currentColor = c
    }
    const mod = onFire(this.hero)
    const x = this.frog.x + dir.x * this.mouthOffset
    const y = this.frog.y + dir.y * this.mouthOffset
    if (mod === 'double') {
      // Octopus: the loaded and the next marble leave together in a V.
      const [a, b] = vSpread(dir)
      this.launch(x, y, a, this.currentColor, mod)
      this.launch(x, y, b, this.nextColor, mod)
      this.reload()
    } else {
      this.launch(x, y, dir, this.currentColor, mod)
    }
    this.reload()
    return true
  }

  private launch(x: number, y: number, dir: Vec2, color: number, mod: ShotMod | null): void {
    const id = this.nextProjectileId++
    const speed = this.cfg.projectileSpeed * shotSpeedScale(this.hero, this.tick)
    this.projectiles.push({
      id,
      x,
      y,
      px: x,
      py: y,
      vx: dir.x * speed,
      vy: dir.y * speed,
      color,
      gaps: 0,
      overTrack: false,
      nearBalls: false,
      mod,
      pierce: mod === 'pierce' ? 1 : 0,
      skip: [],
      lock: mod === 'lock' ? this.lockOn(color) : null,
      bounces: bankActive(this.hero, this.tick) ? TUNING.bankBounces : 0,
      speed,
    })
    this.emit({ e: 'fire', id, color })
  }

  private reload(): void {
    this.currentColor = this.nextColor
    this.nextColor = this.pickColor()
  }

  private revive(): boolean {
    if (!this.canContinue) return false
    this.continuesUsed++
    this.chain.revive(this.cfg.spacing * BALANCE.ads.continuePullbackBalls, BALANCE.ads.continuePauseSeconds)
    this.lives = Math.max(this.lives, 1)
    this.continueBonus = 1
    this.outOfShotsAt = -1
    this.phase = 'play'
    this.emit({ e: 'revive' })
    return true
  }

  // ------------------------------------------------------------ hero powers

  /** World point of an integer aim vector (1/8 px from the frog). */
  private aimPoint(ax: number, ay: number): Vec2 {
    return { x: this.frog.x + ax / AIM_UNIT, y: this.frog.y + ay / AIM_UNIT }
  }

  /** Play field the bank shot bounces in (canonical, the same on every screen). */
  get bounds(): { x0: number; y0: number; x1: number; y1: number } {
    const halfW = (CANON_OUTER * CANON_SQUASH32) / 32 + BALANCE.spacing * 2
    const halfH = CANON_OUTER + BALANCE.spacing * 3
    return { x0: -halfW, y0: -halfH, x1: halfW, y1: halfH }
  }

  /** Read-only board for the power rules. */
  powerBoard(): PowerBoard {
    return {
      tracks: this.chain.chains.map((c, i) => ({
        segments: c.segments,
        length: this.paths[i].length,
        pointAt: (d: number) => this.paths[i].pointAt(d),
      })),
      spacing: this.cfg.spacing,
      shooter: { x: this.frog.x, y: this.frog.y },
      loaded: this.currentColor,
      next: this.nextColor,
      bounds: this.bounds,
    }
  }

  private lockOn(color: number): { track: number; id: number } | null {
    const t = lockTarget(this.powerBoard(), color)
    return t ? { track: t.track, id: t.id } : null
  }

  /**
   * The POWER input, aimed like a shot. Refused (an illegal input) when
   * the badge is not ready: the real client only sends it from a ready
   * badge. A ready power that finds nothing to act on keeps its charge
   * (accepted, no effect).
   */
  private castHero(ax: number, ay: number): boolean {
    if (this.phase !== 'play' || !LevelSim.aimOf(ax, ay) || !canCast(this.hero)) return false
    const balls: Array<{ id: number; x: number; y: number; color: number }> = []
    if (this.collectEvents) {
      for (const c of this.chain.chains) c.forEachBall((b, p) => balls.push({ id: b.id, x: p.x, y: p.y, color: b.color }))
    }
    const cast = castPower(this.hero, this.tick, this.powerBoard(), this.aimPoint(ax, ay), this.rng.hero)
    if (!cast) return true
    this.emit({ e: 'heroCast', cast, balls })
    for (const e of cast.effects) this.applyEffect(e)
    return true
  }

  private applyEffect(e: PowerEffect): void {
    switch (e.kind) {
      case 'pop': {
        const c = this.chain.chains[e.track]
        if (!c) return
        const want = new Set(e.ids)
        const at = new Map<number, Vec2>()
        c.forEachBall((b, p) => {
          if (want.has(b.id)) at.set(b.id, p)
        })
        const removed = c.removeIds(e.ids)
        if (removed.length === 0) return
        // Scored like a bomb; power pops never charge the meter.
        const gain = removed.length * BALANCE.scorePerBall * 2
        this.addScore(gain)
        this.emit({
          e: 'heroPop',
          by: e.by,
          points: removed.map((b) => at.get(b.id) ?? { x: 0, y: 0 }),
          colors: removed.map((b) => b.color),
          gain,
        })
        this.run.ballsPopped += removed.length
        this.hurtBoss(removed.length)
        return
      }
      case 'recolor': {
        const want = new Set(e.ids)
        for (const seg of this.chain.chains[e.track]?.segments ?? []) for (const b of seg.balls) if (want.has(b.id)) b.color = e.color
        return
      }
      case 'push':
        this.chain.chains[e.track]?.pushBack(e.distance, e.pauseTicks / TICK_HZ)
        return
      case 'load':
        this.currentColor = e.color
        return
      case 'stash':
        if (e.action === 'store') this.reload()
        else {
          this.nextColor = this.currentColor
          this.currentColor = e.color
        }
        return
      case 'grabCoins':
        this.grabCoins()
        return
    }
  }

  /** Pickpocket: every path coin flies to the hero. */
  private grabCoins(): void {
    for (const c of this.coins.splice(0)) {
      this.run.coinsCollected++
      this.addScore(BALANCE.coinValue)
      this.emit({ e: 'coinTaken', id: c.id, x: c.x, y: c.y, gain: BALANCE.coinValue, byHero: true })
    }
  }

  // ------------------------------------------------------------ step

  /** One fixed 1/60 s tick. */
  step(): void {
    this.tick++
    if (this.phase === 'between') {
      if (this.tick >= this.betweenUntil) this.nextAttempt()
      return
    }
    if (this.phase !== 'play') return

    for (const c of this.chain.chains) for (const s of c.segments) for (const b of s.balls) b.pd = b.d
    for (const p of this.projectiles) {
      p.px = p.x
      p.py = p.y
    }

    // Hero powers: effects due this tick, then the march factor.
    for (const e of stepPowers(this.hero, this.tick)) {
      this.applyEffect(e)
      if (this.phase !== 'play') return
    }
    const factor = marchFactorAt(this.hero, this.tick)
    for (const c of this.chain.chains) c.marchScale = factor
    if (magnetActive(this.hero, this.tick) && this.coins.length > 0) this.grabCoins()
    // Foresight: the view may only READ the queue; the peek happens here, every tick.
    this.foresight = foresightActive(this.hero, this.tick) ? this.upcoming(TUNING.foresightCount) : []

    this.chain.update(DT)
    this.chain.markCleared()
    if (this.pendingLose) return this.loseLife(this.pendingLose)
    if (this.phase !== 'play') return

    // Level rules: the clock, the shot limit and the guardian.
    if (this.secondsLeft <= 0) return this.loseLife('time')
    if (this.shotsRemaining <= 0 && this.chain.ballCount > 0) {
      if (this.outOfShotsAt < 0) {
        this.outOfShotsAt = this.tick
        this.emit({ e: 'outOfShots' })
      } else if (this.tick - this.outOfShotsAt > OUT_OF_SHOTS_GRACE && !this.chain.isRecoiling) {
        return this.loseLife('shots')
      }
    }
    if (this.boss) {
      const attack = this.boss.update(this.chain.clock)
      if (attack) this.bossAttack(attack)
    }

    this.moveProjectiles()
    if (this.pendingLose) return this.loseLife(this.pendingLose)
    if (this.phase !== 'play') return

    // Power-ups and coins.
    if (this.tick >= this.nextPowerAt) {
      const power = POWER_UPS[pick(this.rng.powers, POWER_UPS.length)]
      this.nextPowerAt = this.tick + (this.chain.attachPower(power) ? POWER_EVERY : POWER_RETRY)
    }
    if (this.tick >= this.nextCoinAt) {
      this.spawnCoin()
      this.nextCoinAt = this.tick + SECONDS(9) + pick(this.rng.coins, SECONDS(6))
    }
    for (let i = this.coins.length - 1; i >= 0; i--) {
      if (this.tick >= this.coins[i].expires) {
        this.emit({ e: 'coinGone', id: this.coins[i].id })
        this.coins.splice(i, 1)
      }
    }

    if (this.chain.ballCount > 0) this.lastDistanceToEnd = this.chain.distanceToEnd
  }

  drainEvents(): SimEvent[] {
    const out = this.events
    this.events = []
    return out
  }

  // ------------------------------------------------------------ attempts

  private configFor(fails: number): GameConfig {
    const assist = 1 - Math.min(ASSIST_MAX, fails * ASSIST_STEP)
    return scaledConfig(1, this.spec.speed * assist)
  }

  private startAttempt(): void {
    // The assist (marching speed) follows the failures of this attempt.
    this.cfg = this.configFor(this.fails)
    this.attemptStart = this.tick
    this.phase = 'play'
    this.levelScore = 0
    this.streak = 0
    this.run = freshStats()
    this.lastDistanceToEnd = 0
    this.outOfShotsAt = -1
    this.continueBonus = 0
    this.pendingLose = null
    this.shots = 0
    this.lastShotTick = Number.NEGATIVE_INFINITY
    this.accuracyUntil = 0
    this.projectiles.length = 0
    this.coins.length = 0
    this.hero = powersFor(this.params.hero, this.spec.balls)
    this.queue = new ColorQueue(this.rng.shooter)
    this.foresight = []

    const palette = BALANCE.colors.slice(0, this.spec.colors)
    const chains = this.tracks.map(
      (t, i) =>
        new Chain(t.geometry, ChainSet.events(() => this.chain, this.chainEvents(i)), this.cfg, {
          tide: this.spec.rules.tide,
          rng: this.rng.mechanics,
          palette,
          firstId: i * 1_000_000 + 1 + this.attempt * 10_000_000,
        }),
    )
    this.chain = new ChainSet(chains, this.rng.mechanics)
    // The golden marble only on the first attempt (it is a surprise, not a farm).
    const golden = this.params.golden && this.attempt === 0
    const plan = splitPlan(planMarbles(this.spec, this.rng.chain, { golden }), chains.length)
    chains.forEach((c, i) => {
      for (const m of plan[i]) c.spawn(m.color, { lock: m.lock, chameleon: m.chameleon, golden: m.golden })
    })
    for (const c of chains) c.preFill(Math.round(this.spec.preFill / chains.length))
    for (const c of chains) for (const s of c.segments) for (const b of s.balls) b.pd = b.d

    this.boss = this.spec.rules.bossHp > 0 ? new Boss(this.spec.rules.bossHp, this.rng.mechanics) : null

    this.nextPowerAt = this.tick + POWER_EVERY
    this.nextCoinAt = this.tick + FIRST_COIN
    this.currentColor = this.pickColor()
    this.nextColor = this.pickColor()

    if (this.params.boosters.startBomb && this.chain.attachPower('bomb')) {
      this.emit({ e: 'powerAttached', source: 'booster' })
    }
    if (this.winStreak >= STREAK_BOMB_FROM && this.chain.attachPower('bomb')) {
      this.emit({ e: 'powerAttached', source: 'streak' })
    }
  }

  private nextAttempt(): void {
    this.attempt++
    this.startAttempt()
    this.emit({ e: 'attempt', index: this.attempt })
  }

  private loseLife(reason: LoseReason): void {
    this.pendingLose = null
    if (this.phase !== 'play') return
    this.lives--
    this.projectiles.length = 0
    if (this.lives <= 0) {
      this.lives = 0
      this.phase = 'over'
      this.emit({ e: 'gameOver', reason })
      return
    }
    // The old scene restart: same level, next attempt after a short beat.
    this.fails++
    this.winStreak = nextWinStreak(this.winStreak, false)
    this.phase = 'between'
    this.betweenUntil = this.tick + BETWEEN_TICKS
    this.emit({ e: 'lifeLost', reason, lives: this.lives })
  }

  private win(): void {
    if (this.phase !== 'play') return
    this.phase = 'won'
    this.projectiles.length = 0
    // Zuma's level bonus: the room left between the skull and the last marble,
    // measured before the chain emptied.
    const bonus = Math.round(this.lastDistanceToEnd / this.cfg.spacing) * 25
    this.score += bonus
    this.levelScore += bonus
    this.emit({ e: 'win', bonus })
  }

  // ------------------------------------------------------------ scoring

  private emit(e: SimEvent): void {
    if (this.collectEvents) this.events.push(e)
    this.listener?.(e)
  }

  private addScore(amount: number): void {
    this.score += amount
    this.levelScore += amount
    while (this.score >= this.nextLifeAt) {
      this.lives++
      this.nextLifeAt += BALANCE.extraLifeEvery
      this.emit({ e: 'extraLife', lives: this.lives })
    }
    // Full meter: nothing new comes out; boss levels have no meter.
    if (!this.boss && this.chain.isFeeding && this.levelScore >= this.spec.meterTarget) {
      this.chain.stopFeeding()
      this.emit({ e: 'lastBalls' })
    }
  }

  private popped(n: number): void {
    this.run.ballsPopped += n
    this.hurtBoss(n)
  }

  private chainEvents(track: number): ChainEvents {
    const path = this.paths[track]
    const points = (balls: Ball[]): Vec2[] => balls.map((b) => path.pointAt(b.d))
    return {
      onMatch: (e) => {
        const gain =
          e.balls.length * BALANCE.scorePerBall * e.combo + (e.combo >= 2 ? BALANCE.comboBonus * (e.combo - 1) : 0)
        this.addScore(gain)
        this.run.longestCombo = Math.max(this.run.longestCombo, e.combo)
        this.emit({
          e: 'match',
          track,
          points: points(e.balls),
          color: e.balls[0].color,
          combo: e.combo,
          at: e.at,
          gain,
          count: e.balls.length,
        })
        addPops(this.hero, e.balls.length, e.combo)
        this.popped(e.balls.length)
      },
      onPower: (power, at) => {
        this.run.powerUpsUsed++
        if (power === 'accuracy') this.accuracyUntil = this.tick + ACCURACY_TICKS
        this.emit({ e: 'power', power, at })
      },
      onBomb: (balls, at) => {
        const gain = balls.length * BALANCE.scorePerBall * 2
        this.addScore(gain)
        this.emit({ e: 'bomb', points: points(balls), color: balls[0].color, at, gain })
        addPops(this.hero, balls.length, 2)
        this.popped(balls.length)
      },
      onLightning: (balls, at) => {
        const gain = balls.length * BALANCE.scorePerBall * 2
        this.addScore(gain)
        this.emit({ e: 'lightning', points: points(balls), color: balls[0].color, at, gain })
        addPops(this.hero, balls.length, 2)
        this.popped(balls.length)
      },
      onInsert: (_ball, matched) => {
        this.streak = matched ? this.streak + 1 : 0
        this.run.longestStreak = Math.max(this.run.longestStreak, this.streak)
        if (matched && this.streak >= BALANCE.chainBonusFrom) {
          const bonus = this.streak * BALANCE.chainScorePerShot
          this.addScore(bonus)
          this.emit({ e: 'streak', streak: this.streak, bonus })
        }
      },
      onGolden: (_ball, at) => {
        this.addScore(GOLDEN_BONUS)
        this.run.goldenPopped++
        this.emit({ e: 'golden', at, gain: GOLDEN_BONUS })
      },
      onCrack: (ball, at) => {
        this.emit({ e: 'crack', at, color: ball.color, freed: !ball.lock })
      },
      // Losing / clearing happen inside the chain's update: settle after it.
      onLose: () => {
        this.pendingLose = this.pendingLose ?? 'hole'
      },
      onClear: () => this.win(),
    }
  }

  private hurtBoss(n: number): void {
    if (!this.boss || this.boss.dead) return
    const killed = this.boss.damage(n)
    this.emit({ e: 'bossHit', hp: this.boss.hp, max: this.boss.maxHp })
    if (!killed) return
    const shattered = this.chain.shatter()
    const gain = shattered.length * BALANCE.scorePerBall * 2
    if (shattered.length > 0) {
      this.run.ballsPopped += shattered.length
      this.addScore(gain)
    }
    this.emit({
      e: 'bossDead',
      points: shattered.map((s) => s.at),
      color: shattered[0]?.ball.color ?? 0xffffff,
      gain,
    })
  }

  private bossAttack(kind: BossAttack): void {
    if (kind === 'petrify') {
      const hit = this.chain.petrify(RULES.bossPetrify)
      if (hit.length === 0) return
      this.emit({ e: 'bossAttack', kind, hits: hit.map((b) => this.chain.pointOf(b)) })
    } else {
      this.chain.surge(RULES.bossSurgeSeconds)
      this.emit({ e: 'bossAttack', kind, hits: [] })
    }
  }

  // ------------------------------------------------------------ frog

  /** A colour that is on the board (never a useless one). */
  private pickColor(): number {
    const active = this.chain.activeColors()
    return this.queue.next(active.length > 0 ? active : BALANCE.colors)
  }

  /** The next `n` shooter colours (Foresight). Draws ahead from the stream: sim only. */
  private upcoming(n: number): number[] {
    const active = this.chain.activeColors()
    return this.queue.peek(n, active.length > 0 ? active : BALANCE.colors)
  }

  private moveProjectiles(): void {
    const halfW = (CANON_OUTER * CANON_SQUASH32) / 32 + 100
    const halfH = CANON_OUTER + 140
    const cfg = this.cfg
    const bounds = this.bounds
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i]
      // Lock-on: steer straight at the target's live position.
      if (p.lock) {
        const to = targetPoint(this.powerBoard(), p.lock.track, p.lock.id)
        if (to) {
          const dx = to.x - p.x
          const dy = to.y - p.y
          const len = Math.sqrt(dx * dx + dy * dy) || 1
          p.vx = (dx / len) * p.speed
          p.vy = (dy / len) * p.speed
        } else p.lock = this.lockOn(p.color)
      }
      p.x += p.vx * DT
      p.y += p.vy * DT

      // A coin is collected on the way; the marble flies on.
      this.collectCoin(p.x, p.y, cfg.ballRadius)

      const lock = p.lock
      const skip = lock ? (b: Ball) => b.id !== lock.id : p.skip.length > 0 ? (b: Ball) => p.skip.includes(b.id) : undefined
      const hit = this.chain.hitTest({ x: p.x, y: p.y }, cfg.ballRadius * 0.72, skip)
      if (hit) {
        // Pounce: leap through the first marble, land behind it.
        if (p.pierce > 0) {
          const struck = this.chain.chains[hit.track ?? 0]?.segments[hit.segIndex]?.balls[hit.ballIndex]
          if (struck) {
            p.pierce--
            p.skip.push(struck.id)
            this.emit({ e: 'pierce', at: { x: p.x, y: p.y } })
            continue
          }
        }
        this.projectiles.splice(i--, 1)
        let color: number | null = p.color
        if (p.mod && p.mod !== 'pierce' && p.mod !== 'double' && p.mod !== 'lock') {
          const struck = this.chain.chains[hit.track ?? 0]?.segments[hit.segIndex]?.balls[hit.ballIndex]
          const at = struck ? this.paths[hit.track ?? 0].pointAt(struck.d) : { x: p.x, y: p.y }
          const imp = resolveImpact(
            p.mod,
            this.powerBoard(),
            { track: hit.track ?? 0, segIndex: hit.segIndex, ballIndex: hit.ballIndex, side: hit.side },
            p.color,
            this.hero.magnitude,
          )
          this.emit({ e: 'heroImpact', mod: p.mod, at })
          for (const e of imp.effects) this.applyEffect(e)
          color = imp.insertColor
          if (this.phase !== 'play' || this.pendingLose) return
        }
        if (color !== null) {
          const ball = this.chain.insert(hit, color)
          if (ball) {
            const at = this.chain.pointOf(ball)
            let gapBonus = 0
            if (p.gaps > 0) {
              this.run.gapShots++
              gapBonus = BALANCE.gapBonus * p.gaps
              this.addScore(gapBonus)
            }
            this.emit({ e: 'insert', at, color, ballId: ball.id, gaps: p.gaps, gapBonus })
          }
        }
        if (this.phase !== 'play' || this.pendingLose) return
        continue
      }

      // Bank shot: bounce off the play-field edges.
      if (p.bounces > 0) {
        const b = bounce({ x: p.x, y: p.y }, { x: p.vx, y: p.vy }, bounds)
        if (b) {
          p.bounces--
          p.x = b.p.x
          p.y = b.p.y
          p.vx = b.v.x
          p.vy = b.v.y
          this.emit({ e: 'bounce', at: { x: p.x, y: p.y } })
        }
      }

      // Gap shot: the marble crossed the track without touching a marble, with
      // marbles close by (an empty stretch of track does not count).
      const here = { x: p.x, y: p.y }
      const nearTrack = this.chain.trackDistance(here) < cfg.spacing * 0.6
      if (nearTrack && !p.overTrack) {
        p.overTrack = true
        p.nearBalls = this.chain.nearestBallDistance(here) < cfg.spacing * 2.6
      } else if (!nearTrack && p.overTrack) {
        p.overTrack = false
        if (p.nearBalls) p.gaps++
      }

      if (p.x < -halfW || p.x > halfW || p.y < -halfH || p.y > halfH) this.projectiles.splice(i--, 1)
    }
  }

  private spawnCoin(): void {
    if (this.coins.length >= 2) return
    const path = this.paths[0]
    const leadD = this.chain.progress * path.length
    const d = leadD + this.cfg.spacing * (4 + pick(this.rng.coins, 9))
    if (d >= path.length) return
    const on = path.pointAt(d)
    const tangent = path.tangentAt(d)
    const off = this.cfg.spacing * 1.5
    const coin = { id: this.nextCoinId++, x: on.x - tangent.y * off, y: on.y + tangent.x * off, expires: this.tick + COIN_LIFE }
    this.coins.push(coin)
    this.emit({ e: 'coinSpawn', id: coin.id, x: coin.x, y: coin.y })
  }

  private collectCoin(x: number, y: number, radius: number): void {
    const limit = radius + this.cfg.spacing * 0.55
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i]
      const dx = x - c.x
      const dy = y - c.y
      if (dx * dx + dy * dy > limit * limit) continue
      this.coins.splice(i, 1)
      this.run.coinsCollected++
      this.addScore(BALANCE.coinValue)
      this.emit({ e: 'coinTaken', id: c.id, x: c.x, y: c.y, gain: BALANCE.coinValue })
      return
    }
  }

  // ------------------------------------------------------------ hashing

  /** FNV-1a of the whole decision-relevant state (refused inputs change nothing, so they are not in it). */
  hash(): number {
    const h = new Fnv()
    h.int(this.tick).int(this.attempt).int(['play', 'between', 'won', 'over'].indexOf(this.phase))
    h.int(this.score).int(this.levelScore).int(this.lives).int(this.shots).int(this.streak)
    h.int(this.currentColor).int(this.nextColor).int(this.boss?.hp ?? -1)
    for (const c of this.chain.chains) {
      h.int(c.segments.length)
      for (const s of c.segments) {
        h.int(s.balls.length)
        for (const b of s.balls) h.int(b.color).num(b.d).int(b.lock ?? 0)
      }
    }
    for (const p of this.projectiles) h.num(p.x).num(p.y)
    const r = this.hero
    h.int(r.meter).int(r.uses).int(r.stash ?? -1).int(r.riddleShots).int(r.shotMods.length).int(r.pending.length)
    h.int(r.marchUntil).int(r.rapidUntil).int(r.bankUntil).int(r.magnetUntil)
    for (const c of this.coins) h.num(c.x).num(c.y)
    return h.value
  }

  summary(): SimSummary {
    return {
      simVersion: SIM_VERSION,
      cleared: this.phase === 'won',
      levelScore: this.levelScore,
      score: this.score,
      shots: this.shots,
      ballsPopped: this.run.ballsPopped,
      longestCombo: this.run.longestCombo,
      longestStreak: this.run.longestStreak,
      powerUpsUsed: this.run.powerUpsUsed,
      coinsCollected: this.run.coinsCollected,
      gapShots: this.run.gapShots,
      lives: this.lives,
      attempts: this.attempt + 1,
      continuesUsed: this.continuesUsed,
      attemptTicks: this.tick - this.attemptStart,
      ticks: this.tick,
      illegalInputs: this.illegalInputs,
      heroPowers: this.hero.uses,
      goldenPopped: this.run.goldenPopped,
      hash: this.hash(),
    }
  }

  // ------------------------------------------------------------ hero power API

  /** For power handlers: score points as the player's own. */
  grantScore(amount: number): void {
    if (amount > 0) this.addScore(Math.floor(amount))
  }

  /** For power handlers: popped marbles count for the boss and the stats. */
  notePopped(n: number): void {
    if (n > 0) this.popped(n)
  }
}
