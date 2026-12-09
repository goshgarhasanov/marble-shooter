/**
 * Red-team suite for the API: every test is a cheat or attack attempt that
 * must fail, run against real Postgres (PGlite) through the real HTTP stack.
 */
import { before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../server/app'
import { migrate, type Db, type Queryable } from '../server/db'
import { feedSeconds, maxCoins } from '../server/validate'
import { BALANCE, levelSpec } from '../src/core'

const ORIGIN = 'https://marble.test'

function pgliteDb(pg: PGlite): Db {
  const wrap = (q: { query: PGlite['query'] }): Queryable => ({
    query: (sql, params) => q.query(sql, params as unknown[]) as never,
  })
  return {
    ...wrap(pg),
    tx: (fn) => pg.transaction((tx) => fn(wrap(tx))),
    close: () => pg.close(),
  }
}

let pg: PGlite
let db: Db
let app: FastifyInstance
let clock = new Date('2026-12-09T10:00:00Z')
const advance = (seconds: number): void => {
  clock = new Date(clock.getTime() + seconds * 1000)
}

before(async () => {
  pg = new PGlite()
  db = pgliteDb(pg)
  await migrate(db)
  app = await buildApp(db, { origin: ORIGIN, secureCookies: true, trustProxy: true, logger: false, now: () => clock })
})

beforeEach(async () => {
  await pg.exec('TRUNCATE users CASCADE')
  clock = new Date('2026-12-09T10:00:00Z')
})

// ------------------------------------------------------------ helpers

interface Res {
  status: number
  body: Record<string, any>
}

function client(cookie?: string) {
  const call = async (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown, headers: Record<string, string> = {}): Promise<Res> => {
    const res = await app.inject({
      method,
      url,
      payload: payload as never,
      headers: {
        origin: ORIGIN,
        'x-requested-with': 'marble',
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
    })
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : {} }
  }
  return { call, cookie }
}

async function newPlayer() {
  const res = await app.inject({
    method: 'POST',
    url: '/api/session',
    headers: { origin: ORIGIN, 'x-requested-with': 'marble', 'x-forwarded-for': `10.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}` },
  })
  assert.equal(res.statusCode, 200)
  const set = res.headers['set-cookie'] as string
  assert.match(set, /HttpOnly/i)
  assert.match(set, /Secure/i)
  assert.match(set, /SameSite=Strict/i)
  return client(set.split(';')[0])
}

const coins = async (): Promise<number> => (await pg.query<{ coins: number }>('SELECT coins FROM users LIMIT 1')).rows[0].coins
const setCoins = (n: number) => pg.query('UPDATE users SET coins = $1', [n])
const setReached = (n: number) => pg.query('UPDATE users SET level_reached = $1', [n])

/** A plausible honest result for `level` after `seconds` of play. */
function honest(level: number, seconds: number, over: Record<string, unknown> = {}) {
  const spec = levelSpec(level)
  return {
    cleared: true,
    levelScore: spec.meterTarget,
    shots: 40,
    ballsPopped: spec.balls,
    longestCombo: 3,
    longestStreak: 6,
    powerUpsUsed: 1,
    coinsCollected: Math.min(1, maxCoins(seconds)),
    gapShots: 1,
    durationMs: Math.round(seconds * 1000) - 500,
    ...over,
  }
}

async function playLevel(p: ReturnType<typeof client>, level: number, seconds: number, over: Record<string, unknown> = {}) {
  const start = await p.call('POST', '/api/runs', { level })
  assert.equal(start.status, 200, JSON.stringify(start.body))
  advance(seconds)
  return p.call('POST', `/api/runs/${start.body.runId}/finish`, honest(level, seconds, over))
}

// ------------------------------------------------------------ tests

describe('honest play still works', () => {
  test('clear level 1, coins and progress granted by the server', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, 60)
    assert.equal(res.status, 200)
    assert.equal(res.body.accepted, true)
    assert.equal(res.body.profile.levelReached, 2)
    const { clearBase, clearPerLevel, coinPerPickup } = BALANCE.economy
    assert.ok(res.body.profile.coins >= clearBase + clearPerLevel + coinPerPickup)
  })

  test('fastest honest clear of every 10th level is accepted', async () => {
    for (const level of [1, 10, 20, 50, 75, 100]) {
      await pg.exec('TRUNCATE users CASCADE')
      const p = await newPlayer()
      await setReached(level)
      // Meter-filled clear: no feed-time requirement, needs only a short time.
      const res = await playLevel(p, level, 30)
      assert.equal(res.body.accepted, true, `level ${level}`)
    }
  })
})

