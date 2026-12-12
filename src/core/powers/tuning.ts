/**
 * Numbers behind the hero powers that the catalog entry does not carry.
 * The catalog (`CHARACTER_POWERS`) stays the source of charge, magnitude
 * and duration; these are the shapes around them.
 */
import type { PowerId } from './types'

/**
 * Changing any value here changes replays: bump `SIM_VERSION` and
 * regenerate the goldens (docs/DEVELOPING.md). Server bounds that depend on
 * a power (`MAX_POPS_PER_CAST`, `EXTRA_MARBLES_PER_CAST`) live below and are
 * read by server/validate.ts.
 */
export const TUNING = {
  /** Meter units per popped marble: 2 = +1 pop (the meter counts halves). */
  halfPerPop: 2,
  /** In a chain reaction (combo ≥ 2) each pop counts +50%. */
  halfPerComboPop: 3,
  /** Level size (marbles) at which the catalog charge applies as is. */
  refBalls: 130,
  /** No level makes a power cheaper than this many pops. */
  minCharge: 8,

  /** Rapid fire: reload interval and projectile speed multipliers. */
  rapidReload: 0.5,
  rapidSpeed: 1.5,
  /** Bank shot: how many walls a shot may bounce off. */
  bankBounces: 2,
  /** Foresight: how many upcoming marbles are shown. */
  foresightCount: 3,
  /** Pickpocket: path coins fly to the hero for this long (s). */
  magnetSeconds: 15,
  /** Roar / Judgement / Chomp hold the chain still after the shove (s). */
  roarPause: 0.5,
  judgementPause: 1,
  /** Anubis pushes a chain back at most this % of the distance its front has travelled. */
  judgementMaxShare: 35,
  /** Chomp: ticks from the cast until the jaws close. */
  chompDelay: 20,
  /** Double shot: half-angle of the V, as an exact unit vector (0.12 rad ≈ 6.9°). */
  vCos: 0.992808635853866,
  vSin: 0.11971220728891936,
  /** Venom: how far (marbles) the poison looks past the run for the same colour. */
  venomReach: 4,
  venomCap: 12,
  /** Fire shot: the spread along same-coloured neighbours is capped. */
  fireCap: 15,
  /** Fox fire: flames land at these offsets after the cast (ticks). */
  foxFireLand: [22, 34, 46] as readonly number[],
  /** Fox fire: largest group a flame takes. */
  foxFireGroup: 2,
  /** Fire breath: the cone half-width grows with distance (px per px). */
  breathWiden: 0.16,
  /** Fire breath: ticks between successive marbles catching fire. */
  breathStep: 3,
  breathDelay: 8,
  /** Colour purge: how far from the front the purge reaches (marbles). */
  purgeReach: 15,
  /** Riddle: shots whose colour follows the aim. */
  riddleShots: 5,
} as const

/**
 * Most marbles a single cast can remove directly, per power (server-side
 * plausibility bound, see server/validate.ts). Marbles that pop afterwards
 * because the gap closed are ordinary chain reactions and are covered by
 * the generic per-shot bound.
 */
export const MAX_POPS_PER_CAST: Record<PowerId, number> = {
  colorPick: 0,
  slowdown: 0,
  bankShot: 0,
  rapidFire: 0,
  foresight: 0,
  stash: 0,
  pickpocket: 0,
  pounce: 0,
  dam: 0,
  wildcard: 0,
  venom: 12,
  bombMarble: 7,
  doubleShot: 0,
  chomp: 8,
  roar: 0,
  colorPurge: 15,
  lockOn: 0,
  foxFire: 6,
  fireBreath: 12,
  fireShot: 15,
  judgement: 0,
  riddle: 0,
  // Unifies 10 marbles: one shot then pops all of them at once.
  sandstorm: 11,
}

/** Extra marbles a cast puts on the board (double shot fires two per shot). */
export const EXTRA_MARBLES_PER_CAST: Partial<Record<PowerId, number>> = {
  doubleShot: 3,
}
