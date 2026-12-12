/**
 * Accounts and money edge cases from the v0.17.0 bug review, against the
 * real API (PGlite + inject) with a fake clock:
 *  - H4 sliding sessions (a daily player is never signed out), POST /session renews;
 *  - M3 account-creation budget (burst per address, per /24 block) and the
 *    one-time, bounded adoption of a device's offline progress;
 *  - M5 legacy (pre-v0.6, hex) player ids log in; the back-fill is collision-safe;
 *  - M2 the ad double applies only to the account's latest paid run, once;
 *  - L3 purchase de-duplication by request id (chest double tap);
 *  - L4 the profile carries the server clock;
 *  - L7 replay failures on our side never reject an honest run.
 */
import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import type { FastifyInstance } from 'fastify'
import { ADOPT_MAX_COINS, ADOPT_MAX_LEVEL, adoptionOf, buildApp, cryptoRandom, normalizePublicId } from '../server/app'
import { migrate, type Db, type Queryable } from '../server/db'
import { blockKey, TokenBuckets } from '../server/limits'
import { ReplayPool, type Replayer } from '../server/replay/pool'
import type { ReplayJob, ReplayOutcome } from '../server/replay/job'
import { BALANCE, itemById } from '../src/core'
import { LOG_LIMITS, SIM_VERSION, encodeLog, toBase64, type RunLog, type SimParams } from '../src/core/sim'
import { HUMAN, playLevel as botPlay } from '../scripts/simBot'

const ORIGIN = 'https://marble.test'
function pgliteDb(pg: PGlite): Db {
  const wrap = (q: { query: PGlite['query'] }): Queryable => ({ query: (sql, params) => q.query(sql, params as unknown[]) as never })
  return { ...wrap(pg), tx: (fn) => pg.transaction((tx) => fn(wrap(tx))), close: () => pg.close() }
}

let pg: PGlite
let app: FastifyInstance
const START = new Date('2026-12-09T10:00:00Z')
let clock = START
const advance = (seconds: number): void => {
  clock = new Date(clock.getTime() + seconds * 1000)
}
const DAY = 86_400
let dice = 0.5
let seed = 1000

const pool = new ReplayPool(1)
let faults: Array<'busy' | 'timeout' | 'crash'> = []
const jobs: ReplayJob[] = []
const replayer: Replayer = {
  run: async (job) => {
    jobs.push(job)
    const fault = faults.shift()
    if (fault) return { ok: false, error: fault, detail: 'injected' } as ReplayOutcome
    return pool.run(job)
  },
  close: () => pool.close(),
}

before(async () => {
  pg = new PGlite()
  await migrate(pgliteDb(pg))
  app = await buildApp(pgliteDb(pg), {
    origin: ORIGIN,
    secureCookies: true,
    trustProxy: true,
    logger: false,
    now: () => clock,
    random: () => dice,
    seed: () => seed++,
    replayer,
  })
})
after(async () => {
  await app.close()
  await pool.close()
})
beforeEach(async () => {
  await pg.exec('TRUNCATE users CASCADE')
  clock = START
  faults = []
  jobs.length = 0
  dice = 0.5
})

let ipSeq = 0
/** A fresh address in its own /24 (the block budget is not what most tests are about). */
const freshIp = (): string => {
  ipSeq++
  return `10.${(ipSeq >> 8) & 255}.${ipSeq & 255}.7`
}
interface Res {
  status: number
  body: Record<string, any>
  setCookie?: string
  headers: Record<string, unknown>
}
async function req(method: string, url: string, cookie?: string, payload?: unknown, ip = freshIp()): Promise<Res> {
  const res = await app.inject({
    method: method as never,
    url,
    payload: payload as never,
    headers: { origin: ORIGIN, 'x-requested-with': 'marble', 'x-forwarded-for': ip, ...(cookie ? { cookie } : {}) },
  })
  const sc = res.headers['set-cookie']
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : {}, setCookie: Array.isArray(sc) ? sc.join('\n') : sc, headers: res.headers }
}
async function newPlayer(payload?: unknown, ip?: string): Promise<{ cookie: string; res: Res }> {
  const res = await req('POST', '/api/session', undefined, payload, ip)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return { cookie: res.setCookie!.split(';')[0], res }
}
const user = async (publicId: string) =>
  (await pg.query<Record<string, any>>('SELECT * FROM users WHERE public_id = $1', [publicId])).rows[0]