describe('authentication and CSRF', () => {
  test('no cookie → 401', async () => {
    const res = await client().call('GET', '/api/me')
    assert.equal(res.status, 401)
  })

  test('forged / random session token → 401', async () => {
    const res = await client('ms_sid=' + 'A'.repeat(43)).call('GET', '/api/me')
    assert.equal(res.status, 401)
  })

  test('oversized token is not even hashed', async () => {
    const res = await client('ms_sid=' + 'A'.repeat(5000)).call('GET', '/api/me')
    assert.equal(res.status, 401)
  })

  test('session token is stored hashed, never in clear', async () => {
    const p = await newPlayer()
    const token = p.cookie!.split('=')[1]
    const rows = await pg.query<{ token_hash: Uint8Array }>('SELECT token_hash FROM sessions')
    assert.equal(rows.rows.length, 1)
    assert.ok(!Buffer.from(rows.rows[0].token_hash).toString('utf8').includes(token))
    assert.equal(rows.rows[0].token_hash.length, 32)
  })

  test('cross-site POST (wrong Origin) is refused', async () => {
    const p = await newPlayer()
    const res = await p.call('POST', '/api/daily/claim', {}, { origin: 'https://evil.example' })
    assert.equal(res.status, 403)
  })

  test('POST without the custom header is refused', async () => {
    const p = await newPlayer()
    const res = await p.call('POST', '/api/daily/claim', {}, { 'x-requested-with': 'XMLHttpRequest' })
    assert.equal(res.status, 403)
  })

  test('logout kills the session server-side', async () => {
    const p = await newPlayer()
    await p.call('POST', '/api/session/logout', {})
    const res = await p.call('GET', '/api/me')
    assert.equal(res.status, 401)
  })

  test('expired session is rejected', async () => {
    const p = await newPlayer()
    advance(181 * 86_400)
    const res = await p.call('GET', '/api/me')
    assert.equal(res.status, 401)
  })

  test('banned account cannot play', async () => {
    const p = await newPlayer()
    await pg.query('UPDATE users SET banned = true')
    const res = await p.call('POST', '/api/runs', { level: 1 })
    assert.equal(res.status, 403)
  })
})

