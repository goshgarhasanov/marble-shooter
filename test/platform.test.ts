import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AdPolicy } from '../src/platform/adPolicy'
import { createPlatform, targetOf } from '../src/platform'
import { restoreInto, SAVE_KEYS, snapshot } from '../src/platform/cloudSync'
import { FULL_CATALOG, GEM_IN_COINS, isPremium, itemById, useSingleCurrency } from '../src/core/shop'

const rules = { skipLevels: 2, minLevelsBetween: 2, minGapSec: 180, maxPerSession: 4 }
const MIN = 60_000
const won = { won: true, ranked: false }

/** Finishes `n` levels and asks whether an interstitial may show at `now`. */
function after(p: AdPolicy, n: number, now: number, ctx = won): boolean {
  for (let i = 0; i < n; i++) p.levelFinished()
  return p.interstitialAllowed(now, ctx)
}

test('ad cadence: none in the first levels, never after a failed level', () => {
  const p = new AdPolicy(rules)
  assert.equal(after(p, 2, 10 * MIN), false)
  assert.equal(after(p, 1, 10 * MIN, { won: false, ranked: false }), false)
  assert.equal(p.interstitialAllowed(10 * MIN, won), true)
})

test('ad cadence: never after every level, and a minimum gap in time', () => {
  const p = new AdPolicy({ ...rules, minLevelsBetween: 1 }) // asking for 1 still means 2
  after(p, 3, 0)
  p.interstitialShown(10 * MIN)
  assert.equal(after(p, 1, 30 * MIN), false, 'the very next level never shows one')
  assert.equal(after(p, 1, 11 * MIN), false, 'too soon')
  assert.equal(p.interstitialAllowed(14 * MIN, won), true)
})

test('ad cadence: a session cap; a rewarded ad resets the gap', () => {
  const p = new AdPolicy(rules)
  after(p, 3, 0)
  let now = 0
  let shown = 0
  for (let i = 0; i < 30; i++) {
    now += 10 * MIN
    if (after(p, 2, now)) {
      p.interstitialShown(now)
      shown++
    }
  }
  assert.equal(shown, rules.maxPerSession)
  const q = new AdPolicy(rules)
  after(q, 5, 0)
  q.rewardedShown(100 * MIN)
  assert.equal(q.interstitialAllowed(101 * MIN, won), false)
  assert.equal(q.interstitialAllowed(104 * MIN, won), true)
})

test('ranked runs carry no ads at all; rewarded only by the player\'s choice', () => {
  const p = new AdPolicy(rules)
  assert.equal(after(p, 10, 100 * MIN, { won: true, ranked: true }), false)
  assert.equal(p.rewardedAllowed('user', true), false)
  assert.equal(p.rewardedAllowed('auto', false), false)
  assert.equal(p.rewardedAllowed('user', false), true)
})

test('every build target resolves to its own platform', async () => {
  assert.equal(targetOf(undefined), 'web')
  assert.equal(targetOf('none'), 'web')
  assert.equal(targetOf('gd'), 'web')
  for (const id of ['yandex', 'crazygames', 'poki', 'telegram'] as const) {
    assert.equal(targetOf(id), id)
    const p = await createPlatform(id)
    assert.equal(p.id, id)
    assert.equal(typeof p.ads.rewarded, 'function')
    assert.equal(p.language(), null, 'no SDK loaded: no language claimed')
    assert.equal(await p.login().catch(() => false), false)
  }
  const web = await createPlatform('web')
  assert.equal(web.id, 'web')
  assert.equal((await createPlatform('poki')).caps.singleCurrency, true)
  for (const id of ['web', 'yandex', 'crazygames', 'telegram'] as const) assert.equal((await createPlatform(id)).caps.singleCurrency, false)
  assert.equal((await createPlatform('telegram')).ads.rewardedAvailable(), false)
})

test('cloud save: a fresh device takes the cloud copy, a played one keeps its own', () => {
  const mem = new Map<string, string>()
  const get = (k: string) => mem.get(k) ?? null
  const set = (k: string, v: string) => void mem.set(k, v)
  const cloud = { 'ms.profile': '{"coins":5}', 'ms.best': '900', 'ms.settings': 'ignored', evil: 'x' }
  assert.equal(restoreInto(cloud, get, set), true)
  assert.equal(mem.get('ms.profile'), '{"coins":5}')
  assert.equal(mem.get('ms.best'), '900')
  assert.equal(mem.has('ms.settings'), false)
  assert.equal(mem.has('evil'), false)
  assert.equal(restoreInto({ 'ms.profile': '{"coins":1}' }, get, set), false)
  assert.equal(mem.get('ms.profile'), '{"coins":5}')
  assert.equal(restoreInto(null, () => null, set), false)
  assert.deepEqual(Object.keys(snapshot(get)).sort(), ['ms.best', 'ms.profile'])
  assert.ok(SAVE_KEYS.includes('ms.events'))
})

test('single currency (Poki): every gem price becomes a coin price', () => {
  const premium = FULL_CATALOG.filter(isPremium).map((i) => [i.id, i.price] as const)
  assert.ok(premium.length > 0)
  useSingleCurrency()
  for (const [id, price] of premium) {
    const item = itemById(id)!
    assert.equal(isPremium(item), false)
    assert.equal(item.price, price * GEM_IN_COINS)
  }
  assert.equal(FULL_CATALOG.filter(isPremium).length, 0)
})
