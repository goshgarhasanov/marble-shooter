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

export type PowerRule = (ctx: CastContext) => RuleResult | null
