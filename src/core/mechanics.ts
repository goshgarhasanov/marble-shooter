/**
 * Level mechanics that live above a single chain: the marble plan of a
 * level, several chains on one board (twin tracks) and the boss.
 *
 * Pure logic, no Phaser, no Math.random: every random choice comes from an
 * injected `Rng`, so a run can be replayed from its seed.
 */
import { BALANCE } from './balance'
import type { Ball, Chain, ChainEvents, HitResult, ShotTarget } from './Chain'
import { RULES, type LevelSpec } from './levels'
import type { PowerUp } from './powerups'
import { pick, type Rng } from './rng'
import type { Vec2 } from './types'

/** One marble of a level's precomputed plan (colour plus its special state). */
export interface PlannedMarble {
  color: number
  lock?: number
  chameleon?: boolean
  golden?: boolean
}

/**
 * Every marble of the level, in the order they leave the hole.
 *
 * Colours repeat with the level's `cluster` chance (natural 2-3 runs, as
 * before). Ice/stone locks and chameleons are sprinkled by share, never two
 * locked marbles side by side — a wall of locks reads as a bug, not a puzzle.
 * The first marbles stay plain so the opening shot always has a target.
 */
export function planMarbles(spec: LevelSpec, rng: Rng, opts: { golden?: boolean } = {}): PlannedMarble[] {
  const palette = BALANCE.colors.slice(0, spec.colors)
  const out: PlannedMarble[] = []
  let last = palette[pick(rng, palette.length)]
  const { ice, stone, chameleon } = spec.rules
  for (let i = 0; i < spec.balls; i++) {
    if (rng() >= spec.cluster) last = palette[pick(rng, palette.length)]
    const m: PlannedMarble = { color: last }
    const prevLocked = out.length > 0 && !!out[out.length - 1].lock
    if (i >= 4 && !prevLocked) {
      const r = rng()
      if (r < stone) m.lock = 2
      else if (r < stone + ice) m.lock = 1
      else if (r < stone + ice + chameleon) m.chameleon = true
    }
    out.push(m)
  }
  // The golden marble sits among the first third, so it shows up early.
  if (opts.golden) {
    const free = out.map((_, i) => i).filter((i) => i >= 8 && i < Math.max(9, out.length / 3) && !out[i].lock && !out[i].chameleon)
    if (free.length) out[free[pick(rng, free.length)]].golden = true
  }
  return out
}

/** Splits a plan over `tracks` chains: contiguous halves keep the colour runs. */
export function splitPlan(plan: PlannedMarble[], tracks: number): PlannedMarble[][] {
  if (tracks <= 1) return [plan]
  const size = Math.ceil(plan.length / tracks)
  const parts: PlannedMarble[][] = []
  for (let i = 0; i < tracks; i++) parts.push(plan.slice(i * size, (i + 1) * size))
  return parts
}

/**
 * Several chains on one board, seen as one. With a single chain it is a
 * thin pass-through, so the scene has one code path for every level.
 */
export class ChainSet implements ShotTarget {
  private readonly owner = new WeakMap<Ball, Chain>()
  private loseSent = false
  private clearSent = false

  constructor(
    readonly chains: Chain[],
    private readonly rng: Rng,
  ) {}

  /**
   * Wraps scene events for chain `index`: losing on any track loses the
   * level, the level clears only when every track is empty.
   */
  static events(set: () => ChainSet, events: ChainEvents): ChainEvents {
    return {
      ...events,
      onLose: () => {
        const s = set()
        if (s.loseSent) return
        s.loseSent = true
        events.onLose?.()
      },
      onClear: () => {
        const s = set()
        if (s.clearSent || !s.chains.every((c) => c.isCleared)) return
        s.clearSent = true
        events.onClear?.()
      },
    }
  }

  get tracks(): number {
    return this.chains.length
  }

  update(dt: number): void {
    for (const c of this.chains) c.update(dt)
  }

  markCleared(): void {
    for (const c of this.chains) c.markCleared()
  }

  get isLost(): boolean {
    return this.chains.some((c) => c.isLost)
  }

  get clock(): number {
    return this.chains[0]?.clock ?? 0
  }

  get ballCount(): number {
    return this.chains.reduce((n, c) => n + c.ballCount, 0)
  }

  /** The most dangerous track decides. */
  get progress(): number {
    return Math.max(0, ...this.chains.map((c) => c.progress))
  }

  get distanceToEnd(): number {
    return Math.min(...this.chains.filter((c) => c.ballCount > 0).map((c) => c.distanceToEnd), Number.POSITIVE_INFINITY)
  }

  get isFeeding(): boolean {
    return this.chains.some((c) => c.isFeeding)
  }

  stopFeeding(): void {
    for (const c of this.chains) c.stopFeeding()
  }

  get isRecoiling(): boolean {
    return this.chains.some((c) => c.isRecoiling)
  }

  attachPower(power: PowerUp): boolean {
    const live = this.chains.filter((c) => c.activeColors().length > 0)
    if (live.length === 0) return false
    return live[pick(this.rng, live.length)].attachPower(power)
  }

  revive(distance: number, pauseSeconds: number): void {
    this.loseSent = false
    for (const c of this.chains) c.revive(distance, pauseSeconds)
  }

  surge(seconds: number): void {
    for (const c of this.chains) c.surge(seconds)
  }

