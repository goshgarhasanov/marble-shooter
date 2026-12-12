import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { BALANCE } from '../src/core/balance'
import { levelSpec } from '../src/core/levels'

/**
 * The profile is the player's ONLY persistent data: their record, progress,
 * money and purchases live here. Corrupting it cannot be undone, so three
 * things are locked down: the summing logic (the run total and the level
 * score must not be mixed up), old saves loading intact, and the save
 * fitting the portal cloud limit.
 *
 * The module keeps the profile in memory, so every test needs a FRESH
 * copy; that is why the dynamic import is called with a query string.
 */

type ProfileModule = typeof import('../src/profile')
type StorageModule = typeof import('../src/storage')

const KEY = 'ms.profile'
let seq = 0

/** Clears storage and returns a fresh copy that will discover the profile from scratch. */
async function freshProfile(saved?: unknown): Promise<ProfileModule> {
  const storage = (await import('../src/storage')) as StorageModule
  // A fresh device: no save and no backup of one.
  storage.removeItem(`${KEY}.bak`)
  storage.removeItem(`${KEY}.corrupt`)
  if (saved === undefined) storage.removeItem(KEY)
  else storage.setItem(KEY, JSON.stringify(saved))
  storage.removeItem('ms.best')

  const url = `${new URL('../src/profile.ts', import.meta.url).href}?n=${++seq}`
  return (await import(url)) as ProfileModule
}

/** Defaults for a level-end record; a test passes only the fields it cares about. */
function run(over: Partial<Parameters<ProfileModule['recordGame']>[0]> = {}) {
  return {
    levelScore: 1000,
    score: 1000,
    cleared: true,
    level: 1,
    shotsFired: 40,
    ballsPopped: 30,
    longestCombo: 2,
    longestStreak: 3,
    powerUpsUsed: 0,
    coinsCollected: 0,
    seconds: 60,
    ...over,
  }
}

test('totalScore bölüm puanlarını toplar, koşu toplamını DEĞİL', async () => {
  const profile = await freshProfile()

  // GameScene accumulates the score across levels: when the third level
  // ends `score` is already 3000. Adding it to the total at every level
  // multiplied the total score (1000 + 2200 + 3000 = 6200).
  profile.recordGame(run({ levelScore: 1000, score: 1000, level: 1 }))
  profile.recordGame(run({ levelScore: 1200, score: 2200, level: 2 }))
  profile.recordGame(run({ levelScore: 800, score: 3000, level: 3 }))

  const s = profile.getProfile().stats
  assert.equal(s.totalScore, 3000, 'toplam puan bölüm puanlarının toplamı olmalı')
  // The record is the best single level, like the server's (not the session total).
  assert.equal(s.bestScore, 1200, 'rekor en iyi tek bölüm puanı')
  assert.equal(s.gamesPlayed, 3)
  assert.equal(s.levelsCleared, 3)
})

test('rekor yalnızca bir bölümün puanı eskisini aşınca güncellenir (sunucuyla aynı)', async () => {
  const profile = await freshProfile()

  assert.equal(profile.recordGame(run({ levelScore: 5000, score: 5000 })).isRecord, true)
  // A long session's total is no record: its level score is lower.
  assert.equal(profile.recordGame(run({ levelScore: 4000, score: 9000 })).isRecord, false)
  assert.equal(profile.getBestScore(), 5000)
})

test('sanitizeName kontrol karakterlerini atar ve uzunluğu sınırlar', async () => {
  const profile = await freshProfile()

  assert.equal(profile.sanitizeName('  Ali\n '), 'Ali')
  assert.equal(profile.sanitizeName('A\u0000B\u007fC'), 'ABC')
  assert.equal(profile.sanitizeName('x'.repeat(40)).length, profile.NAME_MAX)
  assert.equal(profile.isValidName('a'), false, 'tek harf yetersiz')
  assert.equal(profile.isValidName('ab'), true)
})