describe('input attacks', () => {
  test('unknown fields (mass assignment) are rejected', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(60)
    const res = await p.call('POST', `/api/runs/${start.body.runId}/finish`, { ...honest(1, 60), coins: 99999 })
    assert.equal(res.status, 400)
    const res2 = await p.call('POST', '/api/runs', { level: 1, coins: 5 })
    assert.equal(res2.status, 400)
  })

  test('negative, fractional, huge and wrong-typed numbers are rejected', async () => {
    const p = await newPlayer()
    for (const bad of [{ shots: -1 }, { shots: 1.5 }, { levelScore: 1e12 }, { shots: '10' }, { shots: null }, { cleared: 'yes' }]) {
      const start = await p.call('POST', '/api/runs', { level: 1 })
      advance(60)
      const res = await p.call('POST', `/api/runs/${start.body.runId}/finish`, { ...honest(1, 60), ...bad })
      assert.equal(res.status, 400, JSON.stringify(bad))
    }
  })

  test('SQL injection in every string input is inert', async () => {
    const p = await newPlayer()
    const evil = "x'); DROP TABLE users; --"
    assert.equal((await p.call('POST', '/api/shop/buy', { itemId: evil })).status, 404)
    assert.equal((await p.call('PUT', '/api/me/name', { name: evil })).status, 400)
    assert.equal((await p.call('POST', `/api/runs/${encodeURIComponent(evil)}/finish`, honest(1, 60))).status, 400)
    assert.equal((await p.call('GET', `/api/leaderboard/${encodeURIComponent('1 OR 1=1')}`)).status, 400)
    assert.equal((await pg.query('SELECT count(*)::int AS n FROM users')).rows.length, 1)
  })

  test('prototype pollution payload is rejected', async () => {
    const p = await newPlayer()
    const res = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload: '{"level":1,"__proto__":{"admin":true}}',
      headers: { origin: ORIGIN, 'x-requested-with': 'marble', cookie: p.cookie!, 'content-type': 'application/json' },
    })
    assert.equal(res.statusCode, 400)
    assert.equal(({} as Record<string, unknown>).admin, undefined)
  })

  test('oversized body is rejected', async () => {
    const p = await newPlayer()
    const res = await p.call('PUT', '/api/me/name', { name: 'a'.repeat(100_000) })
    assert.equal(res.status, 413)
  })

  test('names: no markup, no control characters', async () => {
    const p = await newPlayer()
    for (const name of ['<script>x</script>', 'a‮b', 'a\nb', 'x', 'a'.repeat(17)]) {
      assert.equal((await p.call('PUT', '/api/me/name', { name })).status, 400, name)
    }
    assert.equal((await p.call('PUT', '/api/me/name', { name: 'Gülnar_07' })).status, 200)
  })

  test('errors never leak internals', async () => {
    const p = await newPlayer()
    const res = await p.call('POST', '/api/runs', { level: 'x' })
    assert.deepEqual(res.body, { error: 'bad_request' })
  })
})

describe('progress cheats', () => {
  test('cannot start a locked level', async () => {
    const p = await newPlayer()
    const res = await p.call('POST', '/api/runs', { level: 50 })
    assert.equal(res.status, 403)
  })

  test('cannot finish a run twice (replay)', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(60)
    const a = await p.call('POST', `/api/runs/${start.body.runId}/finish`, honest(1, 60))
    const b = await p.call('POST', `/api/runs/${start.body.runId}/finish`, honest(1, 60))
    assert.equal(a.status, 200)
    assert.equal(b.status, 409)
  })

  test('cannot finish someone else’s run (BOLA)', async () => {
    const victim = await newPlayer()
    const start = await victim.call('POST', '/api/runs', { level: 1 })
    const thief = await newPlayer()
    advance(60)
    const res = await thief.call('POST', `/api/runs/${start.body.runId}/finish`, honest(1, 60))
    assert.equal(res.status, 409)
  })

  test('a new run voids the old ticket', async () => {
    const p = await newPlayer()
    const first = await p.call('POST', '/api/runs', { level: 1 })
    await p.call('POST', '/api/runs', { level: 1 })
    advance(60)
    const res = await p.call('POST', `/api/runs/${first.body.runId}/finish`, honest(1, 60))
    assert.equal(res.status, 409)
  })

  test('parallel run starts cannot create two live tickets', async () => {
    const p = await newPlayer()
    await Promise.all(Array.from({ length: 8 }, () => p.call('POST', '/api/runs', { level: 1 })))
    const open = await pg.query<{ n: number }>("SELECT count(*)::int AS n FROM runs WHERE status = 'open'")
    assert.equal(open.rows[0].n, 1)
  })

  test('instant clear is rejected and raises suspicion', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, 2)
    assert.equal(res.body.accepted, false)
    assert.equal(res.body.profile.levelReached, 1)
    const s = await pg.query<{ suspicion: number }>('SELECT suspicion FROM users')
    assert.equal(s.rows[0].suspicion, 1)
  })

  test('clear without filling the meter needs the full feed time', async () => {
    const p = await newPlayer()
    await setReached(100)
    const early = await playLevel(p, 100, feedSeconds(100) - 5, { levelScore: 2000 })
    assert.equal(early.body.accepted, false)
    const late = await playLevel(p, 100, feedSeconds(100) + 5, { levelScore: 2000 })
    assert.equal(late.body.accepted, true)
  })

  test('client-claimed duration longer than server time is rejected', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, 60, { durationMs: 3_600_000 })
    assert.equal(res.body.accepted, false)
  })

  test('expired ticket cannot be finished', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(3 * 3600)
    const res = await p.call('POST', `/api/runs/${start.body.runId}/finish`, honest(1, 60))
    assert.equal(res.status, 409)
  })

  test('cleared flag cannot skip beyond the next level', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, 60)
    assert.equal(res.body.profile.levelReached, 2)
  })
})

