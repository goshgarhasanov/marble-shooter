/**
 * The online client (`src/net/server.ts`) against the real API (PGlite):
 * what a login / session restore puts into local state, and that a server
 * answer never rolls back a newer local action (the "frog and marble skin
 * revert on level 2" bug).
 *
 * `fetch` is routed into `app.inject`; a "device" is a cookie jar. The game
 * modules are singletons, so the second device is the same local state
 * after it was filled with a different guest's data — the harder case: the
 * login must wipe all of it.
 */
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../server/app'
import { migrate, type Db, type Queryable } from '../server/db'
import { itemById } from '../src/core'
import * as net from '../src/net/server'
import * as profile from '../src/profile'
import * as missions from '../src/missions'
import * as achievements from '../src/achievements'
import { HUMAN, playLevel as playSim } from '../scripts/simBot'

const ORIGIN = 'https://marble.test'
let pg: PGlite
let app: FastifyInstance
/** Current device's cookie. */
let jar: string | null = null
/** Per-path hooks: may delay or replace an answer. */
let hook: ((path: string, method: string) => Promise<Response | null>) | null = null
const seen: string[] = []

before(async () => {
  pg = new PGlite()
  const wrap = (q: { query: PGlite['query'] }): Queryable => ({ query: (sql, params) => q.query(sql, params as unknown[]) as never })
  const db: Db = { ...wrap(pg), tx: (fn) => pg.transaction((tx) => fn(wrap(tx))), close: () => pg.close() }
  await migrate(db)
  app = await buildApp(db, { origin: ORIGIN, secureCookies: false, trustProxy: true, logger: false })
  let ip = 0
  globalThis.fetch = (async (input: string, init: RequestInit = {}) => {
    const url = String(input)
    const method = init.method ?? 'GET'
    seen.push(`${method} ${url}`)
    const hooked = hook ? await hook(url, method) : null
    if (hooked) return hooked
    const res = await app.inject({
      method: method as 'GET',
      url,
      payload: init.body as string | undefined,
      headers: {
        ...(init.headers as Record<string, string>),
        origin: ORIGIN,
        'x-forwarded-for': `192.0.2.${++ip % 250}`,
        ...(jar ? { cookie: jar } : {}),
      },
    })
    const set = res.headers['set-cookie']
    if (typeof set === 'string') jar = /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(set) ? null : set.split(';')[0]
    return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  net.setServerModeForTests(true)
})

after(async () => {
  await app.close()
  await pg.close()
})

const serverMe = async (): Promise<net.ServerProfile> => {
  const res = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: jar! } })
  return JSON.parse(res.body).profile
}
const grant = (id: string, gems: number, coins = 0) =>
  pg.query('UPDATE users SET gems = gems + $2, coins = coins + $3 WHERE public_id = $1', [id, gems, coins])

/** Local state as the screens see it, in the server's shape. */
function local() {
  const p = profile.getProfile()
  return {
    id: p.id,
    name: p.name,
    createdAt: p.createdAt,
    coins: p.coins,
    gems: p.gems,
    levelReached: p.levelReached,
    stats: p.stats,
    owned: p.owned,
    equipped: p.equipped,
    inventory: p.inventory,
    levelStars: p.levelStars,
    missions: missions.dailyMissions(),
    daily: missions.dailyInfo(),
    achievements: [...achievements.unlockedIds()].sort(),
  }
}

function expectLocalEquals(s: net.ServerProfile): void {
  const l = local()
  assert.equal(l.id, s.id)
  assert.equal(l.name, s.name || profile.GUEST_NAME)
  assert.equal(l.createdAt, s.createdAt)
  assert.equal(l.coins, s.coins)
  assert.equal(l.gems, s.gems)
  assert.equal(l.levelReached, s.levelReached)
  assert.deepEqual(l.owned, s.owned)
  assert.deepEqual(l.equipped, {
    frogSkin: s.equipped.frogSkin,
    marbleSet: s.equipped.marbleSet,
    trail: s.equipped.trail,
    aimStyle: s.equipped.aimStyle,
  })
  assert.deepEqual(l.inventory, s.inventory)
  assert.deepEqual(l.levelStars, Object.fromEntries(Object.entries(s.levelStars).filter(([, v]) => v > 0)))
  for (const [k, v] of Object.entries(s.stats)) assert.equal(l.stats[k as keyof typeof l.stats], v, k)
  assert.deepEqual(l.missions, s.missions.list)
  assert.equal(l.daily.claimedToday, s.daily.claimedToday)
  assert.equal(l.daily.day, s.daily.day)
  assert.deepEqual(l.achievements, [...s.achievements].sort())
}

