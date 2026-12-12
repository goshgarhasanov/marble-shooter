/**
 * The contract between `powers/index.ts` (dispatch) and the per-power rule
 * files (`timed.ts`, `shots.ts`, `strikes.ts`). A rule gets a read-only
 * view of the board plus the runtime and returns effects as plain data; the
 * host (LevelSim) applies them. Same determinism rules as ./types.ts.
 */
import type { Rng } from '../rng'
import type { Vec2 } from '../types'
import type { PowerRuntime } from './runtime'
import type { PowerBoard, PowerEffect } from './types'

/** Everything a power rule may read when it is cast. */
export interface CastContext {
  rt: PowerRuntime
  tick: number
  board: PowerBoard
  /** World point the player aims at (the aim ray runs shooter → aim). */
  aim: Vec2
  rng: Rng
}

/** What a rule returns; `null` = nothing to do (the charge is kept). */
export interface RuleResult {
  effects: PowerEffect[]
  scheduled?: Array<{ at: number; effect: PowerEffect }>
  target?: Vec2
  color?: number
}

/**
 * One power's cast logic. Register a new one in the `RULES` table of
 * ./index.ts; return `null` when there is nothing to hit so the charge is kept.
 */
export type PowerRule = (ctx: CastContext) => RuleResult | null
