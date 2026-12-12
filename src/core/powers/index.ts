/**
 * Hero powers — the public interface (see docs/TECHNICAL.md, "Hero powers").
 *
 *   const rt = powersFor(heroId)                 // once per level attempt
 *   addPops(rt, n, combo)                        // the player popped marbles
 *   const cast = castPower(rt, tick, board, aim, rng)   // POWER input
 *   for (const e of stepPowers(rt, tick)) apply(e)      // every tick
 *   marchFactorAt / reloadScale / shotSpeedScale / bankActive …  // timed rules
 *   onFire(rt) → ShotMod; resolveImpact(mod, board, hit, colour, magnitude)
 *
 * Everything here is pure: the host owns the chain and applies effects.
 */
import { BALANCE } from '../balance'
import { CHARACTER_POWERS, FROG_POWER, type CharacterPower } from '../catalog'
import type { Rng } from '../rng'
import type { Vec2 } from '../types'
import type { PowerRule } from './context'
import { canCast, capacity, createRuntime, duePending, isCharged, type PowerRuntime } from './runtime'
import * as shots from './shots'
import * as strikes from './strikes'
import * as timed from './timed'
import { MAX_POPS_PER_CAST, EXTRA_MARBLES_PER_CAST, TUNING } from './tuning'
import { isPowerId, type PowerBoard, type PowerCast, type PowerEffect, type PowerId } from './types'

export * from './types'
export * from './runtime'
export { ColorQueue } from './queue'
export { TUNING, MAX_POPS_PER_CAST, EXTRA_MARBLES_PER_CAST } from './tuning'
export { aimedMarble, dangerTrack, direction, helpfulColor, rayCast, runAt, visible } from './board'
export {
  bankPath,
  bombTargets,
  bounce,
  fireTargets,
  lockTarget,
  resolveImpact,
  riddleColor,
  targetPoint,
  venomTargets,
  vSpread,
  wildColor,
} from './shots'
export type { CastContext, RuleResult } from './context'

const RULES: Record<PowerId, PowerRule> = {
  colorPick: shots.colorPick,
  slowdown: timed.slowdown,
  bankShot: timed.bankShot,
  rapidFire: timed.rapidFire,
  foresight: timed.foresight,
  stash: strikes.stash,
  pickpocket: strikes.pickpocket,
  pounce: shots.pounce,
  dam: timed.dam,
  wildcard: shots.wildcard,
  venom: shots.venom,
  bombMarble: shots.bombMarble,
  doubleShot: shots.doubleShot,
  chomp: strikes.chomp,
  roar: strikes.roar,
  colorPurge: strikes.colorPurge,
  lockOn: shots.lockOn,
  foxFire: strikes.foxFire,
  fireBreath: strikes.fireBreath,
  fireShot: shots.fireShot,
  judgement: strikes.judgement,
  riddle: shots.riddle,
  sandstorm: strikes.sandstorm,
}

/**
 * The power of a shooter: `heroId` is a character id (`'lion'`), a shop
 * item id (`'char_lion'`) or anything else (frog skins, none) → the frog's.
 */
export function heroPower(heroId: string | null | undefined): CharacterPower {
  const id = heroId?.startsWith('char_') ? heroId.slice(5) : heroId
  return (id && CHARACTER_POWERS[id]) || FROG_POWER
}

/** The catalog entry of a power id (the frog's for unknown ids). */
export function powerById(id: string | undefined): CharacterPower {
  if (id === FROG_POWER.id) return FROG_POWER
  return Object.values(CHARACTER_POWERS).find((p) => p.id === id) ?? FROG_POWER
}

/** Fresh runtime for a level attempt with the given hero. */
export function powersFor(heroId: string | null | undefined, levelBalls?: number): PowerRuntime {
  const power = heroPower(heroId)
  const id: PowerId = isPowerId(power.id) ? power.id : 'colorPick'
  return createRuntime(id, { ...power, charge: chargeFor(power, levelBalls) })
}

