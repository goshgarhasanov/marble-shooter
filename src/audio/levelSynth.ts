/**
 * Plays a `Score` from `levelMusic.ts` with small synth voices.
 *
 * CPU budget: notes are scheduled ahead on the AudioContext clock (driven by
 * `Music`'s existing lookahead timer), the score is pre-indexed by step, and
 * every note costs one oscillator (two for bells) and one gain node. Tone
 * colour comes from PeriodicWaves built once, filters are shared per part.
 */
import type { AudioEngine } from './AudioEngine'
import type { Drum, NoteEvent, Part, Score, Voice } from './levelMusic'

const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12)

/** Harmonic recipes for PeriodicWave voices (amplitude per harmonic). */
const WAVES: Record<string, number[]> = {
  organ: [0, 1, 0.6, 0.35, 0.25, 0, 0.12, 0, 0.08],
  accordion: [0, 1, 0.45, 0.7, 0.3, 0.45, 0.2, 0.25, 0.1, 0.12],
  epiano: [0, 1, 0.25, 0.08, 0.04],
  flute: [0, 1, 0.12, 0.04],
  marimba: [0, 1, 0, 0, 0.35, 0, 0, 0, 0, 0.08],
  steel: [0, 1, 0.5, 0.15, 0.3, 0.05, 0.12],
  koto: [0, 1, 0.7, 0.45, 0.3, 0.2, 0.12, 0.08],
  warmPad: [0, 1, 0.5, 0.25, 0.12, 0.06],
  glassPad: [0, 1, 0, 0.3, 0, 0.15, 0, 0.08],
  // Regional voices.
  ney: [0, 1, 0.3, 0.12, 0.05, 0.02],
  oud: [0, 1, 0.8, 0.5, 0.35, 0.25, 0.15, 0.1, 0.06],
  tar: [0, 1, 0.55, 0.65, 0.3, 0.4, 0.2, 0.25, 0.1, 0.12],
  kamancha: [0, 1, 0.7, 0.55, 0.42, 0.33, 0.26, 0.2, 0.15, 0.12, 0.09],
  balalaika: [0, 1, 0.6, 0.45, 0.4, 0.2, 0.22, 0.1, 0.08],
}

interface VoiceShape {
  wave: string | OscillatorType
  attack: number
  /** Seconds of decay after the note ends (or the whole note for plucks). */
  release: number
  /** Plucked: decays from the attack rather than sustaining. */
  pluck: boolean
  level: number
  vibrato?: number
  /** Plucked tremolo: long notes are re-struck this many times a second. */
  tremolo?: number
  /** Breath noise at the attack (ney). */
  breath?: boolean
  /** Pitch slides up into the note from this many cents below (oud). */
  slide?: number
}

const SHAPES: Record<Voice, VoiceShape> = {
  organ: { wave: 'organ', attack: 0.03, release: 0.35, pluck: false, level: 0.16 },
  bell: { wave: 'sine', attack: 0.005, release: 2.2, pluck: true, level: 0.2 },
  pluck: { wave: 'triangle', attack: 0.004, release: 0.6, pluck: true, level: 0.26 },
  koto: { wave: 'koto', attack: 0.003, release: 0.9, pluck: true, level: 0.18 },
  marimba: { wave: 'marimba', attack: 0.003, release: 0.5, pluck: true, level: 0.3 },
  flute: { wave: 'flute', attack: 0.07, release: 0.25, pluck: false, level: 0.2, vibrato: 5 },
  lead: { wave: 'sawtooth', attack: 0.02, release: 0.2, pluck: false, level: 0.07, vibrato: 4 },
  square: { wave: 'square', attack: 0.005, release: 0.15, pluck: false, level: 0.06 },
  accordion: { wave: 'accordion', attack: 0.03, release: 0.12, pluck: false, level: 0.12, vibrato: 6 },
  epiano: { wave: 'epiano', attack: 0.005, release: 1.2, pluck: true, level: 0.26 },
  steel: { wave: 'steel', attack: 0.004, release: 0.7, pluck: true, level: 0.2 },
  harpsi: { wave: 'sawtooth', attack: 0.002, release: 0.45, pluck: true, level: 0.08 },
  ney: { wave: 'ney', attack: 0.09, release: 0.3, pluck: false, level: 0.2, vibrato: 7, breath: true },
  oud: { wave: 'oud', attack: 0.004, release: 0.7, pluck: true, level: 0.17, slide: 60 },
  tar: { wave: 'tar', attack: 0.003, release: 0.5, pluck: true, level: 0.13, tremolo: 11 },
  kamancha: { wave: 'kamancha', attack: 0.12, release: 0.3, pluck: false, level: 0.08, vibrato: 9 },
  balalaika: { wave: 'balalaika', attack: 0.003, release: 0.4, pluck: true, level: 0.15, tremolo: 9 },
}

