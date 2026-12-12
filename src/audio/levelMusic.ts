/**
 * Level music: a parametric procedural composer.
 *
 * Every level gets its own piece. The scene archetype sets the STYLE (mode,
 * tempo range, instruments, rhythm feel), the variant sets the key, tempo,
 * melody seed and arrangement, so all one hundred levels sound different
 * while each piece is still music: a chord progression, a two-bar motif that
 * repeats and varies, A/B sections, and a loop of roughly 60-90 seconds.
 *
 * This file is engine-free: `compose()` turns parameters into a SCORE (a
 * list of note events), which is unit-testable. `levelSynth.ts` plays it.
 * All material is generated here; nothing imitates an existing tune.
 */
import { ARCHETYPES, type ArchetypeId, levelScene } from '../core/scenes'
import { WORLDS, type WorldId } from '../core/events'

/** A campaign scene or a regional event world. */
export type MusicScene = ArchetypeId | WorldId

// ------------------------------------------------------------------ types

/** Melodic instruments the synth knows. */
export type Voice =
  | 'organ'
  | 'bell'
  | 'pluck'
  | 'koto'
  | 'marimba'
  | 'flute'
  | 'lead'
  | 'square'
  | 'accordion'
  | 'epiano'
  | 'steel'
  | 'harpsi'
  // Regional voices (event worlds).
  | 'ney'
  | 'oud'
  | 'tar'
  | 'kamancha'
  | 'balalaika'

/** Instrument voices `levelSynth.ts` knows how to play. */
export type PadVoice = 'organPad' | 'warm' | 'glass' | 'strings' | 'dark' | 'none'
export type BassVoice = 'sub' | 'pluckBass' | 'synthBass'
export type Drum = 'kick' | 'snare' | 'hat' | 'tom' | 'shaker' | 'block' | 'taiko' | 'frame' | 'doum' | 'tek' | 'nagara' | 'sleigh'

/** An archetype's (or event world's) musical style: mode, tempo range, instruments, groove. */
export interface Style {
  /** Scale intervals (semitones from the root). */
  modes: number[][]
  bpm: [number, number]
  /** 8 = 4/4 in eighths, 6 = 6/8 (or 3/4 in eighths). */
  stepsPerBar: 8 | 6
  /** 0..0.5: delay of the off-beat eighths. */
  swing: number
  lead: Voice[]
  counter: Voice
  pad: PadVoice
  bass: BassVoice
  /** How the bass moves: held roots, pulsing eighths, oom-pah, walking. */
  bassStyle: 'hold' | 'pulse' | 'oompah' | 'walk'
  /** Arpeggio voice (fast broken chords), or none. */
  arp?: Voice
  /** Drum pattern per bar, one string per drum: 'x' hit, 'o' soft hit, '.' rest. */
  drums: Partial<Record<Drum, string>>
  /** Extra drums that join when the chain nears the hole. */
  hot: Partial<Record<Drum, string>>
  /** Roman-numeral style progressions (scale degrees of chord roots). */
  progressions: number[][]
  /** Melody density 0..1. */
  density: number
}

const MINOR = [0, 2, 3, 5, 7, 8, 10]
const HARM_MINOR = [0, 2, 3, 5, 7, 8, 11]
const DORIAN = [0, 2, 3, 5, 7, 9, 10]
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10]
const HIJAZ = [0, 1, 4, 5, 7, 8, 10]
const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const LYDIAN = [0, 2, 4, 6, 7, 9, 11]
const MIXO = [0, 2, 4, 5, 7, 9, 10]
const IN_SCALE = [0, 1, 5, 7, 8]
const YO_SCALE = [0, 2, 5, 7, 9]
const PENTA = [0, 2, 4, 7, 9]
const MINOR_PENTA = [0, 3, 5, 7, 10]
// Makam / mugham colours: the half-flat second (and sixth) are real
// microtones; the synth plays fractional MIDI notes as they are.
const USSAK = [0, 1.5, 3, 5, 7, 8, 10]
const RAST = [0, 2, 3.5, 5, 7, 9, 10.5]
const SHUR = [0, 1.5, 3, 5, 7, 8, 10]
const SEGAH = [0, 1.5, 3.5, 5, 7, 8.5, 10]
const BAYATI_SHIRAZ = [0, 1, 4, 5, 7, 8, 11]

