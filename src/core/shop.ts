/**
 * Shop catalogue: DATA ONLY.
 *
 * Does not touch Phaser, i18n or the profile: this file knows what is sold,
 * the shop screen how it is shown, `src/profile.ts` who owns what. That
 * way the price balance can be tested without a browser (test/shop.test.ts).
 *
 * Prices are read from `BALANCE.economy.prices`; the catalogue does not OWN
 * prices, it only consumes them, so balance is tuned in one file. The
 * server sells from this same catalogue (server/app.ts `/api/shop/buy`).
 *
 * Product names are NOT translated here, only carried as `nameKey`; the
 * translation is resolved by `src/i18n` and the shop screen.
 * To add an item see docs/DEVELOPING.md "How to add a shop item".
 */

import { BALANCE } from './balance'
import {
  AIM_STYLES,
  BUNDLES,
  CHARACTERS,
  MORE_FROGS,
  MORE_MARBLES,
  MYSTERY,
  TRAILS,
  type CharacterPower,
  type MysteryBox,
  type Rarity,
} from './catalog'

/** Shelf kinds; decide how an item is shown, owned and equipped. */
export type ItemKind =
  | 'booster'
  | 'frogSkin'
  | 'character'
  | 'marbleSet'
  | 'trail'
  | 'aimStyle'
  | 'bundle'
  | 'mystery'
/** Coins are earned by playing; gems only by achievements (Poki builds convert gem prices to coins). */
export type Currency = 'coins' | 'gems'

/** One product on the shelf. */
export interface ShopItem {
  id: string
  kind: ItemKind
  price: number
  /** i18n key; the shop screen resolves the translation. */
  nameKey: string
  /** Body colour for a frogSkin. */
  color?: number
  /** For a booster: what it does at the start of a level. */
  effect?: 'startBomb' | 'extraLife' | 'aimLine'
  /** Price currency; coins when omitted. Premium items cost gems. */
  currency?: Currency
  /** Premium frog material (src/game/frogStyles.ts). */
  frogStyle?: string
  /** Marble set material (src/game/marbleStyles.ts). */
  marbleStyle?: string
  /** common / rare / epic / legendary — the card frame colour. */
  rarity?: Rarity
  /** Patterned coin frog (src/game/characters/frogSkins.ts). */
  frogPattern?: string
  /** Shooter character painter id (src/game/characters). */
  character?: string
  /** Character power (data only; mechanics ship later). */
  power?: CharacterPower
  /** Shot trail effect id (src/game/cosmetics.ts). */
  trail?: string
  /** Aim-line style id (src/game/cosmetics.ts). */
  aimStyle?: string
  /** Bundle contents: booster id → count. */
  bundle?: Record<string, number>
  /** Mystery chest rules (src/core/catalog.ts). */
  mystery?: MysteryBox
  /** Earned only on a live-ops event track: never sold, never in a chest. */
  eventOnly?: boolean
}

const { prices } = BALANCE.economy

/**
 * The catalogue.
 *
 * Boosters cost 40-80 coins: cheap one at a time, but consumed again and
 * again, so they are the main sink. Skins are one-off goals; the first one
 * is two sessions' worth (~200), the prestige ones take weeks of play.
 *
 * Skin colours are kept DELIBERATELY apart from the theme frogs in
 * `src/game/theme.ts` (green, pink, frost, jade, amber, pistachio): if a
 * bought skin looked like a level theme's frog, the player would not see
 * what they paid for. All are bright on a dark floor; contrast comes from tone.
 */
export const CATALOG: readonly ShopItem[] = [
  // Boosters: spent once at the start of a level
  {
    id: 'aimLine',
    kind: 'booster',
    price: prices.aimLine,
    nameKey: 'boosterAimLine',
    effect: 'aimLine',
  },
  {
    id: 'startBomb',
    kind: 'booster',
    price: prices.startBomb,
    nameKey: 'boosterStartBomb',
    effect: 'startBomb',
  },
  {
    id: 'extraLife',
    kind: 'booster',
    price: prices.extraLife,
    nameKey: 'boosterExtraLife',
    effect: 'extraLife',
  },

  // Frog skins: permanent cosmetics
  {
    id: 'skinCoral',
    kind: 'frogSkin',
    price: prices.skinCoral,
    nameKey: 'skinCoral',
    rarity: 'common',
    frogPattern: 'coral',
    color: 0xff6f5e,
  },
  {
    id: 'skinAzure',
    kind: 'frogSkin',
    price: prices.skinAzure,
    nameKey: 'skinAzure',
    rarity: 'common',
    frogPattern: 'azure',
    color: 0x3f8ce8,
  },
  {
    id: 'skinViolet',
    kind: 'frogSkin',
    price: prices.skinViolet,
    nameKey: 'skinViolet',
    rarity: 'common',
    frogPattern: 'violet',
    color: 0x9b5de5,
  },
  {
    id: 'skinGold',
    kind: 'frogSkin',
    price: prices.skinGold,
    nameKey: 'skinGold',
    rarity: 'rare',
    frogPattern: 'gold',
    color: 0xffd75e,
  },
  {
    id: 'skinFrost',
    kind: 'frogSkin',
    price: prices.skinFrost,
    nameKey: 'skinFrost',
    rarity: 'rare',
    frogPattern: 'frost',
    color: 0xeef2ff,
  },
]