  /** Spreads a petrify attack over the tracks. */
  petrify(count: number): Ball[] {
    const out: Ball[] = []
    for (let i = 0; i < count; i++) {
      const c = this.chains[pick(this.rng, this.chains.length)]
      out.push(...c.petrify(1))
    }
    return out
  }

  /** Boss defeated: every track shatters. */
  shatter(): Array<{ ball: Ball; at: Vec2 }> {
    const out: Array<{ ball: Ball; at: Vec2 }> = []
    for (const c of this.chains) {
      const at = c.shatter().map((ball) => ({ ball, at: c.pointOf(ball) }))
      out.push(...at)
    }
    return out
  }

  neighborIds(ballId: number, radius: number): number[] {
    for (const c of this.chains) {
      const ids = c.neighborIds(ballId, radius)
      if (ids.length) return ids
    }
    return []
  }

  // --- ShotTarget

  hitTest(p: Vec2, radius: number, skip?: (b: Ball) => boolean): HitResult | null {
    for (let t = 0; t < this.chains.length; t++) {
      const hit = this.chains[t].hitTest(p, radius, skip)
      if (hit) return { ...hit, track: t }
    }
    return null
  }

  insert(hit: HitResult, color: number): Ball | null {
    const chain = this.chains[hit.track ?? 0]
    if (!chain) return null
    const ball = chain.insert(hit, color)
    if (ball) this.owner.set(ball, chain)
    return ball
  }

  pointOf(ball: Ball): Vec2 {
    const chain = this.owner.get(ball) ?? this.chains.find((c) => c.segments.some((s) => s.balls.includes(ball)))
    return (chain ?? this.chains[0]).pointOf(ball)
  }

  trackDistance(p: Vec2): number {
    return Math.min(...this.chains.map((c) => c.trackDistance(p)))
  }

  nearestBallDistance(p: Vec2): number {
    return Math.min(...this.chains.map((c) => c.nearestBallDistance(p)))
  }

  activeColors(): number[] {
    return [...new Set(this.chains.flatMap((c) => c.activeColors()))]
  }
}

/** What the guardian (boss) does: turn marbles to stone, or push the chain forward. */
export type BossAttack = 'petrify' | 'surge'

/**
 * The chapter guardian. Every popped marble costs it one hit point; at
 * zero the chain shatters and the level is won. It strikes back on a
 * timer (chain clock, so pauses are safe), faster once under half HP.
 */
export class Boss {
  hp: number
  private nextAttackAt: number

  constructor(
    readonly maxHp: number,
    private readonly rng: Rng,
    startClock = 0,
  ) {
    this.hp = maxHp
    this.nextAttackAt = startClock + RULES.bossAttackEvery
  }

  get dead(): boolean {
    return this.hp <= 0
  }

  get enraged(): boolean {
    return this.hp > 0 && this.hp <= this.maxHp / 2
  }

  /** Takes `n` hit points off. Returns true on the killing blow. */
  damage(n: number): boolean {
    if (this.dead || n <= 0) return false
    this.hp = Math.max(0, this.hp - n)
    return this.hp === 0
  }

  /** Called every frame with the chain clock; returns an attack when one is due. */
  update(clock: number): BossAttack | null {
    if (this.dead || clock < this.nextAttackAt) return null
    const every = RULES.bossAttackEvery * (this.enraged ? 0.6 : 1)
    this.nextAttackAt = clock + every
    return this.rng() < 0.5 ? 'petrify' : 'surge'
  }

  /** Restores state after the scene is rebuilt (screen rotation). */
  restore(hp: number, clock: number): void {
    this.hp = Math.max(0, Math.min(this.maxHp, hp))
    this.nextAttackAt = clock + RULES.bossAttackEvery
  }
}

/** Shots left on a shot-limited level (Infinity when unlimited). */
export function shotsLeft(spec: LevelSpec, shots: number): number {
  return spec.rules.shotLimit > 0 ? Math.max(0, spec.rules.shotLimit - shots) : Number.POSITIVE_INFINITY
}

/** Seconds left on a timed level (Infinity when untimed). */
export function timeLeft(spec: LevelSpec, elapsed: number): number {
  return spec.rules.timeLimit > 0 ? Math.max(0, spec.rules.timeLimit - elapsed) : Number.POSITIVE_INFINITY
}

/** "So close" info for the loss panel, or null when the player was not close. */
export type NearMiss =
  | { kind: 'balls'; left: number }
  | { kind: 'meter'; percent: number }
  | { kind: 'boss'; percent: number }
  | null

/**
 * "So close!" feedback on a lost level — skill-based near-miss: it tells
 * the player how close they were, never fakes it. Only shown when it is
 * genuinely close (research: a near miss motivates only when real).
 */
export function nearMiss(spec: LevelSpec, o: { ballsLeft: number; levelScore: number; bossHp?: number }): NearMiss {
  if (spec.rules.bossHp > 0 && o.bossHp !== undefined) {
    const done = 1 - o.bossHp / spec.rules.bossHp
    return done >= 0.6 ? { kind: 'boss', percent: Math.round(done * 100) } : null
  }
  const meter = o.levelScore / spec.meterTarget
  if (meter >= 1 && o.ballsLeft <= 25) return { kind: 'balls', left: o.ballsLeft }
  if (meter >= 0.7 && meter < 1) return { kind: 'meter', percent: Math.floor(meter * 100) }
  return null
}