describe('score and counter cheats', () => {
  const cases: Array<[string, Record<string, unknown>]> = [
    ['huge score', { levelScore: 9_000_000 }],
    ['more pops than marbles', { ballsPopped: 5000 }],
    ['inhuman fire rate', { shots: 5000 }],
    ['streak longer than shots', { longestStreak: 41 }],
    ['combo impossible', { longestCombo: 400 }],
    ['coin pickups beyond spawn rate', { coinsCollected: 50 }],
    ['more gap shots than shots', { gapShots: 41 }],
    ['power-up spam', { powerUpsUsed: 500 }],
  ]
  for (const [name, over] of cases) {
    test(`${name} → rejected, no reward`, async () => {
      const p = await newPlayer()
      const before = await coins()
      const res = await playLevel(p, 1, 60, over)
      assert.equal(res.body.accepted, false)
      assert.equal(await coins(), before)
    })
  }

  test('score inflated through counters is still capped by time', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, 12, {
      levelScore: 60_000,
      shots: 100,
      ballsPopped: 160,
      longestCombo: 12,
      longestStreak: 100,
    })
    assert.equal(res.body.accepted, false)
  })

  test('leaderboard hides flagged accounts', async () => {
    const p = await newPlayer()
    await p.call('PUT', '/api/me/name', { name: 'Cheater' })
    await playLevel(p, 1, 60)
    await pg.query('UPDATE users SET suspicion = 5')
    const res = await client().call('GET', '/api/leaderboard/1')
    assert.equal(res.body.top.length, 0)
  })
})

