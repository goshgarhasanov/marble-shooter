import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as profile from '../src/profile'
import * as wallet from '../src/wallet'

/**
 * The wallet is the game's only "losable" value: a bug that drives the
 * balance negative or hands out an item on an insufficient balance steals
 * what the player earned. So spending is one step and is refused WITHOUT
 * touching anything when short.
 *
 * The wallet is stored in the profile, so each test starts by rebuilding it.
 */

/**
 * Resets the wallet. We must rebuild the profile instead of refreshing the
 * module copy: `wallet` is bound to its own `profile` instance, and a
 * query-string import would split the two into SEPARATE module graphs.
 */
function freshWallet(): void {
  profile.createProfile('Tester')
}

test('yeni oyuncunun cüzdanı boş başlar', () => {
  freshWallet()
  assert.equal(wallet.coins(), 0)
})

test('addCoins yeni bakiyeyi döner ve birikir', () => {
  freshWallet()

  assert.equal(wallet.addCoins(40), 40)
  assert.equal(wallet.addCoins(35), 75)
  assert.equal(wallet.coins(), 75)
})

test('negatif ve NaN girdiler bakiyeyi bozmaz', () => {
  freshWallet()
  wallet.addCoins(50)

  // Reward maths involves division/multiplication; a single NaN makes the
  // balance "NaN" for good and the player can never buy anything again.
  assert.equal(wallet.addCoins(Number.NaN), 50)
  assert.equal(wallet.addCoins(-100), 50)
  assert.equal(wallet.coins(), 50)
})

test('yetersiz bakiyede harcama reddedilir ve bakiye değişmez', () => {
  freshWallet()
  wallet.addCoins(199)

  assert.equal(wallet.spendCoins(200), false, 'bir coin eksikken satış olmamalı')
  assert.equal(wallet.coins(), 199, 'reddedilen harcama bakiyeye dokunmamalı')

  assert.equal(wallet.spendCoins(199), true, 'tam bakiye harcanabilmeli')
  assert.equal(wallet.coins(), 0)
  assert.equal(wallet.spendCoins(1), false)
})

test('abonelik her değişimde bildirir, iptal sonrası susar', () => {
  freshWallet()
  const seen: number[] = []
  const off = wallet.onCoinsChanged((balance) => seen.push(balance))

  wallet.addCoins(60)
  wallet.spendCoins(40)
  wallet.spendCoins(1000) // refused: no notification must fire
  assert.deepEqual(seen, [60, 20])

  off()
  wallet.addCoins(10)
  assert.deepEqual(seen, [60, 20], 'iptalden sonra bildirim gelmemeli')
  assert.equal(wallet.coins(), 30)
})

test('bakiye profile yazılır — cüzdan ayrı bir kayıt değil', () => {
  freshWallet()
  wallet.addCoins(120)

  assert.equal(profile.getProfile().coins, 120)
  assert.equal(profile.getCoins(), 120)
})
