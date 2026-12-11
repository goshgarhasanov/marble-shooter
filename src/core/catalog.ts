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
 * Character powers — DATA ONLY for now (the mechanics ship later). A power
 * charges by shots fired (`chargeShots`, lower = more often) and then fires
 * once. Rarer characters get stronger or more frequent powers; every power
 * does something different so the choice of shooter matters. The frog has
 * none: it is the honest baseline.
 */
export interface CharacterPower {
  id: string
  /** Shots needed to charge the power once. */
  chargeShots: number
  /** Power-specific size: marbles, ball-widths, shots… (see `unit`). */
  magnitude?: number
  unit?: 'marbles' | 'ballWidths' | 'shots' | 'seconds' | 'percent'
  /** Seconds the effect lasts, for timed powers. */
  durationSec?: number
  /** Always-on bonus next to the charged power. */
  passive?: 'rebirth'
}

export const CHARACTER_POWERS: Record<string, CharacterPower> = {
  // common — small, slow to charge
  turtle: { id: 'slowChain', chargeShots: 30, magnitude: 40, unit: 'percent', durationSec: 6 },
  penguin: { id: 'freeze', chargeShots: 32, durationSec: 2.5, unit: 'seconds' },
  bunny: { id: 'rapidFire', chargeShots: 26, magnitude: 6, unit: 'shots' },
  cat: { id: 'luckyColor', chargeShots: 26, magnitude: 3, unit: 'shots' },
  panda: { id: 'nudge', chargeShots: 28, magnitude: 4, unit: 'ballWidths' },
  axolotl: { id: 'wildcard', chargeShots: 30, magnitude: 1, unit: 'shots' },
  // rare
  fox: { id: 'ricochet', chargeShots: 22, magnitude: 1, unit: 'shots' },
  owl: { id: 'foresight', chargeShots: 20, magnitude: 3, unit: 'marbles', durationSec: 8 },
  chameleon: { id: 'recolor', chargeShots: 24, magnitude: 5, unit: 'marbles' },
  octopus: { id: 'doubleShot', chargeShots: 22, magnitude: 2, unit: 'marbles' },
  cobra: { id: 'poisonShot', chargeShots: 24, magnitude: 1, unit: 'shots' },
  scarab: { id: 'goldRush', chargeShots: 20, magnitude: 10, unit: 'marbles' },
  // epic
  lion: { id: 'roar', chargeShots: 22, magnitude: 7, unit: 'ballWidths' },
  unicorn: { id: 'prismShot', chargeShots: 24, magnitude: 3, unit: 'marbles' },
  sphinx: { id: 'riddle', chargeShots: 28, magnitude: 1, unit: 'shots' },
  sobek: { id: 'devour', chargeShots: 24, magnitude: 8, unit: 'marbles' },
  anubis: { id: 'pullBack', chargeShots: 24, magnitude: 12, unit: 'ballWidths', durationSec: 2 },
  robot: { id: 'laser', chargeShots: 26, magnitude: 6, unit: 'marbles' },
  // legendary — strong, plus the phoenix's second life
  kitsune: { id: 'foxFire', chargeShots: 24, magnitude: 3, unit: 'shots' },
  phoenix: { id: 'fireShot', chargeShots: 20, magnitude: 3, unit: 'marbles', passive: 'rebirth' },
  dragon: { id: 'fireBreath', chargeShots: 26, magnitude: 12, unit: 'marbles' },
  pharaoh: { id: 'sandstorm', chargeShots: 26, magnitude: 10, unit: 'marbles', durationSec: 3 },
}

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
  character('turtle', 'common', coins(600), 0x46b37a),
  character('penguin', 'common', coins(750), 0x5ab8ff),
  character('bunny', 'common', coins(900), 0xffb3d1),
  character('cat', 'common', coins(1000), 0xffa94d),
  character('panda', 'common', coins(1200), 0xe8eef5),
  character('axolotl', 'common', coins(1400), 0xff8fc0),
  character('fox', 'rare', coins(2200), 0xff7a1f),
  character('owl', 'rare', coins(2600), 0xc9935a),
  character('chameleon', 'rare', coins(3000), 0x5fe06a),
  character('octopus', 'rare', coins(3400), 0xb35cff),
  character('cobra', 'rare', coins(3800), 0x2fd08a),
  character('scarab', 'rare', coins(4500), 0x1fc8c8),
  character('lion', 'epic', coins(8000), 0xffb02e),
  character('unicorn', 'epic', coins(9000), 0xf3b8ff),
  character('sphinx', 'epic', gems(25), 0xf2d28a),
  character('sobek', 'epic', gems(25), 0x44c08a),
  character('anubis', 'epic', gems(30), 0xffd24a),
  character('robot', 'epic', gems(30), 0x37e6ff),
  character('kitsune', 'legendary', gems(50), 0xff9a3c),
  character('phoenix', 'legendary', gems(60), 0xff5a1f),
  character('dragon', 'legendary', gems(75), 0x35e08a),
  character('pharaoh', 'legendary', gems(90), 0xffd24a),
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
  /** Which currency the pooled items are priced in ('any' = both). */
  pool: 'coins' | 'any'
}

export const MYSTERY: readonly ShopItem[] = [
  {
    id: 'chest_scarab',
    kind: 'mystery',
    price: 1500,
    currency: 'coins',
    rarity: 'rare',
    nameKey: 'chest_scarab',
    mystery: { weights: { common: 70, rare: 27, epic: 3 }, pool: 'coins' },
  },
  {
    id: 'chest_pharaoh',
    kind: 'mystery',
    price: 25,
    currency: 'gems',
    rarity: 'legendary',
    nameKey: 'chest_pharaoh',
    mystery: { weights: { rare: 45, epic: 42, legendary: 13 }, pool: 'any' },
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
      (m.weights[item.rarity] ?? 0) > 0 &&
      (m.pool === 'any' || (item.currency ?? 'coins') === 'coins'),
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
