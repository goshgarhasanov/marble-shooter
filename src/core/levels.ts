/**
 * Level definitions.
 *
 * The game goes from one procedural spiral to separate levels. Each level
 * changes four things: the TRACK (table), the NUMBER OF COLOURS, the SPEED
 * and the VISUAL THEME (frog colour included). With all four changing, the
 * same mechanic feels fresh many times over; "it is always the same" is
 * what loses players on a portal.
 *
 * This file does not touch Phaser: curves are built in
 * `src/core/sim/paths.ts`, the look comes from the scene table
 * (`src/core/scenes.ts`). Only NUMBERS live here, so the difficulty curve
 * can be tested without a browser (test/levels.test.ts, scripts/simBot.ts).
 *
 * GOTCHA: these numbers feed the deterministic simulation. Any change that
 * alters a level changes its replays: bump `SIM_VERSION` in
 * src/core/sim/version.ts and regenerate the goldens (docs/DEVELOPING.md).
 * To add a mechanic see "How to add a level mechanic" there.
 */

import { BALANCE } from './balance'
import { mulberry32, pick } from './rng'

/** Track shape; built by `src/core/sim/paths.ts`. */
export type PathKind =
  | 'spiral'
  | 'doubleSpiral'
  | 'serpentine'
  | 'figureEight'
  | 'labyrinth'
  | 'loop'

/** Track palette id: the scenery picks it (src/core/scenes.ts), `src/game/theme.ts` resolves it. */
export type ThemeId = 'temple' | 'jungle' | 'ice' | 'volcano' | 'dusk' | 'abyss'

/** Everything that defines a level's difficulty (pure numbers; see `levelSpec`). */
export interface LevelSpec {
  /** Starts at 1. */
  number: number
  path: PathKind
  /** Number of different colours in this level (3..6). Fewer colours = easier matches. */
  colors: number
  /** Chain march speed factor. */
  speed: number
  /** Total marbles in the level. */
  balls: number
  /** Meter target: reaching this score cuts the feed. */
  meterTarget: number
  /**
   * Reasonable shot count for three stars. Derived from `balls` and
   * `colors` when the table omits it; a hand-written value wins over the
   * derived one because a single level's track (a tight bend, a long
   * straight) can shift par more than the derivation can see.
   */
  parShots: number
  /** Marbles already on the track when the level starts. */
  preFill: number
  /**
   * Chance that a new marble repeats the previous colour. High values make
   * long single-colour runs and huge chain reactions (easy); low values make
   * a mixed chain (hard). Playtests showed late levels collapsing in a dozen
   * shots at a flat 0.5, so this falls with the level too.
   */
  cluster: number
  /** Chapter on the world map (1..CHAPTER_COUNT). */
  chapter: number
  /** Special rules of this level (all off on a classic level). */
  rules: LevelRules
  /** Active mechanics, in display order (empty on a classic level). */
  mechanics: Mechanic[]
  /** Set on the level that introduces a mechanic for the first time. */
  intro?: Mechanic
}

/**
 * Level mechanics. Each one is introduced on its own teaching level (see
 * `MECHANIC_INTRO`) and then mixed into later levels.
 *
 * - ice: some marbles are frozen; a frozen marble does not match until one
 *   hit (a shot into it, or a pop next to it) breaks the ice.
 * - shots: the frog has a limited number of shots.
 * - boss: a guardian with hit points; every popped marble hurts it, and
 *   when it falls the whole chain shatters. It strikes back (petrifies
 *   marbles, makes the chain surge).
 * - timer: clear the level before the clock runs out.
 * - stone: like ice, but two hits.
 * - tide: the chain surges forward and rolls back in waves.
 * - twin: two tracks, two holes, one frog in the middle.
 * - chameleon: some marbles change colour every few seconds.
 */
export type Mechanic = 'ice' | 'shots' | 'boss' | 'timer' | 'stone' | 'tide' | 'twin' | 'chameleon'

/** Extra rules of a level (ice, clock, shot limit, boss, twin tracks...); built by `mechanicsOf`. */
export interface LevelRules {
  /** Fraction of marbles locked in ice (1 hit). */
  ice: number
  /** Fraction of marbles locked in stone (2 hits). */
  stone: number
  /** Fraction of colour-changing marbles. */
  chameleon: number
  /** Shots available; 0 = unlimited. */
  shotLimit: number
  /** Seconds to clear the level; 0 = no clock. */
  timeLimit: number
  tide: boolean
  twin: boolean
  /** Boss hit points; 0 = no boss. */
  bossHp: number
}

/**
 * Level that introduces each mechanic: the first lands on level 3 (first
 * session), then something new every 3-7 levels up to 36.
 */
