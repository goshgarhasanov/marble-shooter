/**
 * Curiosity meta (docs/research/curiosity.md, section d), engine-free:
 * which novelties to mark on the map, the great tablet, the golden marble
 * schedule, the win-streak step and the end-of-session hook picker.
 */
import { chapterComplete, chapterLevels } from './chapters'
import { CHAPTER_COUNT, LEVEL_COUNT, MECHANIC_INTRO, chapterOf, levelSpec, type Mechanic } from './levels'

/**
 * Levels that bring something new (a mechanic's teaching level or a
 * chapter guardian), the next `count` ahead of the player only: tease what
 * is 1-3 sessions away, never the whole roadmap (anti-pattern 1).
 */
export function upcomingNovelties(levelReached: number, count = 2): number[] {
  const out: number[] = []
  for (let n = Math.max(1, levelReached); n <= LEVEL_COUNT && out.length < count; n++) {
    if (noveltyOf(n)) out.push(n)
  }
  return out
}

/** What is new on level n, if anything. */
export function noveltyOf(n: number): { kind: 'mechanic'; id: Mechanic } | { kind: 'boss' } | null {
  const intro = (Object.keys(MECHANIC_INTRO) as Mechanic[]).find((m) => MECHANIC_INTRO[m] === n)
  if (intro) return { kind: 'mechanic', id: intro }
  if (levelSpec(n).rules.bossHp > 0) return { kind: 'boss' }
  return null
}

/**
 * The great tablet: 11 pieces. The first is the archaeologist's piece the
 * player starts with (endowed progress: 1/11, never 0); each chapter
 * guardian drops one more. Earned only, never sold.
 */
export const GREAT_TABLET = CHAPTER_COUNT + 1

export function greatTabletPieces(levelReached: number): number {
  let n = 1
  for (let c = 1; c <= CHAPTER_COUNT; c++) if (chapterComplete(c, levelReached)) n++
  return n
}

function hash(a: number, b: number): number {
  let h = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)) >>> 0
  h ^= h >>> 13
  h = Math.imul(h, 0x27d4eb2f) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}

/**
 * Golden marble: about one level in 12, never in the first five, never two
 * levels in a row. Deterministic per player (`salt`) and level, so a reload
 * cannot reroll it and the odds are exactly what the player experiences.
 */
export function hasGoldenMarble(level: number, salt: number): boolean {
  if (level <= 5 || level > LEVEL_COUNT) return false
  if (hash(level, salt) % 12 !== 0) return false
  return !hasGoldenMarble(level - 1, salt)
}

/** Score bonus for popping the golden marble (mirrored in the validator). */
export const GOLDEN_BONUS = 1000

/**
 * Win streak: grows on every clear, a loss only steps it back by one —
 * nothing already earned is taken away (anti-pattern 7/15).
 */
export function nextWinStreak(streak: number, won: boolean): number {
  return won ? streak + 1 : Math.max(0, streak - 1)
}

export type SessionHook =
  | { kind: 'novelty'; level: number; mechanic?: Mechanic; boss?: boolean }
  | { kind: 'chest'; chapter: number; levelsLeft: number }
  | { kind: 'chestReady'; chapter: number }
  | { kind: 'stars'; level: number; missing: number }
  | null

/**
 * End-of-session hook: the single most concrete open thread, in order:
 * an unopened chest, a novelty on the very next level, the chapter chest a
 * few levels away, then a nearby level short of 3 stars. One line, never
 * guilt (F11).
 */
export function pickSessionHook(p: {
  levelReached: number
  chestsOpened: readonly number[]
  stars: (level: number) => number
}): SessionHook {
  for (let c = 1; c <= CHAPTER_COUNT; c++) {
    if (chapterComplete(c, p.levelReached) && !p.chestsOpened.includes(c)) return { kind: 'chestReady', chapter: c }
  }
  const next = Math.min(LEVEL_COUNT, p.levelReached)
  const nov = noveltyOf(next)
  if (nov && p.levelReached <= LEVEL_COUNT) {
    return nov.kind === 'mechanic' ? { kind: 'novelty', level: next, mechanic: nov.id } : { kind: 'novelty', level: next, boss: true }
  }
  if (p.levelReached <= LEVEL_COUNT) {
    const chapter = chapterOf(next)
    const left = chapterLevels(chapter).last - p.levelReached + 1
    if (left <= 4) return { kind: 'chest', chapter, levelsLeft: left }
  }
  for (let n = Math.min(p.levelReached - 1, LEVEL_COUNT); n >= Math.max(1, p.levelReached - 10); n--) {
    const s = p.stars(n)
    if (s > 0 && s < 3) return { kind: 'stars', level: n, missing: 3 - s }
  }
  if (p.levelReached <= LEVEL_COUNT) {
    const chapter = chapterOf(next)
    return { kind: 'chest', chapter, levelsLeft: chapterLevels(chapter).last - p.levelReached + 1 }
  }
  return null
}
