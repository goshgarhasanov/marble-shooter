/**
 * Player profile: stats, lasting progress, wallet and inventory. Stored in
 * localStorage as ONE JSON (`ms.profile`).
 *
 * Stats accumulate during play and are written once when a level ends.
 * Writing to localStorage on every pop would stutter on mobile.
 *
 * It is a single JSON because of portal cloud saves: Yandex (200 KB) and Y8
 * (30 KB) accept ONE data blob. That is why `levelStars` is a sparse object;
 * a 500-element array would bloat the size for nothing (see the gzip size
 * test in test/profile.test.ts).
 *
 * Online (VITE_SERVER=1) the server is the source of truth: every accepted
 * reply replaces the profile through `replaceProfile` (src/net/server.ts);
 * the local writes here are optimistic and offline-only otherwise.
 */

import { BALANCE } from './core/balance'
import { starsFor } from './core/levels'
import { levelCoinReward, powerById } from './core/powers'
import { chapterComplete, chestOf, fallbackGems, type ChapterChest } from './core/chapters'
import * as storage from './storage'

/** Lifetime counters (achievements and the profile screen read them). */
export interface ProfileStats {
  gamesPlayed: number
  levelsCleared: number
  bestScore: number
  totalScore: number
  ballsPopped: number
  longestCombo: number
  longestStreak: number
  powerUpsUsed: number
  coinsCollected: number
  playSeconds: number
}

/** The whole saved profile. Add new fields with a default in `parseProfile`/`sanitizeStats` so old saves still load. */
export interface Profile {
  name: string
  createdAt: string
  stats: ProfileStats
  /** Highest level reached (starts at 1): the level select lock. */
  levelReached: number
  /** Level number -> 0..3 stars. SPARSE: only played levels are written. */
  levelStars: Record<number, number>
  /** Wallet balance. Read/write through `src/wallet.ts`. */
  coins: number
  /** Owned product ids (`src/core/shop.ts`). */
  owned: string[]
  /** Public player code from the server (MS-XXXXXXXX); absent offline. */
  id?: string
  /** Rare premium currency (💎). */
  gems: number
  /** Equipped cosmetics. */
  equipped: { frogSkin?: string; marbleSet?: string; trail?: string; aimStyle?: string }
  /** Consumable booster id -> count. */
  inventory: Record<string, number>
  /** Chapters whose chest was opened (world map). */
  chests: number[]
}

const KEY = 'ms.profile'
/** High score key from before the profile existed; migrated. */
const LEGACY_BEST_KEY = 'ms.best'

/** Display name length bounds (the server enforces the same, server/names.ts). */
export const NAME_MAX = 16
export const NAME_MIN = 2

/** Name used until the player chooses one. */
export const GUEST_NAME = 'Player'

const EMPTY_STATS: ProfileStats = {
  gamesPlayed: 0,
  levelsCleared: 0,
  bestScore: 0,
  totalScore: 0,
  ballsPopped: 0,
  longestCombo: 0,
  longestStreak: 0,
  powerUpsUsed: 0,
  coinsCollected: 0,
  playSeconds: 0,
}

let current: Profile | null = null

/** HUD/shop listeners that want to hear about wallet changes. */
const coinListeners = new Set<(balance: number) => void>()

/** Cleans an entered name: control characters dropped, length capped. */
export function sanitizeName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, NAME_MAX)
}

/** True when the cleaned name is long enough. */
export function isValidName(raw: string): boolean {
  return sanitizeName(raw).length >= NAME_MIN
}

/**
 * Number sanitiser.
 *
 * The save sits in the player's localStorage: hand-edited, half-written or
 * old-version values can be `NaN`, negative or fractional. A single NaN in a
 * sum turns the whole stats chain into NaN.
 */
function safeInt(value: unknown, fallback = 0): number {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : fallback
}

/** Cleans the star table: only valid level -> 1..3 pairs remain. */
function sanitizeStars(raw: unknown): Record<number, number> {
  const out: Record<number, number> = {}
  if (!raw || typeof raw !== 'object') return out

  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const level = safeInt(key)
    const stars = Math.min(3, safeInt(value))
    // Zero stars are NOT written: sparseness is the whole size budget.
    if (level >= 1 && stars >= 1) out[level] = stars
  }
  return out
}

function sanitizeStats(raw: unknown): ProfileStats {
  // Fill missing fields with defaults: adding a new stat must not break
  // old profiles.
  const merged = { ...EMPTY_STATS, ...((raw ?? {}) as Partial<ProfileStats>) }
  const out = { ...EMPTY_STATS }
  for (const key of Object.keys(EMPTY_STATS) as Array<keyof ProfileStats>) {
    out[key] = safeInt(merged[key])
  }
  return out
}

