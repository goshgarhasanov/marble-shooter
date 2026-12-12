/**
 * Drives a LevelSim and writes down everything needed to replay it.
 *
 * The browser plays through a `Recorder`: every input goes through
 * `apply()` (applied AND logged with the current tick), every fixed tick
 * through `step()` (which records the checkpoint hashes). `finish()`
 * returns the log the server replays.
 */
import { CHECKPOINT_EVERY, LevelSim, type SimInput, type SimParams } from './LevelSim'
import type { LogRecord, RunLog, Trace, TraceSample } from './log'
import { SIM_VERSION } from './version'

/** Aim samples at most every this many ticks (~10 Hz). */
const TRACE_EVERY = 6

/** Wraps a `LevelSim`: applies and logs inputs, steps ticks, produces the `RunLog`. */
export class Recorder {
  readonly sim: LevelSim
  readonly records: LogRecord[] = []
  readonly checkpoints: number[] = []
  readonly aim: TraceSample[] = []
  /** Level score each second of the current attempt (same rule as replay()). */
  readonly timeline: number[] = []
  private attempt = 0
  pausedMs = 0
  pauses = 0
  private lastAim: TraceSample | null = null

  constructor(params: SimParams) {
    this.sim = new LevelSim(params)
  }

  /** Applies an input now; returns whether the rules accepted it. */
  apply(input: SimInput): boolean {
    this.records.push({ tick: this.sim.tick, input })
    return this.sim.apply(input)
  }

  step(): void {
    this.sim.step()
    if (this.sim.attempt !== this.attempt) {
      this.attempt = this.sim.attempt
      this.timeline.length = 0
    }
    if ((this.sim.tick - this.sim.attemptStart) % 60 === 0) this.timeline.push(this.sim.levelScore)
    if (this.sim.tick % CHECKPOINT_EVERY === 0) this.checkpoints.push(this.sim.hash())
  }

  /** Telemetry: where the player is aiming (integer vector from the frog). */
  noteAim(ax: number, ay: number): void {
    const tick = this.sim.tick
    const last = this.lastAim
    if (last && (tick - last.tick < TRACE_EVERY || (last.ax === ax && last.ay === ay))) return
    if (this.aim.length >= 8000) return
    this.lastAim = { tick, ax, ay }
    this.aim.push(this.lastAim)
  }

  notePause(ms: number): void {
    if (!(ms > 0)) return
    this.pausedMs += ms
    this.pauses++
  }

  log(): RunLog {
    return {
      simVersion: SIM_VERSION,
      endTick: this.sim.tick,
      finalHash: this.sim.hash(),
      records: this.records.slice(),
      checkpoints: this.checkpoints.slice(),
    }
  }

  trace(): Trace {
    return { aim: this.aim.slice(), pausedMs: Math.round(this.pausedMs), pauses: this.pauses }
  }
}
