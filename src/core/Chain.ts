/**
 * The marble chain: the one-dimensional heart of the rules.
 *
 * Architecture: `Chain` (pure, engine-free) <- `ChainSet` in mechanics.ts
 * (one chain per track) <- `LevelSim` (ticks, inputs, scoring) <- the
 * GameScene / ChainView only draw it. Runs on the server replay too, so it
 * is under the simulation's determinism rules: no `Math.random` (use the
 * injected `Rng`), no trig, and any behaviour change needs a `SIM_VERSION`
 * bump plus regenerated goldens (docs/DEVELOPING.md).
 *
 * Units: distances are px along the track in the canonical board scale
 * (`d`), times are seconds inside `update(dt)` (the sim calls it with the
 * fixed 1/60 s step). Main exports: `Chain`, `Ball`, `Segment`, `ShotTarget`.
 * Tests: test/chain.test.ts.
 */
import { BALANCE } from './balance'
import { DEFAULT_CONFIG, type GameConfig } from './config'
import { RULES } from './levels'
import { POWER_CONFIG, type PowerUp } from './powerups'
import { pick, type Rng } from './rng'
import type { PathGeometry, Vec2 } from './types'

/**
 * One marble. Its position is NOT kept in 2D but as a single distance along
 * the track (`d`). The board position is derived each frame with
 * `path.pointAt(d)`.
 *
 * This is the game's most important design decision: the chain logic
 * (insertion, pullback, explosions) reduces to one-dimensional arithmetic.
 */
export interface Ball {
  id: number
  color: number
  d: number
  /** Attached power-up. It fires when this marble is popped. */
  power?: PowerUp
  /** If not hit by this moment (chain clock, s), the marble turns back to normal. */
  powerExpiresAt?: number
  /**
   * Hits left on an ice (1) or stone (2) lock. A locked marble never
   * matches; a shot into it or a pop right next to it takes one hit off.
   */
  lock?: number
  /** A stone lock that has taken one hit (drawn cracked rather than as ice). */
  wasStone?: boolean
  /** Colour-changing marble (changes colour every few seconds). */
  chameleon?: boolean
  /** Rare golden marble: popping it strikes every marble of its colour. */
  golden?: boolean
  /** Render only: `d` one simulation tick ago (interpolation). Never read by the rules. */
  pd?: number
}

/** Per-level rules the chain itself runs. All optional. */
export interface ChainOptions {
  /** Waves: the chain surges forward, then rolls back. */
  tide?: boolean
  /** Seeded random source for gameplay (replayable). Defaults to Math.random. */
  rng?: Rng
  /** Colours chameleon marbles cycle through. */
  palette?: readonly number[]
  /** First marble id; several chains on one board need distinct ids. */
  firstId?: number
}

/** A run of consecutive marbles that touch each other and move together. */
export interface Segment {
  /** Ordered front to back: balls[0] is the front one (largest `d`). */
  balls: Ball[]
  speed: number
  /** Is it sliding back to close a gap after an explosion? */
  retreating: boolean
}

/** Result of `hitTest`: which marble a shot touched and on which side it goes in. */
export interface HitResult {
  segIndex: number
  ballIndex: number
  /** Whether the shot goes in front of or behind the marble it hit. */
  side: 'front' | 'back'
  /** Track index when several chains share the board (see ChainSet). */
  track?: number
}

/** What the shooter needs from the board: one chain or several. */
export interface ShotTarget {
  /** `skip`: marbles the shot passes through (hero powers: pounce, lock-on). */
  hitTest(p: Vec2, radius: number, skip?: (b: Ball) => boolean): HitResult | null
  insert(hit: HitResult, color: number): Ball | null
  /** Screen position of a marble (after `insert`, even if it popped). */
  pointOf(ball: Ball): Vec2
  /** Distance from a point to the nearest track. */
  trackDistance(p: Vec2): number
  nearestBallDistance(p: Vec2): number
  activeColors(): number[]
}