/** Low-pass cutoff of each part's shared filter. */
const PART_CUTOFF: Record<Part, number> = {
  lead: 4200,
  counter: 3200,
  arp: 2600,
  pad: 1400,
  bass: 520,
  drum: 12000,
  hot: 12000,
}

/** Reverb send per part. */
const PART_WET: Record<Part, number> = { lead: 0.45, counter: 0.5, arp: 0.55, pad: 0.6, bass: 0.05, drum: 0.15, hot: 0.12 }
/** Mix level per part. */
const PART_GAIN: Record<Part, number> = { lead: 1, counter: 0.8, arp: 0.55, pad: 0.7, bass: 0.9, drum: 0.75, hot: 0.7 }

export class LevelSynth {
  private readonly ctx: AudioContext
  private readonly out: GainNode
  private readonly parts = new Map<Part, AudioNode>()
  private readonly waves = new Map<string, PeriodicWave>()
  private readonly byStep: NoteEvent[][]
  private readonly hiPass: BiquadFilterNode
  private readonly bandPass: BiquadFilterNode
  private step = 0
  private nextTime = 0
  private dead = false

  constructor(
    private readonly engine: AudioEngine,
    private readonly score: Score,
    dry: AudioNode,
    wet: AudioNode,
  ) {
    const ctx = engine.ctx
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.gain.value = 0
    this.out.connect(dry)
    const wetBus = ctx.createGain()
    wetBus.gain.value = 1
    wetBus.connect(wet)

    for (const part of Object.keys(PART_CUTOFF) as Part[]) {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = PART_CUTOFF[part]
      const g = ctx.createGain()
      g.gain.value = PART_GAIN[part]
      lp.connect(g)
      g.connect(this.out)
      const send = ctx.createGain()
      send.gain.value = PART_WET[part]
      g.connect(send).connect(wetBus)
      this.parts.set(part, lp)
    }
    // Shared noise filters for the drums.
    this.hiPass = ctx.createBiquadFilter()
    this.hiPass.type = 'highpass'
    this.hiPass.frequency.value = 7000
    this.hiPass.connect(this.parts.get('drum')!)
    this.bandPass = ctx.createBiquadFilter()
    this.bandPass.type = 'bandpass'
    this.bandPass.frequency.value = 1800
    this.bandPass.Q.value = 0.8
    this.bandPass.connect(this.parts.get('drum')!)

    this.byStep = Array.from({ length: score.totalSteps }, () => [])
    for (const e of score.events) this.byStep[e.step % score.totalSteps].push(e)
  }

  /** Fades in from silence. */
  fadeIn(seconds = 2): void {
    const t = this.ctx.currentTime
    this.out.gain.cancelScheduledValues(t)
    this.out.gain.setValueAtTime(this.out.gain.value, t)
    this.out.gain.linearRampToValueAtTime(1, t + seconds)
  }

  /** Fades out and frees the graph; the synth schedules nothing after this. */
  fadeOut(seconds = 1.5): void {
    if (this.dead) return
    this.dead = true
    const t = this.ctx.currentTime
    this.out.gain.cancelScheduledValues(t)
    this.out.gain.setValueAtTime(this.out.gain.value, t)
    this.out.gain.linearRampToValueAtTime(0, t + seconds)
    window.setTimeout(() => this.out.disconnect(), (seconds + 3) * 1000)
  }

  /**
   * Schedules every step that starts before `until` (AudioContext time).
   * `intensity` 0..1: above 0.5 the "hot" drum layer joins and the tempo
   * rises by up to 8 %.
   */
  tick(until: number, intensity: number): void {
    if (this.dead) return
    const now = this.ctx.currentTime
    // Fell behind (tab was hidden, timer throttled): resync, never burst.
    if (this.nextTime < now) this.nextTime = now + 0.05
    const hot = Math.max(0, (intensity - 0.5) * 2)
    const sd = this.score.stepDur / (1 + 0.08 * hot)
    const swing = this.score.style.swing
    while (this.nextTime < until) {
      const t = this.nextTime + (this.step % 2 ? swing * sd : 0)
      for (const e of this.byStep[this.step]) {
        if (e.part === 'hot') {
          if (hot > 0) this.drum(e.drum!, t, e.vel * hot)
          continue
        }
        this.play(e, t, sd)
      }
      this.nextTime += sd
      this.step = (this.step + 1) % this.score.totalSteps
    }
  }