const expiresOf = async (): Promise<number> =>
  new Date((await pg.query<{ expires_at: Date }>('SELECT expires_at FROM sessions LIMIT 1')).rows[0].expires_at).getTime()

const botLog = (params: SimParams): RunLog => botPlay(params, HUMAN, 7, LOG_LIMITS.maxTicks).rec.log()
const finishBody = (log: RunLog) => ({ simVersion: SIM_VERSION, log: toBase64(encodeLog(log)) })
/** Opens a level and sends an honest bot run for it; returns the finish answer and run id. */
async function play(cookie: string, level = 1, body: Record<string, unknown> = {}) {
  const start = await req('POST', '/api/runs', cookie, { level, ...body })
  assert.equal(start.status, 200, JSON.stringify(start.body))
  const log = botLog(start.body.params)
  advance(Math.ceil(log.endTick / 60) + 5)
  const finish = await req('POST', `/api/runs/${start.body.runId}/finish`, cookie, finishBody(log))
  return { start, finish, runId: start.body.runId as string, log }
}

// ------------------------------------------------------------ H4

describe('H4 sessions slide: a player who keeps playing is never signed out', () => {
  test('a player who opens the game every 10 days keeps the same account for two years', async () => {
    const { cookie, res } = await newPlayer()
    const id = res.body.profile.id
    for (let d = 10; d <= 730; d += 10) {
      advance(10 * DAY)
      const me = await req('GET', '/api/me', cookie)
      assert.equal(me.status, 200, `signed out after ${d} days`)
      assert.equal(me.body.profile.id, id)
    }
    assert.equal((await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM users')).rows[0].n, 1)
  })

  test('renewal writes at most once a day and re-sends the cookie with a fresh Max-Age', async () => {
    const { cookie } = await newPlayer()
    const created = await expiresOf()
    advance(3600)
    const early = await req('GET', '/api/me', cookie)
    assert.equal(early.setCookie, undefined, 'no renewal within the first day')
    assert.equal(await expiresOf(), created)
    advance(DAY)
    const renewed = await req('GET', '/api/me', cookie)
    assert.match(String(renewed.setCookie), new RegExp(`^${cookie.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')};`))
    assert.match(String(renewed.setCookie), /Max-Age=15552000/)
    assert.match(String(renewed.setCookie), /HttpOnly/i)
    assert.equal(await expiresOf(), clock.getTime() + 180 * DAY * 1000)
    const after = await expiresOf()
    advance(600)
    assert.equal((await req('GET', '/api/me', cookie)).setCookie, undefined)
    assert.equal(await expiresOf(), after, 'one write a day, not one per request')
  })

  test('a session unused for 180 days ends; POST /session renews a valid one', async () => {
    const { cookie, res } = await newPlayer()
    advance(170 * DAY)
    const renew = await req('POST', '/api/session', cookie)
    assert.equal(renew.status, 200)
    assert.equal(renew.body.profile.id, res.body.profile.id, 'renewal, not a new account')
    assert.match(String(renew.setCookie), /Max-Age=15552000/)
    assert.equal(await expiresOf(), clock.getTime() + 180 * DAY * 1000)
    advance(179 * DAY)
    assert.equal((await req('GET', '/api/me', cookie)).status, 200)
    advance(181 * DAY)
    assert.equal((await req('GET', '/api/me', cookie)).status, 401)
  })
})

// ------------------------------------------------------------ M3

describe('M3 account creation: a big burst per address, a budget per block', () => {
  test('30 accounts at once behind one address (a school), then one every two minutes', async () => {
    const ip = '198.51.100.20'
    for (let i = 0; i < 30; i++) assert.equal((await req('POST', '/api/session', undefined, undefined, ip)).status, 200, `account ${i + 1}`)
    const refused = await req('POST', '/api/session', undefined, undefined, ip)
    assert.equal(refused.status, 429)
    assert.equal(refused.body.error, 'account_budget')
    assert.equal(refused.headers['retry-after'], '120')
    advance(121)
    assert.equal((await req('POST', '/api/session', undefined, undefined, ip)).status, 200)
    assert.equal((await req('POST', '/api/session', undefined, undefined, ip)).status, 429)
    // A neighbour address has its own burst.
    assert.equal((await req('POST', '/api/session', undefined, undefined, '198.51.100.21')).status, 200)
  })

  test('rotating addresses inside one /24 hits the block budget', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 125; i++) statuses.push((await req('POST', '/api/session', undefined, undefined, `198.51.77.${i + 1}`)).status)
    assert.deepEqual(statuses.slice(0, 120), Array(120).fill(200))
    assert.ok(statuses.slice(120).every((s) => s === 429))
    assert.equal((await req('POST', '/api/session', undefined, undefined, '198.51.78.1')).status, 200)
  })

  test('renewing an existing session never spends the creation budget', async () => {
    const ip = '198.51.100.40'
    const { cookie } = await newPlayer(undefined, ip)
    for (let i = 0; i < 29; i++) await req('POST', '/api/session', undefined, undefined, ip)
    assert.equal((await req('POST', '/api/session', undefined, undefined, ip)).status, 429)
    assert.equal((await req('POST', '/api/session', cookie, undefined, ip)).status, 200)
  })

  test('token buckets and block keys', () => {
    const b = new TokenBuckets(2, 60)
    assert.ok(b.take('a', 0) && b.take('a', 0))
    assert.equal(b.take('a', 0), false)
    assert.equal(b.retryAfter('a', 0), 60)
    assert.ok(b.take('a', 60_000))
    assert.equal(blockKey('203.0.113.9'), blockKey('203.0.113.200'))
    assert.notEqual(blockKey('203.0.113.9'), blockKey('203.0.114.9'))
    assert.equal(blockKey('2001:db8:5:1::1'), blockKey('2001:db8:5:ffff::9'))
    assert.notEqual(blockKey('2001:db8:5::1'), blockKey('2001:db8:6::1'))
  })
})