/** Plays a level through the client API with a plausible honest result. */
async function playLevel(level: number): Promise<void> {
  const ticket = await net.openRun({
    level,
    boosters: [],
    mode: { kind: 'campaign' },
    squash32: 43,
    lives: 3,
    scoreBefore: 0,
    nextLifeAt: 12000,
    assistFails: 0,
    winStreak: 0,
  })
  assert.ok(ticket, 'the server issues a ticket')
  // The server measures the run; move its clock forward by back-dating the start.
  await pg.query("UPDATE runs SET started_at = started_at - interval '70 seconds' WHERE status = 'open'")
  const { rec, result } = playSim(ticket.params, HUMAN, level)
  assert.equal(result, 'win')
  await net.finishRun(ticket, rec)
  await net.idle()
}

let idA = ''
let codeA = ''
let snapshotA: net.ServerProfile

test('a new device restores its session and adopts the server profile', async () => {
  net.boot()
  await net.idle()
  const s = await serverMe()
  assert.match(String(s.id), /^MS-/)
  idA = s.id!
  expectLocalEquals(s)
})

test('premium skins survive level 1 -> 2 even when every answer is slow or rate-limited', async () => {
  await grant(idA, 200, 1000)
  net.boot()
  await net.idle()

  // The shop: local first, then the server — exactly ShopScene.buyCollectible.
  let releaseEquip!: () => void
  const equipGate = new Promise<void>((resolve) => (releaseEquip = resolve))
  let limited = 0
  hook = async (url) => {
    // The equip answer is held back, and the marble equip is rate-limited twice.
    if (url.endsWith('/shop/equip')) await equipGate
    if (url.endsWith('/shop/equip-marbles') && limited < 2) {
      limited++
      return new Response(JSON.stringify({ error: 'rate_limited' }), {
        status: 429,
        headers: { 'retry-after': '0.05' },
      })
    }
    return null
  }
  for (const id of ['frog_king', 'marbles_neon']) {
    assert.ok(profile.debitGems(itemById(id)!.price))
    profile.grantItem(id)
    net.buy(id)
  }
  profile.equipSkin('frog_king')
  net.equip('frog_king')
  profile.equipMarbleSet('marbles_neon')
  net.equipMarbles('marbles_neon')

  // The two purchases have answered (with profiles taken BEFORE the equips);
  // the screen must still show what the player just chose.
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.equal(profile.getEquippedSkin(), 'frog_king')
  assert.equal(profile.getEquippedMarbleSet(), 'marbles_neon')
  releaseEquip()
  await net.idle()
  hook = null
  assert.equal(limited, 2)

  const server = await serverMe()
  assert.equal(server.equipped.frogSkin, 'frog_king')
  assert.equal(server.equipped.marbleSet, 'marbles_neon')
  expectLocalEquals(server)

  // Level 1 -> level 2: the finish answer must not change the skins.
  await playLevel(1)
  assert.equal(profile.getLevelReached(), 2)
  assert.equal(profile.getEquippedSkin(), 'frog_king')
  assert.equal(profile.getEquippedMarbleSet(), 'marbles_neon')
  await playLevel(2)
  assert.equal(profile.getEquippedSkin(), 'frog_king')
  assert.equal(profile.getEquippedMarbleSet(), 'marbles_neon')
  expectLocalEquals(await serverMe())
})

test('an action the server refuses is rolled back on screen at once (resync)', async () => {
  // Locally "owned" without paying — the server never heard of it.
  profile.grantItem('frog_galaxy')
  profile.equipSkin('frog_galaxy')
  net.equip('frog_galaxy')
  await net.idle()
  assert.equal(profile.getEquippedSkin(), 'frog_king')
  assert.ok(!profile.isOwned('frog_galaxy'))
  expectLocalEquals(await serverMe())
})

test('a lost answer (network error) also ends with the server state', async () => {
  hook = async (url) => {
    if (url.endsWith('/shop/equip')) throw new TypeError('network down')
    return null
  }
  profile.equipSkin(undefined)
  net.equip(undefined)
  await net.idle()
  hook = null
  await net.idle()
  assert.equal(profile.getEquippedSkin(), 'frog_king')
})

