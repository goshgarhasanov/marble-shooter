/**
 * Title-screen music: an original, cinematic "temple of the gods" piece,
 * synthesised note by note with Web Audio (no audio files).
 *
 * Colour comes from the double harmonic scale on D (D Eb F# G A Bb C#):
 * two augmented seconds give it the ancient, sacred sound. Voices:
 *   drone   low D + A, detuned saws through a slowly breathing low-pass
 *   choir   formant-filtered saw stacks ("ah"), long swells
 *   ney     breathy flute: triangle + band-passed noise, glides and vibrato
 *   oud     plucked lute: bright attack, quick filter decay, tremolo picking
 *   horns   low brass stabs on the big moments
 *   drums   frame-drum doum/tek, a huge ceremonial drum, gong swells
 *
 * Arrangement: 24 bars at 76 BPM (~76 s), six 4-bar sections
 * (rise → procession → full → oud solo → climax → descent), then it loops.
 * Every pass varies: the melody's ornaments, octave lifts and fills are
 * drawn from a PRNG seeded by the loop number, so the loop never repeats
 * note for note.
 *
 * The pure arrangement (`SECTIONS`, `melodyFor`, `LOOP_SECONDS`) is
 * engine-free and unit-tested; `MenuMusic` only turns it into sound.
 */
import { impulseBuffer } from './master'

/** Tempo and loop shape of the title theme (24 bars at 76 BPM, ~76 s). */
export const BPM = 76
export const STEPS_PER_BAR = 16
export const BARS = 24
const STEP_S = 60 / BPM / 4
export const LOOP_SECONDS = BARS * STEPS_PER_BAR * STEP_S

/** Double harmonic major intervals: 1 b2 3 4 5 b6 7. */
export const SCALE = [0, 1, 4, 5, 7, 8, 11]
/** D3 */
export const ROOT = 50

/** Scale degree (double harmonic scale on D, may be negative or above one octave) to MIDI note. */
export function degreeToMidi(degree: number): number {
  const oct = Math.floor(degree / SCALE.length)
  const i = ((degree % SCALE.length) + SCALE.length) % SCALE.length
  return ROOT + oct * 12 + SCALE[i]
}

function midiToHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12)
}

/** Which voices play in a section. */
export interface Section {
  name: string
  drone: number
  choir: number
  ney: boolean
  oud: number
  drums: number
  horns: boolean
  bigDrum: boolean
  /** Chord root per bar, as scale degrees (two chords per section's 4 bars). */
  chords: number[][]
}

const I = [0, 2, 4] // D F# A
const bII = [1, 3, 5] // Eb G Bb
const iv = [3, 5, 7] // G Bb D
const bVI = [5, 7, 8] // Bb D Eb (sus colour)
const VII = [6, 8, 10] // C# Eb F#... tense leading chord

/** The six 4-bar sections of the theme and which parts play in each. */
export const SECTIONS: Section[] = [
  { name: 'rise', drone: 1, choir: 0.6, ney: true, oud: 0, drums: 0, horns: false, bigDrum: false, chords: [I, I, bII, I] },
  { name: 'procession', drone: 1, choir: 0.5, ney: false, oud: 1, drums: 1, horns: false, bigDrum: true, chords: [I, bII, iv, I] },
  { name: 'full', drone: 1, choir: 1, ney: true, oud: 0.6, drums: 2, horns: true, bigDrum: true, chords: [I, bII, bVI, I] },
  { name: 'oud', drone: 0.8, choir: 0.4, ney: false, oud: 1.2, drums: 1, horns: false, bigDrum: false, chords: [iv, I, bII, I] },
  { name: 'climax', drone: 1, choir: 1.3, ney: true, oud: 0.8, drums: 3, horns: true, bigDrum: true, chords: [bVI, bII, VII, I] },
  { name: 'descent', drone: 1, choir: 0.7, ney: true, oud: 0, drums: 0.5, horns: false, bigDrum: true, chords: [bII, I, bII, I] },
]

/** One arranged note (pure data; `MenuMusic` only plays them). */
export interface Note {
  /** Step within the section (0..63). */
  step: number
  degree: number
  /** Length in steps. */
  len: number
}

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The main theme, two 2-bar phrases (call and answer), in scale degrees. */
const THEME: Array<[number, number, number]> = [
  // step, degree, len
  [0, 7, 6],
  [6, 8, 2],
  [8, 7, 4],
  [12, 5, 4],
  [16, 4, 8],
  [24, 5, 2],
  [26, 4, 2],
  [28, 2, 4],
  [32, 4, 4],
  [36, 5, 2],
  [38, 6, 2],
  [40, 7, 8],
  [48, 8, 3],
  [51, 7, 1],
  [52, 5, 4],
  [56, 4, 8],
]

