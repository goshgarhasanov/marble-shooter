/**
 * Automation heuristics on a replayed run: aimbots and input scripts.
 *
 * The replay already proves a run followed the rules. What it cannot prove
 * is that a person played it. These signals look at HOW the inputs were
 * made (timing rhythm, reaction to the reload, the aim telemetry) and give
 * a 0..100 suspicion score per run.
 *
 * The score is informational ONLY: it is stored with the replay
 * (replays.suspicion, replays.signals) for an operator to review with
 * `admin suspects`. It never rejects a run, never withholds a reward and
 * never touches the account's own suspicion counter or ban flag. Honest
 * players trip single signals (touch screens "teleport" the aim, button
 * mashers fire the moment the reload ends); only several strong signals
 * together add up to a high score.
 */
import type { Trace } from '../src/core/sim'

/** One shot as the replay saw it: tick, aim vector, whether it was accepted, and how long after the reload it came. */
export interface ShotSample {
  tick: number
  ax: number
  ay: number
  accepted: boolean
  /** Ticks past the earliest legal moment to fire. */
  wait: number
}

/** The raw automation signals of a run (inputs to `suspicionOf`). */
export interface Signals {
  /** Accepted shots looked at. */
  shots: number
  /** Coefficient of variation of the gaps between shots (humans: ~0.4+). */
  rhythmCv: number | null
  /** Share of shots fired within 2 ticks (33 ms) of the reload ending. */
  instant: number | null
  /** Aim samples per shot in the telemetry (the real client sends several). */
  aimPerShot: number | null
  /** Share of shots whose aim jumped > 20° in the last 6 ticks before firing. */
  snap: number | null
  /** Per-signal strengths 0..1 that made the score. */
  strengths: Record<string, number>
}

/** Suspicion score plus the signals behind it; stored on the run, never blocks a payout alone. */
export interface Suspicion {
  score: number
  signals: Signals
}

/** Below this many shots nothing is judged: too little to tell. */
export const MIN_SHOTS = 15

const WEIGHTS = { rhythm: 0.6, instant: 0.45, noAim: 0.5, snap: 0.15 } as const

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

function angle(ax: number, ay: number): number {
  return Math.atan2(ay, ax)
}

function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % (2 * Math.PI)
  return d > Math.PI ? 2 * Math.PI - d : d
}

/** Gaps between consecutive accepted shots, long breaks (> 10 s) left out. */
export function shotGaps(shots: readonly ShotSample[]): number[] {
  const gaps: number[] = []
  for (let i = 1; i < shots.length; i++) {
    const g = shots[i].tick - shots[i - 1].tick
    if (g > 0 && g <= 600) gaps.push(g)
  }
  return gaps
}

/** Standard deviation / mean; 0 for fewer than two samples. Low values mean machine-regular timing. */
export function coefficientOfVariation(xs: readonly number[]): number {
  if (xs.length < 2) return 0
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length
  if (mean <= 0) return 0
  const v = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length
  return Math.sqrt(v) / mean
}

/** Share of shots whose aim jumped right before firing (no visible approach). */
export function snapShare(shots: readonly ShotSample[], aim: Trace['aim']): number {
  if (!aim.length) return 0
  let snapped = 0
  let j = 0
  for (const s of shots) {
    // Last aim sample at least 6 ticks before the shot.
    while (j + 1 < aim.length && aim[j + 1].tick <= s.tick - 6) j++
    const before = aim[j]
    if (!before || before.tick > s.tick - 6) continue
    if (angleGap(angle(before.ax, before.ay), angle(s.ax, s.ay)) > (20 * Math.PI) / 180) snapped++
  }
  return snapped / shots.length
}

/** Scores a run's shots and aim trace for automation (tests: test/heuristics.test.ts). */
export function suspicionOf(allShots: readonly ShotSample[], trace: Trace | null): Suspicion {
  const shots = allShots.filter((s) => s.accepted)
  const signals: Signals = { shots: shots.length, rhythmCv: null, instant: null, aimPerShot: null, snap: null, strengths: {} }
  if (shots.length < MIN_SHOTS) return { score: 0, signals }

  const gaps = shotGaps(shots)
  if (gaps.length >= MIN_SHOTS - 1) {
    signals.rhythmCv = round3(coefficientOfVariation(gaps))
    signals.strengths.rhythm = clamp01((0.25 - signals.rhythmCv) / 0.2)
  }
  signals.instant = round3(shots.filter((s) => s.wait <= 2).length / shots.length)
  signals.strengths.instant = clamp01((signals.instant - 0.5) / 0.4)

  const samples = trace?.aim.length ?? 0
  signals.aimPerShot = round3(samples / shots.length)
  signals.strengths.noAim = clamp01((0.5 - signals.aimPerShot) / 0.5)
  if (trace && samples > 0) {
    signals.snap = round3(snapShare(shots, trace.aim))
    signals.strengths.snap = clamp01((signals.snap - 0.6) / 0.3)
  }

  // Independent evidence: 1 - Π(1 - w·s). One signal alone stays moderate.
  let clean = 1
  for (const [k, s] of Object.entries(signals.strengths)) clean *= 1 - WEIGHTS[k as keyof typeof WEIGHTS] * s
  return { score: Math.round(100 * (1 - clean)), signals }
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000
}
