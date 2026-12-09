import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as profile from '../src/profile'
import * as wallet from '../src/wallet'

/**
 * Cüzdan oyunun tek "kaybedilebilir" değeri: bakiyeyi eksiye düşüren veya
 * yetersiz bakiyede ürün veren bir hata, oyuncunun kazandığını çalar. Bu
 * yüzden harcama tek adımda ve yetersizken HİÇ dokunmadan reddediliyor.
 *
 * Cüzdan profilde saklandığı için her test profili sıfırdan kurarak başlar.
 */

/**
 * Cüzdanı sıfırlar. Modül kopyasını tazelemek yerine profili yeniden
 * kurmak zorundayız: `wallet` kendi `profile` örneğine bağlı, sorgu dizeli
 * bir import ikisini AYRI modül grafiklerine bölerdi.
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

  // Ödül hesapları bölme/çarpma içeriyor; tek bir NaN bakiyeyi kalıcı olarak
  // "NaN" yapar ve oyuncu bir daha hiçbir şey satın alamaz.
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
  wallet.spendCoins(1000) // reddedilir: bildirim çıkmamalı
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