/** A popped run of same-coloured marbles (score and effects are derived from it). */
export interface MatchEvent {
  balls: Ball[]
  /** 1 = normal patlama, 2+ = zincirleme combo. */
  combo: number
  at: Vec2
}

/** Optional callbacks the host (LevelSim) installs to hear about chain events. */
export interface ChainEvents {
  onMatch?(e: MatchEvent): void
  /** A power-up marble was popped. The bomb is handled in the core; the others by the host. */
  onPower?(power: PowerUp, at: Vec2): void
  /** The bomb destroyed the marbles within its radius. */
  onBomb?(balls: Ball[], at: Vec2): void
  /** Lightning removed every visible marble of one colour. */
  onLightning?(balls: Ball[], at: Vec2): void
  /** The golden marble was popped (lightning on its colour follows). */
  onGolden?(ball: Ball, at: Vec2): void
  /** A locked marble took a hit; `ball.lock` is what is left (0 = free). */
  onCrack?(ball: Ball, at: Vec2): void
  onSpawn?(ball: Ball): void
  onInsert?(ball: Ball, matched: boolean): void
  onLose?(): void
  onClear?(): void
}

const EPSILON = 0.001

/** One track's chain: segments, the feed, pullback, recoil and the power-up timers. */
export class Chain implements ShotTarget {
  /** Ordered front to back: segments[0] is the one closest to the hole. */
  readonly segments: Segment[] = []

  private nextId = 1
  private time = 0
  private lastMatchTime = Number.NEGATIVE_INFINITY
  private combo = 0
  private lost = false
  private cleared = false

  /** Recoil after an explosion: distance still to travel (px). */
  private knockbackRemaining = 0
  /** How long the chain stays stopped after the recoil (s). */
  private pauseRemaining = 0
  /** End times of the slow and backwards power-ups. */
  private slowUntil = 0
  private reverseUntil = 0
  /** Has the feed been cut (the meter filled up)? */
  private feeding = true
  /** Boss surge: the chain marches faster until then (chain clock). */
  private surgeUntil = 0
  private nextRecolor = 0
  private readonly rng: Rng
  /**
   * Hero powers (slowdown, dam, sandstorm): multiplies the march. Set by the
   * host every tick from `marchFactorAt` (src/core/powers).
   */
  marchScale = 1

  constructor(
    private readonly path: PathGeometry,
    private readonly events: ChainEvents = {},
    private readonly cfg: GameConfig = DEFAULT_CONFIG,
    private readonly opts: ChainOptions = {},
  ) {
    this.rng = opts.rng ?? Math.random
    this.nextId = opts.firstId ?? 1
    this.nextRecolor = RULES.chameleonEvery
  }

  /** Chain clock (seconds of unpaused play). */
  get clock(): number {
    return this.time
  }

  /** Screen position of a marble on this chain's track. */
  pointOf(ball: Ball): Vec2 {
    return this.path.pointAt(ball.d)
  }

  /** Distance from a point to this chain's track (Infinity if unknown). */
  trackDistance(p: Vec2): number {
    return this.path.distanceTo ? this.path.distanceTo(p, 6) : Number.POSITIVE_INFINITY
  }

  /** Whether the tide is rolling the chain back right now. */
  get isEbbing(): boolean {
    if (!this.opts.tide) return false
    const cycle = RULES.tideSurgeSeconds + RULES.tideBackSeconds
    return this.time % cycle >= RULES.tideSurgeSeconds
  }

  /** Boss attack: the chain marches faster for `seconds`. */
  surge(seconds: number): void {
    this.surgeUntil = Math.max(this.surgeUntil, this.time + seconds)
  }

  get isSurging(): boolean {
    return this.time < this.surgeUntil
  }

  /**
   * Boss attack: turns up to `count` visible free marbles to stone.
   * Returns the marbles hit (for the effect).
   */
  petrify(count: number): Ball[] {
    const free: Ball[] = []
    for (const seg of this.segments) for (const b of seg.balls) if (b.d >= 0 && !b.lock && !b.power) free.push(b)
    const out: Ball[] = []
    for (let i = 0; i < count && free.length > 0; i++) {
      const b = free.splice(pick(this.rng, free.length), 1)[0]
      b.lock = 2
      out.push(b)
    }
    return out
  }