/** Oud ostinato over one bar (steps, degree offset from the chord root). */
const OSTINATO: Array<[number, number]> = [
  [0, 0],
  [3, 0],
  [4, 1],
  [6, 0],
  [8, -1],
  [10, 0],
  [12, 2],
  [14, 1],
]

/**
 * The lead line for one section on loop `loop`. Deterministic per
 * (loop, section) so it can be tested, different between loops.
 */
export function melodyFor(loop: number, section: number): Note[] {
  const s = SECTIONS[section]
  if (!s.ney) return []
  const r = rng(loop * 977 + section * 131 + 7)
  const lift = section === 4 ? 7 : r() < 0.3 ? 7 : 0
  const notes: Note[] = []
  for (const [step, degree, len] of THEME) {
    // The rise and the descent breathe: drop some notes.
    if ((section === 0 || section === 5) && r() < 0.3 && len < 6) continue
    let d = degree + lift
    // Variation: neighbour-tone substitutions on short notes.
    if (len <= 2 && r() < 0.35) d += r() < 0.5 ? 1 : -1
    // Grace note before long notes.
    if (len >= 4 && step >= 1 && r() < 0.4) notes.push({ step: step - 1, degree: d + 1, len: 1 })
    notes.push({ step, degree: d, len })
  }
  return notes.sort((a, b) => a.step - b.step)
}

/** Oud notes for a bar: ostinato on the chord root, with tremolo fills. */
export function oudFor(loop: number, bar: number, chordRoot: number): Note[] {
  const r = rng(loop * 31 + bar * 17)
  const out: Note[] = []
  for (const [step, off] of OSTINATO) {
    if (r() < 0.12) continue
    out.push({ step, degree: chordRoot + off, len: 2 })
  }
  // Tremolo fill at the end of some bars.
  if (r() < 0.5) for (let k = 0; k < 4; k++) out.push({ step: 12 + k, degree: chordRoot + 4 - (k >> 1), len: 1 })
  return out
}

// --------------------------------------------------------------- synthesis

const LOOKAHEAD = 0.3
const TICK_MS = 40

/** Plays the arranged title theme on an AudioEngine with a lookahead scheduler. */
export class MenuMusic {
  private readonly out: GainNode
  private readonly dry: GainNode
  private readonly wet: GainNode
  private readonly noise: AudioBuffer
  private timer: number | null = null
  private step = 0
  private nextTime = 0
  private drone: { stop: (t: number) => void; level: (v: number, t: number) => void } | null = null
  private playing = false
  private melodyKey = -1
  private melody: Note[] = []

  constructor(
    private readonly ctx: BaseAudioContext,
    destination: AudioNode,
  ) {
    this.out = ctx.createGain()
    this.out.gain.value = 0
    this.out.connect(destination)
    this.dry = ctx.createGain()
    this.dry.gain.value = 0.75
    this.dry.connect(this.out)
    this.wet = ctx.createGain()
    this.wet.gain.value = 0.6
    const verb = ctx.createConvolver()
    verb.buffer = this.hall(4.5)
    this.wet.connect(verb)
    verb.connect(this.out)

    const len = Math.floor(ctx.sampleRate * 1)
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  }

  get isPlaying(): boolean {
    return this.playing
  }

  /** Starts (or keeps) the music, fading in over `fade` seconds. */
  start(fade = 2.5): void {
    const now = this.ctx.currentTime
    this.fadeTo(1, now, fade)
    if (this.playing) return
    this.playing = true
    this.step = 0
    this.nextTime = now + 0.1
    this.startDrone(this.nextTime)
    if (typeof window !== 'undefined') this.timer = window.setInterval(() => this.scheduleUntil(this.ctx.currentTime + LOOKAHEAD), TICK_MS)
  }

  /** Fades out over `fade` seconds and then stops scheduling. */
  stop(fade = 1.6): void {
    if (!this.playing) return
    this.playing = false
    const now = this.ctx.currentTime
    this.fadeTo(0, now, fade)
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    this.drone?.stop(now + fade + 0.1)
    this.drone = null
  }

  private fadeTo(v: number, t: number, fade: number): void {
    const g = this.out.gain
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(v, t + Math.max(0.02, fade))
  }