  private wave(name: string): PeriodicWave {
    let w = this.waves.get(name)
    if (!w) {
      const amps = WAVES[name]
      const real = new Float32Array(amps.length)
      const imag = Float32Array.from(amps)
      w = this.ctx.createPeriodicWave(real, imag)
      this.waves.set(name, w)
    }
    return w
  }

  private osc(kind: string | OscillatorType, freq: number, t: number): OscillatorNode {
    const o = this.ctx.createOscillator()
    if (kind in WAVES) o.setPeriodicWave(this.wave(kind))
    else o.type = kind as OscillatorType
    o.frequency.setValueAtTime(freq, t)
    return o
  }

  private play(e: NoteEvent, t: number, sd: number): void {
    const s = this.score.style
    const dest = this.parts.get(e.part)!
    const dur = e.len * sd
    if (e.part === 'drum') return this.drum(e.drum!, t, e.vel)
    if (e.part === 'pad') return this.pad(e.midi, t, dur, e.vel, dest)
    if (e.part === 'bass') return this.bass(e.midi, t, dur, e.vel, dest)
    const voice: Voice = e.part === 'lead' ? this.score.params.lead : e.part === 'arp' ? s.arp ?? 'pluck' : s.counter
    this.note(voice, mtof(e.midi), t, dur, e.vel * (e.part === 'arp' ? 0.7 : 1), dest)
  }

  private note(voice: Voice, freq: number, t: number, dur: number, vel: number, dest: AudioNode): void {
    const sh = SHAPES[voice]
    if (sh.tremolo && dur > 0.3) {
      // Tremolo picking: quick repeated strikes, the last one rings out.
      const gap = 1 / sh.tremolo
      const n = Math.min(12, Math.floor(dur / gap))
      for (let i = 0; i < n; i++) this.strike(sh, freq, t + i * gap, gap, vel * (i === 0 ? 1 : 0.7), dest, i === n - 1)
      return
    }
    if (sh.breath) this.breath(freq, t, vel, dest)
    this.strike(sh, freq, t, dur, vel, dest, true)
    if (voice === 'bell') this.bellPartial(freq, t, sh.level * vel, sh.release, dest)
  }

  /** Breathy chiff at the start of a ney note: band-passed noise. */
  private breath(freq: number, t: number, vel: number, dest: AudioNode): void {
    const n = this.engine.noiseSource()
    const bp = this.ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = Math.min(9000, freq * 3)
    bp.Q.value = 1.2
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(0.05 * vel, t + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
    n.connect(bp).connect(g).connect(dest)
    n.start(t)
    n.stop(t + 0.25)
  }

  private bellPartial(freq: number, t: number, peak: number, release: number, dest: AudioNode): void {
    // Inharmonic partial: what makes it a bell rather than a sine.
    const p = this.osc('sine', freq * 2.76, t)
    const pg = this.ctx.createGain()
    pg.gain.setValueAtTime(peak * 0.25, t)
    pg.gain.exponentialRampToValueAtTime(0.0001, t + release * 0.4)
    p.connect(pg).connect(dest)
    p.start(t)
    p.stop(t + release * 0.4 + 0.05)
  }

  private strike(sh: VoiceShape, freq: number, t: number, dur: number, vel: number, dest: AudioNode, ring: boolean): void {
    const g = this.ctx.createGain()
    const peak = sh.level * vel
    const end = sh.pluck ? t + (ring ? sh.release : Math.min(sh.release, dur * 1.5)) + dur * 0.5 : t + dur + sh.release
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(peak, t + sh.attack)
    if (sh.pluck) g.gain.exponentialRampToValueAtTime(0.0001, end)
    else {
      g.gain.setValueAtTime(peak * 0.8, t + Math.max(sh.attack, dur * 0.9))
      g.gain.exponentialRampToValueAtTime(0.0001, end)
    }
    g.connect(dest)
    const o = this.osc(sh.wave, freq, t)
    if (sh.slide) {
      o.frequency.setValueAtTime(freq * Math.pow(2, -sh.slide / 1200), t)
      o.frequency.exponentialRampToValueAtTime(freq, t + 0.05)
    }
    if (sh.vibrato && dur > 0.3) {
      // A slow pitch wobble on held notes, without an LFO node per note.
      o.frequency.setValueAtTime(freq, t + 0.25)
      o.frequency.linearRampToValueAtTime(freq * (1 + sh.vibrato / 1200), t + dur * 0.6)
      o.frequency.linearRampToValueAtTime(freq, t + dur)
    }
    o.connect(g)
    o.start(t)
    o.stop(end + 0.05)
  }

  private pad(midi: number, t: number, dur: number, vel: number, dest: AudioNode): void {
    const kind = this.score.style.pad
    const wave = kind === 'organPad' ? 'organ' : kind === 'glass' ? 'glassPad' : kind === 'dark' ? 'triangle' : kind === 'strings' ? 'sawtooth' : 'warmPad'
    const level = (kind === 'strings' ? 0.035 : kind === 'organPad' ? 0.05 : 0.07) * vel
    const g = this.ctx.createGain()
    const attack = Math.min(1.2, dur * 0.3)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(level, t + attack)
    g.gain.setValueAtTime(level, t + dur * 0.85)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 1.2)
    g.connect(dest)
    for (const det of kind === 'strings' || kind === 'warm' ? [-6, 6] : [0]) {
      const o = this.osc(wave, mtof(midi), t)
      o.detune.value = det
      o.connect(g)
      o.start(t)
      o.stop(t + dur + 1.3)
    }
  }