  /**
   * Boss defeated: every marble on the track shatters and nothing more
   * comes out of the hole. Returns the marbles that were visible.
   */
  shatter(): Ball[] {
    this.feeding = false
    const removed = this.removeBalls(() => true)
    return removed.filter((b) => b.d >= 0)
  }

  get isLost(): boolean {
    return this.lost
  }

  get isCleared(): boolean {
    return this.cleared
  }

  get ballCount(): number {
    let n = 0
    for (const seg of this.segments) n += seg.balls.length
    return n
  }

  /** How much of the track the front marble has covered (0..1). For the danger bar. */
  get progress(): number {
    const leader = this.segments[0]?.balls[0]
    return leader ? Math.min(Math.max(leader.d / this.path.length, 0), 1) : 0
  }

  /**
   * Adds a new marble at the back of the chain.
   *
   * New marbles may get a NEGATIVE `d`: they wait before the start of the
   * track, "inside the hole", and appear as the chain advances. That is how
   * the genre original works; waiting for room to open up could never make
   * the chain dense.
   */
  spawn(color: number, extra: Pick<Ball, 'lock' | 'chameleon' | 'golden'> = {}): boolean {
    if (this.lost) return false

    const last = this.segments[this.segments.length - 1]
    if (!last) {
      const ball: Ball = { id: this.nextId++, color, d: 0, ...extra }
      this.segments.push({ balls: [ball], speed: 0, retreating: false })
      this.events.onSpawn?.(ball)
      return true
    }

    const backD = last.balls[last.balls.length - 1].d
    const ball: Ball = { id: this.nextId++, color, d: backD - this.cfg.spacing, ...extra }
    last.balls.push(ball)
    this.events.onSpawn?.(ball)
    return true
  }

  /**
   * Puts part of the chain on the track, ready, when the level starts.
   *
   * Starting from nothing left the first half minute almost empty: with only
   * a few marbles on screen there was nothing to shoot at, and a triple could
   * wipe a colour off the board entirely. The genre's levels also start
   * with a partly filled chain.
   */
  preFill(count: number): void {
    const seg = this.segments[0]
    if (!seg) return
    this.shift(seg, Math.min(count * this.cfg.spacing, this.path.length * 0.45))
  }

  update(dt: number): void {
    if (this.lost || this.cleared) return
    this.time += dt
    this.expirePowers()
    this.recolor()

    if (this.segments.length === 0) return

    // 1) Close gaps by pulling the FRONT segment back.
    //
    //    Marching the rear segment forward was wrong: the chain kept moving
    //    towards the hole after an explosion. It is the other way round: the
    //    segment nearer the hole slides back and the chain moves away from
    //    the hole. Scan back to front so chained pullbacks hand over to each
    //    other within the same frame.
    for (let i = this.segments.length - 1; i >= 1; i--) {
      const behind = this.segments[i]
      const front = this.segments[i - 1]

      // The front segment's last marble must sit exactly one marble length
      // ahead of the rear segment's first marble.
      const target = behind.balls[0].d + this.cfg.spacing
      const gap = front.balls[front.balls.length - 1].d - target

      if (gap <= 0) {
        front.speed = 0
        front.retreating = false
        continue
      }

      front.retreating = true
      front.speed = -this.cfg.pullbackSpeed
      this.shift(front, -Math.min(gap, this.cfg.pullbackSpeed * dt))
    }

    // 2) Movement that affects the whole chain.
    //
    //    Priority: recoil -> pause -> "backwards" power -> march.
    //    That is the reward of an explosion: the chain recoils, stops, then goes on.
    const lead = this.segments[0]

    if (this.knockbackRemaining > 0) {
      const step = Math.min(this.knockbackRemaining, this.cfg.knockbackSpeed * dt)
      this.shiftAll(-step)
      this.knockbackRemaining -= step
    } else if (this.pauseRemaining > 0) {
      this.pauseRemaining -= dt
    } else if (this.time < this.reverseUntil) {
      this.shiftAll(-this.cfg.marchSpeed * POWER_CONFIG.backwardsSpeedFactor * dt)
    } else if (this.isEbbing) {
      // Tide rolling back: the whole chain drifts away from the hole.
      this.shiftAll(-this.cfg.marchSpeed * RULES.tideBack * dt)
    } else if (!lead.retreating) {
      let factor = (this.time < this.slowUntil ? POWER_CONFIG.slowFactor : 1) * this.marchScale
      if (this.opts.tide) factor *= RULES.tideSurge
      if (this.time < this.surgeUntil) factor *= RULES.bossSurge
      this.shift(lead, this.cfg.marchSpeed * factor * dt)
      lead.speed = this.cfg.marchSpeed * factor
    }

    // 3) Merge touching segments. A merge may trigger a new explosion
    //    (combo), which changes the segment list, so rescan from the start
    //    after every merge.
    let merged = true
    while (merged) {
      merged = false
      for (let i = 1; i < this.segments.length; i++) {
        const front = this.segments[i - 1]
        const behind = this.segments[i]
        const target = behind.balls[0].d + this.cfg.spacing
        if (front.balls[front.balls.length - 1].d <= target + EPSILON) {
          this.merge(i - 1, i)
          merged = true
          break
        }
      }
    }

    // 4) End condition.
    const leader = this.segments[0]?.balls[0]
    if (leader && leader.d >= this.path.length) {
      this.lost = true
      this.events.onLose?.()
    }
  }

