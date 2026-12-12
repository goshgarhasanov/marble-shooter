/**
 * Pure game-feel curves (no engine): how much trauma, hit-stop, flash and
 * punch each moment gets. Kept separate so the numbers are tested and tuned
 * in one place.
 *
 * References: Squirrel Eiserloh, "Juicing Your Cameras With Math" (GDC 2016)
 * for trauma² shake; Vlambeer "The Art of Screenshake" for hit-stop and kick.
 */

/** Trauma (0..1) lost per second. */
export const TRAUMA_DECAY = 1.7

export function addTrauma(trauma: number, amount: number): number {
  return Math.min(1, Math.max(0, trauma + amount))
}

export function decayTrauma(trauma: number, dtSeconds: number): number {
  return Math.max(0, trauma - TRAUMA_DECAY * dtSeconds)
}

/** Smooth pseudo-noise in [-1, 1] (sum of incommensurate sines). */
export function noise(t: number, seed: number): number {
  return Math.sin(t * 37.1 + seed * 11.3) * 0.5 + Math.sin(t * 61.7 + seed * 3.7) * 0.3 + Math.sin(t * 13.3 + seed * 7.1) * 0.2
}

/**
 * Camera offset (px) and roll (radians) for a trauma level: amplitude grows
 * with trauma², so small knocks barely move and big ones really shake.
 */
export function shakeOffset(trauma: number, timeSeconds: number, maxPx: number, maxRoll = 0.02): { x: number; y: number; roll: number } {
  const s = trauma * trauma
  return {
    x: noise(timeSeconds, 1) * maxPx * s,
    y: noise(timeSeconds, 2) * maxPx * s,
    roll: noise(timeSeconds, 3) * maxRoll * s,
  }
}

/** Trauma for a match: plain pops are a nudge, chain reactions build up. */
export function matchTrauma(combo: number, count: number): number {
  const c = Math.max(1, combo)
  return Math.min(0.75, 0.1 + (c - 1) * 0.13 + Math.max(0, count - 3) * 0.025)
}

/**
 * Hit-stop (ms) for a match: 0 for an ordinary three, a short freeze for big
 * pops, longer for chain reactions; capped so play never feels stuck.
 */
export function hitStopMs(combo: number, count: number): number {
  const c = Math.max(1, combo)
  if (c >= 2) return Math.min(120, 45 + (c - 2) * 25)
  return count >= 5 ? 35 : 0
}

/** Screen flash alpha for a match (0 = none). */
export function flashAlpha(combo: number): number {
  return combo < 2 ? 0 : Math.min(0.38, 0.1 + (combo - 2) * 0.07)
}

/** Camera punch-in factor for a match (1 = none). */
export function punchZoom(combo: number): number {
  return 1 + Math.min(0.035, Math.max(0, combo - 1) * 0.008)
}

/** Semitone offset for the n-th coin of a quick burst (resets after a pause). */
export function coinSemitones(streak: number): number {
  const scale = [0, 2, 4, 7, 9, 12, 14, 16]
  return scale[Math.min(scale.length - 1, Math.max(0, streak))]
}
