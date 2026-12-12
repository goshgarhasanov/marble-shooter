/**
 * Where a run goes next — pure rules, no Phaser, so they can be tested.
 *
 * The level-end and pause panels used to restart the scene without the
 * run's mode: losing an event stage (or tomb / duel practice) with a
 * continue offer and pressing "Play again" recorded a CAMPAIGN result and
 * dropped the player into campaign level N, unlocking it. Every restart
 * now goes through `againTarget`, which keeps the mode.
 */
import type { RunMode } from './runModes'

/** The tomb's single attempt and an unpractised duel: one try that counts. */
export function isRankedMode(mode: RunMode): boolean {
  return (mode.kind === 'daily' && mode.ranked) || (mode.kind === 'duel' && !mode.practice)
}

/** "Again" after a tomb or duel run is always practice: the ranked try is single. */
export function practiceOf(mode: RunMode): RunMode {
  if (mode.kind === 'daily') return { ...mode, ranked: false }
  if (mode.kind === 'duel') return { ...mode, practice: true }
  return mode
}

export type AgainTarget =
  | { scene: 'levels' }
  | { scene: 'game'; data: { fresh: boolean; level: number; mode: RunMode } }

/**
 * "Play again" / "Next level" on the level-end panel. Campaign: the next
 * level after a win, the same level after a loss (a new run). Any other
 * mode plays the same mode again — as practice when it was ranked.
 */
export function againTarget(mode: RunMode, result: 'win' | 'lose' | null, level: number, lastLevel: boolean): AgainTarget {
  if (mode.kind !== 'campaign') return { scene: 'game', data: { fresh: true, level, mode: practiceOf(mode) } }
  if (result === 'win' && lastLevel) return { scene: 'levels' }
  if (result === 'win') return { scene: 'game', data: { fresh: false, level: level + 1, mode } }
  return { scene: 'game', data: { fresh: true, level, mode } }
}

/**
 * The pause panel's second button. A ranked run cannot be restarted (the
 * server's one ticket is spent): it offers "Give up", which ends the run
 * with the score so far and sends it, after a confirmation.
 */
export function pauseRestartKind(mode: RunMode): 'restart' | 'forfeit' {
  return isRankedMode(mode) ? 'forfeit' : 'restart'
}

/**
 * A run the server would not open (no ticket). A ranked one is never played
 * as a fake local "ranked" run: it becomes practice.
 */
export function modeWithoutTicket(mode: RunMode, serverMode: boolean): RunMode {
  return serverMode && isRankedMode(mode) ? practiceOf(mode) : mode
}
