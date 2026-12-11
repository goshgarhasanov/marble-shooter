/**
 * The extended shop shelf (v0.7): shooter characters, more frogs, marble
 * sets, shot trails, aim-line styles, booster bundles and mystery chests.
 *
 * DATA ONLY, like `shop.ts`: no Phaser, no i18n, no profile. The server
 * imports this same file, so the price list and the mystery odds the player
 * sees are exactly the ones the server enforces.
 *
 * Economy (see test/shop.test.ts, which pins these rules):
 * - An active player earns roughly 700–1200 coins a day (level clears at
 *   10 + 2·level, track pickups, three missions ≈ 120 + 50 bonus, daily
 *   login 15–100). Gems come only from achievements: ~1 per first 3-star
 *   clear, +5 on login day 7, +1 per achievement — a few hundred over the
 *   whole game.
 * Heroes follow the research doc exactly: 1 500 / 4 000 coins, 140 / 300 gems.
 * Cosmetics:
 * - common  (coins)  200–1 400   → today or tomorrow
 * - rare    (coins)  1 500–4 500 → a few days
 * - epic    (coins 6 000–9 000 or gems 12–35) → one to two weeks
 * - legendary (gems 40–90)       → a long-term collection goal
 * Gem-priced items never also cost coins, and no item is gem-only *and*
 * cheap: the rare currency always buys the loudest things.
 */
import type { ShopItem } from './shop'

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary'
export const RARITIES: readonly Rarity[] = ['common', 'rare', 'epic', 'legendary']

/** Frame colour per rarity (shop cards, try-on panel, mystery reveal). */
export const RARITY_COLOR: Record<Rarity, number> = {
  common: 0x9fb0c4,
  rare: 0x3f9dff,
  epic: 0xb45cff,
  legendary: 0xffb424,
}

/** Kinds a player owns once and wears in an equip slot. */
export const COSMETIC_KINDS = ['frogSkin', 'character', 'marbleSet', 'trail', 'aimStyle'] as const
export type CosmeticKind = (typeof COSMETIC_KINDS)[number]

export function isCosmetic(item: ShopItem): boolean {
  return (COSMETIC_KINDS as readonly string[]).includes(item.kind)
}

// ------------------------------------------------------------ powers

/**
 * Hero powers — DATA ONLY for now; the mechanics ship in a later round
 * (docs/research/economy-and-heroes.md, section 1). One charge rule for
 * everyone: the meter fills from marbles the player pops (+1 each, +50% in
 * chains/combos) and resets every level; when full, tap the hero.
 *
 * Rarity buys a more UNUSUAL power, never a stronger one: every hero can
 * clear every level, and the charge cost balances the strength.
 */
export interface CharacterPower {
  id: string
  /** Marbles popped to fill the meter at hero level 1. */
  charge: number
  /** Power-specific size (see `unit`). */
  magnitude?: number
  unit?: 'marbles' | 'ballWidths' | 'shots' | 'seconds' | 'percent' | 'trackPercent' | 'radius'
  /** Seconds the effect lasts, for timed powers. */
  durationSec?: number
  /** Passive powers never charge. */
  passive?: boolean
}

/** The default frog: the honest baseline with a tiny utility power. */
export const FROG_POWER: CharacterPower = { id: 'colorPick', charge: 40, magnitude: 1, unit: 'marbles' }