export const MECHANIC_INTRO: Readonly<Record<Mechanic, number>> = {
  ice: 3,
  shots: 6,
  boss: 10,
  timer: 13,
  stone: 16,
  tide: 23,
  twin: 27,
  chameleon: 36,
}

/** Tunables of the special rules. */
export const RULES = {
  iceShare: 0.12,
  stoneShare: 0.08,
  chameleonShare: 0.1,
  /**
   * Shot limit = par * this (more on the teaching level). Tuned with the
   * headless bot: at 1.8/2.2 an average aimer ran out on the teaching level.
   */
  shotLimitOfPar: 2,
  shotLimitOfParIntro: 2.6,
  /** Timed levels carry fewer marbles and this much time per feed-second. */
  timerBallShare: 0.8,
  timerFeedFactor: 2.4,
  timerBase: 25,
  /** Boss hit points as a share of the level's marbles; always below 1. */
  bossHpShare: 0.55,
  /** Tide: forward surge and roll-back, seconds and speed factors. */
  tideSurgeSeconds: 2.6,
  tideBackSeconds: 1.4,
  tideSurge: 1.6,
  tideBack: 0.7,
  /** Boss surge attack: speed factor and seconds. */
  bossSurge: 1.4,
  bossSurgeSeconds: 3.5,
  /** Seconds between boss attacks (enraged under half HP: x0.6). */
  bossAttackEvery: 9,
  /** Marbles a petrify attack turns to stone. */
  bossPetrify: 3,
  /** Chameleon marbles change colour this often (s). */
  chameleonEvery: 2.6,
  /** A rewarded continue on a shot-limited / timed level adds this much room. */
  continueShots: 10,
  continueSeconds: 20,
  /** Teaching levels run slower: a new rule should not meet a new speed. */
  introSpeed: 0.9,
  /** Two chains at once: each runs a little slower. */
  twinSpeed: 0.9,
  /** A chapter's first level is a breather (sawtooth difficulty). */
  breatherSpeed: 0.93,
  /**
   * The serpentine is the hardest track (its rows hide each other, so fewer
   * marbles are in reach): from chapter 7 on its levels were the spikes of
   * the curve. Sim bot, HUMAN skill, 12 seeds: level 86 won 4 of 12 between
   * neighbours that won 12 of 12 (85) and the chapter's other hard levels
   * (83, 89: about half). Slowing the chain did not help (x0.88: still 2 of
   * 6); longer colour runs did. Non-boss serpentine levels past
   * `serpentineFrom` add this to the cluster chance (level 86: 7 of 12).
   */
  serpentineCluster: 0.1,
  serpentineFrom: 60,
} as const

/** Number of chapters on the world map. */
export const CHAPTER_COUNT = 10

/** Total number of levels. The game ends after the last one. */
export const LEVEL_COUNT = 100

/** Levels shown per page on the level map (= one chapter). */
export const LEVELS_PER_PAGE = 10

/** Chapter of level n (1-based). */
export function chapterOf(n: number): number {
  return Math.floor((Math.max(1, Math.min(LEVEL_COUNT, Math.floor(n))) - 1) / LEVELS_PER_PAGE) + 1
}

const PATHS: readonly PathKind[] = [
  'spiral',
  'serpentine',
  'loop',
  'doubleSpiral',
  'figureEight',
  'labyrinth',
]

/**
 * Track of the first twelve levels, kept from the original hand-made set so
 * the opening plays the same as before.
 */
const OPENING: readonly PathKind[] = [
  'spiral',
  'serpentine',
  'spiral',
  'loop',
  'doubleSpiral',
  'figureEight',
  'labyrinth',
  'serpentine',
  'doubleSpiral',
  'figureEight',
  'labyrinth',
  'doubleSpiral',
]

/** Difficulty endpoints: level 1 → level 100. */
const CURVE = {
  speed: [0.9, 2.2],
  balls: [62, 230],
  meter: [1800, 9000],
  preFill: [24, 44],
  cluster: [0.55, 0.28],
} as const

/**
 * Colour count by level. Steps up early and then holds at the palette's six
 * colours; from there speed, chain length and pre-fill carry the difficulty.
 */
function colorsFor(n: number): number {
  if (n <= 4) return 3
  if (n <= 15) return 4
  if (n <= 35) return 5
  return 6
}

function lerp([a, b]: readonly [number, number], t: number): number {
  return a + (b - a) * t
}

/**
 * Track shape. After the opening the track cycles every six levels, so
 * neighbouring levels never share one. (The look comes from the scenery,
 * src/core/scenes.ts.)
 */
function pathFor(n: number): PathKind {
  return n <= OPENING.length ? OPENING[n - 1] : PATHS[(n - 1) % PATHS.length]
}