  /**
   * Makes a lost level playable again: the rewarded "continue".
   *
   * Pushes the chain back and gives a short pause: without them the player
   * would watch the ad and lose at the same spot half a second later.
   */
  revive(distance: number, pauseSeconds: number): void {
    if (!this.lost) return

    this.lost = false
    this.knockbackRemaining = 0
    this.shiftAll(-distance)
    this.pauseRemaining = Math.max(this.pauseRemaining, pauseSeconds)
  }

  /** Attaches a power-up to a random visible marble. Returns false if none is eligible. */
  attachPower(power: PowerUp): boolean {
    const candidates: Ball[] = []
    for (const seg of this.segments) {
      for (const ball of seg.balls) {
        if (ball.d >= 0 && !ball.power) candidates.push(ball)
      }
    }
    if (candidates.length === 0) return false

    const ball = candidates[pick(this.rng, candidates.length)]
    ball.power = power
    ball.powerExpiresAt = this.time + POWER_CONFIG.ttl
    return true
  }

  /**
   * Hero powers: removes the visible marbles with these ids (no score, no
   * match events; the host scores them). The gap closes as after any pop,
   * so the halves may meet and chain-react. Returns the removed marbles.
   */
  removeIds(ids: readonly number[]): Ball[] {
    if (ids.length === 0) return []
    const set = new Set(ids)
    return this.removeBalls((b) => b.d >= 0 && set.has(b.id))
  }

  /** Hero powers: shoves the chain `distance` px back and holds it still. */
  pushBack(distance: number, pauseSeconds: number): void {
    if (distance > 0) this.knockbackRemaining += distance
    this.pauseRemaining = Math.max(this.pauseRemaining, pauseSeconds)
  }

  /**
   * The meter is full: no more marbles come in. Marbles still queued (not
   * on the track yet) are deleted; the player only clears what is on screen.
   */
  stopFeeding(): void {
    if (!this.feeding) return
    this.feeding = false
    this.removeBalls((b) => b.d < 0)
  }

  get isFeeding(): boolean {
    return this.feeding
  }

  /** Is the chain currently paused or going backwards? (for the HUD hint) */
  get isRecoiling(): boolean {
    return this.knockbackRemaining > 0 || this.pauseRemaining > 0 || this.time < this.reverseUntil
  }

  get isSlowed(): boolean {
    return this.time < this.slowUntil
  }

  /** Distance from the front marble to the skull (px), for the level-end bonus. */
  get distanceToEnd(): number {
    const leader = this.segments[0]?.balls[0]
    return leader ? Math.max(this.path.length - leader.d, 0) : this.path.length
  }