export const CHARACTER_POWERS: Record<string, CharacterPower> = {
  // common
  turtle: { id: 'slowdown', charge: 45, magnitude: 50, unit: 'percent', durationSec: 6 },
  penguin: { id: 'bankShot', charge: 30, durationSec: 15, unit: 'seconds' },
  bunny: { id: 'rapidFire', charge: 35, durationSec: 6, unit: 'seconds' },
  owl: { id: 'foresight', charge: 30, magnitude: 3, unit: 'marbles', durationSec: 20 },
  axolotl: { id: 'stash', charge: 35, magnitude: 1, unit: 'marbles' },
  // rare
  fox: { id: 'pickpocket', charge: 40, magnitude: 25, unit: 'percent' },
  chameleon: { id: 'wildcard', charge: 50, magnitude: 1, unit: 'shots' },
  scarab: { id: 'bombMarble', charge: 55, magnitude: 2, unit: 'radius' },
  cobra: { id: 'venom', charge: 50, magnitude: 1, unit: 'shots' },
  panda: { id: 'dam', charge: 55, durationSec: 4, unit: 'seconds' },
  cat: { id: 'pounce', charge: 40, magnitude: 1, unit: 'marbles' },
  // epic
  octopus: { id: 'doubleShot', charge: 60, magnitude: 3, unit: 'shots' },
  sobek: { id: 'chomp', charge: 65, magnitude: 6, unit: 'marbles' },
  lion: { id: 'roar', charge: 60, magnitude: 6, unit: 'ballWidths' },
  unicorn: { id: 'colorPurge', charge: 75, magnitude: 15, unit: 'marbles' },
  robot: { id: 'lockOn', charge: 60, magnitude: 3, unit: 'shots' },
  kitsune: { id: 'foxFire', charge: 65, magnitude: 3, unit: 'shots' },
  dragon: { id: 'fireBreath', charge: 70, magnitude: 12, unit: 'marbles' },
  // legendary
  phoenix: { id: 'fireShot', charge: 70, magnitude: 3, unit: 'marbles' },
  anubis: { id: 'judgement', charge: 80, magnitude: 25, unit: 'trackPercent' },
  sphinx: { id: 'riddle', charge: 80, magnitude: 5, unit: 'marbles' },
  pharaoh: { id: 'sandstorm', charge: 85, magnitude: 10, unit: 'marbles', durationSec: 3 },
}

/** Hero prices by rarity (research doc, section 2.5). */
export const HERO_PRICE = { common: 1500, rare: 4000, epic: 140, legendary: 300 } as const

// ------------------------------------------------------------ builders

type Price = [price: number, currency: 'coins' | 'gems']
const coins = (n: number): Price => [n, 'coins']
const gems = (n: number): Price => [n, 'gems']

function character(id: string, rarity: Rarity, [price, currency]: Price, color: number): ShopItem {
  return {
    id: `char_${id}`,
    kind: 'character',
    price,
    currency,
    rarity,
    nameKey: `char_${id}`,
    color,
    character: id,
    power: CHARACTER_POWERS[id],
  }
}

function frog(id: string, rarity: Rarity, [price, currency]: Price, color: number): ShopItem {
  return { id: `frog_${id}`, kind: 'frogSkin', price, currency, rarity, nameKey: `frog_${id}`, color, frogPattern: id }
}

function marbles(id: string, rarity: Rarity, [price, currency]: Price): ShopItem {
  return { id: `marbles_${id}`, kind: 'marbleSet', price, currency, rarity, nameKey: `marbles_${id}`, marbleStyle: id }
}

function trail(id: string, rarity: Rarity, [price, currency]: Price): ShopItem {
  return { id: `trail_${id}`, kind: 'trail', price, currency, rarity, nameKey: `trail_${id}`, trail: id }
}

function aim(id: string, rarity: Rarity, [price, currency]: Price): ShopItem {
  return { id: `aim_${id}`, kind: 'aimStyle', price, currency, rarity, nameKey: `aim_${id}`, aimStyle: id }
}

function bundle(id: string, rarity: Rarity, [price, currency]: Price, contents: Record<string, number>): ShopItem {
  return { id: `bundle_${id}`, kind: 'bundle', price, currency, rarity, nameKey: `bundle_${id}`, bundle: contents }
}

// ------------------------------------------------------------ shelf

