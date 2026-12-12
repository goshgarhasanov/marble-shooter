/**
 * Seeded randomness for the deterministic simulation.
 *
 * sfc32 (128-bit state, passes PractRand) seeded through splitmix32. Every
 * gameplay decision draws from one of a few NAMED streams, so an extra draw
 * in one place never shifts another: a player who fires one more shot still
 * meets exactly the same chain as everybody else on the same seed (Daily
 * Tomb, ghost duels).
 *
 * Only 32-bit integer operations: bit-identical in every JS engine.
 */
import type { Rng } from '../rng'

/** splitmix32 step: a good 32-bit mixer for seeding. */
export function splitmix32(x: number): number {
  let z = (x + 0x9e3779b9) | 0
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b)
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35)
  return (z ^ (z >>> 16)) >>> 0
}

/** sfc32 generator returning floats in [0, 1). */
export function sfc32(a: number, b: number, c: number, d: number): Rng {
  a |= 0
  b |= 0
  c |= 0
  d |= 0
  const next = (): number => {
    const t = (((a + b) | 0) + d) | 0
    d = (d + 1) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = (c << 21) | (c >>> 11)
    c = (c + t) | 0
    return (t >>> 0) / 4294967296
  }
  // Discard the first outputs: sfc32 needs a few rounds to mix a weak seed.
  for (let i = 0; i < 12; i++) next()
  return next
}

/** Stream names. The numeric ids are part of the replay format: never reorder. */
export const STREAMS = {
  /** The marble plan of each attempt (colours, locks, golden marble). */
  chain: 1,
  /** The frog's loaded / next colours. */
  shooter: 2,
  /** Power-up type and which marble carries it. */
  powers: 3,
  /** Coin positions and intervals. */
  coins: 4,
  /** Level mechanics: boss attacks, petrify picks, chameleon recolours. */
  mechanics: 5,
  /** Hero powers (src/core/powers/), injected per power. */
  hero: 6,
} as const

/** Name of one independent random stream (see `STREAMS`). */
export type StreamName = keyof typeof STREAMS

/** One independent generator per stream, all derived from the run seed. */
export function streamRng(seed: number, stream: StreamName): Rng {
  const base = Math.imul(STREAMS[stream], 0x9e3779b9) ^ (seed >>> 0)
  const s0 = splitmix32(base)
  const s1 = splitmix32(s0)
  const s2 = splitmix32(s1)
  const s3 = splitmix32(s2)
  return sfc32(s0, s1, s2, s3)
}

/** One `Rng` per stream name. */
export type Streams = Record<StreamName, Rng>

/**
 * Builds every named stream for a run seed. Call once per attempt; never
 * share a stream between subsystems (an extra draw would shift the other).
 */
export function makeStreams(seed: number): Streams {
  const out = {} as Streams
  for (const name of Object.keys(STREAMS) as StreamName[]) out[name] = streamRng(seed, name)
  return out
}

/** 32-bit FNV-1a over a list of integers (state hashes, checkpoints). */
export class Fnv {
  h = 0x811c9dc5
  int(v: number): this {
    let x = v | 0
    for (let i = 0; i < 4; i++) {
      this.h = Math.imul(this.h ^ (x & 0xff), 16777619)
      x >>>= 8
    }
    return this
  }
  /** A double, quantised to 1/1024 (positions, distances). */
  num(v: number): this {
    return this.int(Math.round(v * 1024))
  }
  get value(): number {
    return this.h >>> 0
  }
}
