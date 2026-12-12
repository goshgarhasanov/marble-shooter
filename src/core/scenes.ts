/**
 * Level backgrounds: which scene each level is set in.
 *
 * Twenty scene archetypes, each painted in five variants (time of day,
 * weather, palette and layout seed), give one hundred backgrounds. Level n
 * walks through the archetypes in order and moves to the next variant after
 * every twenty levels, so:
 *
 * - every level 1..100 gets its own (archetype, variant) pair, and
 * - two consecutive levels never share an archetype.
 *
 * No engine dependency: the painting lives in `src/game/scenery/`.
 */

export const ARCHETYPES = [
  'graveyard',
  'ruins',
  'underwater',
  'volcano',
  'castle',
  'jungle',
  'desert',
  'iceCave',
  'city',
  'mushroom',
  'skyIslands',
  'reef',
  'crystal',
  'steampunk',
  'sakura',
  'tundra',
  'swamp',
  'space',
  'candy',
  'pirate',
] as const

/** One of the 20 scene archetypes (graveyard, ruins, ...). */
export type ArchetypeId = (typeof ARCHETYPES)[number]

/** Variants painted per archetype. */
export const VARIANTS = 5

/** Which archetype and variant (0..4) a level is set in. */
export interface LevelScene {
  archetype: ArchetypeId
  /** 0..VARIANTS-1 */
  variant: number
}

/**
 * Scene of level n. Levels past 100 keep cycling through the same table;
 * anything below 1 is treated as level 1.
 */
export function levelScene(level: number): LevelScene {
  const i = Math.max(0, Math.floor(level || 1) - 1)
  return {
    archetype: ARCHETYPES[i % ARCHETYPES.length],
    variant: Math.floor(i / ARCHETYPES.length) % VARIANTS,
  }
}