/** One style per archetype. */
export const STYLES: Record<ArchetypeId, Style> = {
  graveyard: {
    modes: [HARM_MINOR, MINOR], bpm: [64, 76], stepsPerBar: 8, swing: 0,
    lead: ['organ', 'bell'], counter: 'bell', pad: 'organPad', bass: 'sub', bassStyle: 'hold',
    drums: { tom: 'x.......' }, hot: { tom: 'x...x...', kick: 'x..x..x.' },
    progressions: [[0, 5, 3, 4], [0, 3, 5, 4], [0, 6, 5, 4]], density: 0.45,
  },
  ruins: {
    modes: [DORIAN, MINOR], bpm: [84, 96], stepsPerBar: 8, swing: 0,
    lead: ['flute', 'harpsi'], counter: 'pluck', pad: 'strings', bass: 'pluckBass', bassStyle: 'pulse',
    drums: { frame: 'x..o..x.', shaker: '.o.o.o.o' }, hot: { tom: 'x.x.x.xx' },
    progressions: [[0, 6, 3, 4], [0, 3, 6, 0], [0, 4, 6, 3]], density: 0.55,
  },
  underwater: {
    modes: [LYDIAN, MAJOR], bpm: [70, 82], stepsPerBar: 8, swing: 0,
    lead: ['bell', 'flute'], counter: 'bell', pad: 'warm', bass: 'sub', bassStyle: 'hold', arp: 'pluck',
    drums: {}, hot: { shaker: 'o.o.o.o.', kick: 'x...x...' },
    progressions: [[0, 1, 0, 4], [0, 5, 3, 1], [0, 3, 1, 4]], density: 0.4,
  },
  volcano: {
    modes: [PHRYGIAN, MINOR], bpm: [112, 126], stepsPerBar: 8, swing: 0,
    lead: ['lead', 'square'], counter: 'organ', pad: 'dark', bass: 'synthBass', bassStyle: 'pulse',
    drums: { kick: 'x..x..x.', tom: '....x..x', hat: '.x.x.x.x' }, hot: { snare: '....x...', taiko: 'x.....x.' },
    progressions: [[0, 1, 0, 6], [0, 5, 6, 1], [0, 6, 5, 1]], density: 0.6,
  },
  castle: {
    modes: [HARM_MINOR, MINOR], bpm: [132, 150], stepsPerBar: 6, swing: 0,
    lead: ['harpsi', 'organ'], counter: 'bell', pad: 'organPad', bass: 'sub', bassStyle: 'oompah',
    drums: { block: '..o.o.' }, hot: { tom: 'x.....', kick: 'x..x..' },
    progressions: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 6, 4, 4]], density: 0.5,
  },
  jungle: {
    modes: [MIXO, PENTA], bpm: [100, 112], stepsPerBar: 8, swing: 0.12,
    lead: ['marimba', 'flute'], counter: 'marimba', pad: 'warm', bass: 'pluckBass', bassStyle: 'walk',
    drums: { block: 'x..x..x.', shaker: 'oooooooo', tom: '......xx' }, hot: { kick: 'x...x...', frame: '..x...x.' },
    progressions: [[0, 6, 3, 0], [0, 3, 4, 3], [0, 4, 6, 3]], density: 0.6,
  },
  desert: {
    modes: [HIJAZ, PHRYGIAN], bpm: [88, 100], stepsPerBar: 8, swing: 0,
    lead: ['pluck', 'flute'], counter: 'pluck', pad: 'dark', bass: 'sub', bassStyle: 'hold',
    drums: { frame: 'x..x..o.', block: '..o...o.' }, hot: { tom: 'x.xx.x.x' },
    progressions: [[0, 1, 0, 6], [0, 6, 5, 1], [0, 3, 1, 0]], density: 0.55,
  },
  iceCave: {
    modes: [LYDIAN, MAJOR], bpm: [64, 74], stepsPerBar: 8, swing: 0,
    lead: ['bell', 'epiano'], counter: 'bell', pad: 'glass', bass: 'sub', bassStyle: 'hold', arp: 'bell',
    drums: {}, hot: { kick: 'x.......', shaker: '..o...o.' },
    progressions: [[0, 4, 5, 3], [0, 1, 5, 4], [0, 3, 0, 4]], density: 0.35,
  },
  city: {
    modes: [DORIAN, MINOR], bpm: [86, 98], stepsPerBar: 8, swing: 0.18,
    lead: ['epiano', 'lead'], counter: 'epiano', pad: 'warm', bass: 'synthBass', bassStyle: 'walk',
    drums: { kick: 'x...x.x.', snare: '..x...x.', hat: 'oooooooo' }, hot: { hat: 'xxxxxxxx', tom: '.......x' },
    progressions: [[0, 3, 6, 2], [0, 5, 3, 4], [1, 4, 0, 5]], density: 0.5,
  },
  mushroom: {
    modes: [DORIAN, LYDIAN], bpm: [76, 88], stepsPerBar: 6, swing: 0,
    lead: ['flute', 'bell'], counter: 'pluck', pad: 'glass', bass: 'sub', bassStyle: 'hold', arp: 'pluck',
    drums: { shaker: 'o.o.o.' }, hot: { tom: 'x..x..' },
    progressions: [[0, 1, 3, 0], [0, 6, 1, 4], [0, 3, 6, 4]], density: 0.45,
  },
  skyIslands: {
    modes: [MAJOR, LYDIAN], bpm: [92, 104], stepsPerBar: 8, swing: 0,
    lead: ['flute', 'bell'], counter: 'harpsi', pad: 'strings', bass: 'pluckBass', bassStyle: 'pulse', arp: 'harpsi',
    drums: { shaker: '.o.o.o.o' }, hot: { kick: 'x...x...', snare: '....x...' },
    progressions: [[0, 4, 5, 3], [0, 3, 4, 4], [3, 4, 0, 5]], density: 0.5,
  },
  reef: {
    modes: [PENTA, MAJOR], bpm: [98, 110], stepsPerBar: 8, swing: 0.14,
    lead: ['steel', 'marimba'], counter: 'marimba', pad: 'warm', bass: 'pluckBass', bassStyle: 'walk',
    drums: { shaker: 'oxoxoxox', block: 'x..x..x.' }, hot: { kick: 'x..x....', tom: '......x.' },
    progressions: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 4, 3, 4]], density: 0.55,
  },
  crystal: {
    modes: [LYDIAN, DORIAN], bpm: [72, 84], stepsPerBar: 8, swing: 0,
    lead: ['bell', 'epiano'], counter: 'bell', pad: 'glass', bass: 'sub', bassStyle: 'hold', arp: 'bell',
    drums: { hat: '...o...o' }, hot: { kick: 'x...x...' },
    progressions: [[0, 1, 4, 0], [0, 5, 1, 4], [0, 2, 3, 4]], density: 0.4,
  },
  steampunk: {
    modes: [DORIAN, HARM_MINOR], bpm: [104, 116], stepsPerBar: 8, swing: 0.08,
    lead: ['accordion', 'square'], counter: 'harpsi', pad: 'organPad', bass: 'pluckBass', bassStyle: 'oompah',
    drums: { block: 'x.o.x.o.', hat: 'oooooooo', kick: 'x...x...' }, hot: { snare: '..x...x.', tom: '.......x' },
    progressions: [[0, 3, 4, 0], [0, 6, 5, 4], [0, 3, 6, 4]], density: 0.6,
  },
  sakura: {
    modes: [IN_SCALE, YO_SCALE], bpm: [72, 86], stepsPerBar: 8, swing: 0,
    lead: ['koto', 'flute'], counter: 'koto', pad: 'strings', bass: 'sub', bassStyle: 'hold',
    drums: { taiko: 'x.......' }, hot: { taiko: 'x...x.x.', block: '..x...x.' },
    progressions: [[0, 3, 2, 0], [0, 2, 3, 4], [0, 4, 3, 2]], density: 0.45,
  },
  tundra: {
    modes: [MINOR, DORIAN], bpm: [62, 72], stepsPerBar: 8, swing: 0,
    lead: ['bell', 'flute'], counter: 'bell', pad: 'strings', bass: 'sub', bassStyle: 'hold', arp: 'bell',
    drums: {}, hot: { taiko: 'x.......', tom: '....x...' },
    progressions: [[0, 5, 2, 6], [0, 3, 5, 4], [0, 6, 5, 6]], density: 0.35,
  },
  swamp: {
    modes: [MINOR_PENTA, DORIAN], bpm: [80, 92], stepsPerBar: 8, swing: 0.22,
    lead: ['pluck', 'harpsi'], counter: 'organ', pad: 'dark', bass: 'pluckBass', bassStyle: 'walk',
    drums: { shaker: 'oxoxoxox', kick: 'x.....x.' }, hot: { snare: '....x...', tom: '.....x.x' },
    progressions: [[0, 0, 3, 0], [0, 3, 0, 4], [0, 2, 3, 0]], density: 0.5,
  },
  space: {
    modes: [MINOR, DORIAN], bpm: [100, 116], stepsPerBar: 8, swing: 0,
    lead: ['lead', 'square'], counter: 'epiano', pad: 'warm', bass: 'synthBass', bassStyle: 'pulse', arp: 'square',
    drums: { kick: 'x...x...', snare: '....x...', hat: '.o.o.o.o' }, hot: { hat: 'oxoxoxox', tom: '......xx' },
    progressions: [[0, 5, 2, 6], [0, 6, 5, 4], [0, 3, 5, 6]], density: 0.5,
  },
  candy: {
    modes: [MAJOR, PENTA], bpm: [114, 128], stepsPerBar: 8, swing: 0.1,
    lead: ['square', 'bell'], counter: 'marimba', pad: 'none', bass: 'synthBass', bassStyle: 'oompah',
    drums: { kick: 'x...x...', snare: '..x...x.', hat: 'o.o.o.o.' }, hot: { hat: 'oooooooo', block: '.x.x.x.x' },
    progressions: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 1, 4, 0]], density: 0.65,
  },
  pirate: {
    modes: [DORIAN, MINOR], bpm: [104, 118], stepsPerBar: 6, swing: 0,
    lead: ['accordion', 'flute'], counter: 'pluck', pad: 'none', bass: 'pluckBass', bassStyle: 'oompah',
    drums: { kick: 'x..x..', frame: '..o..o' }, hot: { snare: '...x..', tom: '....xx' },
    progressions: [[0, 6, 0, 4], [0, 3, 6, 0], [0, 6, 3, 4]], density: 0.6,
  },
}

