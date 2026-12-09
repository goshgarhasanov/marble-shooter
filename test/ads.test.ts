import assert from 'node:assert/strict'
import { test } from 'node:test'
// Doğrudan modüllerden alınıyor: src/ads/index.ts tarayıcıya özgü
// import.meta.env okuyor, testte gereksiz.
import { InterstitialGate } from '../src/ads/gate'
import { GameplaySession } from '../src/ads/session'

/**
 * Reklam kuralları oyun kodundan bağımsız test edilebilmeli: portal QA'sinin
 * reddettiği şeyler (art arda iki gameplayStart, çok sık geçiş reklamı) tam
 * olarak burada yakalanır.
 */

test('GameplaySession art arda aynı olayı iki kez göndermez', () => {
  const calls: string[] = []
  const session = new GameplaySession({
    name: 'test',
    async init() {},
    rewardedAvailable: () => true,
    async rewarded() {
      return true
    },
    async interstitial() {},
    gameplayStart: () => calls.push('start'),
    gameplayStop: () => calls.push('stop'),
    loadingFinished() {},
  })

  session.start()
  session.start()
  session.stop()
  session.stop()
  session.start()

  assert.deepEqual(calls, ['start', 'stop', 'start'])
})

test('InterstitialGate ilk bölümlerde, sık aralıkta ve sınır aşılınca reklam göstermez', () => {
  const gate = new InterstitialGate({ skipLevels: 2, minGap: 180, maxPerSession: 2 })
  const t0 = 1_000_000

  gate.levelFinished()
  assert.equal(gate.shouldShow(t0), false, '1. bölümden sonra reklam yok')
  gate.levelFinished()
  assert.equal(gate.shouldShow(t0), false, '2. bölümden sonra da yok')

  gate.levelFinished()
  assert.equal(gate.shouldShow(t0), true, '3. bölümden sonra gösterilebilir')
  gate.markShown(t0)

  gate.levelFinished()
  assert.equal(gate.shouldShow(t0 + 60_000), false, '1 dakika sonra hâlâ çok erken')
  assert.equal(gate.shouldShow(t0 + 181_000), true, '3 dakika sonra serbest')

  gate.markShown(t0 + 181_000)
  gate.levelFinished()
  assert.equal(gate.shouldShow(t0 + 600_000), false, 'oturum sınırı dolduysa gösterilmez')
})