/**
 * A copy of the last good save. A corrupt `ms.profile` (a truncated write,
 * `"null"`, a hand-edited record without a name) used to make the game
 * start a fresh profile and overwrite the save for good; now the backup is
 * restored instead, and a record that cannot be read at all is kept aside
 * under `ms.profile.corrupt` before anything overwrites it.
 */
const BACKUP_KEY = 'ms.profile.bak'
const CORRUPT_KEY = 'ms.profile.corrupt'

/** Reads one stored record; fields are salvaged one by one (a missing name is a guest). */
function parseProfile(raw: string | null): Profile | null {
  if (!raw) return null
  let parsed: Partial<Profile>
  try {
    parsed = JSON.parse(raw) as Partial<Profile>
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const name = typeof parsed.name === 'string' && sanitizeName(parsed.name) ? sanitizeName(parsed.name) : GUEST_NAME
  const created = typeof parsed.createdAt === 'string' && !Number.isNaN(Date.parse(parsed.createdAt)) ? parsed.createdAt : undefined
  const eq = parsed.equipped && typeof parsed.equipped === 'object' ? parsed.equipped : {}
  const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
  return {
    name,
    createdAt: created ?? new Date().toISOString(),
    stats: sanitizeStats(parsed.stats),
    levelReached: Math.max(1, safeInt(parsed.levelReached, 1)),
    levelStars: sanitizeStars(parsed.levelStars),
    coins: safeInt(parsed.coins),
    owned: Array.isArray(parsed.owned) ? parsed.owned.filter((id) => typeof id === 'string') : [],
    gems: safeInt(parsed.gems),
    id: typeof parsed.id === 'string' ? parsed.id : undefined,
    equipped: {
      frogSkin: str(eq.frogSkin),
      marbleSet: str(eq.marbleSet),
      trail: str(eq.trail),
      aimStyle: str(eq.aimStyle),
    },
    inventory: sanitizeInventory(parsed.inventory),
    chests: sanitizeChests(parsed.chests),
  }
}

/** Loads (and caches) the saved profile, or null when there is none. */
export function loadProfile(): Profile | null {
  if (current) return current

  const raw = storage.getItem(KEY)
  const main = parseProfile(raw)
  if (main) {
    current = main
    return current
  }
  const backup = parseProfile(storage.getItem(BACKUP_KEY))
  // Keep the unreadable record before anything (the backup or a fresh profile) replaces it.
  if (raw) storage.setItem(CORRUPT_KEY, raw)
  if (backup) {
    current = backup
    persist()
    return current
  }
  return null
}

function sanitizeChests(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  return [...new Set(raw.map((v) => safeInt(v)).filter((v) => v >= 1 && v <= 10))].sort((a, b) => a - b)
}

function sanitizeInventory(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!raw || typeof raw !== 'object') return out

  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    const count = safeInt(value)
    if (count > 0) out[id] = count
  }
  return out
}

/**
 * Whether a profile holds progress worth keeping: levels, stars, coins,
 * gems or items. Online, a device with progress is never silently switched
 * to a fresh empty account (src/net/server.ts, `ensureSession`).
 */
export function hasLocalProgress(p: Profile | null = loadProfile()): boolean {
  if (!p) return false
  return p.levelReached > 1 || p.coins > 0 || p.gems > 0 || p.owned.length > 0 || Object.keys(p.levelStars).length > 0
}

/** Is there a saved profile? Not called today; kept for first-launch flows. */
export function hasProfile(): boolean {
  return loadProfile() !== null
}

/** A player who has not chosen a name yet. The UI must not greet them by name. */
export function isGuest(): boolean {
  const p = loadProfile()
  return p === null || p.name === GUEST_NAME
}

/** The profile, created with the default name on first use. */
export function getProfile(): Profile {
  const p = loadProfile()
  if (p) return p
  // The name is no longer asked BEFORE playing (it added friction on portals):
  // the player plays right away and may set a name from Profile.
  return createProfile(GUEST_NAME)
}

/** Creates a fresh profile (migrating the legacy high score) and persists it. */
export function createProfile(name: string): Profile {
  const legacyBest = Number(storage.getItem(LEGACY_BEST_KEY) ?? 0)

  current = {
    name: sanitizeName(name),
    createdAt: new Date().toISOString(),
    stats: { ...EMPTY_STATS, bestScore: Number.isFinite(legacyBest) ? legacyBest : 0 },
    levelReached: 1,
    levelStars: {},
    coins: 0,
    gems: 0,
    owned: [],
    equipped: {},
    inventory: {},
    chests: [],
  }
  persist()
  return current
}

