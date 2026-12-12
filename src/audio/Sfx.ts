import { AudioEngine, envelope } from './AudioEngine'

/**
 * Procedural sound effects. Each sound is built from a few oscillators and
 * noise layers: no files, all synthesised on the fly.
 */
export class Sfx {
  constructor(private readonly engine: AudioEngine) {}

  private get ctx(): AudioContext {
    return this.engine.ctx
  }

  /** One oscillator + envelope. With `to` the frequency glides (pitch sweep). */
  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    t: number,
    dur: number,
    peak: number,
    dest: AudioNode = this.engine.sfxBus,
  ): void {
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, t)
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t + dur)
    envelope(gain, t, peak, 0.004, dur)
    osc.connect(gain).connect(dest)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  /** Filtered noise burst: gives percussion and "click" character. */
  private noise(
    t: number,
    dur: number,
    peak: number,
    filter: { type: BiquadFilterType; from: number; to?: number; q?: number },
  ): void {
    const src = this.engine.noiseSource()
    const biquad = this.ctx.createBiquadFilter()
    const gain = this.ctx.createGain()

    biquad.type = filter.type
    biquad.frequency.setValueAtTime(filter.from, t)
    if (filter.to) biquad.frequency.exponentialRampToValueAtTime(Math.max(filter.to, 1), t + dur)
    if (filter.q) biquad.Q.value = filter.q

    envelope(gain, t, peak, 0.003, dur)
    src.connect(biquad).connect(gain).connect(this.engine.sfxBus)
    src.start(t)
    src.stop(t + dur + 0.05)
  }

  /** ±`cents` random detune factor: no two hits sound identical. */
  private jitter(cents = 50): number {
    return Math.pow(2, ((Math.random() * 2 - 1) * cents) / 1200)
  }

  /** Output for one voice, panned in the stereo field. */
  private out(pan: number): AudioNode {
    if (!pan || typeof this.ctx.createStereoPanner !== 'function') return this.engine.sfxBus
    const p = this.ctx.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, pan))
    p.connect(this.engine.sfxBus)
    // Disconnect after the longest voice so panners don't pile up.
    window.setTimeout(() => p.disconnect(), 2500)
    return p
  }

  /**
   * Struck glass: inharmonic sine partials (1, 2.76, 5.4, 8.93 — a free bar /
   * glass mode series), each a few cents off and decaying faster the higher
   * it is, spread a little in stereo.
   */
  private glass(f: number, t: number, peak: number, dur: number, pan = 0): void {
    const partials: Array<[number, number, number]> = [
      [1, 1, 1],
      [2.76, 0.5, 0.6],
      [5.4, 0.26, 0.38],
      [8.93, 0.12, 0.24],
    ]
    partials.forEach(([ratio, amp, life], i) => {
      const freq = f * ratio * this.jitter(6)
      if (freq > 16000) return
      this.tone('sine', freq, freq, t, dur * life, peak * amp, this.out(pan + (i % 2 ? 0.25 : -0.25) * (i / 3)))
    })
  }

  /** FM bell: carrier `f`, modulator at 3.5×, index sweeping 6 → 0. */
  private bell(f: number, t: number, peak: number, dur: number, pan = 0): void {
    const car = this.ctx.createOscillator()
    const mod = this.ctx.createOscillator()
    const idx = this.ctx.createGain()
    const amp = this.ctx.createGain()
    car.frequency.value = f
    mod.frequency.value = f * 3.5
    idx.gain.setValueAtTime(f * 6, t)
    idx.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.05), t + Math.min(0.3, dur))
    mod.connect(idx).connect(car.frequency)
    envelope(amp, t, peak, 0.003, dur)
    car.connect(amp).connect(this.out(pan))
    mod.start(t)
    car.start(t)
    mod.stop(t + dur + 0.05)
    car.stop(t + dur + 0.05)
  }

  /** Shot: an air puff plus a falling whistle. */
  shoot(): void {
    const t = this.engine.now
    const j = this.jitter(40)
    this.tone('square', 660 * j, 190 * j, t, 0.09, 0.14)
    this.tone('sine', 1320 * j, 520 * j, t, 0.06, 0.06)
    this.noise(t, 0.06, 0.12, { type: 'highpass', from: 1400 })
  }

  /** A marble hitting the chain: a hard glass "tock". */
  impact(): void {
    const t = this.engine.now
    const j = this.jitter(60)
    this.tone('sine', 420 * j, 240 * j, t, 0.075, 0.2)
    // Glass "tick" on top of the thud.
    this.glass(1900 * j, t, 0.05, 0.12, (Math.random() - 0.5) * 0.4)
    this.noise(t, 0.05, 0.16, { type: 'bandpass', from: 3200, to: 1600, q: 1.4 })
  }

  /**
   * Explosion. The pitch rises with the combo: the player hears a chain
   * reaction without watching. This is critical feedback for the genre.
   */
  match(combo: number, ballCount: number): void {
    const t = this.engine.now
    const step = Math.min(combo - 1, 10) * 2 // each combo step is 2 semitones higher
    const base = 523.25 * Math.pow(2, step / 12) * this.jitter(30)
    const pan = (Math.random() - 0.5) * 0.5

    // Glass pop: struck-glass partials on the root and the fifth, an FM
    // bell for the bright attack, a detuned octave shimmer.
    this.glass(base, t, 0.13, 0.6, pan)
    this.glass(base * 1.5, t + 0.012, 0.07, 0.45, -pan)
    this.bell(base * 2, t, 0.06 + Math.min(combo, 6) * 0.008, 0.4, pan * 0.5)
    this.tone('triangle', base * 2 * this.jitter(8), base * 2, t + 0.02, 0.3, 0.05)
    if (combo >= 2) this.engine.duck(0.55, 0.012, 0.45)

    // Low thump: gives the explosion weight.
    this.tone('sine', 110, 46, t, 0.2, 0.34)

    // Glass shatter: lengthens with the marble count.
    const shatter = 0.16 + Math.min(ballCount, 8) * 0.03
    this.noise(t, shatter, 0.2, { type: 'bandpass', from: 5200, to: 700, q: 0.9 })
  }

  /** Marble swap: two short blips. */
  swap(): void {
    const t = this.engine.now
    this.tone('triangle', 520, 520, t, 0.05, 0.13)
    this.tone('triangle', 760, 760, t + 0.06, 0.06, 0.13)
  }

  /** Entered the danger zone: a low warning pulse. */
  danger(): void {
    const t = this.engine.now
    this.tone('sawtooth', 150, 96, t, 0.5, 0.16)
    this.tone('sine', 75, 60, t, 0.6, 0.2)
  }

  lose(): void {
    const t = this.engine.now
    this.engine.duck(0.3, 0.05, 1.6)
    this.tone('sawtooth', 320, 55, t, 1.3, 0.26)
    this.tone('sine', 160, 40, t + 0.05, 1.2, 0.2)
    this.noise(t, 0.9, 0.12, { type: 'lowpass', from: 1800, to: 180 })
  }

  win(): void {
    const t = this.engine.now
    this.engine.duck(0.4, 0.02, 1.2)
    // Rising major arpeggio.
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5]
    notes.forEach((f, i) => {
      const pan = (i / (notes.length - 1) - 0.5) * 0.8
      this.tone('triangle', f, f, t + i * 0.09, 0.45, 0.14, this.out(pan))
      this.bell(f * 2, t + i * 0.09, 0.05, 0.5, pan)
    })
  }

  /** Coin pickup: a bright two-partial "ting", raised `semitones` per coin in a burst. */
  coin(semitones = 0): void {
    const t = this.engine.now
    const f = 1568 * Math.pow(2, semitones / 12)
    this.tone('sine', f, f, t, 0.18, 0.12)
    this.tone('sine', f * 2.76, f * 2.76, t + 0.005, 0.09, 0.04)
    this.tone('triangle', f * 1.5, f * 1.5, t + 0.05, 0.14, 0.06)
  }

  /** Menu/settings buttons. */
  uiClick(): void {
    const t = this.engine.now
    const j = this.jitter(50)
    this.tone('sine', 880 * j, 880 * j, t, 0.06, 0.14)
    this.tone('sine', 1320 * j, 1320 * j, t + 0.02, 0.05, 0.07)
  }

  uiHover(): void {
    this.tone('sine', 1100, 1100, this.engine.now, 0.04, 0.05)
  }

  /** Short riser before a callout: gives the voice line punch. */
  stinger(combo: number): void {
    const t = this.engine.now
    this.engine.duck(0.5, 0.015, 0.6)
    const base = 392 * Math.pow(2, Math.min(combo - 2, 6) / 12)
    this.tone('sawtooth', base * 0.5, base * 2, t, 0.22, 0.1)
    this.tone('triangle', base * 2, base * 3, t + 0.05, 0.28, 0.08)
  }

  /** Hero power cast: a rising whoosh, a low boom and a bright chord. */
  powerCast(): void {
    const t = this.engine.now
    this.noise(t, 0.45, 0.22, { type: 'bandpass', from: 300, to: 4200, q: 1.4 })
    this.tone('sine', 120, 45, t + 0.08, 0.5, 0.32)
    for (const [i, f] of [523.25, 659.25, 783.99, 1046.5].entries()) this.tone('triangle', f, f * 1.01, t + 0.1 + i * 0.035, 0.6, 0.07)
  }

  /** The power meter is full: a soft two-note chime. */
  powerReady(): void {
    const t = this.engine.now
    this.tone('sine', 880, 880, t, 0.18, 0.09)
    this.tone('sine', 1318.5, 1318.5, t + 0.11, 0.32, 0.09)
  }
}