/**
 * Regional event worlds. Each is a flavour, not a quotation: the modes,
 * instruments and rhythms point at the tradition, the material is generated.
 * - Istanbul: makam colours (Hicaz, Uşşak, Rast), ney and oud over a
 *   darbuka maqsum (düm-tek-tek düm-tek).
 * - Baku: mugham colours (Shur, Segah, Bayati-Shiraz) in a lilting 6/8,
 *   tar tremolo and a bowed kamancha voice over the nagara.
 * - Russian winter: folk minor and major, balalaika tremolo and bells,
 *   an oom-pah bass and sleigh bells.
 */
export const WORLD_STYLES: Record<WorldId, Style> = {
  istanbul: {
    modes: [HIJAZ, USSAK, RAST], bpm: [84, 100], stepsPerBar: 8, swing: 0,
    lead: ['ney', 'oud'], counter: 'oud', pad: 'warm', bass: 'pluckBass', bassStyle: 'hold',
    drums: { doum: 'x...x...', tek: '.x.x..x.' }, hot: { tek: 'oooooooo', frame: 'x.....x.' },
    progressions: [[0, 1, 0, 6], [0, 3, 1, 0], [0, 6, 5, 1]], density: 0.55,
  },
  baku: {
    modes: [SHUR, SEGAH, BAYATI_SHIRAZ], bpm: [104, 122], stepsPerBar: 6, swing: 0,
    lead: ['tar', 'kamancha'], counter: 'tar', pad: 'dark', bass: 'pluckBass', bassStyle: 'oompah',
    drums: { nagara: 'x..x.o', tek: '.o..o.' }, hot: { nagara: 'x.xx.x', doum: '...x..' },
    progressions: [[0, 3, 1, 0], [0, 6, 3, 0], [0, 1, 6, 0]], density: 0.6,
  },
  moscow: {
    modes: [MINOR, DORIAN, MAJOR], bpm: [96, 112], stepsPerBar: 8, swing: 0,
    lead: ['balalaika', 'bell'], counter: 'bell', pad: 'strings', bass: 'pluckBass', bassStyle: 'oompah',
    drums: { sleigh: 'oooooooo', block: 'x...x...' }, hot: { sleigh: 'xoxoxoxo', kick: 'x...x...' },
    progressions: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 6, 3, 4]], density: 0.55,
  },
}