  /** The level is won once every marble is cleared. */
  markCleared(): void {
    if (this.lost || this.cleared) return
    if (this.segments.length > 0) return
    this.cleared = true
    this.events.onClear?.()
  }

  /**
   * Shot collision test. A chain never holds more than a few hundred
   * marbles, so a linear scan is enough, and far cheaper and more
   * deterministic than a physics engine.
   */
  hitTest(p: Vec2, radius: number, skip?: (b: Ball) => boolean): HitResult | null {
    const reach = radius + this.cfg.ballRadius
    const limit = reach * reach
    let best: HitResult | null = null
    let bestDist = Number.POSITIVE_INFINITY

    for (let s = 0; s < this.segments.length; s++) {
      const balls = this.segments[s].balls
      for (let i = 0; i < balls.length; i++) {
        // Marbles that have not left the hole yet cannot be hit.
        if (balls[i].d < 0) continue
        if (skip?.(balls[i])) continue

        const pos = this.path.pointAt(balls[i].d)
        const dx = p.x - pos.x
        const dy = p.y - pos.y
        const dist = dx * dx + dy * dy
        if (dist >= limit || dist >= bestDist) continue

        const t = this.path.tangentAt(balls[i].d)
        best = { segIndex: s, ballIndex: i, side: dx * t.x + dy * t.y > 0 ? 'front' : 'back' }
        bestDist = dist
      }
    }
    return best
  }

  /**
   * Inserts the shot into the chain and checks for a match.
   * The marbles in front are pushed forward to make room: that is the price of a bad shot.
   */
  insert(hit: HitResult, color: number): Ball | null {
    const seg = this.segments[hit.segIndex]
    if (!seg) return null

    const k = hit.side === 'front' ? hit.ballIndex : hit.ballIndex + 1
    const struck = seg.balls[hit.ballIndex]

    for (let i = 0; i < k; i++) seg.balls[i].d += this.cfg.spacing

    const d = k > 0 ? seg.balls[k - 1].d - this.cfg.spacing : seg.balls[0].d + this.cfg.spacing
    const ball: Ball = { id: this.nextId++, color, d }
    seg.balls.splice(k, 0, ball)

    let matched = this.resolveMatch(hit.segIndex, k)
    // A shot into a locked marble takes one hit off its lock.
    if (struck?.lock && this.crack(struck)) matched = this.matchAt(struck) || matched
    this.events.onInsert?.(ball, matched)
    return ball
  }

  /** Distance from a point to the nearest VISIBLE marble. Used for gap-shot detection. */
  nearestBallDistance(p: Vec2): number {
    let best = Number.POSITIVE_INFINITY
    for (const seg of this.segments) {
      for (const ball of seg.balls) {
        if (ball.d < 0) continue
        const pos = this.path.pointAt(ball.d)
        const dx = p.x - pos.x
        const dy = p.y - pos.y
        const dist = Math.sqrt(dx * dx + dy * dy)
        if (dist < best) best = dist
      }
    }
    return best
  }

  /**
   * Ids of the given marble and its `radius` neighbours on each side.
   * Used for the insertion wave animation.
   */
  neighborIds(ballId: number, radius: number): number[] {
    for (const seg of this.segments) {
      const index = seg.balls.findIndex((b) => b.id === ballId)
      if (index < 0) continue

      const ids = [ballId]
      for (let r = 1; r <= radius; r++) {
        if (seg.balls[index - r]) ids.push(seg.balls[index - r].id)
        if (seg.balls[index + r]) ids.push(seg.balls[index + r].id)
      }
      return ids
    }
    return []
  }

  /**
   * Colours of the marbles VISIBLE on the track, so the shooter never hands
   * out a useless colour.
   *
   * Counting queued marbles (d < 0) meant giving the player a colour that
   * could go nowhere; early in a level almost every shot was wasted.
   */
  activeColors(): number[] {
    const set = new Set<number>()
    for (const seg of this.segments) {
      for (const b of seg.balls) {
        if (b.d >= 0) set.add(b.color)
      }
    }
    return [...set]
  }

