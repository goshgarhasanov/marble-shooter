/**
 * The online client (`src/net/server.ts`) when its session ends or cannot
 * be made, against the real API (PGlite, fake server clock):
 *  - H4 a device holding an account's progress is never silently switched
 *    to a fresh empty guest; the player logs in again or keeps the device's
 *    progress in a new account;
 *  - M3 a device that could not get an account (creation budget) keeps its
 *    offline progress when the account is finally made;
 *  - M2 the ad double goes only to the run just finished;
 *  - L3 a double-tapped chest is one purchase;
 *  - L4 missions and the daily reward follow the server's UTC day.
 *
 * Same harness as test/sync.test.ts: `fetch` is routed into `app.inject`,
 * a device is a cookie jar, the game modules are singletons.
 */
process.env.TZ = 'Asia/Baku' // UTC+4: local midnight is four hours before the server's
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import type { FastifyInstance } from 'fastify'
import { ADOPT_MAX_LEVEL, buildApp } from '../server/app'
import { migrate, type Db, type Queryable } from '../server/db'
import * as net from '../src/net/server'
import * as profile from '../src/profile'
import * as missions from '../src/missions'
import { HUMAN, playLevel as playSim } from '../scripts/simBot'

const ORIGIN = 'https://marble.test'
let pg: PGlite
let app: FastifyInstance
let clock = new Date('2026-12-12T10:00:00Z')
const advance = (s: number): void => {
  clock = new Date(clock.getTime() + s * 1000)
}
let jar: string | null = null
let hook: ((path: string, method: string, body: string | undefined) => Promise<Response | null>) | null = null
let seen: string[] = []
let ipSeq = 0

before(async () => {
  pg = new PGlite()
  const wrap = (q: { query: PGlite['query'] }): Queryable => ({ query: (sql, params) => q.query(sql, params as unknown[]) as never })
  const db: Db = { ...wrap(pg), tx: (fn) => pg.transaction((tx) => fn(wrap(tx))), close: () => pg.close() }
  await migrate(db)
  app = await buildApp(db, { origin: ORIGIN, secureCookies: false, trustProxy: true, logger: false, now: () => clock })
  globalThis.fetch = (async (input: string, init: RequestInit = {}) => {
    const url = String(input)
    const method = init.method ?? 'GET'
    seen.push(`${method} ${url}`)
    const hooked = hook ? await hook(url, method, init.body as string | undefined) : null
    if (hooked) return hooked
    const res = await app.inject({
      method: method as 'GET',
      url,
      payload: init.body as string | undefined,
      headers: { ...(init.headers as Record<string, string>), origin: ORIGIN, 'x-forwarded-for': `10.9.${++ipSeq % 250}.1`, ...(jar ? { cookie: jar } : {}) },
    })
    const set = res.headers['set-cookie']
    if (typeof set === 'string') jar = /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(set) ? null : set.split(';')[0]
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (res.headers['retry-after']) headers['retry-after'] = String(res.headers['retry-after'])
    return new Response(res.body, { status: res.statusCode, headers })
  }) as typeof fetch
})
after(async () => {
  await app.close()
  await pg.close()
})
/** A new device: empty local save, no cookie, a fresh client state. */
beforeEach(() => {
  jar = null
  hook = null
  seen = []
  net.setServerModeForTests(true)
  profile.createProfile(profile.GUEST_NAME)
})

const users = async (): Promise<number> => (await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM users')).rows[0].n
const serverMe = async () => JSON.parse((await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: jar! } })).body).profile

/** Wins a level through the client API (the server replays it and pays). */
async function winLevel(level: number): Promise<net.FinishResult | null> {
  const ticket = await net.openRun({ level, boosters: [], mode: { kind: 'campaign' }, squash32: 43, lives: 3, scoreBefore: 0, nextLifeAt: 12000, assistFails: 0, winStreak: 0 })
  assert.ok(ticket)
  const { rec, result } = playSim(ticket.params, HUMAN, level)
  assert.equal(result, 'win')
  advance(Math.ceil(rec.log().endTick / 60) + 5)
  const res = await net.finishRun(ticket, rec)
  await net.idle()
  return res
}

