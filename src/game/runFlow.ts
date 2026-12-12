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

/** A button slot on the level-end screen (centre and width, layout pixels). */
export interface Slot {
  x: number
  y: number
  w: number
}

/**
 * Slots for the extra end-screen buttons ("Challenge a friend", "Share
 * clip") around the result panel (Hud: centred, min(h·0.62, 330·ui) tall).
 * Stacked just above the panel when there is room below the top HUD;
 * otherwise (landscape phones) one on each side of the panel. They used to
 * sit at a fixed height that covered the level label and the score panels
 * on phones.
 */
export function endButtonSlots(
  l: { w: number; h: number; ui: number; hudTop: number; safeLeft: number; safeRight: number },
  count: number,
): Slot[] {
  if (count <= 0) return []
  const { w, h, ui } = l
  const panelW = Math.min(w * 0.9, 560 * ui)
  const panelH = Math.min(h * 0.62, 330 * ui)
  const panelTop = h / 2 - panelH / 2
  const bh = 46 * ui
  const gap = 10 * ui
  const bw = Math.min(w * 0.7, 300 * ui)
  const need = count * bh + (count - 1) * gap + gap
  if (panelTop - l.hudTop >= need) {
    return Array.from({ length: count }, (_, i) => ({
      x: w / 2,
      y: panelTop - gap - bh / 2 - (count - 1 - i) * (bh + gap),
      w: bw,
    }))
  }
  const sideW = Math.min((w - panelW) / 2 - Math.max(l.safeLeft, l.safeRight) - 16 * ui, 260 * ui)
  if (sideW >= 120 * ui) {
    const left = { x: l.safeLeft + 8 * ui + sideW / 2, y: h / 2, w: sideW }
    const right = { x: w - l.safeRight - 8 * ui - sideW / 2, y: h / 2, w: sideW }
    return count === 1 ? [left] : [left, right]
  }
  // No room anywhere: stack from the top of the play area down over the dimmed board.
  return Array.from({ length: count }, (_, i) => ({ x: w / 2, y: l.hudTop + bh / 2 + i * (bh + gap), w: bw }))
}

/**
 * Where the ghost race bar goes: in the free column between the top HUD's
 * score and balls panels when it (and its labels) fit there, else just
 * under those panels. On phones it used to draw its labels inside BALLS.
 */
export function raceGeometry(l: { w: number; ui: number; safeTop: number }): { x: number; y: number; w: number } {
  const { ui } = l
  const statW = Math.min(210 * ui, l.w * 0.3)
  const labelW = 98 * ui
  const freeW = l.w - statW * 2 - 26 * ui
  if (freeW - labelW - 16 * ui >= 80 * ui) {
    const w = Math.min(freeW - labelW - 16 * ui, 260 * ui)
    return { x: l.w / 2 - (w + labelW) / 2, y: l.safeTop + 62 * ui, w }
  }
  // Under the stat panels (strip + pad + panel height, see Hud).
  const w = Math.min(l.w * 0.55, 260 * ui)
  const below = l.safeTop + Math.max(6, Math.round(7 * ui)) + 10 * ui + 74 * ui + 10 * ui
  return { x: l.w / 2 - (w + labelW) / 2, y: below, w }
}