const NO_RULES: LevelRules = {
  ice: 0,
  stone: 0,
  chameleon: 0,
  shotLimit: 0,
  timeLimit: 0,
  tide: false,
  twin: false,
  bossHp: 0,
}

/** Mechanics that can be mixed into ordinary levels (boss only every 10th). */
const MIXABLE: readonly Mechanic[] = ['ice', 'shots', 'timer', 'stone', 'tide', 'twin', 'chameleon']

/** Fixed extras on boss levels: each guardian brings its own twist. */
const BOSS_EXTRAS: Readonly<Record<number, Mechanic[]>> = {
  10: [],
  20: ['ice'],
  30: ['tide'],
  40: ['stone'],
  50: ['twin'],
  60: ['chameleon'],
  70: ['stone', 'tide'],
  80: ['twin', 'ice'],
  90: ['chameleon', 'stone'],
  100: ['stone', 'tide'],
}

function unlocked(m: Mechanic, n: number): boolean {
  return n > MECHANIC_INTRO[m]
}

/** The clock and the shot limit together are too punishing: never both. */
function compatible(set: Mechanic[], m: Mechanic): boolean {
  if (set.includes(m)) return false
  if (m === 'timer' && set.includes('shots')) return false
  if (m === 'shots' && set.includes('timer')) return false
  if (m === 'ice' && set.includes('stone')) return false
  if (m === 'stone' && set.includes('ice')) return false
  return true
}

const mechanicCache = new Map<number, Mechanic[]>()

/**
 * Mechanics of level n. Teaching levels carry only their new rule, boss
 * levels their fixed set, a chapter's first level is classic (a breather),
 * and the rest draw from what is already unlocked — deterministic per level,
 * never the same set twice in a row, more at once in later chapters.
 */
export function mechanicsOf(level: number): Mechanic[] {
  const n = Math.min(LEVEL_COUNT, Math.max(1, Math.floor(level) || 1))
  const cached = mechanicCache.get(n)
  if (cached) return cached

  let set: Mechanic[]
  const intro = (Object.keys(MECHANIC_INTRO) as Mechanic[]).find((m) => MECHANIC_INTRO[m] === n)
  if (intro) set = [intro]
  else if (n % LEVELS_PER_PAGE === 0) set = ['boss', ...(BOSS_EXTRAS[n] ?? [])]
  else if (n % LEVELS_PER_PAGE === 1 || n < MECHANIC_INTRO.ice) set = []
  else {
    const pool = MIXABLE.filter((m) => unlocked(m, n))
    const chapter = chapterOf(n)
    const rng = mulberry32(n * 7919 + 17)
    // Early chapters: one rule or none; later: one or two.
    const want = chapter <= 2 ? (rng() < 0.75 ? 1 : 0) : chapter <= 5 ? 1 : rng() < 0.55 ? 2 : 1
    const prev = n > 1 ? mechanicsOf(n - 1) : []
    set = []
    for (let tries = 0; set.length < want && tries < 40; tries++) {
      const m = pool[pick(rng, pool.length)]
      if (!compatible(set, m)) continue
      // Do not repeat the previous level's single rule.
      if (want === 1 && prev.length === 1 && prev[0] === m && pool.length > 1) continue
      set.push(m)
    }
    if (set.length > 0 && set.length === prev.length && set.every((m) => prev.includes(m))) set.pop()
  }
  mechanicCache.set(n, set)
  return set
}

/** Seconds the chain needs to feed `fed` marbles onto one track at `speed`. */
function feedTime(fed: number, speed: number): number {
  return (fed * BALANCE.spacing) / (BALANCE.marchSpeed * speed)
}

/**
 * Definition of level n, clamped to 1..LEVEL_COUNT.
 *
 * The base curve grows strictly from one level to the next (faster chain,
 * more marbles, a higher meter target, more pre-fill). On top of it each
 * level gets its own rules, and teaching levels and chapter openers ease
 * the speed a little — a sawtooth, so a new rule never meets a new speed.
 */
