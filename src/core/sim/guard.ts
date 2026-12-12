import type { SimParams } from './LevelSim'

/**
 * Shape check for simulation parameters that came over the wire (a run
 * ticket, a duel's ghost). A malformed value must not reach `LevelSim`,
 * where it would surface as a TypeError deep inside a scene. Fields the
 * simulation ignores (`squash32`, `heroLevel`) may be absent.
 */
export function isSimParams(v: unknown): v is SimParams {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const p = v as Record<string, unknown>
  const int = (x: unknown, lo: number, hi: number): boolean => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi
  const num = (x: unknown): boolean => typeof x === 'number' && Number.isFinite(x)
  const b = p.boosters as Record<string, unknown> | null
  return (
    int(p.level, 1, 10_000) &&
    int(p.seed, 0, 0xffffffff) &&
    num(p.lives) &&
    num(p.scoreBefore) &&
    num(p.nextLifeAt) &&
    num(p.assistFails) &&
    num(p.winStreak) &&
    typeof b === 'object' && b !== null &&
    typeof b.startBomb === 'boolean' && typeof b.aimLine === 'boolean' && typeof b.extraLife === 'boolean' &&
    typeof p.golden === 'boolean' &&
    num(p.continues) &&
    typeof p.adBomb === 'boolean' &&
    (p.hero === null || (typeof p.hero === 'string' && p.hero.length <= 64)) &&
    (p.squash32 === undefined || num(p.squash32)) &&
    (p.heroLevel === undefined || num(p.heroLevel))
  )
}
