/**
 * Barrel for the engine-free core (`src/core`): rules, levels, catalog,
 * economy, events. Nothing exported here may import Phaser or the DOM, so
 * the server and the tests can use it too. The simulation has its own
 * barrel (`./sim`), the hero powers theirs (`./powers`).
 */
export { BALANCE } from './balance'
export { Chain } from './Chain'
export { DEFAULT_CONFIG, scaledConfig } from './config'
export { LEVEL_COUNT, LEVELS_PER_PAGE, isLastLevel, levelSpec, starsFor } from './levels'
export type { LevelSpec, PathKind, ThemeId } from './levels'
export type { GameConfig } from './config'
export type { Ball, ChainEvents, HitResult, MatchEvent, Segment } from './Chain'
export { CATALOG, FULL_CATALOG, PREMIUM, isPremium, itemById } from './shop'
export type { Currency, ItemKind, ShopItem } from './shop'
export { POWER_CONFIG, POWER_UPS } from './powerups'
export type { PowerUp } from './powerups'
export { Polyline } from './Polyline'
export type { PathGeometry, Vec2 } from './types'
export {
  AIM_STYLES,
  CHARACTER_POWERS,
  BUNDLES,
  CHARACTERS,
  COSMETIC_KINDS,
  MYSTERY,
  RARITIES,
  RARITY_COLOR,
  TRAILS,
  isCosmetic,
  HERO_PRICE,
  FROG_POWER,
  mysteryOdds,
  rollMystery,
} from './catalog'
export type { CharacterPower, CosmeticKind, Rarity } from './catalog'
export {
  CHAPTER_COUNT,
  MECHANIC_INTRO,
  RULES,
  baseSpec,
  chapterOf,
  mechanicsOf,
  peakSpeedFactor,
  tracksOf,
} from './levels'
export type { LevelRules, Mechanic } from './levels'
export { Boss, ChainSet, nearMiss, planMarbles, shotsLeft, splitPlan, timeLeft } from './mechanics'
export type { BossAttack, NearMiss, PlannedMarble } from './mechanics'
export { chapterComplete, chapterLevels, chestOf, fallbackGems, fragmentsOf } from './chapters'
export type { ChapterChest } from './chapters'
export { mulberry32 } from './rng'
export type { Rng } from './rng'
export type { ChainOptions, ShotTarget } from './Chain'
export {
  GOLDEN_BONUS,
  GREAT_TABLET,
  greatTabletPieces,
  hasGoldenMarble,
  nextWinStreak,
  noveltyOf,
  pickSessionHook,
  upcomingNovelties,
} from './meta'
export type { SessionHook } from './meta'
export {
  TOMB_EPOCH,
  TOMB_HERO_LEVEL,
  TOMB_HEROES,
  TOMB_LIVES,
  TOMB_MIN_ACCOUNT_HOURS,
  TOMB_MIN_CLEARS,
  TOMB_ROW,
  isTombDay,
  publicTombSeed,
  scoreGrid,
  shareCard,
  shiftDay,
  tombDayOf,
  tombHero,
  tombLevel,
  tombNumber,
  tombParams,
  tombRowReward,
} from './tomb'
export type { ShareInput, TombReward } from './tomb'