describe('M3 a new account adopts the device offline progress once, within bounds', () => {
  const allStars = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [String(i + 1), 3]))
  const clearCoins = (level: number): number => {
    let sum = 0
    for (let l = 1; l < level; l++) sum += BALANCE.economy.clearBase + BALANCE.economy.clearPerLevel * l
    return sum
  }

  test('levels, stars and coins are kept up to the caps; no gems, items, stats or chest/achievement payouts', async () => {
    const { cookie, res } = await newPlayer({ adopt: { name: 'Zeynep', levelReached: 101, levelStars: allStars, coins: 999_999 } })
    const p = res.body.profile
    assert.equal(p.levelReached, ADOPT_MAX_LEVEL)
    assert.equal(p.name, 'Zeynep')
    assert.equal(p.coins, Math.min(ADOPT_MAX_COINS, 2 * clearCoins(ADOPT_MAX_LEVEL)))
    assert.equal(p.gems, 0)
    assert.deepEqual(p.owned, [])
    assert.deepEqual(Object.keys(p.levelStars).map(Number).sort((a, b) => a - b), Array.from({ length: ADOPT_MAX_LEVEL - 1 }, (_, i) => i + 1))
    assert.equal(p.stats.levelsCleared ?? 0, 0)
    assert.deepEqual(p.bestScores, Object.fromEntries(Object.keys(p.levelStars).map((l) => [l, 0])), 'no scores on the boards')
    // The chapter chests and achievements the adopted state satisfies are had, unpaid.
    assert.deepEqual(p.chests, [1, 2])
    const chest = await req('POST', '/api/chapters/1/claim', cookie)
    assert.equal(chest.status, 409)
    assert.ok(p.achievements.length > 0)
    const u = await user(p.id)
    assert.equal(u.coins, p.coins, 'no achievement coins were paid on top')
    assert.equal(u.gems, 0)
    assert.equal(u.adopted_level, ADOPT_MAX_LEVEL)
    // Only once: the next session call on this account changes nothing.
    const again = await req('POST', '/api/session', cookie, { adopt: { levelReached: 101, levelStars: allStars, coins: 999_999 } })
    assert.equal(again.body.profile.coins, p.coins)
  })

  test('the device cannot claim a level it has no stars before; coins follow the adopted levels', async () => {
    const stars = { 1: 3, 2: 2, 3: 1, 4: 1, 5: 2, 9: 3 }
    const { res } = await newPlayer({ adopt: { levelReached: 30, levelStars: stars, coins: 5000 } })
    assert.equal(res.body.profile.levelReached, 6)
    assert.deepEqual(res.body.profile.levelStars, { 1: 3, 2: 2, 3: 1, 4: 1, 5: 2 })
    assert.equal(res.body.profile.coins, 2 * clearCoins(6))
    assert.deepEqual(res.body.profile.chests, [])
    const unit = adoptionOf({ levelReached: 3, levelStars: { 1: 1, 2: 1 }, coins: 7 })
    assert.deepEqual(unit, { level: 3, stars: [[1, 1], [2, 1]], coins: 7, name: '' })
    assert.equal(adoptionOf({ levelReached: 1, coins: 0 }), null)
  })

  test('a malformed adoption does not block the account; it is just not adopted', async () => {
    const { res } = await newPlayer({ adopt: { levelReached: 'lots', coins: -5, gems: 99 } })
    assert.equal(res.body.profile.levelReached, 1)
    assert.equal(res.body.profile.coins, 0)
  })

  test('adopted levels are not replayed clears: the ranked tomb still needs three new ones', async () => {
    const { cookie } = await newPlayer({ adopt: { levelReached: 21, levelStars: allStars, coins: 0 } })
    advance(2 * DAY)
    const info = await req('GET', '/api/tomb', cookie)
    assert.equal(info.body.ranked.eligible, false)
    assert.equal(info.body.ranked.reason, 'progress')
    assert.equal((await req('POST', '/api/runs', cookie, { level: 1, mode: 'tomb' })).status, 403)
  })
})