test('the account fills up with every kind of state, then issues a login code', async () => {
  net.rename('Ayşe')
  net.buy('aimLine')
  net.buy('startBomb')
  net.claimDaily()
  await net.idle()
  const code = await net.newLoginCode()
  assert.ok(code)
  codeA = code!
  assert.equal(net.loginCodeIssued(), true)
  snapshotA = await serverMe()
  assert.equal(snapshotA.name, 'Ayşe')
  assert.ok(snapshotA.achievements.length > 0)
  assert.ok(Object.keys(snapshotA.levelStars).length >= 2)
  expectLocalEquals(snapshotA)
})

test('second device: login replaces ALL local state, nothing of the guest leaks in', async () => {
  // Device B: another cookie jar and an empty local save, then a guest with its own progress...
  jar = null
  net.setServerModeForTests(true)
  profile.createProfile(profile.GUEST_NAME)
  net.boot()
  await net.idle()
  const guest = await serverMe()
  assert.notEqual(guest.id, idA)
  expectLocalEquals(guest)
  // ...plus local-only junk a guest may carry (offline rules, DevTools edits).
  profile.creditCoins(123_456)
  profile.creditGems(999)
  profile.grantItem('frog_prism')
  profile.equipSkin('frog_prism')
  profile.addItem('extraLife', 7)
  profile.setLevelStars(9, 3)
  profile.setLevelReached(40)
  achievements.replaceAchievements(['fake_one'])

  const events: net.SyncEvent[] = []
  const off = net.onSync((e) => events.push(e))
  assert.equal(await net.login('wrong', 'code'), 'bad')
  assert.equal(profile.getProfile().id, guest.id)
  assert.equal(await net.login(idA.toLowerCase(), codeA.toLowerCase()), 'ok')
  await net.idle()
  off()

  assert.ok(events.some((e) => e.accountChanged && e.changed))
  expectLocalEquals(snapshotA)
  assert.ok(!profile.isOwned('frog_prism'))
  assert.equal(profile.getItemCount('extraLife'), 0)
  assert.equal(profile.getLevelStars(9), 0)
  assert.ok(!achievements.unlockedIds().has('fake_one'))
  assert.equal(profile.getEquippedSkin(), 'frog_king')
  assert.equal(profile.getEquippedMarbleSet(), 'marbles_neon')

  // Requests after the switch act on the logged-in account.
  net.equip(undefined)
  await net.idle()
  assert.equal((await serverMe()).id, idA)
  assert.equal((await serverMe()).equipped.frogSkin, undefined)
  assert.equal(profile.getEquippedSkin(), undefined)
})

test('the guest account that was left is kept, unmerged', async () => {
  const rows = await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM users')
  assert.equal(rows.rows[0].n, 2)
  const a = await pg.query<{ coins: number }>('SELECT coins FROM users WHERE public_id = $1', [idA])
  assert.equal(a.rows[0].coins, snapshotA.coins)
})

test('a 503 (server busy, e.g. replay queue full) is retried after Retry-After, not dropped', async () => {
  let refused = 0
  hook = async (path) => {
    if (path.endsWith('/api/events') && refused === 0) {
      refused++
      return new Response(JSON.stringify({ error: 'busy' }), { status: 503, headers: { 'content-type': 'application/json', 'retry-after': '1' } })
    }
    return null
  }
  try {
    const before = seen.length
    const events = await net.getEvents()
    assert.equal(refused, 1)
    assert.ok(events && typeof events.serverNow === 'number', 'the retried request answered')
    assert.equal(seen.slice(before).filter((s) => s.endsWith('/api/events')).length, 2)
  } finally {
    hook = null
  }
})

test('"switch to a new guest" signs this device out and starts a fresh account', async () => {
  await net.idle()
  const oldCookie = jar!
  const oldId = profile.getProfile().id
  assert.ok(oldId)
  assert.equal(await net.newGuest(), true)
  await net.idle()
  const fresh = await serverMe()
  assert.notEqual(fresh.id, oldId)
  assert.equal(profile.getProfile().id, fresh.id)
  expectLocalEquals(fresh)
  // The old session is gone on the server; the old account itself is kept.
  const res = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: oldCookie } })
  assert.equal(res.statusCode, 401)
  const kept = await pg.query('SELECT 1 FROM users WHERE public_id = $1', [oldId])
  assert.equal(kept.rows.length, 1)
})