/** Sets the display name (sanitised) and persists. */
export function renameProfile(name: string): void {
  const p = getProfile()
  p.name = sanitizeName(name)
  persist()
}

/**
 * Batch write when a level ends.
 *
 * `levelScore` and `score` MUST be separate: the score accumulates across
 * levels during a run, so adding the run total to the lifetime total at each
 * level end multiplied the total of a player who played three levels.
 * `totalScore` sums what was EARNED in the level; `bestScore` is the best
 * SINGLE-LEVEL score (same as the server).
 *
 * The wallet is fed here too, so track coins and the clear reward are
 * written in one place. The rewarded-ad double is done by calling `addCoins`
 * with the returned `coinsEarned`.
 */
export function recordGame(run: {
  /** Score earned in THIS level only. This is added to `totalScore`. */
  levelScore: number
  /** The run's total score (accumulated across levels). */
  score: number
  cleared: boolean
  /** Level played (starts at 1). */
  level: number
  /** Shots fired in this level: the star criterion. */
  shotsFired: number
  ballsPopped: number
  longestCombo: number
  longestStreak: number
  powerUpsUsed: number
  coinsCollected: number
  seconds: number
  /** Hero power of the attempt and its paid casts (Pickpocket pays +25%). */
  heroPowerId?: string
  heroPowers?: number
  /** The golden marble was popped (pays `economy.goldenCoins`). */
  goldenPopped?: number
}): { isRecord: boolean; stars: 0 | 1 | 2 | 3; coinsEarned: number; gemsEarned: number } {
  const p = getProfile()
  const s = p.stats
  const level = Math.max(1, safeInt(run.level, 1))

  s.gamesPlayed++
  if (run.cleared) s.levelsCleared++
  s.totalScore += safeInt(run.levelScore)
  s.ballsPopped += safeInt(run.ballsPopped)
  s.powerUpsUsed += safeInt(run.powerUpsUsed)
  s.coinsCollected += safeInt(run.coinsCollected)
  s.playSeconds += safeInt(Math.round(run.seconds))
  s.longestCombo = Math.max(s.longestCombo, safeInt(run.longestCombo))
  s.longestStreak = Math.max(s.longestStreak, safeInt(run.longestStreak))

  // The record is the best SINGLE-LEVEL score, exactly what the server keeps
  // (a session total here made every sync drop the local best and "NEW
  // RECORD" fire on almost every multi-level session).
  const isRecord = safeInt(run.levelScore) > s.bestScore
  if (isRecord) s.bestScore = safeInt(run.levelScore)

  const stars = starsFor(level, run.shotsFired, run.cleared)
  const firstThree = stars === 3 && getLevelStars(level) < 3
  setLevelStars(level, stars)
  if (firstThree) payGems(p, BALANCE.economy.gems.firstThreeStars)
  // A cleared level unlocks the next one; a lost one counts as "reached",
  // so the player resumes from the same place when they come back.
  setLevelReached(run.cleared ? level + 1 : level)

  const coinsEarned = levelCoinReward(
    { coinsCollected: safeInt(run.coinsCollected), cleared: run.cleared, level, goldenPopped: safeInt(run.goldenPopped ?? 0) },
    powerById(run.heroPowerId),
    safeInt(run.heroPowers ?? 0),
  )
  creditCoins(coinsEarned)

  persist()
  return { isRecord, stars, coinsEarned, gemsEarned: firstThree ? BALANCE.economy.gems.firstThreeStars : 0 }
}

/**
 * Resets the stats. KEEPS the wallet, inventory and purchases: a player who
 * says "reset stats" does not mean to burn their money.
 */
export function resetStats(): void {
  const p = getProfile()
  p.stats = { ...EMPTY_STATS }
  persist()
}

/** Best single-level score. */
export function getBestScore(): number {
  return loadProfile()?.stats.bestScore ?? 0
}

// ------------------------------------------------------ ilerleme

/** Highest level reached (at least 1). */
export function getLevelReached(): number {
  return loadProfile()?.levelReached ?? 1
}

/** Progress only moves forward; writing a lower value is silently ignored. */
export function setLevelReached(level: number): void {
  const p = getProfile()
  const next = Math.max(1, safeInt(level, 1))
  if (next <= p.levelReached) return
  p.levelReached = next
  persist()
}

// ------------------------------------------------------ chapter chests

export function isChestOpened(chapter: number): boolean {
  return loadProfile()?.chests.includes(chapter) ?? false
}