  private bass(midi: number, t: number, dur: number, vel: number, dest: AudioNode): void {
    const kind = this.score.style.bass
    const g = this.ctx.createGain()
    const peak = (kind === 'sub' ? 0.32 : kind === 'synthBass' ? 0.16 : 0.3) * vel
    const end = kind === 'sub' ? t + dur + 0.3 : t + Math.min(dur, 0.6) + 0.15
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(peak, t + 0.01)
    g.gain.exponentialRampToValueAtTime(peak * 0.4, t + Math.min(dur, 0.25))
    g.gain.exponentialRampToValueAtTime(0.0001, end)
    g.connect(dest)
    const o = this.osc(kind === 'sub' ? 'sine' : kind === 'synthBass' ? 'square' : 'triangle', mtof(midi), t)
    o.connect(g)
    o.start(t)
    o.stop(end + 0.05)
  }

  private drum(d: Drum, t: number, vel: number): void {
    const ctx = this.ctx
    const dest = this.parts.get('drum')!
    const g = ctx.createGain()
    const hit = (peak: number, decay: number): void => {
      g.gain.setValueAtTime(peak * vel, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay)
    }
    const tone = (f0: number, f1: number, decay: number, peak: number, type: OscillatorType = 'sine'): void => {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.setValueAtTime(f0, t)
      o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.6)
      hit(peak, decay)
      g.connect(dest)
      o.connect(g)
      o.start(t)
      o.stop(t + decay + 0.05)
    }
    const noise = (filter: AudioNode, decay: number, peak: number): void => {
      const n = this.engine.noiseSource()
      hit(peak, decay)
      g.connect(filter)
      n.connect(g)
      n.start(t)
      n.stop(t + decay + 0.05)
    }
    switch (d) {
      case 'kick':
        return tone(130, 42, 0.32, 0.7)
      case 'tom':
        return tone(190, 95, 0.35, 0.45)
      case 'taiko':
        return tone(110, 55, 0.7, 0.75)
      case 'frame':
        return tone(240, 170, 0.18, 0.35, 'triangle')
      case 'block':
        return tone(1150, 1000, 0.06, 0.25, 'triangle')
      case 'snare':
        return noise(this.bandPass, 0.18, 0.4)
      case 'hat':
        return noise(this.hiPass, 0.05, 0.22)
      case 'shaker':
        return noise(this.hiPass, 0.08, 0.13)
      // Darbuka: the deep "düm" and the dry rim "tek".
      case 'doum':
        return tone(120, 78, 0.22, 0.6)
      case 'tek':
        return tone(780, 620, 0.05, 0.28, 'triangle')
      // Nagara: a big frame drum, round and booming.
      case 'nagara':
        return tone(150, 70, 0.3, 0.6, 'triangle')
      // Sleigh bells: a bright jingle of high noise.
      case 'sleigh':
        return noise(this.hiPass, 0.12, 0.16)
    }
  }
}