export function levelSpec(n: number): LevelSpec {
  const base = baseSpec(n)
  const number = base.number
  const mechanics = mechanicsOf(number)
  const has = (m: Mechanic): boolean => mechanics.includes(m)
  const intro = (Object.keys(MECHANIC_INTRO) as Mechanic[]).find((m) => MECHANIC_INTRO[m] === number)

  let { speed, balls, meterTarget } = base
  if (intro) speed = Math.round(speed * RULES.introSpeed * 1000) / 1000
  else if (number > 1 && number % LEVELS_PER_PAGE === 1) speed = Math.round(speed * RULES.breatherSpeed * 1000) / 1000
  if (has('twin')) speed = Math.round(speed * RULES.twinSpeed * 1000) / 1000
  let cluster = base.cluster
  if (base.path === 'serpentine' && number > RULES.serpentineFrom && !has('boss')) {
    cluster = Math.round((cluster + RULES.serpentineCluster) * 1000) / 1000
  }

  if (has('timer')) {
    balls = Math.round(balls * RULES.timerBallShare)
    meterTarget = Math.round((meterTarget * RULES.timerBallShare) / 10) * 10
  }

  const rules: LevelRules = { ...NO_RULES }
  rules.ice = has('ice') ? RULES.iceShare : 0
  rules.stone = has('stone') ? RULES.stoneShare : 0
  rules.chameleon = has('chameleon') ? RULES.chameleonShare : 0
  rules.tide = has('tide')
  rules.twin = has('twin')
  rules.bossHp = has('boss') ? Math.round(balls * RULES.bossHpShare) : 0

  // Par: a boss falls after `bossHp` pops, so the par follows the HP.
  const parShots = parFor(rules.bossHp > 0 ? rules.bossHp : balls, base.colors)
  if (has('shots')) {
    rules.shotLimit = Math.round(parShots * (intro === 'shots' ? RULES.shotLimitOfParIntro : RULES.shotLimitOfPar))
  }
  if (has('timer')) {
    const tracks = rules.twin ? 2 : 1
    const fed = Math.max(0, balls - base.preFill) / tracks
    rules.timeLimit = Math.round((feedTime(fed, speed) * RULES.timerFeedFactor + RULES.timerBase) / 5) * 5
  }

  return {
    ...base,
    speed,
    cluster,
    balls,
    meterTarget,
    parShots,
    rules,
    mechanics,
    intro,
  }
}

/** Fastest the feeding chain can move, as a factor of `spec.speed`. */
export function peakSpeedFactor(spec: LevelSpec): number {
  // The boss's surge can land during a tide surge: the factors multiply.
  return (spec.rules.tide ? RULES.tideSurge : 1) * (spec.rules.bossHp > 0 ? RULES.bossSurge : 1)
}

/** Number of tracks (and chains) in the level. */
export function tracksOf(spec: LevelSpec): number {
  return spec.rules.twin ? 2 : 1
}

/**
 * The monotonic base curve of level n, before the level's own rules.
 * Every number grows strictly from one level to the next.
 */
export function baseSpec(n: number): Omit<LevelSpec, 'rules' | 'mechanics' | 'intro'> {
  const number = Math.min(LEVEL_COUNT, Math.max(1, Math.floor(n) || 1))
  const t = (number - 1) / (LEVEL_COUNT - 1)

  const speed = Math.round(lerp(CURVE.speed, t) * 1000) / 1000
  // Linear with a slope above one marble per level, so it never stalls.
  const balls = Math.round(lerp(CURVE.balls, t))
  const meterTarget = Math.round(lerp(CURVE.meter, t) / 10) * 10
  const preFill = Math.round(lerp(CURVE.preFill, t))
  const cluster = Math.round(lerp(CURVE.cluster, t) * 1000) / 1000
  const colors = colorsFor(number)

  return {
    number,
    chapter: chapterOf(number),
    path: pathFor(number),
    colors,
    speed,
    balls,
    meterTarget,
    preFill,
    cluster,
    parShots: parFor(balls, colors),
  }
}

/** Whether level n is the final level. */
export function isLastLevel(n: number): boolean {
  return Math.floor(n) >= LEVEL_COUNT
}

/**
 * Par shot count.
 *
 * Theoretical floor: one shot removes a net `ballsPerShot` marbles from the
 * chain (the shot marble joins, a triple pops). A par below that would make
 * 3 stars impossible, so `parSlack` is always above 1.
 */
function parFor(balls: number, colors: number): number {
  const { ballsPerShot, parSlack, parPerColor } = BALANCE.stars
  const colorPenalty = 1 + parPerColor * (colors - 3)
  return Math.round((balls / ballsPerShot) * parSlack * colorPenalty)
}

/**
 * End-of-level stars: the criterion is SHOT EFFICIENCY, NOT TIME.
 *
 * An uncleared level gets 0 stars; a cleared level gets at least 1 star no
 * matter how far par was exceeded. Progress is tied to stars, and a player
 * who gets zero for a level they finished gets stuck and quits.
 */
export function starsFor(level: number, shotsFired: number, cleared: boolean): 0 | 1 | 2 | 3 {
  if (!cleared) return 0

  const par = levelSpec(level).parShots
  const shots = Math.max(0, Math.floor(shotsFired))

  // Thresholds are rounded integers: "2 stars within par * 1.3 shots" did
  // not hold with a decimal comparison (33.8 > 33.8 is false but 34 > 33.8).
  if (shots <= par) return 3
  if (shots <= Math.round(par * BALANCE.stars.twoStar)) return 2
  return 1
}