/** Shooter characters: the frog is no longer the only one who can shoot. */
export const CHARACTERS: readonly ShopItem[] = [
  character('turtle', 'common', coins(HERO_PRICE.common), 0x46b37a),
  character('penguin', 'common', coins(HERO_PRICE.common), 0x5ab8ff),
  character('bunny', 'common', coins(HERO_PRICE.common), 0xffb3d1),
  character('owl', 'common', coins(HERO_PRICE.common), 0xc9935a),
  character('axolotl', 'common', coins(HERO_PRICE.common), 0xff8fc0),
  character('fox', 'rare', coins(HERO_PRICE.rare), 0xff7a1f),
  character('cat', 'rare', coins(HERO_PRICE.rare), 0xffa94d),
  character('panda', 'rare', coins(HERO_PRICE.rare), 0xe8eef5),
  character('chameleon', 'rare', coins(HERO_PRICE.rare), 0x5fe06a),
  character('cobra', 'rare', coins(HERO_PRICE.rare), 0x2fd08a),
  character('scarab', 'rare', coins(HERO_PRICE.rare), 0x1fc8c8),
  character('octopus', 'epic', gems(HERO_PRICE.epic), 0xb35cff),
  character('sobek', 'epic', gems(HERO_PRICE.epic), 0x44c08a),
  character('lion', 'epic', gems(HERO_PRICE.epic), 0xffb02e),
  character('unicorn', 'epic', gems(HERO_PRICE.epic), 0xf3b8ff),
  character('robot', 'epic', gems(HERO_PRICE.epic), 0x37e6ff),
  character('kitsune', 'epic', gems(HERO_PRICE.epic), 0xff9a3c),
  character('dragon', 'epic', gems(HERO_PRICE.epic), 0x35e08a),
  character('phoenix', 'legendary', gems(HERO_PRICE.legendary), 0xff5a1f),
  character('anubis', 'legendary', gems(HERO_PRICE.legendary), 0xffd24a),
  character('sphinx', 'legendary', gems(HERO_PRICE.legendary), 0xf2d28a),
  character('pharaoh', 'legendary', gems(HERO_PRICE.legendary), 0xffd24a),
]

/** New patterned frogs (the five original coin skins are upgraded in place). */
export const MORE_FROGS: readonly ShopItem[] = [
  frog('moss', 'common', coins(1000), 0x6f9a3a),
  frog('tree', 'rare', coins(1500), 0x7ee04a),
  frog('tiger', 'rare', coins(1800), 0xff9a1f),
  frog('candy', 'rare', coins(2400), 0xff7fc6),
]

/**
 * Marble sets. "Living" sets (lava, poison, lightning, opal, nebula, plasma,
 * vortex) animate in game; the material never overrides the colour.
 */
export const MORE_MARBLES: readonly ShopItem[] = [
  marbles('candy', 'common', coins(500)),
  marbles('stone', 'common', coins(800)),
  marbles('toon', 'common', coins(1000)),
  marbles('bubble', 'common', coins(1200)),
  marbles('ribbon', 'rare', coins(2000)),
  marbles('frost', 'rare', coins(2600)),
  marbles('lapis', 'rare', coins(3000)),
  marbles('cabochon', 'rare', coins(3500)),
  marbles('silver', 'rare', coins(4000)),
  marbles('emerald', 'epic', gems(15)),
  marbles('gilded', 'epic', gems(18)),
  marbles('rosegold', 'epic', gems(18)),
  marbles('scarab', 'epic', gems(20)),
  marbles('lava', 'epic', gems(22)),
  marbles('poison', 'epic', gems(22)),
  marbles('lightning', 'epic', gems(25)),
  marbles('horus', 'legendary', gems(40)),
  marbles('opal', 'legendary', gems(45)),
  marbles('nebula', 'legendary', gems(50)),
  marbles('vortex', 'legendary', gems(50)),
  marbles('plasma', 'legendary', gems(55)),
  marbles('diamond', 'legendary', gems(60)),
]

/** What the flying marble leaves behind. */
export const TRAILS: readonly ShopItem[] = [
  trail('sparkle', 'common', coins(400)),
  trail('bubbles', 'common', coins(600)),
  trail('hearts', 'rare', coins(1500)),
  trail('flame', 'rare', coins(2000)),
  trail('stardust', 'epic', coins(6000)),
  trail('rainbow', 'epic', gems(15)),
  trail('lightning', 'epic', gems(20)),
  trail('ankh', 'legendary', gems(40)),
]

/** Look of the aim line (Aim Line booster and the accuracy power-up). */
export const AIM_STYLES: readonly ShopItem[] = [
  aim('dotted', 'common', coins(300)),
  aim('neon', 'common', coins(900)),
  aim('golden', 'rare', coins(1500)),
  aim('rainbow', 'epic', gems(12)),
  aim('plasma', 'legendary', gems(40)),
]

