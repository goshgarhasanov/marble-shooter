import { BALANCE } from './balance'
import { POWER_CONFIG } from './powerups'

/**
 * Game constants scaled at runtime.
 *
 * `BALANCE` holds the reference values (for the 960x640 design size). The
 * spiral may be smaller or larger on a real device; then marbles and speeds
 * must scale by the same ratio, otherwise marbles look huge on a phone and
 * the chain runs too fast.
 *
 * Distance units are px, so they are all multiplied by one factor; that
 * keeps play time the same on every screen. (The simulation always uses
 * the canonical board, scale 1, so replays do not depend on the screen.)
 */
export interface GameConfig {
  spacing: number
  ballRadius: number
  marchSpeed: number
  pullbackSpeed: number
  projectileSpeed: number
  knockbackPerCombo: number
  knockbackSpeed: number
  bombRadius: number
  minMatch: number
  comboWindow: number
}

/**
 * @param scale Screen scale: multiplies the distance units.
 * @param speed Level speed factor (`levelSpec().speed`). Only affects the
 *   chain's march speed: pullback and projectile speed must stay fixed,
 *   otherwise difficulty does not rise, the whole game just speeds up and
 *   gets out of control.
 */
export function scaledConfig(scale: number, speed = 1): GameConfig {
  return {
    spacing: BALANCE.spacing * scale,
    ballRadius: BALANCE.ballRadius * scale,
    marchSpeed: BALANCE.marchSpeed * scale * speed,
    pullbackSpeed: BALANCE.pullbackSpeed * scale,
    projectileSpeed: BALANCE.projectileSpeed * scale,
    knockbackPerCombo: BALANCE.knockbackPerCombo * scale,
    knockbackSpeed: BALANCE.knockbackSpeed * scale,
    bombRadius: BALANCE.spacing * POWER_CONFIG.bombRadiusInBalls * scale,
    // Scale-independent: these are not distances.
    minMatch: BALANCE.minMatch,
    comboWindow: BALANCE.comboWindow,
  }
}

/** Config at scale 1 and level speed 1 (tests, defaults). */
export const DEFAULT_CONFIG = scaledConfig(1)
