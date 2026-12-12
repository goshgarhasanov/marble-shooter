/**
 * Highlight detection: which seconds of a run are worth a 9:16 clip.
 *
 * Pure and deterministic. The tracker watches a `LevelSim` through its
 * read-only `listener` hook (every event, as it is emitted) and one
 * `afterStep()` sample per tick (how close the chain is to the hole), so
 * the same run always yields the same moments, live in the GameScene or
 * replayed from the input log (`detectHighlights`).
 *
 * Kinds, roughly in the order a viewer cares about them:
 *  - nearSave: the chain came within a few marbles of the hole, then the
 *    player pushed it back (or cleared the level) without losing a life;
 *  - boss: the guardian falls;
 *  - combo: a chain reaction (combo 2+), scored by its height and size;
 *  - power: a hero power that removed many marbles at once;
 *  - gap: a shot threaded between marbles;
 *  - win: the level clear itself (the fallback every cleared run has).
 */
import type { Vec2 } from '../types'
import { LevelSim, type SimEvent, type SimInput, type SimParams } from '../sim/LevelSim'
import type { RunLog } from '../sim/log'

export type HighlightKind = 'nearSave' | 'boss' | 'combo' | 'power' | 'gap' | 'win'

export const HIGHLIGHT_KINDS: readonly HighlightKind[] = ['nearSave', 'boss', 'combo', 'power', 'gap', 'win']

export interface Highlight {
  kind: HighlightKind
  /** The moment itself (the save, the kill, the top of the combo). */
  tick: number
  /** Where the action starts and ends (ticks). `from <= tick <= to`. */
  from: number
  to: number
  /** Attempt the moment belongs to (a lost life starts a new one). */
  attempt: number
  /** First tick of that attempt: a clip never starts before it. */
  floor: number
  /** Rank: higher is more clip-worthy (see `scoreOf`). */
  score: number
  /**
   * The number the overlay shows: combo height, marbles threaded, marbles
   * left before the hole (near save), marbles a power removed, the level
   * bonus (win) or 0 (boss).
   */
  value: number
  /** Canonical board point to frame the camera on, if any. */
  at: Vec2 | null
}

export const HL = {
  /** Near save: the front marble is at most this many marbles from the hole... */
  dangerMarbles: 5,
  /** ...and the episode ends well once it is pushed back past this many. */
  safeMarbles: 12,
  /** Matches closer than this (ticks) belong to the same chain reaction. */
  burstGap: 100,
  /** Shot flight shown before a combo or a gap shot (ticks). */
  lead: 40,
  /** A power is a highlight from this many marbles removed. */
  powerMin: 5,
  /** Moments kept per run. */
  keep: 3,
  /** Two kept moments are at least this far apart (ticks). */
  apart: 240,
} as const

/** Ranking. Pure so the tests can pin the order of the kinds. */
export function scoreOf(kind: HighlightKind, value: number, extra = 0): number {
  switch (kind) {
    case 'nearSave':
      // The best hook there is: 0 marbles left beats 5 marbles left.
      return 600 + 80 * Math.max(0, HL.dangerMarbles - value)
    case 'boss':
      return 850
    case 'combo':
      // value = combo height; extra = marbles popped in the burst. A long
      // rapid-fire combo is common for good players: capped under a save.
      return Math.min(580, 100 + 70 * value + 2 * extra)
    case 'power':
      return Math.min(700, 30 * value)
    case 'gap':
      return 150 + 120 * (value - 1)
    case 'win':
      return 100
  }
}

interface Burst {
  start: number
  peak: number
  last: number
  top: number
  popped: number
  at: Vec2
  attempt: number
}

interface Danger {
  start: number
  min: number
  minTick: number
  lastMatch: number
  lastMatchAt: Vec2 | null
  attempt: number
}

/** Watches one run; `top()` returns the best moments, best first. */
export class HighlightTracker {
  private readonly found: Highlight[] = []
  private burst: Burst | null = null
  private danger: Danger | null = null
  private sim: LevelSim | null = null

  /** Hooks the tracker to a simulation (replaces any previous listener). */
  attach(sim: LevelSim): this {
    this.sim = sim
    sim.listener = (e) => this.onEvent(e)
    return this
  }

  private get tick(): number {
    return this.sim?.tick ?? 0
  }

  private get attempt(): number {
    return this.sim?.attempt ?? 0
  }

  private add(h: Omit<Highlight, 'score' | 'floor'> & { extra?: number }): void {
    const { extra, ...rest } = h
    const floor = this.sim?.attemptStart ?? 0
    this.found.push({ ...rest, from: Math.max(floor, rest.from), floor, score: scoreOf(h.kind, h.value, extra ?? 0) })
  }

  private closeBurst(): void {
    const b = this.burst
    this.burst = null
    if (!b || b.top < 2) return
    this.add({ kind: 'combo', tick: b.peak, from: Math.max(0, b.start - HL.lead), to: b.last, attempt: b.attempt, value: b.top, extra: b.popped, at: b.at })
  }