/** A device with a real account: three levels won, a name, a login code. */
async function veteranDevice(): Promise<{ id: string; code: string }> {
  net.boot()
  await net.idle()
  for (let l = 1; l <= 3; l++) assert.equal((await winLevel(l))?.accepted, true)
  net.rename('Kamal')
  await net.idle()
  const code = await net.newLoginCode()
  assert.ok(code)
  const id = profile.getProfile().id!
  assert.equal(profile.getLevelReached(), 4)
  return { id, code: code! }
}

test('H4 an ended session never turns the profile into an empty guest; the player is asked', async () => {
  const { id } = await veteranDevice()
  const before = JSON.stringify(profile.getProfile())
  const lost: string[] = []
  const off = net.onSessionLost((x) => lost.push(x))
  const accounts = await users()
  // The session ends (idle for 180 days, or signed out by a new code elsewhere).
  await pg.query('DELETE FROM sessions')
  seen = []
  net.boot()
  net.claimDaily()
  await net.idle()
  net.equip(undefined)
  await net.idle()
  off()
  assert.equal(await users(), accounts, 'no new guest account was created')
  assert.equal(JSON.stringify(profile.getProfile()), before, 'the local profile is untouched')
  assert.equal(net.sessionLost(), id)
  assert.deepEqual(lost, [id], 'asked once')
  assert.ok(!seen.includes('POST /api/session'), 'never tried to create an account behind the player')
})

test('H4 ...and logging in again with the code brings everything back', async () => {
  const { id, code } = await veteranDevice()
  await pg.query('DELETE FROM sessions')
  net.boot()
  await net.idle()
  assert.equal(net.sessionLost(), id)
  assert.equal(await net.login(id, code), 'ok')
  await net.idle()
  assert.equal(net.sessionLost(), null)
  assert.equal(profile.getProfile().id, id)
  assert.equal(profile.getLevelReached(), 4)
  assert.equal(profile.getProfile().name, 'Kamal')
})

test('H4 ...or keeping this device\'s progress in a new account (levels and stars kept)', async () => {
  const { id } = await veteranDevice()
  const stars = { ...profile.getProfile().levelStars }
  await pg.query('DELETE FROM sessions')
  net.boot()
  await net.idle()
  assert.equal(net.sessionLost(), id)
  assert.equal(await net.startFresh(true), true)
  await net.idle()
  const me = await serverMe()
  assert.notEqual(me.id, id)
  assert.equal(profile.getProfile().id, me.id)
  assert.equal(net.sessionLost(), null)
  assert.equal(profile.getLevelReached(), 4)
  assert.deepEqual(profile.getProfile().levelStars, stars)
  assert.equal(profile.getProfile().name, 'Kamal')
  assert.equal(profile.getProfile().gems, 0)
})

test('H4 a device with an id but nothing to lose just gets a new guest', async () => {
  net.boot()
  await net.idle()
  const id = profile.getProfile().id
  assert.ok(id)
  await pg.query('DELETE FROM sessions')
  net.boot()
  await net.idle()
  assert.equal(net.sessionLost(), null)
  assert.notEqual(profile.getProfile().id, id)
})

test('M3 creation refused (busy school network): offline progress is adopted when the account is made', async () => {
  let refusing = true
  hook = async (url, method) => {
    if (refusing && method === 'POST' && url.endsWith('/api/session')) {
      return new Response(JSON.stringify({ error: 'account_budget' }), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '1' } })
    }
    return null
  }
  net.boot()
  await net.idle()
  assert.equal(profile.getProfile().id, undefined)
  // Plays offline meanwhile (openRun gives no ticket: local runs).
  assert.equal(await net.openRun({ level: 1, boosters: [], mode: { kind: 'campaign' }, squash32: 43, lives: 3, scoreBefore: 0, nextLifeAt: 0, assistFails: 0, winStreak: 0 }), null)
  for (let l = 1; l <= 7; l++) profile.setLevelStars(l, 2)
  profile.setLevelReached(8)
  profile.creditCoins(140)
  const tries = seen.filter((s) => s === 'POST /api/session').length
  // Within the Retry-After the client does not hammer the creation route.
  net.boot()
  await net.idle()
  assert.equal(seen.filter((s) => s === 'POST /api/session').length, tries)

  refusing = false
  await new Promise((r) => setTimeout(r, 1100))
  net.boot()
  await net.idle()
  const me = await serverMe()
  assert.equal(profile.getProfile().id, me.id)
  assert.equal(me.levelReached, 8)
  assert.equal(profile.getLevelReached(), 8)
  assert.equal(profile.getLevelStars(7), 2)
  assert.equal(profile.getProfile().coins, 140)
  assert.ok(8 <= ADOPT_MAX_LEVEL)
})