  /**
   * For the render layer: visits every visible marble with its board position.
   * Marbles with negative `d` (not out of the hole yet) are skipped.
   */
  forEachBall(fn: (ball: Ball, pos: Vec2, segIndex: number, index: number) => void): void {
    for (let s = 0; s < this.segments.length; s++) {
      const balls = this.segments[s].balls
      for (let i = 0; i < balls.length; i++) {
        if (balls[i].d < 0) continue
        fn(balls[i], this.path.pointAt(balls[i].d), s, i)
      }
    }
  }

  // --- internals ---

  private shift(seg: Segment, delta: number): void {
    for (const ball of seg.balls) ball.d += delta
  }

  private merge(frontIdx: number, backIdx: number): void {
    const front = this.segments[frontIdx]
    const behind = this.segments[backIdx]

    // Seat the front segment so it exactly touches.
    const target = behind.balls[0].d + this.cfg.spacing
    this.shift(front, target - front.balls[front.balls.length - 1].d)

    const junction = front.balls.length
    front.balls.push(...behind.balls)
    front.retreating = false
    this.segments.splice(backIdx, 1)

    // A new match may have formed at the joint: this is where combos come from.
    this.resolveMatch(frontIdx, junction)
  }

  /**
   * Finds the same-coloured run around `index` and pops it if it reaches minMatch.
   * The pop splits the segment in two; the front part slides back to close
   * the gap and, on contact, may form a new match -> chain-reaction combo.
   */
  private resolveMatch(segIndex: number, index: number): boolean {
    const seg = this.segments[segIndex]
    if (!seg) return false

    const balls = seg.balls
    if (!balls[index] || balls[index].lock) return false
    const color = balls[index].color

    // Locked marbles never join a run: they wall it off.
    let lo = index
    let hi = index
    while (lo - 1 >= 0 && balls[lo - 1].color === color && !balls[lo - 1].lock) lo--
    while (hi + 1 < balls.length && balls[hi + 1].color === color && !balls[hi + 1].lock) hi++

    if (hi - lo + 1 < this.cfg.minMatch) return false
    const neighbours = [balls[lo - 1], balls[hi + 1]].filter((b): b is Ball => !!b && !!b.lock)

    const removed = balls.slice(lo, hi + 1)
    const frontPart = balls.slice(0, lo)
    const backPart = balls.slice(hi + 1)

    const replacement: Segment[] = []
    if (frontPart.length) replacement.push({ balls: frontPart, speed: 0, retreating: false })
    if (backPart.length) replacement.push({ balls: backPart, speed: 0, retreating: false })
    this.segments.splice(segIndex, 1, ...replacement)

    this.combo = this.time - this.lastMatchTime <= this.cfg.comboWindow ? this.combo + 1 : 1
    this.lastMatchTime = this.time

    const mid = removed[Math.floor(removed.length / 2)]
    const at = this.path.pointAt(mid.d)

    // Recoil grows with the combo, and so does the pause.
    this.knockbackRemaining += this.cfg.knockbackPerCombo * this.combo
    this.pauseRemaining = Math.max(this.pauseRemaining, BALANCE.pausePerCombo * this.combo)

    this.events.onMatch?.({ balls: removed, combo: this.combo, at })

    // Power-ups on the popped marbles. The bomb is handled here because it
    // changes the chain; the others are the host's responsibility.
    for (const ball of removed) {
      if (!ball.power) continue
      const where = this.path.pointAt(ball.d)
      this.events.onPower?.(ball.power, where)
      if (ball.power === 'bomb') this.detonate(ball.d, where)
      else if (ball.power === 'lightning') this.zap(ball.color, where)
      else if (ball.power === 'slow') this.slowUntil = this.time + POWER_CONFIG.slowSeconds
      else if (ball.power === 'backwards') {
        this.reverseUntil = this.time + POWER_CONFIG.backwardsSeconds
      }
    }

    // The golden marble: a lightning strike on its colour.
    const golden = removed.find((b) => b.golden)
    if (golden) {
      const where = this.path.pointAt(golden.d)
      this.events.onGolden?.(golden, where)
      this.zap(golden.color, where)
    }

    // A pop next to a locked marble cracks it; a freed marble may now
    // complete a run of its own colour (a chain reaction).
    for (const b of neighbours) if (this.crack(b)) this.matchAt(b)

    return true
  }