describe('economy cheats', () => {
  test('cannot buy without coins; balance never goes negative', async () => {
    const p = await newPlayer()
    const res = await p.call('POST', '/api/shop/buy', { itemId: 'skinFrost' })
    assert.equal(res.status, 402)
    assert.equal(await coins(), 0)
  })

  test('parallel purchases cannot overspend (double spend)', async () => {
    const p = await newPlayer()
    await setCoins(BALANCE.economy.prices.aimLine * 3)
    const results = await Promise.all(
      Array.from({ length: 10 }, () => p.call('POST', '/api/shop/buy', { itemId: 'aimLine' })),
    )
    assert.equal(results.filter((r) => r.status === 200).length, 3)
    assert.equal(await coins(), 0)
    const inv = await pg.query<{ inventory: Record<string, number> }>('SELECT inventory FROM users')
    assert.equal(inv.rows[0].inventory.aimLine, 3)
  })

  test('parallel skin purchases charge once', async () => {
    const p = await newPlayer()
    await setCoins(10_000)
    await Promise.all(Array.from({ length: 6 }, () => p.call('POST', '/api/shop/buy', { itemId: 'skinGold' })))
    assert.equal(await coins(), 10_000 - BALANCE.economy.prices.skinGold)
  })

  test('cannot equip an unowned skin', async () => {
    const p = await newPlayer()
    const res = await p.call('POST', '/api/shop/equip', { itemId: 'skinGold' })
    assert.equal(res.status, 403)
  })

  test('cannot use boosters you do not have', async () => {
    const p = await newPlayer()
    const res = await p.call('POST', '/api/runs', { level: 1, boosters: ['startBomb', 'extraLife'] })
    assert.deepEqual(res.body.boosters, [])
  })

  test('a booster is consumed exactly once', async () => {
    const p = await newPlayer()
    await pg.query(`UPDATE users SET inventory = '{"startBomb":1}'`)
    const all = await Promise.all(
      Array.from({ length: 5 }, () => p.call('POST', '/api/runs', { level: 1, boosters: ['startBomb'] })),
    )
    const granted = all.filter((r) => r.body.boosters?.includes('startBomb')).length
    assert.equal(granted, 1)
  })

  test('daily reward: once per day, even in parallel', async () => {
    const p = await newPlayer()
    const all = await Promise.all(Array.from({ length: 8 }, () => p.call('POST', '/api/daily/claim', {})))
    assert.equal(all.filter((r) => r.status === 200).length, 1)
    advance(86_400)
    assert.equal((await p.call('POST', '/api/daily/claim', {})).status, 200)
  })

  test('mission reward only when complete, only once', async () => {
    const p = await newPlayer()
    const early = await p.call('POST', '/api/missions/0/claim', {})
    assert.equal(early.status, 409)
    await pg.query(`UPDATE missions SET state = jsonb_set(state, '{0,progress}', state->0->'target')`)
    const all = await Promise.all(Array.from({ length: 6 }, () => p.call('POST', '/api/missions/0/claim', {})))
    assert.equal(all.filter((r) => r.status === 200).length, 1)
  })

  test('finishing a run while claiming cannot resurrect a claimed mission', async () => {
    const p = await newPlayer()
    await pg.query(`UPDATE missions SET state = jsonb_set(state, '{0,progress}', state->0->'target')`)
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(60)
    await Promise.all([
      p.call('POST', `/api/runs/${start.body.runId}/finish`, honest(1, 60)),
      p.call('POST', '/api/missions/0/claim', {}),
    ])
    const again = await p.call('POST', '/api/missions/0/claim', {})
    assert.equal(again.status, 409)
    const state = await pg.query<{ state: Array<{ claimed: boolean }> }>('SELECT state FROM missions')
    assert.equal(state.rows[0].state[0].claimed, true)
  })

  test('mission index out of range', async () => {
    const p = await newPlayer()
    assert.equal((await p.call('POST', '/api/missions/7/claim', {})).status, 409)
    assert.equal((await p.call('POST', '/api/missions/-1/claim', {})).status, 400)
  })

  test('all-done bonus requires every mission claimed, pays once', async () => {
    const p = await newPlayer()
    assert.equal((await p.call('POST', '/api/missions/bonus', {})).status, 409)
    await pg.query(`UPDATE missions SET state = (SELECT jsonb_agg(m || '{"claimed":true}') FROM jsonb_array_elements(state) m)`)
    const all = await Promise.all(Array.from({ length: 4 }, () => p.call('POST', '/api/missions/bonus', {})))
    assert.equal(all.filter((r) => r.status === 200).length, 1)
  })

  test('ad double: once per run, only own run, only recently, daily cap', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(60)
    await p.call('POST', `/api/runs/${start.body.runId}/finish`, honest(1, 60))
    const thief = await newPlayer()
    assert.equal((await thief.call('POST', `/api/runs/${start.body.runId}/double`, {})).status, 409)
    const twice = await Promise.all([1, 2, 3].map(() => p.call('POST', `/api/runs/${start.body.runId}/double`, {})))
    assert.equal(twice.filter((r) => r.status === 200).length, 1)

    const s2 = await p.call('POST', '/api/runs', { level: 1 })
    advance(60)
    await p.call('POST', `/api/runs/${s2.body.runId}/finish`, honest(1, 60))
    advance(11 * 60)
    assert.equal((await p.call('POST', `/api/runs/${s2.body.runId}/double`, {})).status, 409)
  })

  test('rejected run cannot be doubled', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(2)
    await p.call('POST', `/api/runs/${start.body.runId}/finish`, honest(1, 2))
    assert.equal((await p.call('POST', `/api/runs/${start.body.runId}/double`, {})).status, 409)
  })
})

