/**
 * One replay job: decode an untrusted input log and run it through the
 * deterministic simulation. Pure; runs inside a worker thread (pool.ts) so
 * a hostile log can only burn its own thread until the timeout.
 */
import { LOG_LIMITS, LogFormatError, decodeLog, decodeTrace, replay, type SimParams, type SimSummary, type Trace } from '../../src/core/sim'
import { SUPPORTED_SIM_VERSIONS } from '../../src/core/sim/version'

/** Input of one replay: the server's params plus the client's base64 log and trace. */
export interface ReplayJob {
  params: SimParams
  /** Simulation version the ticket was issued for. */
  simVersion: number
  log: Uint8Array
  /** Optional telemetry (aim trace); malformed telemetry is dropped, never fatal. */
  trace?: Uint8Array
  /** Tick cap (never above LOG_LIMITS.maxTicks). */
  maxTicks: number
  /** Wall-clock limit for this job; the pool's default when absent (deferred runs get longer). */
  timeoutMs?: number
}

/** The replay ran: the server's own summary and the parsed trace. */
export interface ReplayOk {
  ok: true
  summary: SimSummary
  endTick: number
  /** The client's own final hash as written in the log. */
  claimedHash: number
  /** Index of the first diverging checkpoint, -1 when none. */
  firstDesync: number
  timeline: number[]
  shots: Array<{ tick: number; ax: number; ay: number; accepted: boolean; wait: number }>
  trace: Trace | null
}

/** The log was malformed, too large, from another SIM_VERSION, or ended early. */
export interface ReplayFail {
  ok: false
  /**
   * format: bad bytes or limits; version: unsupported simulation; early: more
   * ticks than the ticket's age allows; timeout; crash; busy: the pool's
   * queue is full (or the job waited too long), nothing was simulated.
   */
  error: 'format' | 'version' | 'early' | 'timeout' | 'crash' | 'busy'
  detail: string
}

export type ReplayOutcome = ReplayOk | ReplayFail

/** Decodes and replays one job; never throws (errors become `ReplayFail`). */
export function runJob(job: ReplayJob): ReplayOutcome {
  let log
  try {
    log = decodeLog(job.log)
  } catch (err) {
    return { ok: false, error: 'format', detail: err instanceof Error ? err.message : 'bad log' }
  }
  if (!SUPPORTED_SIM_VERSIONS.includes(log.simVersion) || log.simVersion !== job.simVersion) {
    return { ok: false, error: 'version', detail: `log v${log.simVersion}` }
  }
  if (log.endTick > LOG_LIMITS.maxTicks) return { ok: false, error: 'format', detail: 'too many ticks' }
  if (log.endTick > job.maxTicks) return { ok: false, error: 'early', detail: `${log.endTick} ticks > ${job.maxTicks}` }
  let trace: Trace | null = null
  if (job.trace && job.trace.length) {
    try {
      trace = decodeTrace(job.trace)
    } catch {
      trace = null
    }
  }
  try {
    const r = replay(job.params, log, { maxTicks: job.maxTicks })
    return {
      ok: true,
      summary: r.summary,
      endTick: log.endTick,
      claimedHash: log.finalHash,
      firstDesync: r.firstDesync,
      timeline: r.timeline,
      shots: r.shots,
      trace,
    }
  } catch (err) {
    if (err instanceof LogFormatError) return { ok: false, error: 'format', detail: err.message }
    return { ok: false, error: 'crash', detail: err instanceof Error ? err.message : 'crash' }
  }
}
