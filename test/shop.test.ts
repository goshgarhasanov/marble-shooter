import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BALANCE, FULL_CATALOG, MYSTERY, RARITIES, itemById, mysteryOdds, rollMystery } from '../src/core'
import { CHARACTER_POWERS, COSMETIC_KINDS, HERO_PRICE } from '../src/core/catalog'
import { DAILY_REWARDS, MISSIONS_PER_DAY } from '../src/core/missions'
import { CHARACTER_ART } from '../src/game/characters/index'
import { EXTRA_SET_IDS } from '../src/game/marbles/sets'
import { MARBLE_STYLE_IDS } from '../src/game/marbleStyles'

const cosmetics = FULL_CATALOG.filter((i) => (COSMETIC_KINDS as readonly string[]).includes(i.kind))

test('ids are unique and every cosmetic has a rarity', () => {
  const ids = FULL_CATALOG.map((i) => i.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const item of cosmetics) assert.ok(item.rarity, `${item.id} has no rarity`)
  for (const item of FULL_CATALOG) assert.ok(item.id.length <= 32, `${item.id} too long for the server schema`)
})

test('the shelf is broad: 20+ characters, 25+ marble sets', () => {
  assert.ok(FULL_CATALOG.filter((i) => i.kind === 'character').length >= 20)
  assert.ok(FULL_CATALOG.filter((i) => i.kind === 'marbleSet').length >= 25)
})

test('every character has art (or a frog pattern) and a power', () => {
  for (const item of FULL_CATALOG.filter((i) => i.kind === 'character')) {
    const id = item.character!
    assert.ok(CHARACTER_ART[id] || id === 'pharaoh', `no painter for ${id}`)
    assert.ok(item.power, `no power for ${id}`)
    assert.ok(item.power.charge >= 30 && item.power.charge <= 90)
  }
  const powerIds = Object.values(CHARACTER_POWERS).map((p) => p.id)
  assert.equal(new Set(powerIds).size, powerIds.length, 'every power is distinct')
})

test('every marble set has a painter', () => {
  const painters = new Set([...EXTRA_SET_IDS, ...MARBLE_STYLE_IDS])
  for (const item of FULL_CATALOG.filter((i) => i.kind === 'marbleSet')) {
    assert.ok(painters.has(item.marbleStyle!), `no painter for ${item.marbleStyle}`)
  }
})

test('heroes cost exactly the research prices, about 5/6/6/3 by rarity', () => {
  const heroes = FULL_CATALOG.filter((i) => i.kind === 'character')
  for (const h of heroes) {
    assert.equal(h.price, HERO_PRICE[h.rarity!])
    assert.equal(h.currency, h.rarity === 'common' || h.rarity === 'rare' ? 'coins' : 'gems')
  }
  const n = (r: string) => heroes.filter((h) => h.rarity === r).length
  assert.ok(n('common') >= 4 && n('rare') >= 5 && n('epic') >= 5 && n('legendary') >= 3)
})

test('cosmetic prices follow the rarity curve', () => {
  const ranges: Record<string, { coins: [number, number]; gems: [number, number] }> = {
    common: { coins: [200, 1400], gems: [0, 0] },
    rare: { coins: [1500, 4500], gems: [8, 14] },
    epic: { coins: [6000, 9000], gems: [12, 35] },
    legendary: { coins: [0, 0], gems: [30, 90] },
  }
  for (const item of cosmetics.filter((i) => i.kind !== 'character')) {
    const cur = item.currency ?? 'coins'
    const [lo, hi] = ranges[item.rarity!][cur]
    assert.ok(item.price >= lo && item.price <= hi, `${item.id}: ${item.price} ${cur} outside ${item.rarity}`)
  }
})