describe('premium economy', () => {
  const gems = async (): Promise<number> => (await pg.query<{ gems: number }>('SELECT gems FROM users LIMIT 1')).rows[0].gems

  test('every player gets a public id', async () => {
    const p = await newPlayer()
    const me = await p.call('GET', '/api/me')
    assert.match(me.body.profile.id, /^MS-[2-9A-HJ-NP-Z]{8}$/)
  })

  test('premium items need gems, not coins', async () => {
    const p = await newPlayer()
    await setCoins(1_000_000)
    const res = await p.call('POST', '/api/shop/buy', { itemId: 'frog_king' })
    assert.equal(res.status, 402)
    assert.equal(res.body.error, 'not_enough_gems')
    assert.equal(await coins(), 1_000_000)
  })

  test('parallel premium purchases charge gems once', async () => {
    const p = await newPlayer()
    await pg.query('UPDATE users SET gems = 100')
    await Promise.all(Array.from({ length: 6 }, () => p.call('POST', '/api/shop/buy', { itemId: 'frog_king' })))
    assert.equal(await gems(), 100 - BALANCE.economy.gemPrices.frogKing)
  })

  test('cannot equip unowned or wrong-kind items', async () => {
    const p = await newPlayer()
    assert.equal((await p.call('POST', '/api/shop/equip-marbles', { itemId: 'marbles_neon' })).status, 403)
    await pg.query(`UPDATE users SET gems = 100`)
    await p.call('POST', '/api/shop/buy', { itemId: 'marbles_neon' })
    assert.equal((await p.call('POST', '/api/shop/equip', { itemId: 'marbles_neon' })).status, 403)
    const ok = await p.call('POST', '/api/shop/equip-marbles', { itemId: 'marbles_neon' })
    assert.equal(ok.body.profile.equipped.marbleSet, 'marbles_neon')
  })

  test('first 3-star clear pays a gem exactly once', async () => {
    const p = await newPlayer()
    const three = { shots: 10, longestStreak: 5, gapShots: 1 }
    const a = await playLevel(p, 1, 60, three)
    assert.equal(a.body.stars, 3)
    const after = await gems()
    assert.ok(after >= 1)
    await playLevel(p, 1, 60, three)
    // A replay adds no star gem (achievements may still add their own).
    const ach = (await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM achievements')).rows[0].n
    assert.equal(await gems(), 1 + ach)
  })
})

describe('farming', () => {
  test('coins from replaying levels are capped per day', async () => {
    const p = await newPlayer()
    // Pretend the account already earned close to the cap today.
    const uid = (await pg.query<{ id: string }>('SELECT id FROM users')).rows[0].id
    await pg.query(
      `INSERT INTO runs (user_id, level, seed, status, started_at, finished_at, coins_paid)
       VALUES ($1, 1, 1, 'done', $2, $2, 5995)`,
      [uid, clock],
    )
    const before = await coins()
    const res = await playLevel(p, 1, 60)
    assert.equal(res.body.accepted, true)
    assert.equal(res.body.coinsEarned, 5)
    const again = await playLevel(p, 1, 60)
    assert.equal(again.body.coinsEarned, 0)
    assert.ok((await coins()) - before <= 5 + 200) // achievements may still pay
  })

  test('the cap resets the next UTC day', async () => {
    const p = await newPlayer()
    const uid = (await pg.query<{ id: string }>('SELECT id FROM users')).rows[0].id
    await pg.query(
      `INSERT INTO runs (user_id, level, seed, status, started_at, finished_at, coins_paid)
       VALUES ($1, 1, 1, 'done', $2, $2, 6000)`,
      [uid, clock],
    )
    advance(86_400)
    const res = await playLevel(p, 1, 60)
    assert.ok(res.body.coinsEarned > 0)
  })

  test('3 stars cannot be forged with a 1-shot claim', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, 60, { shots: 1, longestStreak: 1, gapShots: 0 })
    assert.equal(res.body.accepted, false)
  })
})

describe('abuse limits', () => {
  test('account creation is rate-limited per IP', async () => {
    let limited = false
    for (let i = 0; i < 15; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/session',
        headers: { origin: ORIGIN, 'x-requested-with': 'marble', 'x-forwarded-for': '203.0.113.9' },
      })
      if (res.statusCode === 429) limited = true
    }
    assert.ok(limited)
  })

  test('security headers on every response', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' })
    assert.equal(res.headers['x-content-type-options'], 'nosniff')
    assert.match(String(res.headers['content-security-policy']), /default-src 'none'/)
    assert.ok(res.headers['strict-transport-security'])
    assert.equal(res.headers['x-powered-by'], undefined)
  })
})
