/**
 * Timed powers: they change a rule for a number of ticks and touch nothing
 * on the board. Turtle (slowdown), Panda (dam), Bunny (rapid fire),
 * Penguin (bank shot), Owl (foresight).
 */
import type { PowerRule } from './context'
import { ticksOf } from './types'

/** Turtle: the chain marches at `magnitude`% speed. */
export const slowdown: PowerRule = ({ rt, tick }) => {
  rt.marchFactor = Math.max(0, Math.min(1, (rt.magnitude || 50) / 100))
  rt.marchUntil = Math.max(rt.marchUntil, tick + rt.durationTicks)
  return { effects: [] }
}

/** Panda: the chain stops dead. */
export const dam: PowerRule = ({ rt, tick }) => {
  rt.marchFactor = 0
  rt.marchUntil = Math.max(rt.marchUntil, tick + rt.durationTicks)
  return { effects: [] }
}

/** Bunny: half the reload time, faster marbles. */
export const rapidFire: PowerRule = ({ rt, tick }) => {
  rt.rapidUntil = Math.max(rt.rapidUntil, tick + rt.durationTicks)
  return { effects: [] }
}

/** Penguin: shots bounce off the walls and the aim line shows the bounce. */
export const bankShot: PowerRule = ({ rt, tick }) => {
  rt.bankUntil = Math.max(rt.bankUntil, tick + rt.durationTicks)
  return { effects: [] }
}

/** Owl: the next marbles are shown next to the hero. */
export const foresight: PowerRule = ({ rt, tick }) => {
  rt.foresightUntil = Math.max(rt.foresightUntil, tick + (rt.durationTicks || ticksOf(20)))
  return { effects: [] }
}