/** Booster bundles: the same boosters, bought in bulk, cheaper per piece. */
export const BUNDLES: readonly ShopItem[] = [
  bundle('starter', 'common', coins(250), { aimLine: 3, startBomb: 2, extraLife: 1 }),
  bundle('big', 'rare', coins(700), { aimLine: 6, startBomb: 6, extraLife: 4 }),
  bundle('hoard', 'epic', gems(12), { aimLine: 10, startBomb: 10, extraLife: 10 }),
]

// ------------------------------------------------------------ mystery chests

export interface MysteryBox {
  /** Base weight per rarity; a rarity with nothing left to win drops out. */
  weights: Partial<Record<Rarity, number>>
}

/**
 * Mystery chests: COINS ONLY, by design. Gems may be sold for real money
 * later, and a gem-priced random box would then be a paid loot box (banned
 * or legally risky in Belgium, Brazil, Turkey). Chests also never contain a
 * hero — heroes are always picked and bought deterministically — and only
 * hold coin-priced cosmetics, so they cannot be a back door to gem items.
 */
export const MYSTERY: readonly ShopItem[] = [
  {
    id: 'chest_scarab',
    kind: 'mystery',
    price: 1500,
    currency: 'coins',
    rarity: 'rare',
    nameKey: 'chest_scarab',
    mystery: { weights: { common: 70, rare: 27, epic: 3 } },
  },
  {
    id: 'chest_pharaoh',
    kind: 'mystery',
    price: 5000,
    currency: 'coins',
    rarity: 'epic',
    nameKey: 'chest_pharaoh',
    mystery: { weights: { rare: 75, epic: 25 } },
  },
]

/** Everything a chest could still give this player. */
export function mysteryPool(box: ShopItem, catalog: readonly ShopItem[], owned: readonly string[]): ShopItem[] {
  const m = box.mystery
  if (!m) return []
  const have = new Set(owned)
  return catalog.filter(
    (item) =>
      isCosmetic(item) &&
      item.price > 0 &&
      !have.has(item.id) &&
      item.rarity !== undefined &&
      item.kind !== 'character' &&
      (m.weights[item.rarity] ?? 0) > 0 &&
      (item.currency ?? 'coins') === 'coins',
  )
}

/**
 * The honest odds for THIS player right now: each rarity's chance and how
 * many items are left in it. Exhausted rarities are removed and the rest
 * renormalised, so the numbers on screen are the numbers the roll uses.
 */
export function mysteryOdds(
  box: ShopItem,
  catalog: readonly ShopItem[],
  owned: readonly string[],
): Array<{ rarity: Rarity; chance: number; left: number }> {
  const pool = mysteryPool(box, catalog, owned)
  const weights = box.mystery?.weights ?? {}
  const rows = RARITIES.map((rarity) => ({
    rarity,
    left: pool.filter((item) => item.rarity === rarity).length,
    w: weights[rarity] ?? 0,
  })).filter((r) => r.w > 0 && r.left > 0)
  const total = rows.reduce((s, r) => s + r.w, 0)
  return rows.map((r) => ({ rarity: r.rarity, chance: total > 0 ? r.w / total : 0, left: r.left }))
}

/**
 * Rolls a chest: first the rarity by the published odds, then one unowned
 * item of that rarity uniformly. Never a duplicate; `undefined` when the
 * player already owns everything the chest could give.
 * `rand` returns [0, 1) — the server passes a crypto-backed source.
 */
export function rollMystery(
  box: ShopItem,
  catalog: readonly ShopItem[],
  owned: readonly string[],
  rand: () => number,
): ShopItem | undefined {
  const odds = mysteryOdds(box, catalog, owned)
  if (!odds.length) return undefined
  let x = rand()
  let rarity = odds[odds.length - 1].rarity
  for (const row of odds) {
    if (x < row.chance) {
      rarity = row.rarity
      break
    }
    x -= row.chance
  }
  const items = mysteryPool(box, catalog, owned).filter((item) => item.rarity === rarity)
  return items[Math.min(items.length - 1, Math.floor(rand() * items.length))]
}
