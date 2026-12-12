/**
 * Replay log: the compact, versioned record of a run's inputs.
 *
 * Binary, little-endian, varints (format 1):
 *
 *   "MRPL"  fmt u8  simVersion varint  endTick varint  finalHash u32
 *   count varint
 *   count × ( tickDelta varint, type u8, payload )
 *       FIRE     zigzag ax, zigzag ay     integer aim vector, 1/8 canonical px
 *       POWER    zigzag ax, zigzag ay     hero power cast, aimed the same way
 *       SWAP / CONTINUE / AD_BOMB   no payload
 *   checkpoints varint, then that many u32 state hashes (every 300 ticks)
 *
 * The aim trace (cursor motion, pauses) travels in a SEPARATE telemetry
 * blob (`encodeTrace`): it feeds the anti-bot heuristics and ghost frog
 * rotation, never the simulation, so malformed telemetry can never change
 * a result.
 *
 * Both blobs go over the wire as base64 inside the JSON finish request.
 */
import { CHECKPOINT_EVERY, LevelSim, MAX_TICKS, type SimInput, type SimParams, type SimSummary } from './LevelSim'

/** One logged input and the tick it was applied after. */
export interface LogRecord {
  tick: number
  input: SimInput
}

/** A decoded replay log: what the server replays to pay a run. */
export interface RunLog {
  simVersion: number
  endTick: number
  /** The client's state hash at `endTick` (diagnostics; the server trusts its own). */
  finalHash: number
  records: LogRecord[]
  checkpoints: number[]
}

/** One aim sample of the telemetry trace (integer aim vector, `AIM_UNIT` per px). */
export interface TraceSample {
  tick: number
  ax: number
  ay: number
}

/** Telemetry sent next to the log (`MTRC`): never replayed, only scored by server/heuristics.ts. */
export interface Trace {
  /** Aim samples (at most ~10 Hz, only when the aim moved). */
  aim: TraceSample[]
  /** Wall-clock milliseconds spent paused or with the tab hidden (claimed). */
  pausedMs: number
  /** Number of pauses. */
  pauses: number
}

/** Hard limits, checked by the parser before any replay. */
export const LOG_LIMITS = {
  maxBytes: 48 * 1024,
  maxRecords: 6000,
  maxTraceBytes: 40 * 1024,
  maxTraceSamples: 8000,
  maxTicks: MAX_TICKS,
} as const

const MAGIC = [0x4d, 0x52, 0x50, 0x4c] // "MRPL"
const FMT = 1
const TRACE_MAGIC = [0x4d, 0x54, 0x52, 0x43] // "MTRC"

const TYPE: Record<SimInput['t'], number> = { fire: 1, swap: 2, continue: 3, adBomb: 4, power: 5 }

// ------------------------------------------------------------ byte writer/reader

class Writer {
  private buf = new Uint8Array(256)
  private n = 0
  private ensure(k: number): void {
    if (this.n + k <= this.buf.length) return
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.n + k))
    next.set(this.buf.subarray(0, this.n))
    this.buf = next
  }
  u8(v: number): void {
    this.ensure(1)
    this.buf[this.n++] = v & 0xff
  }
  u32(v: number): void {
    for (let i = 0; i < 4; i++) this.u8((v >>> (8 * i)) & 0xff)
  }
  varint(v: number): void {
    let x = Math.floor(v)
    if (x < 0) throw new Error('varint < 0')
    while (x >= 0x80) {
      this.u8((x & 0x7f) | 0x80)
      x = Math.floor(x / 128)
    }
    this.u8(x)
  }
  zigzag(v: number): void {
    this.varint(v >= 0 ? v * 2 : -v * 2 - 1)
  }
  bytes(): Uint8Array {
    return this.buf.slice(0, this.n)
  }
}

/** Thrown for any malformed or oversized log/trace; the server answers 400 for it. */
export class LogFormatError extends Error {}