  /** Schedules every step whose time is before `until` (also used offline). */
  scheduleUntil(until: number): void {
    // Background tabs throttle timers: never schedule a pile of past notes.
    if (this.nextTime < this.ctx.currentTime - 0.2) this.nextTime = this.ctx.currentTime + 0.05
    while (this.nextTime < until) {
      this.playStep(this.step, this.nextTime)
      this.step++
      this.nextTime += STEP_S
    }
  }

  /** For offline rendering: begin at t=0 without timers. */
  startOffline(): void {
    this.playing = true
    this.out.gain.value = 1
    this.step = 0
    this.nextTime = 0.05
    this.startDrone(0.05)
  }

  private playStep(globalStep: number, t: number): void {
    const loopSteps = BARS * STEPS_PER_BAR
    const loop = Math.floor(globalStep / loopSteps)
    const inLoop = globalStep % loopSteps
    const bar = Math.floor(inLoop / STEPS_PER_BAR)
    const sIdx = Math.floor(bar / 4)
    const sec = SECTIONS[sIdx]
    const barInSec = bar % 4
    const step = inLoop % STEPS_PER_BAR
    const secStep = barInSec * STEPS_PER_BAR + step
    const chord = sec.chords[barInSec]

    // Section start: drone level, choir swell, gong into the big sections.
    if (secStep === 0) this.drone?.level(0.16 * sec.drone, t)
    if (secStep === 56 && (sIdx === 1 || sIdx === 3)) this.gong(t, 0.5)

    // Choir: one long chord per bar, swelling.
    if (step === 0 && sec.choir > 0) {
      const climax = sIdx === 4
      this.choir(t, chord, STEP_S * 16 * 1.05, 0.05 * sec.choir, climax)
    }

    // Ney lead.
    if (sec.ney) {
      const key = loop * 10 + sIdx
      if (this.melodyKey !== key) {
        this.melodyKey = key
        this.melody = melodyFor(loop, sIdx)
      }
      for (const n of this.melody) {
        if (n.step === secStep) this.ney(t, midiToHz(degreeToMidi(n.degree) + 12), n.len * STEP_S)
      }
    }

    // Oud.
    if (sec.oud > 0 && step === 0) {
      for (const n of oudFor(loop, bar, chord[0])) {
        this.oud(t + n.step * STEP_S, midiToHz(degreeToMidi(n.degree)), 0.11 * sec.oud, n.len === 1)
      }
    }

    // Horns: stab on the first beat of each bar, swell into bar 4.
    if (sec.horns && step === 0) this.horns(t, chord, barInSec === 3 ? STEP_S * 14 : STEP_S * 6)

    // Drums.
    if (sec.drums > 0) this.drums(t, step, barInSec, sec, sIdx, loop)
  }

  private drums(t: number, step: number, barInSec: number, sec: Section, sIdx: number, loop: number): void {
    const level = Math.min(1, sec.drums / 2)
    // Ceremonial pattern (half-time maqsum feel): D . . T . . D D . . T . D . T .
    const doum = [0, 6, 7, 12]
    const tek = [3, 10, 14]
    if (doum.includes(step)) this.doum(t, 0.5 * level)
    if (sec.drums >= 1 && tek.includes(step)) this.tek(t, 0.22 * level)
    if (sec.drums >= 2 && step % 2 === 1) this.tek(t, 0.06 * level)
    if (sec.bigDrum && step === 0 && (barInSec === 0 || barInSec === 2 || sIdx === 4)) this.bigDrum(t, 0.9)
    // Fill on the last bar of a section; varies per loop.
    if (barInSec === 3 && step >= 12 && sec.drums >= 1 && (loop + sIdx) % 2 === 0) this.doum(t, 0.35 + (step - 12) * 0.08)
    if (sIdx === 4 && step === 0 && barInSec === 0) this.gong(t, 0.7)
  }

  // ------------------------------------------------------------ voices

  private send(node: AudioNode, wet = 1): void {
    node.connect(this.dry)
    if (wet > 0) {
      const g = this.ctx.createGain()
      g.gain.value = wet
      node.connect(g)
      g.connect(this.wet)
    }
  }