/** Style of a campaign scene or an event world. */
export function styleOf(scene: MusicScene): Style {
  return (STYLES as Record<string, Style>)[scene] ?? WORLD_STYLES[scene as WorldId]
}

/** The concrete parameters of one piece: style plus the variant's key, tempo, seed and section order. */
export interface MusicParams {
  archetype: MusicScene
  variant: number
  /** MIDI note of the tonic (around C3..B3). */
  root: number
  bpm: number
  mode: number[]
  lead: Voice
  progressionA: number[]
  progressionB: number[]
  /** Section order, e.g. AABA. */
  form: string
  seed: number
}

// ------------------------------------------------------------- parameters

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Keys spread over the octave; variant and archetype both shift them. */
const KEY_STEPS = [0, 7, 3, 10, 5]

/** Parameters for an archetype/world and variant (0..4); deterministic, no randomness. */
export function musicParams(archetype: MusicScene, variant: number): MusicParams {
  const style = styleOf(archetype)
  const world = (WORLDS as readonly string[]).indexOf(archetype)
  const a = world >= 0 ? ARCHETYPES.length + world : ARCHETYPES.indexOf(archetype as ArchetypeId)
  const v = ((variant % 5) + 5) % 5
  const seed = (a + 1) * 7919 + (v + 1) * 104729
  const r = rng(seed)
  const root = 48 + ((KEY_STEPS[v] + a * 5) % 12)
  const [lo, hi] = style.bpm
  // Five tempos evenly over the style's range, in a shuffled order.
  const order = [2, 0, 4, 1, 3]
  const bpm = Math.round(lo + ((hi - lo) * order[v]) / 4)
  const progA = style.progressions[v % style.progressions.length]
  const progB = style.progressions[(v + 1 + Math.floor(r() * 2)) % style.progressions.length]
  // As many 8-bar sections as make a ~75 s loop, in one of five orders.
  const sectionSeconds = (BARS_PER_SECTION * style.stepsPerBar * 30) / bpm
  const sections = Math.max(2, Math.min(8, Math.round(75 / sectionSeconds)))
  const orders = ['AABABACA', 'ABABCABA', 'AABBABAC', 'ABACABAB', 'ABAACABA']
  let form = orders[(v + a) % orders.length].slice(0, sections)
  if (!form.includes('B')) form = form.slice(0, -1) + 'B'
  return {
    archetype,
    variant: v,
    root,
    bpm,
    // Campaign: two modes over five variants; event worlds: one mode per mood.
    mode: world >= 0 ? style.modes[v % style.modes.length] : style.modes[v < 3 ? 0 : 1],
    lead: style.lead[v % 2 === 0 ? 0 : 1],
    progressionA: progA,
    progressionB: progB === progA ? [...progA].reverse() : progB,
    form,
    seed,
  }
}