  onEvent(e: SimEvent): void {
    const tick = this.tick
    switch (e.e) {
      case 'match': {
        const b = this.burst
        if (b && e.combo > 1 && tick - b.last <= HL.burstGap && b.attempt === this.attempt) {
          b.last = tick
          b.popped += e.count
          if (e.combo > b.top) {
            b.top = e.combo
            b.peak = tick
            b.at = e.at
          }
        } else {
          this.closeBurst()
          this.burst = { start: tick, peak: tick, last: tick, top: e.combo, popped: e.count, at: e.at, attempt: this.attempt }
        }
        if (this.danger) {
          this.danger.lastMatch = tick
          this.danger.lastMatchAt = e.at
        }
        break
      }
      case 'bomb':
      case 'lightning':
        if (this.danger) {
          this.danger.lastMatch = tick
          this.danger.lastMatchAt = e.at
        }
        break
      case 'insert':
        if (e.gaps > 0) {
          this.add({ kind: 'gap', tick, from: Math.max(0, tick - HL.lead), to: tick + 30, attempt: this.attempt, value: e.gaps, at: e.at })
        }
        break
      case 'heroPop':
        if (e.points.length >= HL.powerMin) {
          const at = e.points[Math.floor(e.points.length / 2)]
          this.add({ kind: 'power', tick, from: Math.max(0, tick - HL.lead), to: tick + 60, attempt: this.attempt, value: e.points.length, at })
        }
        if (this.danger) this.danger.lastMatch = tick
        break
      case 'bossDead': {
        const at = e.points.length ? e.points[Math.floor(e.points.length / 2)] : null
        this.add({ kind: 'boss', tick, from: Math.max(0, tick - 90), to: tick + 90, attempt: this.attempt, value: 0, at })
        break
      }
      case 'win': {
        this.closeBurst()
        const d = this.danger
        if (d && d.attempt === this.attempt) {
          // Cleared the board with the chain at the hole: the best save of all.
          this.add({ kind: 'nearSave', tick, from: d.start, to: tick + 60, attempt: d.attempt, value: d.min, at: d.lastMatchAt })
        }
        this.danger = null
        this.add({ kind: 'win', tick, from: Math.max(0, tick - 120), to: tick + 60, attempt: this.attempt, value: e.bonus, at: null })
        break
      }
      case 'lifeLost':
      case 'gameOver':
      case 'attempt':
        // A save that did not save anything is not a save.
        this.danger = null
        this.closeBurst()
        break
    }
  }

  /** One sample per simulation tick, after `step()`. */
  afterStep(sim: LevelSim): void {
    if (this.burst && sim.tick - this.burst.last > HL.burstGap) this.closeBurst()
    if (sim.phase !== 'play' || sim.chain.ballCount === 0) return
    const marbles = sim.chain.distanceToEnd / sim.cfg.spacing
    const d = this.danger
    if (!d) {
      if (marbles <= HL.dangerMarbles) {
        this.danger = { start: sim.tick, min: marbles, minTick: sim.tick, lastMatch: -1, lastMatchAt: null, attempt: sim.attempt }
      }
      return
    }
    if (marbles < d.min) {
      d.min = marbles
      d.minTick = sim.tick
    }
    if (marbles >= HL.safeMarbles) {
      const peak = d.lastMatch >= d.minTick ? d.lastMatch : sim.tick
      this.add({ kind: 'nearSave', tick: peak, from: d.start, to: sim.tick, attempt: d.attempt, value: Math.max(0, Math.floor(d.min)), at: d.lastMatchAt })
      this.danger = null
    }
  }

  /** Everything found so far (unsorted, overlapping). */
  all(): Highlight[] {
    this.closeBurst()
    return this.found.slice()
  }

  /** The best `keep` moments, best first, no two closer than `HL.apart`. */
  top(keep: number = HL.keep): Highlight[] {
    return pickTop(this.all(), keep)
  }
}

/** Best first; ties go to the earlier moment. Never two within `HL.apart` ticks. */
export function pickTop(list: readonly Highlight[], keep: number = HL.keep): Highlight[] {
  const sorted = list.slice().sort((a, b) => b.score - a.score || a.tick - b.tick)
  const out: Highlight[] = []
  for (const h of sorted) {
    if (out.length >= keep) break
    if (out.some((o) => Math.abs(o.tick - h.tick) < HL.apart)) continue
    out.push(h)
  }
  return out
}

/**
 * Replays a run from its log and returns its highlights (best first).
 * Same loop as `replay()`: inputs at tick t are applied before step t+1.
 */
export function detectHighlights(params: SimParams, log: Pick<RunLog, 'records' | 'endTick'>, keep: number = HL.keep): Highlight[] {
  const sim = new LevelSim(params)
  sim.collectEvents = false
  const tracker = new HighlightTracker().attach(sim)
  let i = 0
  for (;;) {
    while (i < log.records.length && log.records[i].tick === sim.tick) sim.apply(log.records[i++].input as SimInput)
    if (sim.tick >= log.endTick) break
    sim.step()
    tracker.afterStep(sim)
  }
  return tracker.top(keep)
}
