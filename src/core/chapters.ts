/**
 * World map chapters and the tomb story.
 *
 * Ten chapters of ten levels. Every cleared level adds one fragment to the
 * chapter's hieroglyph tablet (derived from progress, so nothing extra is
 * stored), and a complete tablet unseals the chapter chest. The chest's
 * contents stay hidden until it is opened — a curiosity gap the player
 * closes by finishing the chapter.
 *
 * Rewards are fixed per chapter and computed the same way on the server
 * (server/app.ts `/api/chapters/:n/claim`), which records the claim once.
 */
import { CHAPTER_COUNT, LEVELS_PER_PAGE, LEVEL_COUNT } from './levels'
import { itemById } from './shop'

/** Reward of a chapter's chest (opened when all ten levels are cleared). */
export interface ChapterChest {
  coins: number
  gems: number
  /** A premium item; if it is already owned, `fallbackGems` are paid instead. */
  item?: string
}

/** Premium items sealed in some chests — the tomb's treasures. */
const CHEST_ITEMS: Readonly<Record<number, string>> = {
  3: 'marbles_swirl',
  5: 'frog_crystal',
  7: 'marbles_pearl',
  10: 'frog_king',
}

/** Chest contents for chapter 1..CHAPTER_COUNT (clamped). */
export function chestOf(chapter: number): ChapterChest {
  const c = Math.max(1, Math.min(CHAPTER_COUNT, Math.floor(chapter)))
  return {
    coins: 100 + 50 * c,
    gems: 2 + Math.floor(c / 3),
    item: CHEST_ITEMS[c],
  }
}

/** Gems paid instead of a chest item the player already owns. */
export function fallbackGems(itemId: string): number {
  const item = itemById(itemId)
  return item ? Math.ceil(item.price / 2) : 0
}

/** First and last level of a chapter. */
export function chapterLevels(chapter: number): { first: number; last: number } {
  const first = (chapter - 1) * LEVELS_PER_PAGE + 1
  return { first, last: Math.min(LEVEL_COUNT, first + LEVELS_PER_PAGE - 1) }
}

/** Tablet fragments found in a chapter (levels of it cleared), 0..10. */
export function fragmentsOf(chapter: number, levelReached: number): number {
  const { first, last } = chapterLevels(chapter)
  return Math.max(0, Math.min(last, levelReached - 1) - first + 1)
}

/** The chapter's tablet is complete, so its chest can be opened. */
export function chapterComplete(chapter: number, levelReached: number): boolean {
  return chapter >= 1 && chapter <= CHAPTER_COUNT && levelReached > chapterLevels(chapter).last
}
