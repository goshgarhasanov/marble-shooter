import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interstitials } from '../src/ads'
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

test('the game\'s interstitial policy: none early, never back to back, a time gap and a session cap', () => {
  // The live AdPolicy instance GameScene asks (BALANCE.ads: skip 2 levels,
  // 180 s gap, 4 per session; at least 2 levels between two ads).
  const gate = interstitials
  const won = { won: true, ranked: false }
  let t = 1_000_000

  gate.levelFinished()
  assert.equal(gate.interstitialAllowed(t, won), false, 'no ad after level 1')
  gate.levelFinished()
  assert.equal(gate.interstitialAllowed(t, won), false, 'nor after level 2')

  gate.levelFinished()
  assert.equal(gate.interstitialAllowed(t, { won: false, ranked: false }), false, 'never after a failed level')
  assert.equal(gate.interstitialAllowed(t, { won: true, ranked: true }), false, 'never in a ranked run')
  assert.equal(gate.interstitialAllowed(t, won), true, 'level 3 may show one')
  gate.interstitialShown(t)

  gate.levelFinished()
  assert.equal(gate.interstitialAllowed(t + 181_000, won), false, 'not after the very next level')
  gate.levelFinished()
  assert.equal(gate.interstitialAllowed(t + 60_000, won), false, 'one minute later is still too soon')
  assert.equal(gate.interstitialAllowed(t + 181_000, won), true, 'two levels and three minutes later is fine')

  for (let i = 0; i < 3; i++) {
    t += 181_000
    gate.interstitialShown(t)
    gate.levelFinished()
    gate.levelFinished()
  }
  assert.equal(gate.interstitialAllowed(t + 600_000, won), false, 'session cap reached')
})