class Reader {
  private i = 0
  constructor(private readonly b: Uint8Array) {}
  get done(): boolean {
    return this.i >= this.b.length
  }
  u8(): number {
    if (this.i >= this.b.length) throw new LogFormatError('truncated')
    return this.b[this.i++]
  }
  u32(): number {
    let v = 0
    for (let k = 0, mul = 1; k < 4; k++, mul *= 256) v += this.u8() * mul
    return v >>> 0
  }
  varint(): number {
    let v = 0
    let mul = 1
    for (let k = 0; k < 6; k++) {
      const byte = this.u8()
      v += (byte & 0x7f) * mul
      if (!(byte & 0x80)) return v
      mul *= 128
    }
    throw new LogFormatError('varint too long')
  }
  zigzag(): number {
    const v = this.varint()
    return v % 2 === 0 ? v / 2 : -(v + 1) / 2
  }
}

// ------------------------------------------------------------ base64 (browser + Node)

export function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

/** Strict base64 decode (rejects any non-alphabet character before `atob`). */
export function fromBase64(text: string): Uint8Array {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw new LogFormatError('bad base64')
  const s = atob(text)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

// ------------------------------------------------------------ run log

export function encodeLog(log: RunLog): Uint8Array {
  const w = new Writer()
  for (const b of MAGIC) w.u8(b)
  w.u8(FMT)
  w.varint(log.simVersion)
  w.varint(log.endTick)
  w.u32(log.finalHash >>> 0)
  w.varint(log.records.length)
  let last = 0
  for (const r of log.records) {
    w.varint(r.tick - last)
    last = r.tick
    w.u8(TYPE[r.input.t])
    if (r.input.t === 'fire' || r.input.t === 'power') {
      w.zigzag(r.input.ax)
      w.zigzag(r.input.ay)
    }
  }
  w.varint(log.checkpoints.length)
  for (const c of log.checkpoints) w.u32(c >>> 0)
  return w.bytes()
}

/** Strict parser: throws `LogFormatError` on anything malformed or oversized. */
export function decodeLog(bytes: Uint8Array): RunLog {
  if (bytes.length > LOG_LIMITS.maxBytes) throw new LogFormatError('log too large')
  const r = new Reader(bytes)
  for (const b of MAGIC) if (r.u8() !== b) throw new LogFormatError('bad magic')
  if (r.u8() !== FMT) throw new LogFormatError('bad format')
  const simVersion = r.varint()
  const endTick = r.varint()
  if (endTick > LOG_LIMITS.maxTicks) throw new LogFormatError('too many ticks')
  const finalHash = r.u32()
  const count = r.varint()
  if (count > LOG_LIMITS.maxRecords) throw new LogFormatError('too many records')
  const records: LogRecord[] = []
  let tick = 0
  for (let i = 0; i < count; i++) {
    tick += r.varint()
    if (tick > endTick) throw new LogFormatError('input after the end')
    const type = r.u8()
    let input: SimInput
    if (type === TYPE.fire) {
      const ax = r.zigzag()
      const ay = r.zigzag()
      input = { t: 'fire', ax, ay }
    } else if (type === TYPE.swap) input = { t: 'swap' }
    else if (type === TYPE.continue) input = { t: 'continue' }
    else if (type === TYPE.adBomb) input = { t: 'adBomb' }
    else if (type === TYPE.power) {
      const ax = r.zigzag()
      const ay = r.zigzag()
      input = { t: 'power', ax, ay }
    }
    else throw new LogFormatError('bad input type')
    records.push({ tick, input })
  }
  const nCheck = r.varint()
  if (nCheck > Math.floor(endTick / CHECKPOINT_EVERY) + 1) throw new LogFormatError('too many checkpoints')
  const checkpoints: number[] = []
  for (let i = 0; i < nCheck; i++) checkpoints.push(r.u32())
  if (!r.done) throw new LogFormatError('trailing bytes')
  return { simVersion, endTick, finalHash, records, checkpoints }
}

// ------------------------------------------------------------ telemetry

export function encodeTrace(t: Trace): Uint8Array {
  const w = new Writer()
  for (const b of TRACE_MAGIC) w.u8(b)
  w.varint(Math.max(0, Math.min(2147483648, Math.round(t.pausedMs))))
  w.varint(Math.max(0, Math.min(100_000, t.pauses)))
  const aim = t.aim.slice(0, LOG_LIMITS.maxTraceSamples)
  w.varint(aim.length)
  let last = 0
  for (const s of aim) {
    w.varint(Math.max(0, s.tick - last))
    last = Math.max(last, s.tick)
    w.zigzag(s.ax)
    w.zigzag(s.ay)
  }
  return w.bytes()
}

/** Decodes an `MTRC` telemetry blob; size-capped by `LOG_LIMITS.maxTraceBytes`. */
export function decodeTrace(bytes: Uint8Array): Trace {
  if (bytes.length > LOG_LIMITS.maxTraceBytes) throw new LogFormatError('trace too large')
  const r = new Reader(bytes)
  for (const b of TRACE_MAGIC) if (r.u8() !== b) throw new LogFormatError('bad trace magic')
  const pausedMs = r.varint()
  const pauses = r.varint()
  const n = r.varint()
  if (n > LOG_LIMITS.maxTraceSamples) throw new LogFormatError('trace too long')
  const aim: TraceSample[] = []
  let tick = 0
  for (let i = 0; i < n; i++) {
    tick += r.varint()
    if (tick > LOG_LIMITS.maxTicks) throw new LogFormatError('trace past the tick cap')
    aim.push({ tick, ax: r.zigzag(), ay: r.zigzag() })
  }
  if (!r.done) throw new LogFormatError('trailing bytes')
  return { aim, pausedMs, pauses }
}

// ------------------------------------------------------------ replay

export interface ReplayResult {
  summary: SimSummary
  checkpoints: number[]
  /** Index of the first checkpoint that differs from the log's, -1 if none. */
  firstDesync: number
  /** Per-second level score of the counted attempt (ghost race bars). */
  timeline: number[]
  /** Every FIRE (for the heuristics): tick, aim, and ticks waited past the earliest legal moment. */
  shots: Array<{ tick: number; ax: number; ay: number; accepted: boolean; wait: number }>
}

/**
 * Replays a log from tick 0. Inputs at tick t are applied before step t+1,
 * exactly as the client applied them between its fixed steps.
 */
export function replay(params: SimParams, log: RunLog, opts: { maxTicks?: number; events?: boolean } = {}): ReplayResult {
  const maxTicks = Math.min(opts.maxTicks ?? LOG_LIMITS.maxTicks, LOG_LIMITS.maxTicks)
  if (log.endTick > maxTicks) throw new LogFormatError('too many ticks')
  const sim = new LevelSim(params)
  sim.collectEvents = opts.events ?? false
  const checkpoints: number[] = []
  const timeline: number[] = []
  const shots: ReplayResult['shots'] = []
  let i = 0
  let attempt = 0
  for (;;) {
    while (i < log.records.length && log.records[i].tick === sim.tick) {
      const input = log.records[i++].input
      // Ticks since the shooter was ready (first shot of an attempt: since its start).
      const ready = Number.isFinite(sim.lastShotTick) ? sim.lastShotTick + sim.fireInterval : sim.attemptStart
      const ok = sim.apply(input)
      if (input.t === 'fire') shots.push({ tick: sim.tick, ax: input.ax, ay: input.ay, accepted: ok, wait: sim.tick - ready })
    }
    if (sim.tick >= log.endTick) break
    sim.step()
    if (sim.attempt !== attempt) {
      attempt = sim.attempt
      timeline.length = 0
    }
    if ((sim.tick - sim.attemptStart) % 60 === 0) timeline.push(sim.levelScore)
    if (sim.tick % CHECKPOINT_EVERY === 0) checkpoints.push(sim.hash())
  }
  let firstDesync = -1
  for (let k = 0; k < Math.min(checkpoints.length, log.checkpoints.length); k++) {
    if (checkpoints[k] !== log.checkpoints[k]) {
      firstDesync = k
      break
    }
  }
  if (firstDesync < 0 && log.checkpoints.length !== checkpoints.length) firstDesync = Math.min(checkpoints.length, log.checkpoints.length)
  return { summary: sim.summary(), checkpoints, firstDesync, timeline, shots }
}
