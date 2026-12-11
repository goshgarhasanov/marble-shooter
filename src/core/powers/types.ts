/**
 * Hero powers: shared types.
 *
 * Every power rule in this folder is PURE and DETERMINISTIC: no Phaser, no
 * DOM, no `Math.random` (an `Rng` is injected), no trigonometry (directions
 * are vectors, normalised with `Math.sqrt`, which is exact in IEEE 754), and
 * all timing is in integer 60 Hz ticks. The same code runs in the browser
 * scene today and in the replay sim (`src/core/sim/`) and on the server.
 *
 * A power never touches the chain directly. It reads a `PowerBoard` (a
 * read-only view of the tracks and the shooter) and returns `PowerEffect`s,
 * plain data the host applies: the Phaser scene now, the sim later. The
 * visual layer (`src/game/powerFx.ts`) reads the same effects to draw them.
 */
import type { Ball } from '../Chain'
import type { Vec2 } from '../types'

/** Fixed simulation rate. Durations are stored in ticks, never in ms. */
export const TICK_HZ = 60

/** Seconds → ticks (rounded). Only for constants: gameplay keeps ticks. */
export function ticksOf(seconds: number): number {
  return Math.round(seconds * TICK_HZ)
}

export const POWER_IDS = [
  'colorPick',
  'slowdown',
  'bankShot',
  'rapidFire',
  'foresight',
  'stash',
  'pickpocket',
  'pounce',
  'dam',
  'wildcard',
  'venom',
  'bombMarble',
  'doubleShot',
  'chomp',
  'roar',
  'colorPurge',
  'lockOn',
  'foxFire',
  'fireBreath',
  'fireShot',
  'judgement',
  'riddle',
  'sandstorm',
] as const
export type PowerId = (typeof POWER_IDS)[number]

export function isPowerId(id: string): id is PowerId {
  return (POWER_IDS as readonly string[]).includes(id)
}

/**
 * A modifier carried by the NEXT fired marble(s). Consumed one per shot,
 * in order (`PowerRuntime.shotMods`).
 */
export type ShotMod = 'wild' | 'venom' | 'bomb' | 'pierce' | 'double' | 'lock' | 'fire'

/** One track as the powers see it. */
export interface PowerTrack {
  /** Segments front (nearest the skull) to back; balls front to back. */
  readonly segments: ReadonlyArray<{ readonly balls: readonly Ball[] }>
  /** Track length (px). */
  readonly length: number
  pointAt(d: number): Vec2
}

/** Read-only view of the game state a power needs. */
export interface PowerBoard {
  readonly tracks: readonly PowerTrack[]
  /** Marble spacing (= diameter) in px. */
  readonly spacing: number
  /** Shooter (frog / hero) centre. */
  readonly shooter: Vec2
  /** Colour in the mouth and on the back. */
  readonly loaded: number
  readonly next: number
  /** Play-field bounds for bank shots. */
  readonly bounds: { x0: number; y0: number; x1: number; y1: number }
}

/**
 * What a power does to the game, as data. The host applies effects in
 * order; ids that are already gone are skipped.
 */
export type PowerEffect =
  /** Remove marbles (scored as power pops; they never charge the meter). */
  | { kind: 'pop'; track: number; ids: number[]; by: PowerId }
  /** Repaint marbles. */
  | { kind: 'recolor'; track: number; ids: number[]; color: number }
  /** Shove the whole chain back from the skull and hold it still. */
  | { kind: 'push'; track: number; distance: number; pauseTicks: number }
  /** The marble in the mouth becomes `color`. */
  | { kind: 'load'; color: number }
  /**
   * Stash slot. `store`: the loaded marble goes into the slot, the queue
   * advances. `retrieve`: `color` comes back into the mouth, the old loaded
   * marble moves to the back.
   */
  | { kind: 'stash'; action: 'store' | 'retrieve'; color: number }
  /** Every path coin on the board is collected. */
  | { kind: 'grabCoins' }

/** Result of a successful cast. */
export interface PowerCast {
  id: PowerId
  tick: number
  /** Effects to apply right now. */
  effects: PowerEffect[]
  /** Effects scheduled for later ticks (already queued in the runtime). */
  scheduled: Array<{ at: number; effect: PowerEffect }>
  /** Where the aim pointed (first marble on the aim ray), if anywhere. */
  target?: Vec2
  /** The colour the power chose (colour pick, purge, sandstorm, riddle). */
  color?: number
  /** False when the cast spent no charge (stash retrieval). */
  paid: boolean
}

/** Where a shot struck the chain (mirrors `HitResult`). */
export interface ShotHit {
  track: number
  segIndex: number
  ballIndex: number
  side: 'front' | 'back'
}

/** What happens when a modified shot lands. */
export interface Impact {
  /** Insert the shot with this colour; null = the shot is consumed. */
  insertColor: number | null
  effects: PowerEffect[]
}