// ------------------------------------------------------------ M5

describe('M5 legacy (pre-v0.6) player ids', () => {
  test('normalizePublicId accepts the hex form and reads O as 0, I as 1', () => {
    assert.equal(normalizePublicId('MS-0A1B2C3D'), 'MS-0A1B2C3D')
    assert.equal(normalizePublicId('ms-0a1b2c3d'), 'MS-0A1B2C3D')
    assert.equal(normalizePublicId(' 0a1b2c3d '), 'MS-0A1B2C3D')
    assert.equal(normalizePublicId('MS-OA1B2C3D'), 'MS-0A1B2C3D')
    assert.equal(normalizePublicId('MS-0AIB2C3D'), 'MS-0A1B2C3D')
    assert.equal(normalizePublicId('MS-7K3F9QXA'), 'MS-7K3F9QXA')
    assert.equal(normalizePublicId('MS-7K3F9QX'), null)
    assert.equal(normalizePublicId('MS-7K3F9QX!'), null)
  })

  test('10 000 back-filled accounts: unique ids, every one accepted at login', async () => {
    await pg.exec('INSERT INTO users (public_id) SELECT NULL FROM generate_series(1, 10000)')
    await migrate(pgliteDb(pg))
    const { rows } = await pg.query<{ public_id: string }>('SELECT public_id FROM users')
    assert.equal(rows.length, 10_000)
    assert.equal(new Set(rows.map((r) => r.public_id)).size, 10_000)
    let withDigits01 = 0
    for (const { public_id } of rows) {
      assert.match(public_id, /^MS-[0-9A-F]{8}$/)
      assert.equal(normalizePublicId(public_id), public_id, public_id)
      assert.equal(normalizePublicId(public_id.toLowerCase().replace('ms-', '')), public_id)
      if (/[01]/.test(public_id)) withDigits01++
    }
    assert.ok(withDigits01 > 5000, 'the sample has the ids the old validator refused')
  })

  test('a legacy account with 0/1 in its id logs in on another device', async () => {
    const { cookie, res } = await newPlayer()
    await pg.query("UPDATE users SET public_id = 'MS-0A1B2C3D' WHERE public_id = $1", [res.body.profile.id])
    const code = (await req('POST', '/api/account/code', cookie)).body.code
    const login = await req('POST', '/api/session/login', undefined, { id: 'ms-oa1b2c3d', code })
    assert.equal(login.status, 200, JSON.stringify(login.body))
    assert.equal(login.body.profile.id, 'MS-0A1B2C3D')
  })

  test('colliding back-fills and duplicates left by an older migration no longer break boot', async () => {
    // An older back-fill whose unique index failed: duplicate ids, no index.
    await pg.exec('DROP INDEX users_public_id')
    await pg.exec(`INSERT INTO users (public_id, created_at) VALUES
      ('MS-ABCDEF01', '2020-01-01'), ('MS-ABCDEF01', '2020-02-01'), ('MS-ABCDEF01', '2020-03-01')`)
    // A NULL row whose md5 prefix is already taken by another account.
    const { rows } = await pg.query<{ id: string }>('INSERT INTO users (public_id) VALUES (NULL) RETURNING id')
    const md5 = (await pg.query<{ h: string }>("SELECT 'MS-' || upper(substr(md5($1::text), 1, 8)) AS h", [rows[0].id])).rows[0].h
    await pg.query("INSERT INTO users (public_id, created_at) VALUES ($1, '2019-01-01')", [md5])
    await migrate(pgliteDb(pg))
    const all = await pg.query<{ public_id: string; created_at: Date }>('SELECT public_id, created_at FROM users ORDER BY created_at')
    assert.equal(new Set(all.rows.map((r) => r.public_id)).size, all.rows.length)
    // The oldest holder keeps its id; the others got stable alternatives.
    assert.equal(all.rows.find((r) => new Date(r.created_at).toISOString().startsWith('2020-01-01'))!.public_id, 'MS-ABCDEF01')
    const nulled = (await pg.query<{ public_id: string }>('SELECT public_id FROM users WHERE id = $1', [rows[0].id])).rows[0].public_id
    assert.notEqual(nulled, md5)
    assert.match(nulled, /^MS-[0-9A-F]{8}$/)
    // Idempotent, and the unique index is back.
    await migrate(pgliteDb(pg))
    await assert.rejects(pg.query("INSERT INTO users (public_id) VALUES ('MS-ABCDEF01')"))
  })
})

