/**
 * Mağaza kataloğu — SADECE VERİ.
 *
 * Phaser'a, i18n'e ve profile dokunmaz: ne satıldığını burası, nasıl
 * gösterildiğini mağaza ekranı, kimin neyi aldığını `src/profile.ts` bilir.
 * Böylece fiyat dengesi tarayıcı açmadan test edilebiliyor.
 *
 * Fiyatlar `BALANCE.economy.prices`'tan okunuyor; katalog fiyat SAHİBİ değil,
 * sadece tüketicisi. Denge ayarı tek dosyadan yapılsın diye.
 *
 * Ürün adları burada ÇEVRİLMEZ, yalnızca `nameKey` olarak taşınır —
 * çeviriyi `src/i18n` ve mağaza ekranı çözer.
 */

import { BALANCE } from './balance'

export type ItemKind = 'booster' | 'frogSkin' | 'marbleSet'
export type Currency = 'coins' | 'gems'

export interface ShopItem {
  id: string
  kind: ItemKind
  price: number
  /** i18n anahtarı — çeviriyi mağaza ekranı çözer. */
  nameKey: string
  /** frogSkin için gövde rengi. */
  color?: number
  /** booster ise: bölüm başında ne yapıyor. */
  effect?: 'startBomb' | 'extraLife' | 'aimLine'
  /** Price currency; coins when omitted. Premium items cost gems. */
  currency?: Currency
  /** Premium frog material (src/game/frogStyles.ts). */
  frogStyle?: string
  /** Marble set material (src/game/marbleStyles.ts). */
  marbleStyle?: string
}

const { prices } = BALANCE.economy

/**
 * Katalog.
 *
 * Booster'lar 40-80 coin: tek tek ucuz görünsün ama tekrarlı tüketildiği için
 * asıl gider kalemi onlar olsun. Deriler tek seferlik hedef; ilki iki
 * oturumluk (~200), prestijliler haftalarca oynamayı gerektiriyor.
 *
 * Deri renkleri `src/game/theme.ts`'teki tema kurbağalarından (yeşil, pembe,
 * kırağı, yeşim, kehribar, fıstık) BİLEREK ayrı tutuldu: satın alınan deri
 * bölüm temasının kurbağasıyla karışırsa oyuncu parasının karşılığını
 * göremez. Hepsi koyu zeminde parlak — kontrast tondan geliyor.
 */
export const CATALOG: readonly ShopItem[] = [
  // — Booster'lar: bölüm başında bir kez harcanır —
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

  // — Kurbağa derileri: kalıcı kozmetik —
  {
    id: 'skinCoral',
    kind: 'frogSkin',
    price: prices.skinCoral,
    nameKey: 'skinCoral',
    color: 0xff6f5e,
  },
  {
    id: 'skinAzure',
    kind: 'frogSkin',
    price: prices.skinAzure,
    nameKey: 'skinAzure',
    color: 0x3f8ce8,
  },
  {
    id: 'skinViolet',
    kind: 'frogSkin',
    price: prices.skinViolet,
    nameKey: 'skinViolet',
    color: 0x9b5de5,
  },
  {
    id: 'skinGold',
    kind: 'frogSkin',
    price: prices.skinGold,
    nameKey: 'skinGold',
    color: 0xffd75e,
  },
  {
    id: 'skinFrost',
    kind: 'frogSkin',
    price: prices.skinFrost,
    nameKey: 'skinFrost',
    color: 0xeef2ff,
  },
]

// --- Premium: paid in gems ---------------------------------------------
const { gemPrices } = BALANCE.economy
const premiumFrog = (id: string, price: number, color: number): ShopItem => ({
  id: `frog_${id}`,
  kind: 'frogSkin',
  price,
  currency: 'gems',
  nameKey: `frog_${id}`,
  color,
  frogStyle: id,
})
const marbleSet = (id: string, price: number): ShopItem => ({
  id: `marbles_${id}`,
  kind: 'marbleSet',
  price,
  currency: 'gems',
  nameKey: `marbles_${id}`,
  marbleStyle: id,
})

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

export const FULL_CATALOG: readonly ShopItem[] = [...CATALOG, ...PREMIUM]

export function isPremium(item: ShopItem): boolean {
  return item.currency === 'gems'
}

export function itemById(id: string): ShopItem | undefined {
  return FULL_CATALOG.find((item) => item.id === id)
}
