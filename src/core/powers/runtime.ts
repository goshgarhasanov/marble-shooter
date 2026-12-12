/**
 * Per-level power state: the charge meter, the timers of timed powers, the
 * queue of shot modifiers and the effects scheduled for later ticks.
 *
 * Plain JSON data (no class, no closures) so the sim can snapshot it,
 * hash it and carry it across a scene rebuild.
 */
import type { CharacterPower } from '../catalog'
import { TUNING } from './tuning'
import type { PowerEffect, PowerId, ShotMod } from './types'
import { ticksOf } from './types'

export interface PowerRuntime {
  readonly id: PowerId
  /** Marbles popped to fill the meter (catalog value). */
  readonly charge: number
  readonly magnitude: number
  /** Effect length in ticks for timed powers (0 for instant ones). */
  readonly durationTicks: number
  /** Meter in half-pops (integer arithmetic: +2 per pop, +3 in a combo). */
  meter: number
  /** Paid casts this level. */
  uses: number
  /** Chain march multiplier (0 = stopped) and the tick it ends. */
  marchFactor: number
  marchUntil: number
  rapidUntil: number
  bankUntil: number
  foresightUntil: number
  magnetUntil: number
  /** Modifiers for the next shots, consumed one per shot. */
  shotMods: ShotMod[]
  /** Shots left whose colour follows the aim (Riddle). */
  riddleShots: number
  /** Stash slot: the held colour, or null. */
  stash: number | null
  /** Effects due at later ticks (fox fire flames, the fire-breath sweep). */
  pending: Array<{ at: number; effect: PowerEffect }>
  /** Pickpocket was used this level: +25% level coins. */
  coinBonus: boolean
}

/** Fresh runtime for one level attempt: empty meter, no timers, nothing armed. */
export function createRuntime(id: PowerId, power: CharacterPower): PowerRuntime {
  return {
    id,
    charge: Math.max(1, power.charge),
    magnitude: power.magnitude ?? 1,
    durationTicks: power.durationSec ? ticksOf(power.durationSec) : 0,
    meter: 0,
    uses: 0,
    marchFactor: 1,
    marchUntil: 0,
    rapidUntil: 0,
    bankUntil: 0,
    foresightUntil: 0,
    magnetUntil: 0,
    shotMods: [],
    riddleShots: 0,
    stash: null,
    pending: [],
    coinBonus: false,
  }
}

/** Meter capacity in half-pops. */
export function capacity(rt: PowerRuntime): number {
  return rt.charge * TUNING.halfPerPop
}

/**
 * The player popped `count` marbles (in a combo when `combo ≥ 2`).
 * Returns true when this filled the meter.
 */
export function addPops(rt: PowerRuntime, count: number, combo = 1): boolean {
  if (count <= 0) return false
  const cap = capacity(rt)
  const was = rt.meter
  const per = combo >= 2 ? TUNING.halfPerComboPop : TUNING.halfPerPop
  rt.meter = Math.min(cap, rt.meter + count * per)
  return was < cap && rt.meter >= cap
}

/** Meter fill 0..1 for the HUD badge. */
export function meterFraction(rt: PowerRuntime): number {
  return Math.min(1, rt.meter / capacity(rt))
}

/** The meter is full. */
export function isCharged(rt: PowerRuntime): boolean {
  return rt.meter >= capacity(rt)
}

/** A cast is possible: full meter, or a free stash retrieval. */
export function canCast(rt: PowerRuntime): boolean {
  return isCharged(rt) || (rt.id === 'stash' && rt.stash !== null)
}

// ------------------------------------------------------------ timed queries

/** Chain march multiplier at `tick` (1 = normal, 0 = stopped). */
export function marchFactorAt(rt: PowerRuntime, tick: number): number {
  return tick < rt.marchUntil ? rt.marchFactor : 1
}

/** Fire interval multiplier (Rapid Fire halves it). */
export function reloadScale(rt: PowerRuntime, tick: number): number {
  return tick < rt.rapidUntil ? TUNING.rapidReload : 1
}

/** Projectile speed multiplier (Rapid Fire). */
export function shotSpeedScale(rt: PowerRuntime, tick: number): number {
  return tick < rt.rapidUntil ? TUNING.rapidSpeed : 1
}

/** Penguin's bank shot is active at `tick` (shots bounce off the walls). */
export function bankActive(rt: PowerRuntime, tick: number): boolean {
  return tick < rt.bankUntil
}

/** Owl's foresight is active at `tick` (the HUD shows the colour queue). */
export function foresightActive(rt: PowerRuntime, tick: number): boolean {
  return tick < rt.foresightUntil
}

/** Fox's pickpocket coin magnet is active at `tick` (the sim grabs every coin on the board). */
export function magnetActive(rt: PowerRuntime, tick: number): boolean {
  return tick < rt.magnetUntil
}

/** Length of this hero's timed effect in ticks (0 for instant powers). */
function timedSpan(rt: PowerRuntime): number {
  return rt.id === 'pickpocket' ? ticksOf(TUNING.magnetSeconds) : rt.durationTicks
}

/**
 * The timed effect still running, as a 0..1 fraction left (for the HUD
 * ring), or 0 when nothing timed is active.
 */
export function timedLeft(rt: PowerRuntime, tick: number): number {
  const end = Math.max(rt.marchUntil, rt.rapidUntil, rt.bankUntil, rt.foresightUntil, rt.magnetUntil)
  const span = timedSpan(rt)
  if (tick >= end || span <= 0) return 0
  return Math.min(1, (end - tick) / span)
}

/** Shot-based powers still armed (modifiers + riddle shots). */
export function armedShots(rt: PowerRuntime): number {
  return rt.shotMods.length + rt.riddleShots
}

/**
 * Called once per fired shot: returns the modifier this shot carries (or
 * null) and counts down the Riddle.
 */
export function onFire(rt: PowerRuntime): ShotMod | null {
  if (rt.riddleShots > 0) rt.riddleShots--
  return rt.shotMods.shift() ?? null
}

/** Effects that fall due at `tick` (removed from the queue, in schedule order). */
export function duePending(rt: PowerRuntime, tick: number): PowerEffect[] {
  if (rt.pending.length === 0) return []
  const due = rt.pending.filter((p) => p.at <= tick).map((p) => p.effect)
  if (due.length > 0) rt.pending = rt.pending.filter((p) => p.at > tick)
  return due
}
