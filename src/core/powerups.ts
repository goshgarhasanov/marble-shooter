/**
 * The genre's classic power-up marbles. One is attached to a random marble
 * in the chain; popping that marble fires the power. If it expires, the
 * marble turns back to normal, so the player has to hit it in time.
 * (Separate from the hero powers in ./powers/.)
 */
/** `lightning` clears every marble of the struck colour (the classic lightning ball). */
export type PowerUp = 'bomb' | 'slow' | 'backwards' | 'accuracy' | 'lightning'

/** Every power-up the chain may carry (the sim picks with its `powers` stream). */
export const POWER_UPS: readonly PowerUp[] = ['bomb', 'slow', 'backwards', 'accuracy', 'lightning']

/** Power-up timings and sizes. Gameplay numbers: changing them changes replays (`SIM_VERSION`). */
export const POWER_CONFIG = {
  /** How long a power-up marble stays before turning back to normal (s). */
  ttl: 9,
  /** Minimum time between two power-up marbles (s). */
  spawnInterval: 11,
  /** Bomb radius: a distance along the track, in marble lengths. */
  bombRadiusInBalls: 3.2,
  /** Slow: the march speed is multiplied by this factor for this long. */
  slowFactor: 0.32,
  slowSeconds: 8,
  /** Backwards: the chain goes back at this speed for this long. */
  backwardsSeconds: 4.5,
  backwardsSpeedFactor: 2.2,
  /** Accuracy: the laser sight stays on for this long. */
  accuracySeconds: 10,
} as const