test('M2 the ad double goes to the run just finished, once, and never to an older run', async () => {
  net.boot()
  await net.idle()
  assert.equal((await winLevel(1))?.accepted, true)
  assert.ok(net.doublableRun())
  net.doubleLastRun()
  net.doubleLastRun()
  await net.idle()
  await new Promise((r) => setTimeout(r, 0))
  await net.idle()
  assert.equal(seen.filter((s) => s.endsWith('/double')).length, 1)

  // Level 2 gets no ticket (server refused): its double must not land on level 1.
  assert.equal((await winLevel(2))?.accepted, true)
  hook = async (url, method) =>
    method === 'POST' && url.endsWith('/api/runs') ? new Response(JSON.stringify({ error: 'level_locked' }), { status: 403, headers: { 'content-type': 'application/json' } }) : null
  assert.equal(await net.openRun({ level: 3, boosters: [], mode: { kind: 'campaign' }, squash32: 43, lives: 3, scoreBefore: 0, nextLifeAt: 0, assistFails: 0, winStreak: 0 }), null)
  hook = null
  await net.idle()
  const before = seen.filter((s) => s.endsWith('/double')).length
  net.doubleLastRun()
  await net.idle()
  await new Promise((r) => setTimeout(r, 0))
  await net.idle()
  assert.equal(seen.filter((s) => s.endsWith('/double')).length, before)
})

test('L3 a double-tapped mystery chest is one purchase with one answer', async () => {
  net.boot()
  await net.idle()
  await pg.query('UPDATE users SET coins = 100000 WHERE public_id = $1', [profile.getProfile().id])
  const [a, b] = await Promise.all([net.openChest('chest_scarab'), net.openChest('chest_scarab')])
  await net.idle()
  assert.ok(a && b)
  assert.equal(a!.itemId, b!.itemId)
  assert.equal(seen.filter((s) => s === 'POST /api/shop/buy').length, 1)
  const me = await serverMe()
  assert.equal(me.owned.length, 1)
  // The request carries an id the server can dedupe a retry with.
  let body = ''
  hook = async (url, _m, b) => {
    if (url.endsWith('/shop/buy')) body = b ?? ''
    return null
  }
  await net.openChest('chest_scarab')
  assert.match(JSON.parse(body).requestId, /^[0-9a-f-]{36}$/)
})

test('L4 missions and the daily reward follow the server UTC day, not local midnight', async () => {
  // 22:30 UTC: already 02:30 next day in Baku (UTC+4), still the same day on the server.
  clock = new Date('2026-12-12T22:30:00Z')
  missions.setClock(() => new Date('2026-12-12T22:30:00Z'))
  net.boot()
  await net.idle()
  assert.equal(new Date('2026-12-12T22:30:00Z').getDate(), 13, 'the device is past local midnight')
  net.claimDaily()
  missions.claimDaily()
  await net.idle()
  assert.equal((await serverMe()).daily.claimedToday, true)
  assert.equal(missions.dailyAvailable(), false, 'no new claimable reward before the server day turns')
  assert.equal(missions.dailyInfo().claimedToday, true)
  const left = missions.msUntilNextDay()
  assert.ok(Math.abs(left - 90 * 60_000) < 5_000, `countdown to the server midnight, got ${left}`)
})