  /** Takes one hit off a lock. Returns true when the marble is now free. */
  private crack(ball: Ball): boolean {
    if (!ball.lock) return false
    if (ball.lock >= 2) ball.wasStone = true
    ball.lock--
    this.events.onCrack?.(ball, this.path.pointAt(ball.d))
    if (ball.lock > 0) return false
    delete ball.lock
    return true
  }

  /** Runs the match check at a marble wherever it now sits. */
  private matchAt(ball: Ball): boolean {
    for (let s = 0; s < this.segments.length; s++) {
      const i = this.segments[s].balls.indexOf(ball)
      if (i >= 0) return this.resolveMatch(s, i)
    }
    return false
  }

  /** Chameleon marbles take a new colour every few seconds. */
  private recolor(): void {
    const palette = this.opts.palette
    if (!palette || palette.length < 2 || this.time < this.nextRecolor) return
    this.nextRecolor = this.time + RULES.chameleonEvery
    for (const seg of this.segments) {
      for (const b of seg.balls) {
        if (!b.chameleon || b.lock || b.golden) continue
        const others = palette.filter((c) => c !== b.color)
        b.color = others[pick(this.rng, others.length)]
      }
    }
  }

  /** Shifts the whole chain; the front marble must not run back past the start of the track. */
  private shiftAll(delta: number): void {
    for (const seg of this.segments) this.shift(seg, delta)

    const leader = this.segments[0]?.balls[0]
    if (leader && leader.d < 0) {
      for (const seg of this.segments) this.shift(seg, -leader.d)
    }
  }

  /** Removes expired power-ups from the marbles. */
  private expirePowers(): void {
    for (const seg of this.segments) {
      for (const ball of seg.balls) {
        if (ball.power && ball.powerExpiresAt !== undefined && this.time > ball.powerExpiresAt) {
          delete ball.power
          delete ball.powerExpiresAt
        }
      }
    }
  }

  /** Lightning: removes every marble of `color` already out of the hole. */
  private zap(color: number, at: Vec2): void {
    const removed = this.removeBalls((b) => b.color === color && b.d >= 0)
    if (removed.length === 0) return
    this.knockbackRemaining += this.cfg.knockbackPerCombo * 2
    this.pauseRemaining = Math.max(this.pauseRemaining, BALANCE.pausePerCombo * 2)
    this.events.onLightning?.(removed, at)
  }

  /** Bomb: destroys every colour around the given distance. */
  private detonate(centerD: number, at: Vec2): void {
    const radius = this.cfg.bombRadius
    const removed = this.removeBalls((b) => Math.abs(b.d - centerD) <= radius)
    if (removed.length === 0) return

    this.knockbackRemaining += this.cfg.knockbackPerCombo * 2
    this.pauseRemaining = Math.max(this.pauseRemaining, BALANCE.pausePerCombo * 2)
    this.events.onBomb?.(removed, at)
  }

  /**
   * Deletes the marbles that match the predicate and splits the rest into new
   * segments by adjacency. Used by the bomb and by cutting the feed.
   */
  private removeBalls(predicate: (b: Ball) => boolean): Ball[] {
    const removed: Ball[] = []
    const rebuilt: Segment[] = []

    for (const seg of this.segments) {
      let run: Ball[] = []
      for (const ball of seg.balls) {
        if (predicate(ball)) {
          removed.push(ball)
          if (run.length) rebuilt.push({ balls: run, speed: 0, retreating: false })
          run = []
        } else {
          run.push(ball)
        }
      }
      if (run.length) rebuilt.push({ balls: run, speed: 0, retreating: false })
    }

    this.segments.splice(0, this.segments.length, ...rebuilt)
    return removed
  }
}