/** Chapters whose chest can be opened right now. */
export function claimableChests(): number[] {
  const p = loadProfile()
  if (!p) return []
  const out: number[] = []
  for (let c = 1; c <= 10; c++) if (chapterComplete(c, p.levelReached) && !p.chests.includes(c)) out.push(c)
  return out
}

/**
 * Opens a chapter chest locally (the server mirrors it with the same rules
 * and its answer replaces this profile). Returns what was inside, or null
 * when the chest is not openable.
 */
export function openChapterChest(chapter: number): (ChapterChest & { itemGranted?: string }) | null {
  const p = getProfile()
  if (!chapterComplete(chapter, p.levelReached) || p.chests.includes(chapter)) return null
  const chest = chestOf(chapter)
  let gems = chest.gems
  let itemGranted: string | undefined
  if (chest.item) {
    if (p.owned.includes(chest.item)) gems += fallbackGems(chest.item)
    else {
      p.owned.push(chest.item)
      itemGranted = chest.item
    }
  }
  p.chests = [...p.chests, chapter].sort((a, b) => a - b)
  payGems(p, gems)
  persist()
  creditCoins(chest.coins)
  return { ...chest, gems, itemGranted }
}

/** Stars (0..3) of one level. */
export function getLevelStars(level: number): number {
  return loadProfile()?.levelStars[Math.max(1, safeInt(level, 1))] ?? 0
}

/**
 * Stars are only written when they IMPROVE: a player who replays a 3-star
 * level and finishes badly must not lose what they earned.
 */
export function setLevelStars(level: number, stars: number): void {
  const p = getProfile()
  const n = Math.max(1, safeInt(level, 1))
  const value = Math.min(3, safeInt(stars))
  if (value <= (p.levelStars[n] ?? 0)) return
  p.levelStars[n] = value
  persist()
}

/** Sum of stars over all levels (chapter gates read it). */
export function getTotalStars(): number {
  const p = loadProfile()
  if (!p) return 0
  let sum = 0
  for (const value of Object.values(p.levelStars)) sum += value
  return sum
}

// -------------------------------------------------------- wallet
// The public API is `src/wallet.ts`; these are its persistence layer.

export function getCoins(): number {
  return loadProfile()?.coins ?? 0
}

/** Adds to the balance and returns the new balance. Negative/NaN input counts as 0. */
export function creditCoins(amount: number): number {
  const p = getProfile()
  const add = safeInt(amount)
  if (add === 0) return p.coins
  p.coins += add
  persist()
  notifyCoins(p.coins)
  return p.coins
}

/** If the balance is short nothing changes and false is returned. */
export function debitCoins(amount: number): boolean {
  const p = getProfile()
  const cost = safeInt(amount)
  if (cost > p.coins) return false
  if (cost === 0) return true
  p.coins -= cost
  persist()
  notifyCoins(p.coins)
  return true
}

/** Listens for coin balance changes; returns the unsubscribe function. */
export function subscribeCoins(fn: (balance: number) => void): () => void {
  coinListeners.add(fn)
  return () => coinListeners.delete(fn)
}

function notifyCoins(balance: number): void {
  // Iterate over a copy of the listeners: a HUD unsubscribing during the
  // notification (scene shutdown) would break the loop.
  for (const fn of [...coinListeners]) fn(balance)
}

// ------------------------------------------------------ envanter

export function isOwned(id: string): boolean {
  return loadProfile()?.owned.includes(id) ?? false
}

/** Records an owned permanent item (skin). The same item is never added twice. */
export function grantItem(id: string): void {
  const p = getProfile()
  if (p.owned.includes(id)) return
  p.owned.push(id)
  persist()
}

/** Equipped frog skin; undefined when none is chosen (theme colour). */
export function getEquippedSkin(): string | undefined {
  return loadProfile()?.equipped.frogSkin
}

/** Passing undefined removes the skin: the frog goes back to the theme colour. */
export function equipSkin(id: string | undefined): void {
  const p = getProfile()
  p.equipped.frogSkin = id
  persist()
}

/** Equipped marble set id (e.g. `marbles_neon`); undefined = classic glass. */
export function getEquippedMarbleSet(): string | undefined {
  return loadProfile()?.equipped.marbleSet
}

/** Equips a marble set (undefined = the default glass marbles). */
export function equipMarbleSet(id: string | undefined): void {
  const p = getProfile()
  p.equipped.marbleSet = id
  persist()
}

/** Shot trail / aim-line style slots (v0.7 shop). */
export type CosmeticSlot = 'trail' | 'aimStyle'

/** Equipped cosmetic of a slot (character, trail, aim style...). */
export function getEquippedCosmetic(slot: CosmeticSlot): string | undefined {
  return loadProfile()?.equipped[slot]
}

