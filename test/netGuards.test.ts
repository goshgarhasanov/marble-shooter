/**
 * Trust boundary of the online client: API answers are checked before use
 * (src/net/guards.ts). A malformed body counts as a failed call, never as
 * data, and a duel ghost's params are checked before they reach LevelSim.
 */
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { defaultParams, isSimParams } from '../src/core/sim'
import * as net from '../src/net/server'
import * as profile from '../src/profile'

let answer: (path: string) => unknown = () => ({})
globalThis.fetch = (async (input: string) =>
  new Response(JSON.stringify(answer(String(input))), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch

beforeEach(() => net.setServerModeForTests(true))

test('isSimParams: a real ticket passes, broken ones do not', () => {
  const ok = defaultParams(7, 12345)
  assert.ok(isSimParams(ok))
  assert.ok(isSimParams(JSON.parse(JSON.stringify(ok))), 'survives JSON')
  const { heroLevel: _h, squash32: _s, ...old } = ok
  assert.ok(isSimParams(old), 'fields the sim ignores may be missing')
  assert.ok(!isSimParams(null))
  assert.ok(!isSimParams({ ...ok, level: '7' }))
  assert.ok(!isSimParams({ ...ok, seed: -1 }))
  assert.ok(!isSimParams({ ...ok, seed: 2 ** 32 }))
  assert.ok(!isSimParams({ ...ok, boosters: undefined }))
  assert.ok(!isSimParams({ ...ok, boosters: { startBomb: 1, aimLine: false, extraLife: false } }))
  assert.ok(!isSimParams({ ...ok, lives: Number.NaN }))
  assert.ok(!isSimParams({ ...ok, hero: 42 }))
})

const duel = (params: unknown): unknown => ({
  duelId: 'd1',
  level: 7,
  own: false,
  challenger: { name: 'Neo', tag: '#AB12', score: 1200, cleared: true, timeline: [0, 100, 400] },
  ghost: { params, log: 'AAAA' },
  me: null,
})

test('a duel whose ghost params are malformed is refused before the sim sees them', async () => {
  answer = () => duel(defaultParams(7, 99))
  const good = await net.getDuel('d1')
  assert.ok(typeof good === 'object' && good.ghost.params.seed === 99)
  answer = () => duel({ ...defaultParams(7, 99), boosters: null })
  assert.equal(await net.getDuel('d1'), 'gone')
  answer = () => duel('<html>')
  assert.equal(await net.getDuel('d1'), 'gone')
})

test('malformed answers count as failed calls', async () => {
  answer = () => ({ runId: 'r1', seed: 1, simVersion: 999, params: { level: 1 } })
  assert.equal(
    await net.openRun({ level: 1, boosters: [], mode: { kind: 'campaign' }, squash32: 0, lives: 3, scoreBefore: 0, nextLifeAt: 12000, assistFails: 0, winStreak: 0 }),
    null,
  )
  answer = () => ({ day: '2026-12-12', top: 'nope' })
  assert.equal(await net.getTomb(), null)
  answer = () => ({ serverNow: 'soon', events: [] })
  assert.equal(await net.getEvents(), null)
  answer = () => ({ code: 1234 })
  assert.equal(await net.newLoginCode(), null)
  answer = () => ({ code: 'ABCD-1234' })
  assert.equal(await net.newLoginCode(), 'ABCD-1234')
})

test('a malformed profile in an answer is never applied', async () => {
  profile.createProfile('Local')
  const coins = profile.getProfile().coins
  answer = () => ({ profile: { name: 'X', coins: 'lots', gems: 0, levelReached: 99 } })
  net.boot()
  await net.idle()
  assert.equal(profile.getProfile().coins, coins)
  assert.equal(profile.getProfile().name, 'Local')
})