test('the expensive end is aspirational but reachable', () => {
  // A modest daily routine: 8 clears around level 30, missions, login.
  const clears = 8 * (BALANCE.economy.clearBase + BALANCE.economy.clearPerLevel * 30)
  const missions = MISSIONS_PER_DAY * 40 + 50
  const login = DAILY_REWARDS.reduce((a, b) => a + b, 0) / DAILY_REWARDS.length
  const perDay = clears + missions + login
  const coinItems = cosmetics.filter((i) => i.kind !== 'character' && (i.currency ?? 'coins') === 'coins')
  const cheapest = Math.min(...coinItems.map((i) => i.price))
  const dearest = Math.max(...coinItems.map((i) => i.price))
  assert.ok(cheapest <= perDay, 'a starter item is affordable on day one')
  assert.ok(dearest / perDay >= 5 && dearest / perDay <= 20, `top coin item takes ${dearest / perDay} days`)
  // Gems: ~1 per level's first 3 stars over 100 levels plus weekly login gems.
  const gemsReachable = 100 * BALANCE.economy.gems.firstThreeStars + 20 * BALANCE.economy.gems.dailyDay7
  const dearestGem = Math.max(...cosmetics.filter((i) => i.kind !== 'character' && i.currency === 'gems').map((i) => i.price))
  assert.ok(dearestGem <= gemsReachable / 2)
})

test('bundles are cheaper than buying the boosters one by one', () => {
  for (const b of FULL_CATALOG.filter((i) => i.kind === 'bundle' && i.currency !== 'gems')) {
    const single = Object.entries(b.bundle!).reduce((s, [id, n]) => s + itemById(id)!.price * n, 0)
    assert.ok(b.price < single, `${b.id} saves nothing`)
  }
})

test('chests are coins-only and never hold a hero or a gem item', () => {
  for (const box of MYSTERY) {
    assert.equal(box.currency, 'coins')
    const owned: string[] = []
    for (;;) {
      const prize = rollMystery(box, FULL_CATALOG, owned, Math.random)
      if (!prize) break
      assert.notEqual(prize.kind, 'character')
      assert.equal(prize.currency ?? 'coins', 'coins')
      owned.push(prize.id)
    }
  }
})

test('chest odds sum to 1 and drop exhausted rarities', () => {
  for (const box of MYSTERY) {
    const odds = mysteryOdds(box, FULL_CATALOG, [])
    assert.ok(Math.abs(odds.reduce((s, o) => s + o.chance, 0) - 1) < 1e-9)
  }
  const box = itemById('chest_scarab')!
  const epics = FULL_CATALOG.filter((i) => i.rarity === 'epic' && (i.currency ?? 'coins') === 'coins').map((i) => i.id)
  const odds = mysteryOdds(box, FULL_CATALOG, epics)
  assert.deepEqual(
    odds.map((o) => o.rarity),
    ['common', 'rare'],
  )
  assert.ok(Math.abs(odds[0].chance - 70 / 97) < 1e-9)
})

test('the roll follows the published odds and never repeats', () => {
  const box = itemById('chest_pharaoh')!
  const counts: Record<string, number> = {}
  let seed = 1
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const N = 20000
  for (let i = 0; i < N; i++) {
    const prize = rollMystery(box, FULL_CATALOG, [], rand)!
    counts[prize.rarity!] = (counts[prize.rarity!] ?? 0) + 1
  }
  for (const o of mysteryOdds(box, FULL_CATALOG, [])) {
    assert.ok(Math.abs(counts[o.rarity] / N - o.chance) < 0.015, `${o.rarity}: ${counts[o.rarity] / N} vs ${o.chance}`)
  }
  // Drain a chest completely: every prize is new, then it is empty.
  const owned: string[] = []
  for (;;) {
    const prize = rollMystery(box, FULL_CATALOG, owned, Math.random)
    if (!prize) break
    assert.ok(!owned.includes(prize.id))
    owned.push(prize.id)
  }
  assert.equal(mysteryOdds(box, FULL_CATALOG, owned).length, 0)
  assert.ok(RARITIES.length === 4)
})

test('every item name and hero power is translated in all four languages', async () => {
  const { LOCALES, setLocale, t } = await import('../src/i18n/index')
  const { hasShopText, shopT } = await import('../src/i18n/shop')
  for (const locale of LOCALES) {
    try {
      setLocale(locale)
    } catch {
      // storage may be unavailable under node; the locale is still set
    }
    for (const item of FULL_CATALOG) {
      const name = hasShopText(item.nameKey) ? shopT(item.nameKey) : t(item.nameKey as Parameters<typeof t>[0])
      assert.ok(name && name.length > 0, `${locale}: no name for ${item.id}`)
    }
    for (const p of Object.values(CHARACTER_POWERS)) {
      assert.ok(hasShopText(`power_${p.id}`) && hasShopText(`power_${p.id}_desc`), `power ${p.id}`)
    }
  }
})
