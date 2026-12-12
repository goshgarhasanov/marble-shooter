/**
 * Deterministic transcendental functions.
 *
 * `Math.sin/cos/tanh/pow/exp/log` are implementation-defined in
 * ECMAScript and measurably differ between Node, Chrome and Firefox
 * (docs/research/replay-anticheat.md §1.2). These versions use only
 * + - * / and Math.round/floor, which IEEE-754 makes bit-identical
 * everywhere. Accuracy is ~1e-15, far below the 1/16 px the track points
 * are rounded to; what matters is that every engine gets the SAME bits.
 */

const HALF_PI_HI = 1.5707963267341256
const HALF_PI_LO = 6.077100506506192e-11
/** π as a literal, so no engine-provided constant is involved. */
export const D_PI = 3.141592653589793
const LN2_HI = 0.6931471803691238
const LN2_LO = 1.9082149292705877e-10

/** sin(r) for |r| <= pi/4 (Taylor series to r^17). */
function sinKernel(r: number): number {
  const r2 = r * r
  let t = r
  let sum = r
  for (let n = 1; n <= 8; n++) {
    t = (-t * r2) / ((2 * n) * (2 * n + 1))
    sum += t
  }
  return sum
}

/** cos(r) for |r| <= pi/4 (Taylor series to r^18). */
function cosKernel(r: number): number {
  const r2 = r * r
  let t = 1
  let sum = 1
  for (let n = 1; n <= 9; n++) {
    t = (-t * r2) / ((2 * n - 1) * (2 * n))
    sum += t
  }
  return sum
}

function reduce(x: number): { k: number; r: number } {
  const k = Math.round(x / (HALF_PI_HI + HALF_PI_LO))
  const r = x - k * HALF_PI_HI - k * HALF_PI_LO
  return { k: ((k % 4) + 4) % 4, r }
}

/** Deterministic `Math.sin` replacement (radians). Use in sim and track code, never `Math.sin`. */
export function dsin(x: number): number {
  const { k, r } = reduce(x)
  if (k === 0) return sinKernel(r)
  if (k === 1) return cosKernel(r)
  if (k === 2) return -sinKernel(r)
  return -cosKernel(r)
}

/** Deterministic `Math.cos` replacement (radians). */
export function dcos(x: number): number {
  const { k, r } = reduce(x)
  if (k === 0) return cosKernel(r)
  if (k === 1) return -sinKernel(r)
  if (k === 2) return -cosKernel(r)
  return sinKernel(r)
}

/** e^x. */
export function dexp(x: number): number {
  if (x > 700) return Number.POSITIVE_INFINITY
  if (x < -700) return 0
  const k = Math.round(x / (LN2_HI + LN2_LO))
  const r = x - k * LN2_HI - k * LN2_LO
  let t = 1
  let sum = 1
  for (let n = 1; n <= 16; n++) {
    t = (t * r) / n
    sum += t
  }
  // Scale by 2^k with exact doublings.
  let out = sum
  if (k > 0) for (let i = 0; i < k; i++) out *= 2
  else for (let i = 0; i < -k; i++) out *= 0.5
  return out
}

/** Natural log for x > 0. */
export function dlog(x: number): number {
  if (!(x > 0)) return x === 0 ? Number.NEGATIVE_INFINITY : Number.NaN
  let m = x
  let e = 0
  while (m >= 2) {
    m *= 0.5
    e++
  }
  while (m < 1) {
    m *= 2
    e--
  }
  // ln m = 2 atanh(s), s = (m - 1) / (m + 1), s in [0, 1/3).
  const s = (m - 1) / (m + 1)
  const s2 = s * s
  let term = s
  let sum = s
  for (let n = 1; n <= 30; n++) {
    term *= s2
    sum += term / (2 * n + 1)
  }
  return 2 * sum + e * LN2_HI + e * LN2_LO
}

/** |x|^p for p > 0. */
export function dpowAbs(x: number, p: number): number {
  const a = x < 0 ? -x : x
  if (a === 0) return 0
  return dexp(p * dlog(a))
}

/** Deterministic `Math.tanh`; saturates to ±1 beyond |x| > 20. */
export function dtanh(x: number): number {
  if (x > 20) return 1
  if (x < -20) return -1
  const e = dexp(2 * x)
  return (e - 1) / (e + 1)
}

/** Rounds to 1/16: track points are stored at this precision. */
export function q16(v: number): number {
  return Math.round(v * 16) / 16
}