/** Parameters of level `level`'s piece (via its scene, src/core/scenes.ts). */
export function levelMusicParams(level: number): MusicParams {
  const s = levelScene(level)
  return musicParams(s.archetype, s.variant)
}

// ------------------------------------------------------------------ score

export type Part = 'lead' | 'counter' | 'pad' | 'bass' | 'arp' | 'drum' | 'hot'

/** One note of a composed score, in 16th-note steps. */
export interface NoteEvent {
  /** Start, in steps from the loop start. */
  step: number
  part: Part
  /** MIDI note, or a drum name for drum parts. */
  midi: number
  drum?: Drum
  /** Length in steps. */
  len: number
  /** 0..1 */
  vel: number
}

/** A composed loop: what `LevelSynth` plays (pure data, unit-tested). */
export interface Score {
  params: MusicParams
  style: Style
  stepsPerBar: number
  totalSteps: number
  /** Seconds per step (an eighth note). */
  stepDur: number
  events: NoteEvent[]
}

const BARS_PER_SECTION = 8

/** Scale degree (may run past the octave) to a MIDI note. */
export function degreeMidi(root: number, mode: number[], degree: number): number {
  const n = mode.length
  const oct = Math.floor(degree / n)
  const i = ((degree % n) + n) % n
  return root + oct * 12 + mode[i]
}