// ------------------------------------------------------------ M2 / L6

describe('M2 the ad double: only the latest paid run, exactly once', () => {
  test('a newer run (even one never finished) closes the double of the older one', async () => {
    const { cookie } = await newPlayer()
    const l1 = await play(cookie, 1)
    assert.ok(l1.finish.body.coinsEarned > 0)
    // The next level gets a ticket that is never finished (or no ticket at all).
    assert.equal((await req('POST', '/api/runs', cookie, { level: 2 })).status, 200)
    const late = await req('POST', `/api/runs/${l1.runId}/double`, cookie)
    assert.equal(late.status, 409)
    assert.equal((await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM ad_rewards')).rows[0].n, 0)
  })

  test('the latest paid run doubles once, even with parallel taps', async () => {
    const { cookie, res } = await newPlayer()
    const run = await play(cookie, 1)
    const paid = run.finish.body.coinsEarned as number
    const before = (await user(res.body.profile.id)).coins
    const taps = await Promise.all([1, 2, 3].map(() => req('POST', `/api/runs/${run.runId}/double`, cookie)))
    assert.deepEqual(taps.map((t) => t.status).sort(), [200, 409, 409])
    assert.equal((await user(res.body.profile.id)).coins, before + paid * (BALANCE.economy.rewardedMultiplier - 1))
  })

  test('a run the server paid 0 is not doubled and does not spend an ad of the day', async () => {
    const { cookie } = await newPlayer()
    const start = await req('POST', '/api/runs', cookie, { level: 1 })
    advance(60)
    const idle = { simVersion: SIM_VERSION, endTick: 60, finalHash: 0, records: [], checkpoints: [] }
    const fin = await req('POST', `/api/runs/${start.body.runId}/finish`, cookie, finishBody(idle))
    assert.equal(fin.body.coinsEarned, 0)
    assert.equal((await req('POST', `/api/runs/${start.body.runId}/double`, cookie)).status, 409)
    assert.equal((await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM ad_rewards')).rows[0].n, 0)
  })
})

// ------------------------------------------------------------ L3

describe('L3 purchases carry a request id: a repeat is answered, not charged', () => {
  test('a double-tapped chest (same request id, in parallel) is bought once', async () => {
    const { cookie, res } = await newPlayer()
    await pg.query('UPDATE users SET coins = 100000 WHERE public_id = $1', [res.body.profile.id])
    const requestId = '6f1c1f9e-3c8b-4c55-9e57-6f1f5e2b8a11'
    const price = itemById('chest_scarab')!.price
    const [a, b] = await Promise.all([1, 2].map(() => req('POST', '/api/shop/buy', cookie, { itemId: 'chest_scarab', requestId })))
    assert.equal(a.status, 200)
    assert.equal(b.status, 200)
    assert.equal(a.body.prize, b.body.prize)
    assert.ok(a.body.repeated || b.body.repeated)
    const u = await user(res.body.profile.id)
    assert.equal(u.coins, 100000 - price)
    assert.equal(u.owned.length, 1)
    // A new intent (new id) is a new purchase.
    const c = await req('POST', '/api/shop/buy', cookie, { itemId: 'chest_scarab', requestId: '0d7a6e0b-8f4a-4f7e-a4a5-3e3a1c2b9d10' })
    assert.equal(c.status, 200)
    assert.equal((await user(res.body.profile.id)).coins, 100000 - 2 * price)
  })

  test('request ids are per account and must be UUIDs', async () => {
    const a = await newPlayer()
    const b = await newPlayer()
    for (const p of [a, b]) await pg.query('UPDATE users SET coins = 1000 WHERE public_id = $1', [p.res.body.profile.id])
    const requestId = '6f1c1f9e-3c8b-4c55-9e57-6f1f5e2b8a11'
    assert.equal((await req('POST', '/api/shop/buy', a.cookie, { itemId: 'startBomb', requestId })).status, 200)
    const other = await req('POST', '/api/shop/buy', b.cookie, { itemId: 'startBomb', requestId })
    assert.equal(other.status, 200)
    assert.equal(other.body.repeated, undefined, "another account's id is not a repeat")
    assert.equal((await req('POST', '/api/shop/buy', a.cookie, { itemId: 'startBomb', requestId: 'x' })).status, 400)
  })
})

// ------------------------------------------------------------ L4

test('L4 every profile carries the server clock (the client follows its UTC day)', async () => {
  clock = new Date('2026-12-12T22:30:00Z')
  const { res } = await newPlayer()
  assert.equal(res.body.profile.serverNow, clock.getTime())
  assert.equal(res.body.profile.missions.day, '2026-12-12')
})

// ------------------------------------------------------------ L7

describe('L7 replay failures on our side never reject an honest run', () => {
  test('a full queue does not count as a try; two timeouts and a crash defer; the background replay pays', async () => {
    const { cookie, res } = await newPlayer()
    const start = await req('POST', '/api/runs', cookie, { level: 1 })
    const log = botLog(start.body.params)
    advance(Math.ceil(log.endTick / 60) + 5)
    const send = () => req('POST', `/api/runs/${start.body.runId}/finish`, cookie, finishBody(log))
    faults = ['busy', 'busy', 'busy', 'busy', 'busy']
    for (let i = 0; i < 5; i++) assert.equal((await send()).status, 503)
    faults = ['timeout', 'crash', 'timeout']
    assert.equal((await send()).status, 503)
    assert.equal((await send()).status, 503)
    const third = await send()
    assert.equal(third.status, 202)
    assert.deepEqual([third.body.accepted, third.body.pending], [false, true])
    const coins = (await user(res.body.profile.id)).coins
    // The next minute's background pass replays it with the long timeout and pays it.
    advance(60)
    assert.equal(await app.verifyDeferred(), 1)
    assert.equal(jobs.at(-1)!.timeoutMs, 30_000)
    const run = (await pg.query<{ status: string; coins_paid: number; deferred_log: unknown }>('SELECT status, coins_paid, deferred_log FROM runs WHERE id = $1', [start.body.runId])).rows[0]
    assert.equal(run.status, 'done')
    assert.ok(run.coins_paid > 0)
    assert.equal(run.deferred_log, null)
    // The run's coins (plus any achievement it completed).
    assert.ok((await user(res.body.profile.id)).coins >= coins + run.coins_paid)
    assert.equal((await user(res.body.profile.id)).level_reached, 2)
    assert.equal(await app.verifyDeferred(), 0, 'nothing left')
  })

  test('a deferred ranked tomb run keeps its attempt and lands on the board', async () => {
    const { cookie, res } = await newPlayer()
    await pg.query("UPDATE users SET created_at = '2026-01-01', level_reached = 4 WHERE public_id = $1", [res.body.profile.id])
    const start = await req('POST', '/api/runs', cookie, { level: 1, mode: 'tomb' })
    assert.equal(start.status, 200)
    const log = botLog(start.body.params)
    advance(Math.ceil(log.endTick / 60) + 5)
    faults = ['timeout', 'timeout', 'timeout']
    for (let i = 0; i < 2; i++) assert.equal((await req('POST', `/api/runs/${start.body.runId}/finish`, cookie, finishBody(log))).status, 503)
    assert.equal((await req('POST', `/api/runs/${start.body.runId}/finish`, cookie, finishBody(log))).status, 202)
    // Busy pool in the background pass: left for the next round, not lost.
    faults = ['busy']
    assert.equal(await app.verifyDeferred(), 0)
    assert.equal(await app.verifyDeferred(), 1)
    const entry = (await pg.query<{ status: string }>('SELECT status FROM tomb_entries WHERE run_id = $1', [start.body.runId])).rows[0]
    assert.equal(entry.status, 'done')
  })

  test('the player can start the next level while a run is deferred', async () => {
    const { cookie } = await newPlayer()
    const start = await req('POST', '/api/runs', cookie, { level: 1 })
    const log = botLog(start.body.params)
    advance(Math.ceil(log.endTick / 60) + 5)
    faults = ['timeout', 'timeout', 'timeout']
    for (let i = 0; i < 3; i++) await req('POST', `/api/runs/${start.body.runId}/finish`, cookie, finishBody(log))
    assert.equal((await req('POST', '/api/runs', cookie, { level: 1 })).status, 200)
    assert.equal(await app.verifyDeferred(), 1)
    assert.equal((await pg.query<{ status: string }>('SELECT status FROM runs WHERE id = $1', [start.body.runId])).rows[0].status, 'done')
  })
})

test('the production chest dice (CSPRNG) works and is uniform in [0, 1)', () => {
  let min = 1
  let max = 0
  for (let i = 0; i < 2000; i++) {
    const x = cryptoRandom()
    assert.ok(x >= 0 && x < 1)
    min = Math.min(min, x)
    max = Math.max(max, x)
  }
  assert.ok(min < 0.01 && max > 0.99)
})