/** Equips (or with undefined, removes) a cosmetic in a slot. */
export function equipCosmetic(slot: CosmeticSlot, id: string | undefined): void {
  const p = getProfile()
  p.equipped[slot] = id
  persist()
}

// ------------------------------------------------------ gems

export function getGems(): number {
  return loadProfile()?.gems ?? 0
}

/**
 * Single-currency builds (Poki): gems are never shown, every gem the game
 * would pay arrives as this many coins instead. 0 = gems are a currency.
 */
let gemsAsCoins = 0

/** Turns the gem currency off: gem payouts arrive as `rate` coins each (Poki). */
export function setGemsAsCoins(rate: number): void {
  gemsAsCoins = Math.max(0, Math.floor(rate))
}

function payGems(p: { gems: number; coins: number }, amount: number): void {
  if (gemsAsCoins > 0) p.coins += safeInt(amount) * gemsAsCoins
  else p.gems += safeInt(amount)
}

/** Pays gems (or coins on single-currency builds); returns the gem balance. */
export function creditGems(amount: number): number {
  const p = getProfile()
  payGems(p, amount)
  persist()
  notifyCoins(p.coins)
  return p.gems
}

/** Spends gems; false and no change when short. */
export function debitGems(amount: number): boolean {
  const p = getProfile()
  const n = safeInt(amount)
  if (p.gems < n) return false
  p.gems -= n
  persist()
  notifyCoins(p.coins)
  return true
}

/** Count of a consumable in the inventory. */
export function getItemCount(id: string): number {
  return loadProfile()?.inventory[id] ?? 0
}

/** Adds consumables and returns the new count. */
export function addItem(id: string, count = 1): number {
  const p = getProfile()
  const next = getItemCount(id) + safeInt(count)
  p.inventory[id] = next
  persist()
  return next
}

/** Consumes one. Returns false without changing the inventory when out of stock. */
export function consumeItem(id: string): boolean {
  const p = getProfile()
  const left = getItemCount(id)
  if (left <= 0) return false
  // The emptied entry is DELETED: the save size budget depends on sparseness.
  if (left === 1) delete p.inventory[id]
  else p.inventory[id] = left - 1
  persist()
  return true
}

function persist(): void {
  if (!current) return
  const json = JSON.stringify(current)
  storage.setItem(KEY, json)
  storage.setItem(BACKUP_KEY, json)
}

/**
 * Server mode: the server's copy replaces the local one wholesale — nothing
 * of the previous local profile survives (on an account switch a guest's
 * coins, stars or skins must not leak into the logged-in account). Values
 * are re-sanitised: the server is trusted, the transport is not assumed to
 * be well-formed.
 */
export function replaceProfile(p: Omit<Profile, 'createdAt'> & { createdAt?: string }): void {
  const created = typeof p.createdAt === 'string' && !Number.isNaN(Date.parse(p.createdAt)) ? p.createdAt : undefined
  current = {
    id: typeof p.id === 'string' && /^MS-[A-Z0-9]{8}$/.test(p.id) ? p.id : undefined,
    name: sanitizeName(p.name),
    createdAt: created ?? current?.createdAt ?? new Date().toISOString(),
    stats: sanitizeStats(p.stats),
    levelReached: Math.max(1, safeInt(p.levelReached, 1)),
    levelStars: sanitizeStars(p.levelStars),
    coins: safeInt(p.coins),
    owned: Array.isArray(p.owned) ? p.owned.filter((id) => typeof id === 'string') : [],
    gems: safeInt(p.gems),
    equipped: {
      frogSkin: typeof p.equipped?.frogSkin === 'string' ? p.equipped.frogSkin : undefined,
      marbleSet: typeof p.equipped?.marbleSet === 'string' ? p.equipped.marbleSet : undefined,
      trail: typeof p.equipped?.trail === 'string' ? p.equipped.trail : undefined,
      aimStyle: typeof p.equipped?.aimStyle === 'string' ? p.equipped.aimStyle : undefined,
    },
    inventory: sanitizeInventory(p.inventory),
    chests: sanitizeChests(p.chests),
  }
  persist()
  notifyCoins(current.coins)
}

/** Readable duration like "2h 14m". */
export function formatPlayTime(seconds: number, locale: string): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const units = { tr: ['s', 'dk'], az: ['s', 'dq'], ru: ['ч', 'м'], en: ['h', 'm'] } as const
  const [hu, mu] = units[locale as keyof typeof units] ?? units.en
  return h > 0 ? `${h}${hu} ${m}${mu}` : `${m}${mu}`
}