test('eski kayıttaki eksik alanlar varsayılanla tamamlanır', async () => {
  // A profile written before the wallet and progress fields existed.
  const profile = await freshProfile({
    name: 'Eski',
    createdAt: '2024-01-01T00:00:00.000Z',
    stats: { bestScore: 4200, ballsPopped: 17 },
  })

  const p = profile.getProfile()
  assert.equal(p.name, 'Eski')
  assert.equal(p.stats.bestScore, 4200)
  assert.equal(p.stats.playSeconds, 0, 'eksik istatistik sıfırlanmalı')
  assert.equal(p.coins, 0)
  assert.equal(p.levelReached, 1)
  assert.deepEqual(p.owned, [])
  assert.deepEqual(p.levelStars, {})
  assert.deepEqual(p.inventory, {})
})

test('bozuk sayılar istatistiği NaN yapmaz', async () => {
  const profile = await freshProfile({
    name: 'Kurcalanmis',
    stats: { totalScore: 'abc', ballsPopped: -5 },
    coins: Number.NaN,
    levelReached: -3,
    levelStars: { '2': 9, '-1': 3, x: 2 },
  })

  const p = profile.getProfile()
  assert.equal(p.stats.totalScore, 0)
  assert.equal(p.stats.ballsPopped, 0)
  assert.equal(p.coins, 0)
  assert.equal(p.levelReached, 1)
  assert.equal(p.levelStars[2], 3, 'yıldız 3 ile sınırlanmalı')
  assert.deepEqual(Object.keys(p.levelStars), ['2'], 'geçersiz bölümler atılmalı')
})

test('yıldız yalnızca iyileşerek yazılır', async () => {
  const profile = await freshProfile()
  const par = levelSpec(4).parShots

  profile.recordGame(run({ level: 4, shotsFired: par, cleared: true }))
  assert.equal(profile.getLevelStars(4), 3)

  // Playing the same level badly must not take back what was earned.
  const again = profile.recordGame(run({ level: 4, shotsFired: par * 3, cleared: true }))
  assert.equal(again.stars, 1, 'bu koşunun yıldızı düşük olmalı')
  assert.equal(profile.getLevelStars(4), 3, 'kayıtlı yıldız düşmemeli')
  assert.equal(profile.getTotalStars(), 3)
})

test('bitirilen bölüm sonrakinin kilidini açar, kaybetmek geri almaz', async () => {
  const profile = await freshProfile()

  profile.recordGame(run({ level: 1, cleared: true }))
  assert.equal(profile.getLevelReached(), 2)

  profile.recordGame(run({ level: 2, cleared: false }))
  assert.equal(profile.getLevelReached(), 2, 'kaybetmek ilerlemeyi geri almamalı')

  profile.setLevelReached(1)
  assert.equal(profile.getLevelReached(), 2, 'ilerleme yalnızca ileri gider')
})

test('bölüm sonu cüzdanı besler: toplanan para + bitirme ödülü', async () => {
  const profile = await freshProfile()
  const { coinPerPickup, clearBase, clearPerLevel } = BALANCE.economy

  const lost = profile.recordGame(run({ level: 3, cleared: false, coinsCollected: 4 }))
  assert.equal(lost.coinsEarned, 4 * coinPerPickup, 'kaybedince yalnızca toplanan para')

  const won = profile.recordGame(run({ level: 3, cleared: true, coinsCollected: 4 }))
  assert.equal(won.coinsEarned, 4 * coinPerPickup + clearBase + clearPerLevel * 3)
  assert.equal(profile.getCoins(), lost.coinsEarned + won.coinsEarned)
  assert.equal(profile.getProfile().stats.coinsCollected, 8)
})

test('satın alım ve envanter kalıcı', async () => {
  const profile = await freshProfile()

  profile.grantItem('skinGold')
  profile.grantItem('skinGold')
  assert.deepEqual(profile.getProfile().owned, ['skinGold'], 'aynı ürün iki kez eklenmemeli')
  assert.equal(profile.isOwned('skinGold'), true)
  assert.equal(profile.isOwned('skinFrost'), false)

  profile.equipSkin('skinGold')
  assert.equal(profile.getEquippedSkin(), 'skinGold')
  profile.equipSkin(undefined)
  assert.equal(profile.getEquippedSkin(), undefined, 'deri çıkarılabilmeli')

  assert.equal(profile.addItem('startBomb', 2), 2)
  assert.equal(profile.consumeItem('startBomb'), true)
  assert.equal(profile.getItemCount('startBomb'), 1)
  assert.equal(profile.consumeItem('startBomb'), true)
  assert.equal(profile.consumeItem('startBomb'), false, 'stok bitince tüketilemez')
  // An emptied entry must be removed from the save; the size budget depends on sparseness.
  assert.deepEqual(profile.getProfile().inventory, {})
})