interface Motif {
  /** Onsets within two bars: step, scale-degree offset from the chord root, length. */
  notes: Array<{ step: number; deg: number; len: number }>
}

/** A two-bar motif: a rhythm and a contour that favours chord tones. */
function makeMotif(r: () => number, spb: number, density: number): Motif {
  const steps = spb * 2
  const notes: Motif['notes'] = []
  let deg = [0, 2, 4][Math.floor(r() * 3)]
  let s = 0
  while (s < steps - 1) {
    const strong = s % (spb === 6 ? 3 : 2) === 0
    if (r() < (strong ? 0.55 + density * 0.4 : density * 0.6)) {
      const len = r() < 0.3 ? 2 : r() < 0.15 && s < steps - 3 ? 3 : 1
      notes.push({ step: s, deg, len })
      // Step-wise motion with the odd leap; strong beats lean to chord tones.
      const move = r() < 0.75 ? (r() < 0.5 ? 1 : -1) : r() < 0.5 ? 2 : -2
      deg = Math.max(-2, Math.min(7, deg + move))
      if (strong && r() < 0.5) deg = [0, 2, 4, 7][Math.floor(r() * 4)]
      s += len
    } else {
      s += 1
    }
  }
  // End the phrase on a long chord tone.
  notes.push({ step: steps - (spb === 6 ? 3 : 2), deg: r() < 0.5 ? 0 : 2, len: spb === 6 ? 3 : 2 })
  return { notes: notes.filter((n, i, a) => i === a.length - 1 || n.step < a[a.length - 1].step) }
}

function vary(m: Motif, r: () => number, amount: number): Motif {
  return {
    notes: m.notes.map((n, i) => {
      if (i === m.notes.length - 1 || r() > amount) return n
      const d = r() < 0.5 ? 1 : -1
      return { ...n, deg: Math.max(-2, Math.min(8, n.deg + d)) }
    }),
  }
}