  private env(g: GainNode, t: number, peak: number, attack: number, hold: number, release: number): void {
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(peak, t + attack)
    g.gain.setValueAtTime(peak, t + attack + hold)
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release)
  }

  private startDrone(t: number): void {
    const ctx = this.ctx
    const g = ctx.createGain()
    g.gain.value = 0
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.16, t + 4)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 260
    lp.Q.value = 2
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.07
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 140
    lfo.connect(lfoGain)
    lfoGain.connect(lp.frequency)
    const oscs: OscillatorNode[] = [lfo]
    for (const [midi, det] of [
      [ROOT - 24, -7],
      [ROOT - 24, 6],
      [ROOT - 12, 3],
      [ROOT - 17, 0],
    ] as Array<[number, number]>) {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = midiToHz(midi)
      o.detune.value = det
      o.connect(lp)
      oscs.push(o)
    }
    lp.connect(g)
    this.send(g, 0.5)
    for (const o of oscs) o.start(t)
    this.drone = {
      stop: (at) => {
        g.gain.cancelScheduledValues(at - 0.1)
        for (const o of oscs) o.stop(at)
      },
      level: (v, at) => g.gain.setTargetAtTime(v, at, 1.2),
    }
  }

  /** Formant choir: saw stacks through three vowel band-passes. */
  private choir(t: number, chord: number[], dur: number, peak: number, high: boolean): void {
    const ctx = this.ctx
    const g = ctx.createGain()
    this.env(g, t, peak, dur * 0.45, dur * 0.2, dur * 0.6)
    const formants: Array<[number, number, number]> = [
      [730, 1, 8],
      [1090, 0.5, 10],
      [2440, 0.25, 12],
    ]
    const bus = ctx.createGain()
    for (const [f, amp, q] of formants) {
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = f
      bp.Q.value = q
      const a = ctx.createGain()
      a.gain.value = amp * 3
      bus.connect(bp)
      bp.connect(a)
      a.connect(g)
    }
    const voices = high ? [...chord.map((d) => d), ...chord.map((d) => d + 7)] : chord
    const end = t + dur * 1.3
    for (const d of voices) {
      for (const det of [-9, 0, 8]) {
        const o = ctx.createOscillator()
        o.type = 'sawtooth'
        o.frequency.value = midiToHz(degreeToMidi(d))
        o.detune.value = det
        const vib = ctx.createOscillator()
        vib.frequency.value = 4.6 + Math.random() * 0.8
        const vg = ctx.createGain()
        vg.gain.value = 5
        vib.connect(vg)
        vg.connect(o.detune)
        o.connect(bus)
        o.start(t)
        vib.start(t)
        o.stop(end)
        vib.stop(end)
      }
    }
    this.send(g, 1.2)
  }

  /** Ney: breathy, gliding flute with growing vibrato. */
  private ney(t: number, hz: number, dur: number): void {
    const ctx = this.ctx
    const g = ctx.createGain()
    const peak = 0.12
    this.env(g, t, peak, Math.min(0.12, dur * 0.3), Math.max(0, dur * 0.6), 0.35)
    const o = ctx.createOscillator()
    o.type = 'triangle'
    // Scoop up into the note.
    o.frequency.setValueAtTime(hz * 0.97, t)
    o.frequency.exponentialRampToValueAtTime(hz, t + 0.08)
    const vib = ctx.createOscillator()
    vib.frequency.value = 5.2
    const vg = ctx.createGain()
    vg.gain.setValueAtTime(0, t)
    vg.gain.linearRampToValueAtTime(hz * 0.012, t + dur)
    vib.connect(vg)
    vg.connect(o.frequency)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = hz * 4
    o.connect(lp)
    lp.connect(g)
    // Breath.
    const n = ctx.createBufferSource()
    n.buffer = this.noise
    n.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = hz * 2
    bp.Q.value = 3
    const ng = ctx.createGain()
    ng.gain.value = 0.5
    n.connect(bp)
    bp.connect(ng)
    ng.connect(g)
    const end = t + dur + 0.6
    for (const s of [o, vib, n]) {
      s.start(t)
      s.stop(end)
    }
    this.send(g, 1.1)
  }

  /** Oud pluck: bright, quick filter decay, tiny pitch drop. */
  private oud(t: number, hz: number, peak: number, short: boolean): void {
    const ctx = this.ctx
    const g = ctx.createGain()
    const dec = short ? 0.18 : 0.7
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.Q.value = 4
    lp.frequency.setValueAtTime(hz * 10, t)
    lp.frequency.exponentialRampToValueAtTime(hz * 1.5, t + dec * 0.6)
    for (const [type, mul, det] of [
      ['sawtooth', 1, 0],
      ['square', 2, 4],
    ] as Array<[OscillatorType, number, number]>) {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.setValueAtTime(hz * mul * 1.01, t)
      o.frequency.exponentialRampToValueAtTime(hz * mul, t + 0.03)
      o.detune.value = det
      const og = ctx.createGain()
      og.gain.value = mul === 1 ? 1 : 0.25
      o.connect(og)
      og.connect(lp)
      o.start(t)
      o.stop(t + dec + 0.05)
    }
    lp.connect(g)
    this.send(g, 0.6)
  }

  /** Low brass: two detuned saws, filter opening with the swell. */
  private horns(t: number, chord: number[], dur: number): void {
    const ctx = this.ctx
    const g = ctx.createGain()
    this.env(g, t, 0.07, 0.12, dur * 0.6, dur * 0.5)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.Q.value = 1.5
    lp.frequency.setValueAtTime(200, t)
    lp.frequency.linearRampToValueAtTime(1400, t + 0.15)
    lp.frequency.exponentialRampToValueAtTime(500, t + dur)
    for (const d of [chord[0] - 7, chord[0], chord[2] - 7]) {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator()
        o.type = 'sawtooth'
        o.frequency.value = midiToHz(degreeToMidi(d))
        o.detune.value = det
        o.connect(lp)
        o.start(t)
        o.stop(t + dur * 1.2 + 0.2)
      }
    }
    lp.connect(g)
    this.send(g, 0.9)
  }

  private doum(t: number, peak: number): void {
    const ctx = this.ctx
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(110, t)
    o.frequency.exponentialRampToValueAtTime(58, t + 0.25)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45)
    o.connect(g)
    o.start(t)
    o.stop(t + 0.5)
    // Skin slap.
    const n = ctx.createBufferSource()
    n.buffer = this.noise
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(peak * 0.4, t)
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.08)
    n.connect(lp)
    lp.connect(ng)
    ng.connect(g)
    n.start(t)
    n.stop(t + 0.1)
    this.send(g, 0.35)
  }

  private tek(t: number, peak: number): void {
    const ctx = this.ctx
    const n = ctx.createBufferSource()
    n.buffer = this.noise
    const hp = ctx.createBiquadFilter()
    hp.type = 'bandpass'
    hp.frequency.value = 3200
    hp.Q.value = 1.2
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
    n.connect(hp)
    hp.connect(g)
    n.start(t, Math.random() * 0.5)
    n.stop(t + 0.12)
    this.send(g, 0.4)
  }

  /** A huge ceremonial drum: deep pitch drop and a long, roomy tail. */
  private bigDrum(t: number, peak: number): void {
    const ctx = this.ctx
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(75, t)
    o.frequency.exponentialRampToValueAtTime(36, t + 0.9)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak * 0.7, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6)
    o.connect(g)
    o.start(t)
    o.stop(t + 1.7)
    const n = ctx.createBufferSource()
    n.buffer = this.noise
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 400
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(peak * 0.5, t)
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
    n.connect(lp)
    lp.connect(ng)
    ng.connect(g)
    n.start(t)
    n.stop(t + 0.35)
    this.send(g, 0.8)
  }

  /** Gong swell: high-passed noise rising, then a metallic ring. */
  private gong(t: number, peak: number): void {
    const ctx = this.ctx
    const n = ctx.createBufferSource()
    n.buffer = this.noise
    n.loop = true
    const hp = ctx.createBiquadFilter()
    hp.type = 'bandpass'
    hp.frequency.value = 3200
    hp.Q.value = 0.7
    const g = ctx.createGain()
    const swell = STEP_S * 8
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak * 0.05, t + swell)
    g.gain.exponentialRampToValueAtTime(0.0001, t + swell + 2.5)
    n.connect(hp)
    hp.connect(g)
    n.start(t)
    n.stop(t + swell + 2.6)
    // Ring: inharmonic partials.
    for (const [f, a] of [
      [180, 1],
      [287, 0.6],
      [412, 0.4],
      [633, 0.25],
    ]) {
      const o = ctx.createOscillator()
      o.frequency.value = f
      const og = ctx.createGain()
      og.gain.setValueAtTime(0.0001, t + swell)
      og.gain.exponentialRampToValueAtTime(peak * 0.05 * a, t + swell + 0.02)
      og.gain.exponentialRampToValueAtTime(0.0001, t + swell + 4)
      o.connect(og)
      og.connect(g)
      o.start(t + swell)
      o.stop(t + swell + 4.1)
    }
    this.send(g, 1.4)
  }

  /** Long dark hall: shared generated impulse (pre-delay, early taps, darkening tail). */
  private hall(seconds: number): AudioBuffer {
    return impulseBuffer(this.ctx, { seconds, preDelay: 0.03, brightHz: 6000, darkHz: 380, early: 4, seed: 23 })
  }
}
