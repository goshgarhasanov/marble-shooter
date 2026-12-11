/**
 * Seeded random numbers for gameplay.
 *
 * Every new gameplay rule takes an injectable `Rng` instead of calling
 * `Math.random()`, so a run can be replayed from its seed (planned
 * server-side replay validation). Visual-only randomness may stay on
 * `Math.random()`.
 */
export type Rng = () => number

/** mulberry32: tiny, fast, good enough for gameplay. Returns [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Integer in [0, n). */
export function pick(rng: Rng, n: number): number {
  return Math.min(n - 1, Math.floor(rng() * n))
}
