/**
 * Mastering and space for the synthesised audio.
 *
 * - `makeImpulse`: a generated reverb impulse response that sounds like a
 *   room rather than "white noise with a fade": a pre-delay, a few discrete
 *   early reflections, then a decorrelated stereo tail whose high end dies
 *   first (a lowpass whose cutoff falls over time). Pure math, so it is
 *   tested without an AudioContext.
 * - `buildMasterChain`: high-pass (rumble), a little air, a gentle glue
 *   compressor and a fast limiter, so combo pile-ups never clip.
 */

export interface ImpulseOptions {
  seconds: number
  /** Silence before anything arrives (s). */
  preDelay?: number
  /** Lowpass cutoff at the start and the end of the tail (Hz). */
  brightHz?: number
  darkHz?: number
  /** Number of early reflections in the first ~45 ms. */
  early?: number
  seed?: number
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Stereo impulse response, peak-normalised to 0.9. */
export function makeImpulse(sampleRate: number, o: ImpulseOptions): [Float32Array, Float32Array] {
  const pre = o.preDelay ?? 0.015
  const len = Math.max(1, Math.floor(sampleRate * (o.seconds + pre)))
  const bright = o.brightHz ?? 9000
  const dark = o.darkHz ?? 500
  const out: [Float32Array, Float32Array] = [new Float32Array(len), new Float32Array(len)]
  const start = Math.floor(pre * sampleRate)
  // -60 dB at `seconds`: amplitude e^(-6.9 t / T).
  const k = 6.9 / o.seconds
  for (let ch = 0; ch < 2; ch++) {
    const rand = mulberry((o.seed ?? 1) * 7919 + ch * 104729)
    const d = out[ch]
    let lp = 0
    for (let i = start; i < len; i++) {
      const t = (i - start) / sampleRate
      // Cutoff falls exponentially from bright to dark over the tail.
      const fc = bright * Math.pow(dark / bright, Math.min(1, t / o.seconds))
      const a = 1 - Math.exp((-2 * Math.PI * fc) / sampleRate)
      lp += a * (rand() * 2 - 1 - lp)
      // Slow fade-in (~8 ms) so the tail swells after the early reflections.
      const swell = Math.min(1, t / 0.008)
      d[i] = lp * Math.exp(-k * t) * swell
    }
    // Early reflections: sparse taps, different per side (width).
    const taps = o.early ?? 5
    for (let n = 0; n < taps; n++) {
      const at = start + Math.floor((0.006 + rand() * 0.04) * sampleRate)
      if (at < len) d[at] += (rand() > 0.5 ? 1 : -1) * (0.9 - n * 0.12)
    }
  }
  let peak = 0
  for (const d of out) for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]))
  if (peak > 0) for (const d of out) for (let i = 0; i < len; i++) d[i] *= 0.9 / peak
  return out
}

/** Builds an AudioBuffer holding `makeImpulse`. */
export function impulseBuffer(ctx: BaseAudioContext, o: ImpulseOptions): AudioBuffer {
  const [l, r] = makeImpulse(ctx.sampleRate, o)
  const buf = ctx.createBuffer(2, l.length, ctx.sampleRate)
  buf.getChannelData(0).set(l)
  buf.getChannelData(1).set(r)
  return buf
}

/**
 * input → high-pass 30 Hz → high shelf +1.5 dB @ 9 kHz → glue compressor
 * → limiter → destination. Returns the node to connect the mix into.
 */
export function buildMasterChain(ctx: BaseAudioContext, destination: AudioNode): AudioNode {
  const low = ctx.createBiquadFilter()
  low.type = 'highpass'
  low.frequency.value = 30
  low.Q.value = 0.7
  const air = ctx.createBiquadFilter()
  air.type = 'highshelf'
  air.frequency.value = 9000
  air.gain.value = 1.5
  const glue = ctx.createDynamicsCompressor()
  glue.threshold.value = -18
  glue.knee.value = 12
  glue.ratio.value = 3
  glue.attack.value = 0.01
  glue.release.value = 0.2
  const limit = ctx.createDynamicsCompressor()
  limit.threshold.value = -3
  limit.knee.value = 0
  limit.ratio.value = 20
  limit.attack.value = 0.001
  limit.release.value = 0.08
  // A hair of headroom after the limiter: it is not a true brickwall.
  const trim = ctx.createGain()
  trim.gain.value = 0.89
  low.connect(air).connect(glue).connect(limit).connect(trim).connect(destination)
  return low
}