// --- Premium: paid in gems ---------------------------------------------
const { gemPrices } = BALANCE.economy
const premiumFrog = (id: string, price: number, color: number): ShopItem => ({
  id: `frog_${id}`,
  rarity: price >= 40 ? 'legendary' : 'epic',
  kind: 'frogSkin',
  price,
  currency: 'gems',
  nameKey: `frog_${id}`,
  color,
  frogStyle: id,
})
const marbleSet = (id: string, price: number): ShopItem => ({
  id: `marbles_${id}`,
  rarity: price >= 40 ? 'legendary' : price >= 15 ? 'epic' : 'rare',
  kind: 'marbleSet',
  price,
  currency: 'gems',
  nameKey: `marbles_${id}`,
  marbleStyle: id,
})

/** Gem-priced frogs and marble sets. */
export const PREMIUM: readonly ShopItem[] = [
  premiumFrog('crystal', gemPrices.frogCrystal, 0x7fd6f5),
  premiumFrog('magma', gemPrices.frogMagma, 0xff6a1a),
  premiumFrog('cyber', gemPrices.frogCyber, 0x00e5ff),
  premiumFrog('galaxy', gemPrices.frogGalaxy, 0x9b5de5),
  premiumFrog('prism', gemPrices.frogPrism, 0xff8fe0),
  premiumFrog('king', gemPrices.frogKing, 0xffd75e),
  marbleSet('swirl', gemPrices.marblesSwirl),
  marbleSet('pearl', gemPrices.marblesPearl),
  marbleSet('chrome', gemPrices.marblesChrome),
  marbleSet('neon', gemPrices.marblesNeon),
  marbleSet('gem', gemPrices.marblesGem),
  marbleSet('galaxy', gemPrices.marblesGalaxy),
]

/** Everything sold since v0.7: see `catalog.ts` for prices and odds. */
export const EXTRA: readonly ShopItem[] = [
  ...MORE_FROGS,
  ...CHARACTERS,
  ...MORE_MARBLES,
  ...TRAILS,
  ...AIM_STYLES,
  ...BUNDLES,
  ...MYSTERY,
]

/** Every item the shop may sell or grant (base + premium + the v0.7 shelf). Look up with `itemById`. */
export const FULL_CATALOG: readonly ShopItem[] = [...CATALOG, ...PREMIUM, ...EXTRA]

/**
 * Event-only cosmetics (src/core/events.ts tracks). Not part of the shop
 * shelf or the mystery chests; the shop shows them once owned.
 */
const eventMarbles = (id: string): ShopItem => ({
  id: `marbles_ev_${id}`,
  kind: 'marbleSet',
  price: 0,
  rarity: 'epic',
  nameKey: `marbles_ev_${id}`,
  marbleStyle: id,
  eventOnly: true,
})

/** Event-only marble sets: never sold, only won on a festival's tier track (core/events.ts). */
export const EVENT_ITEMS: readonly ShopItem[] = ['lantern', 'buta', 'tulip', 'flame', 'snowglobe'].map(eventMarbles)

const BY_ID = new Map([...FULL_CATALOG, ...EVENT_ITEMS].map((item) => [item.id, item]))

/** Coins per gem when a build has a single currency (the shop's own rate). */
export const GEM_IN_COINS = 60

/**
 * Single-currency builds (Poki): every gem price becomes a coin price at
 * GEM_IN_COINS. Called once at boot; the catalog objects are rewritten in
 * place so every screen reads the same prices.
 */
export function useSingleCurrency(): void {
  for (const item of BY_ID.values()) {
    if (item.currency !== 'gems') continue
    const m = item as { currency?: Currency; price: number }
    m.price = item.price * GEM_IN_COINS
    m.currency = 'coins'
  }
}

/** True for gem-priced items. */
export function isPremium(item: ShopItem): boolean {
  return item.currency === 'gems'
}

/** Finds any shop item (including event items) by id. */
export function itemById(id: string): ShopItem | undefined {
  return BY_ID.get(id)
}