test('istatistik sıfırlama cüzdanı ve satın alımları korur', async () => {
  const profile = await freshProfile()
  profile.recordGame(run({ coinsCollected: 10 }))
  profile.grantItem('skinCoral')

  profile.resetStats()
  const p = profile.getProfile()
  assert.equal(p.stats.gamesPlayed, 0)
  assert.ok(p.coins > 0, 'para yanmamalı')
  assert.deepEqual(p.owned, ['skinCoral'])
})

test('kayıt gzip sonrası 10 KB altında kalır', async () => {
  const profile = await freshProfile()

  // An extreme player: played 500 levels, bought everything.
  for (let n = 1; n <= 500; n++) profile.setLevelStars(n, (n % 3) + 1)
  for (const id of ['skinCoral', 'skinAzure', 'skinViolet', 'skinGold', 'skinFrost']) {
    profile.grantItem(id)
  }
  profile.equipSkin('skinFrost')
  profile.addItem('startBomb', 99)
  profile.addItem('extraLife', 99)
  profile.addItem('aimLine', 99)
  profile.recordGame(run({ score: 987654, levelScore: 12345, coinsCollected: 40 }))

  const json = JSON.stringify(profile.getProfile())
  const gz = gzipSync(json).byteLength
  // Portal cloud save limits: Y8 30 KB, Yandex 200 KB. 10 KB is our own
  // budget, leaving room to grow before hitting a limit.
  assert.ok(gz < 10 * 1024, `gzip boyutu ${gz} bayt (ham ${json.length})`)
})

test('chapter chest opens once, only after the chapter, item then fallback gems', async () => {
  const profile = await freshProfile()
  const { chestOf, fallbackGems } = await import('../src/core')
  profile.createProfile('Tester')
  assert.equal(profile.openChapterChest(1), null, 'chapter not cleared yet')
  profile.setLevelReached(31)
  const coins = profile.getCoins()
  const gems = profile.getGems()
  const one = profile.openChapterChest(1)
  assert.ok(one)
  assert.equal(profile.getCoins(), coins + chestOf(1).coins)
  assert.equal(profile.getGems(), gems + chestOf(1).gems)
  assert.equal(profile.openChapterChest(1), null, 'only once')
  assert.deepEqual(profile.claimableChests(), [2, 3])
  // Chapter 3 holds an item; owning it already turns it into gems.
  const item = chestOf(3).item!
  profile.grantItem(item)
  const before = profile.getGems()
  const three = profile.openChapterChest(3)
  assert.equal(three?.itemGranted, undefined)
  assert.equal(profile.getGems(), before + chestOf(3).gems + fallbackGems(item))
})

test('a corrupt save is restored from the backup, never wiped', async () => {
  const storage = (await import('../src/storage')) as StorageModule
  const profile = await freshProfile()
  profile.getProfile()
  profile.creditCoins(777)
  profile.setLevelReached(12)

  for (const bad of ['{"name":"Ali","coins":7', 'null', '[]']) {
    storage.setItem(KEY, bad)
    const url = `${new URL('../src/profile.ts', import.meta.url).href}?n=${++seq}`
    const again = (await import(url)) as ProfileModule
    const p = again.getProfile()
    assert.equal(p.coins, 777, bad)
    assert.equal(p.levelReached, 12, bad)
    // The unreadable record is kept aside, and the main key holds the good save again.
    assert.equal(storage.getItem(`${KEY}.corrupt`), bad)
    assert.equal(JSON.parse(storage.getItem(KEY)!).coins, 777)
  }
})

test('a save without a name is salvaged as a guest, keeping its progress', async () => {
  const profile = await freshProfile({ coins: 300, levelReached: 9, levelStars: { 1: 3 } })
  const p = profile.getProfile()
  assert.equal(p.name, profile.GUEST_NAME)
  assert.equal(p.coins, 300)
  assert.equal(p.levelReached, 9)
  assert.equal(p.levelStars[1], 3)
})