/** Builds the full loop for these parameters. Deterministic. */
export function compose(p: MusicParams): Score {
  const style = styleOf(p.archetype)
  const spb = style.stepsPerBar
  const r = rng(p.seed ^ 0x5bd1e995)
  const events: NoteEvent[] = []
  const motifA = makeMotif(r, spb, style.density)
  const motifB = makeMotif(r, spb, Math.min(1, style.density + 0.15))
  const motifC = vary(makeMotif(r, spb, style.density), r, 0.3)
  const mode = p.mode
  const pentatonic = mode.length === 5
  // Chord tones as scale-degree offsets: triads in heptatonic modes, open
  // fifths-and-octaves in pentatonic ones.
  const chordOffsets = pentatonic ? [0, 2, 3] : [0, 2, 4]
  const beat = spb === 6 ? 3 : 2

  let bar = 0
  for (const section of p.form) {
    const prog = section === 'B' ? p.progressionB : section === 'C' ? [...p.progressionA].reverse() : p.progressionA
    const motif = section === 'B' ? motifB : section === 'C' ? motifC : motifA
    for (let sb = 0; sb < BARS_PER_SECTION; sb++, bar++) {
      const chordRoot = prog[Math.floor(sb / 2) % prog.length]
      const t0 = bar * spb
      const chordDegs = chordOffsets.map((o) => chordRoot + o)

      // Pad: one chord every two bars.
      if (sb % 2 === 0 && style.pad !== 'none') {
        for (const d of chordDegs) events.push({ step: t0, part: 'pad', midi: degreeMidi(p.root, mode, d), len: spb * 2, vel: 0.5 })
      }

      // Bass.
      const bassNote = degreeMidi(p.root - 12, mode, chordRoot)
      const fifth = degreeMidi(p.root - 12, mode, chordRoot + (pentatonic ? 3 : 4))
      switch (style.bassStyle) {
        case 'hold':
          if (sb % 2 === 0) events.push({ step: t0, part: 'bass', midi: bassNote, len: spb * 2, vel: 0.8 })
          break
        case 'pulse':
          for (let s = 0; s < spb; s += 1) events.push({ step: t0 + s, part: 'bass', midi: s === spb - 2 && sb % 2 ? fifth : bassNote, len: 1, vel: s % beat === 0 ? 0.8 : 0.55 })
          break
        case 'oompah':
          for (let s = 0; s < spb; s += beat) events.push({ step: t0 + s, part: 'bass', midi: (s / beat) % 2 ? fifth : bassNote, len: 1, vel: 0.75 })
          break
        case 'walk': {
          const walk = [chordRoot, chordRoot + 2, chordRoot + 4, chordRoot + (r() < 0.5 ? 5 : 3)]
          for (let k = 0; k < 4; k++) events.push({ step: t0 + k * 2, part: 'bass', midi: degreeMidi(p.root - 12, mode, walk[k]), len: 2, vel: k === 0 ? 0.85 : 0.6 })
          break
        }
      }

      // Arpeggio: broken chord in eighths on the odd bars of A, all of B.
      if (style.arp && (section !== 'A' || sb % 2 === 1)) {
        const up = [...chordDegs, chordRoot + 7]
        for (let s = 0; s < spb; s++) {
          const d = up[(s + (r() < 0.2 ? 1 : 0)) % up.length]
          events.push({ step: t0 + s, part: 'arp', midi: degreeMidi(p.root + 12, mode, d), len: 1, vel: s % beat === 0 ? 0.55 : 0.35 })
        }
      }

      // Lead: the motif on two-bar phrases, transposed to the chord, with
      // variation on the last phrase of each section; rests on bars 7-8 of
      // A so the counter-melody answers.
      if (sb % 2 === 0) {
        const phrase = sb / 2
        const answer = section === 'A' && phrase === 3
        const m = phrase === 3 ? vary(motif, r, 0.5) : phrase === 2 ? vary(motif, r, 0.2) : motif
        for (const n of m.notes) {
          const deg = chordRoot + n.deg
          events.push({
            step: t0 + n.step,
            part: answer ? 'counter' : 'lead',
            midi: degreeMidi(p.root + (answer ? 0 : 12), mode, deg),
            len: n.len,
            vel: (n.step % beat === 0 ? 0.8 : 0.6) * (answer ? 0.8 : 1),
          })
        }
      }

      // Drums and the "danger" layer.
      for (const [part, pattern] of [
        ['drum', style.drums],
        ['hot', style.hot],
      ] as const) {
        for (const [drum, pat] of Object.entries(pattern) as Array<[Drum, string]>) {
          // Sparse first bar of a section: a breath before the groove.
          if (part === 'drum' && sb === 0 && section === 'A' && bar === 0) continue
          for (let s = 0; s < spb; s++) {
            const ch = pat[s % pat.length]
            if (ch === '.') continue
            events.push({ step: t0 + s, part, midi: 0, drum, len: 1, vel: ch === 'x' ? 0.9 : 0.5 })
          }
        }
      }
    }
  }

  events.sort((a, b) => a.step - b.step)
  return {
    params: p,
    style,
    stepsPerBar: spb,
    totalSteps: bar * spb,
    stepDur: 60 / p.bpm / 2,
    events,
  }
}

/** Seconds per loop. */
export function loopSeconds(s: Score): number {
  return s.totalSteps * s.stepDur
}