/**
 * Marbles to pop for one cast on a level with `levelBalls` marbles. The
 * catalog charge is the cost on a reference level of `TUNING.refBalls`
 * marbles; the meter scales with the level so a power stays a moment that
 * comes about 1-3 times per level (cheap powers ~3, legendary ~1), on a
 * 60-marble first level as on a 230-marble finale. Bot runs: a cleared
 * level pops about 0.6-0.8 of its marbles.
 */
export function chargeFor(power: CharacterPower, levelBalls?: number): number {
  if (!levelBalls) return Math.max(1, power.charge)
  return Math.max(TUNING.minCharge, Math.round((power.charge * levelBalls) / TUNING.refBalls))
}

/**
 * The POWER input at `tick`, aimed at `aim`. Returns null when the meter is
 * not full or the power has nothing to act on (the charge is then kept).
 * A paid cast empties the meter; scheduled effects are queued in `rt` and
 * come out of `stepPowers`.
 */
export function castPower(rt: PowerRuntime, tick: number, board: PowerBoard, aim: Vec2, rng: Rng): PowerCast | null {
  if (!canCast(rt)) return null
  const free = rt.id === 'stash' && rt.stash !== null
  if (!free && !isCharged(rt)) return null
  const result = RULES[rt.id]({ rt, tick, board, aim, rng })
  if (!result) return null
  const scheduled = result.scheduled ?? []
  rt.pending.push(...scheduled)
  rt.pending.sort((a, b) => a.at - b.at)
  if (!free) {
    rt.meter -= capacity(rt)
    rt.uses++
  }
  return {
    id: rt.id,
    tick,
    effects: result.effects,
    scheduled,
    target: result.target,
    color: result.color,
    paid: !free,
  }
}

/** Effects of earlier casts that fall due at `tick`. Call once per tick. */
export function stepPowers(rt: PowerRuntime, tick: number): PowerEffect[] {
  return duePending(rt, tick)
}

/**
 * A level's coin reward: path coins, the clear reward, the golden marble's
 * coins, then the Pickpocket bonus. The game and the server's replay both
 * pay from this one function.
 */
export function levelCoinReward(
  r: { coinsCollected: number; cleared: boolean; level: number; goldenPopped: number },
  power: CharacterPower,
  uses: number,
): number {
  const { coinPerPickup, clearBase, clearPerLevel, goldenCoins } = BALANCE.economy
  const n = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0)
  const base = n(r.coinsCollected) * coinPerPickup + (r.cleared ? clearBase + clearPerLevel * n(r.level) : 0) + Math.min(1, n(r.goldenPopped)) * goldenCoins
  return heroCoinReward(base, power, n(uses))
}

/** Pickpocket's coin bonus (+25% by default) on a level's coin reward. */
export function heroCoinReward(coins: number, power: CharacterPower, uses: number): number {
  if (power.id !== 'pickpocket' || uses <= 0) return coins
  return Math.floor((coins * (100 + (power.magnitude ?? 25))) / 100)
}

/**
 * Server bounds for a run with `uses` paid casts of `power`: the most
 * casts the popped marbles can have charged, the marbles the casts may
 * have removed by themselves, and the marbles they may have added.
 */
export function powerBounds(power: CharacterPower, uses: number, ballsPopped: number, levelBalls?: number) {
  const id: PowerId = isPowerId(power.id) ? power.id : 'colorPick'
  // Every pop charges at most 1.5 (a combo pop); casts can't outrun pops.
  const maxUses = Math.floor((ballsPopped * 3) / (2 * chargeFor(power, levelBalls)))
  return {
    maxUses,
    powerPops: uses * MAX_POPS_PER_CAST[id],
    extraMarbles: uses * (EXTRA_MARBLES_PER_CAST[id] ?? 0),
  }
}
