/**
 * Red-team suite for the API: every test is a cheat or attack attempt that
 * must fail, run against real Postgres (PGlite) through the real HTTP stack.
 */
import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../server/app'
import { migrate, type Db, type Queryable } from '../server/db'
import { BALANCE, FULL_CATALOG, MECHANIC_INTRO, RULES, chestOf, levelSpec, fallbackGems, itemById, starsFor } from '../src/core'
import { TOMB_ROW, shiftDay, tombDayOf, tombHero, tombLevel, tombParams } from '../src/core'
import { tombSeed } from '../server/tomb'
import { publicTombSeed } from '../src/core'
import { EVENT_ITEM_IDS, eventById, runTokens, tokenMultiplier } from '../src/core/events'
import { LOG_LIMITS, SIM_VERSION, decodeLog, fromBase64, replay, encodeLog, toBase64, type RunLog, type SimParams } from '../src/core/sim'
import { HUMAN, PERFECT, playLevel as botPlay, type BotSkill } from '../scripts/simBot'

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
/** Chest dice; tests may pin it. Reset to Math.random before each test. */
let dice: () => number = Math.random
/** Run seeds: fixed per test so bot runs are reproducible. */
let nextSeed = 1000
const advance = (seconds: number): void => {
  clock = new Date(clock.getTime() + seconds * 1000)
}

before(async () => {
  pg = new PGlite()
  db = pgliteDb(pg)
  await migrate(db)
  app = await buildApp(db, { origin: ORIGIN, secureCookies: true, trustProxy: true, logger: false, now: () => clock, random: () => dice(), seed: () => nextSeed++ })
})

after(async () => {
  await app.close()
})

beforeEach(async () => {
  await pg.exec('TRUNCATE users CASCADE')
  clock = new Date('2026-12-09T10:00:00Z')
  dice = Math.random
  nextSeed = 1000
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

const newPlayerBase = (): ReturnType<typeof newPlayer> => newPlayer()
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

/** A bot's honest input log for the ticket's parameters. */
function botLog(params: SimParams, skill: BotSkill = PERFECT, botSeed = 7): RunLog {
  return botPlay(params, skill, botSeed, LOG_LIMITS.maxTicks).rec.log()
}

/** The finish request for a log. */
function finishBody(log: RunLog, extra: Record<string, unknown> = {}) {
  return { simVersion: SIM_VERSION, log: toBase64(encodeLog(log)), ...extra }
}

/** A short, valid log (a few idle ticks): enough to exercise the route. */
const idleLog = (): RunLog => ({ simVersion: SIM_VERSION, endTick: 60, finalHash: 0, records: [], checkpoints: [] })

interface PlayOpts {
  skill?: BotSkill
  /** Wall seconds between start and finish; default: the log's own length + 5 s. */
  seconds?: number
  /** Tamper with the log before sending. */
  mutate?: (log: RunLog, params: SimParams) => RunLog
  /** Extra / replaced fields in the finish body. */
  body?: Record<string, unknown>
}

/** Start a run, let the bot play the server's parameters, finish it. */
async function playLevel(p: ReturnType<typeof client>, level: number, opts: PlayOpts = {}) {
  const start = await p.call('POST', '/api/runs', { level })
  assert.equal(start.status, 200, JSON.stringify(start.body))
  const params = start.body.params as SimParams
  let log = botLog(params, opts.skill)
  if (opts.mutate) log = opts.mutate(log, params)
  advance(opts.seconds ?? Math.ceil(log.endTick / 60) + 5)
  const res = await p.call('POST', `/api/runs/${start.body.runId}/finish`, { ...finishBody(log), ...opts.body })
  return Object.assign(res, { runId: start.body.runId as string, log })
}

const suspicion = async (): Promise<number> => (await pg.query<{ suspicion: number }>('SELECT suspicion FROM users LIMIT 1')).rows[0].suspicion
const runFlags = async (id: string): Promise<string[]> => (await pg.query<{ flags: string[] }>('SELECT flags FROM runs WHERE id = $1', [id])).rows[0].flags

// ------------------------------------------------------------ tests

describe('honest play still works', () => {
  test('clear level 1, coins and progress granted by the server', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1)
    assert.equal(res.status, 200)
    assert.equal(res.body.accepted, true)
    assert.equal(res.body.verified, true)
    assert.equal(res.body.desync, false)
    assert.equal(res.body.profile.levelReached, 2)
    const { clearBase, clearPerLevel } = BALANCE.economy
    assert.ok(res.body.profile.coins >= clearBase + clearPerLevel)
  })

  test('replayed bot clears across the game (boss, twin, timer, shots) are paid', async () => {
    for (const level of [1, 10, 11, 21, 40, 51, 75, 99, 100]) {
      await pg.exec('TRUNCATE users CASCADE')
      const p = await newPlayer()
      await setReached(level)
      const res = await playLevel(p, level)
      assert.equal(res.body.accepted, true, `level ${level}`)
      assert.equal(res.body.desync, false, `level ${level}`)
      assert.equal(res.body.result.cleared, true, `level ${level}`)
      assert.equal(await suspicion(), 0)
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
    const res = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog(), { coins: 99999 }))
    assert.equal(res.status, 400)
    // The old counter protocol is gone: claimed scores are not even accepted.
    const old = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog(), { levelScore: 99999, cleared: true }))
    assert.equal(old.status, 400)
    const res2 = await p.call('POST', '/api/runs', { level: 1, coins: 5 })
    assert.equal(res2.status, 400)
  })

  test('negative, fractional, huge and wrong-typed numbers are rejected', async () => {
    const p = await newPlayer()
    const bads = [
      { simVersion: -1 },
      { simVersion: 1.5 },
      { simVersion: '1' },
      { simVersion: null },
      { log: 12 },
      { log: '<script>' },
      { pausedMs: -5 },
      { trace: 'a'.repeat(70_000) },
    ]
    for (const bad of bads) {
      const start = await p.call('POST', '/api/runs', { level: 1 })
      advance(60)
      const res = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog(), bad))
      assert.equal(res.status, 400, JSON.stringify(bad).slice(0, 80))
    }
    for (const bad of [{ lives: -1 }, { squash32: 3 }, { scoreBefore: 1.5 }]) {
      assert.equal((await p.call('POST', '/api/runs', { level: 1, ...bad })).status, 400, JSON.stringify(bad))
    }
  })

  test('SQL injection in every string input is inert', async () => {
    const p = await newPlayer()
    const evil = "x'); DROP TABLE users; --"
    assert.equal((await p.call('POST', '/api/shop/buy', { itemId: evil })).status, 404)
    assert.equal((await p.call('PUT', '/api/me/name', { name: evil })).status, 400)
    assert.equal((await p.call('POST', `/api/runs/${encodeURIComponent(evil)}/finish`, finishBody(idleLog()))).status, 400)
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
    for (const name of ['<script>x</script>', 'a\nb', 'x', 'a'.repeat(17), '\u202e\u200b']) {
      assert.equal((await p.call('PUT', '/api/me/name', { name })).status, 400, name)
    }
    assert.equal((await p.call('PUT', '/api/me/name', { name: 'Gülnar_07' })).status, 200)
    // Bidi and zero-width characters are removed, never stored.
    const bidi = await p.call('PUT', '/api/me/name', { name: 'Ra\u202eb\u200bia' })
    assert.equal(bidi.status, 200)
    assert.equal(bidi.body.profile.name, 'Rabia')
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
    const a = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog()))
    const b = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog()))
    assert.equal(a.status, 200)
    assert.equal(b.status, 409)
  })

  test('cannot finish someone else’s run (BOLA)', async () => {
    const victim = await newPlayer()
    const start = await victim.call('POST', '/api/runs', { level: 1 })
    const thief = await newPlayer()
    advance(60)
    const res = await thief.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog()))
    assert.equal(res.status, 409)
  })

  test('a new run voids the old ticket', async () => {
    const p = await newPlayer()
    const first = await p.call('POST', '/api/runs', { level: 1 })
    await p.call('POST', '/api/runs', { level: 1 })
    advance(60)
    const res = await p.call('POST', `/api/runs/${first.body.runId}/finish`, finishBody(idleLog()))
    assert.equal(res.status, 409)
  })

  test('parallel run starts cannot create two live tickets', async () => {
    const p = await newPlayer()
    await Promise.all(Array.from({ length: 8 }, () => p.call('POST', '/api/runs', { level: 1 })))
    const open = await pg.query<{ n: number }>("SELECT count(*)::int AS n FROM runs WHERE status = 'open'")
    assert.equal(open.rows[0].n, 1)
  })

  test('a log claiming more play than the ticket has existed is rejected (precomputed run)', async () => {
    const p = await newPlayer()
    // At least 20 s of simulated play (a lucky seed can clear level 1 in under a second).
    const res = await playLevel(p, 1, { seconds: 2, mutate: (log) => ({ ...log, endTick: Math.max(log.endTick, 1200) }) })
    assert.equal(res.body.accepted, false)
    assert.equal(res.body.profile.levelReached, 1)
    assert.equal(await suspicion(), 1)
    assert.deepEqual(await runFlags(res.runId), ['sim_faster_than_wall'])
  })

  test('slow motion is flagged, never punished', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, { mutate: (log) => log, seconds: 1800 })
    assert.equal(res.body.accepted, true)
    assert.equal(await suspicion(), 0)
    assert.ok((await runFlags(res.runId)).includes('slow_motion'))
    // Time the client reports as paused does not count as slow motion.
    const paused = await playLevel(p, 2, { seconds: 1800, body: { pausedMs: 1_790_000 } })
    assert.equal(paused.body.accepted, true)
    assert.ok(!(await runFlags(paused.runId)).includes('slow_motion'))
  })

  test('a truncated log is a loss, not a clear', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, {
      mutate: (log) => {
        const endTick = Math.floor(log.endTick / 2)
        return { ...log, endTick, records: log.records.filter((r) => r.tick <= endTick), checkpoints: log.checkpoints.slice(0, Math.floor(endTick / 300)) }
      },
    })
    assert.equal(res.body.accepted, true)
    assert.equal(res.body.result.cleared, false)
    assert.equal(res.body.profile.levelReached, 1)
  })

  test('inputs the simulation refuses (firing after the clear) → rejected + suspicion', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, {
      mutate: (log) => ({ ...log, records: [...log.records, ...Array.from({ length: 30 }, () => ({ tick: log.endTick, input: { t: 'fire' as const, ax: 0, ay: 800 } }))] }),
    })
    assert.equal(res.body.accepted, false)
    assert.equal(await suspicion(), 1)
    assert.deepEqual(await runFlags(res.runId), ['illegal_inputs'])
  })

  test('shot-limited level: the frog cannot fire past the limit, whatever the log says', async () => {
    const p = await newPlayer()
    const lv = MECHANIC_INTRO.shots
    await setReached(lv)
    const res = await playLevel(p, lv, { skill: HUMAN })
    assert.equal(res.body.accepted, true)
    const limit = levelSpec(lv).rules.shotLimit
    assert.ok(limit > 0)
    assert.ok(res.body.result.shots <= limit + RULES.continueShots)
    // The replayed shot count, not a claim, decides the stars.
    assert.equal(res.body.stars, starsFor(lv, res.body.result.shots, res.body.result.cleared))
  })

  test('expired ticket cannot be finished', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(3 * 3600)
    const res = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog()))
    assert.equal(res.status, 409)
  })

  test('cleared flag cannot skip beyond the next level', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1)
    assert.equal(res.body.profile.levelReached, 2)
  })
})

describe('replay cheats', () => {
  test('forged score: the client cannot claim one, the replay decides', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1)
    const run = await pg.query<{ result: { levelScore: number } }>('SELECT result FROM runs WHERE id = $1', [res.runId])
    assert.equal(res.body.result.levelScore, run.rows[0].result.levelScore)
    const best = await pg.query<{ best_score: number }>('SELECT best_score FROM level_results WHERE level = 1')
    assert.equal(best.rows[0].best_score, res.body.result.levelScore)
  })

  test('forged log bytes → rejected + suspicion, no reward', async () => {
    const p = await newPlayer()
    const before = await coins()
    for (const junk of [Buffer.from('MRPL\x01garbage-garbage'), Buffer.from('not a log at all'), Buffer.alloc(0)]) {
      const start = await p.call('POST', '/api/runs', { level: 1 })
      advance(60)
      const res = await p.call('POST', `/api/runs/${start.body.runId}/finish`, { simVersion: SIM_VERSION, log: junk.toString('base64') })
      assert.equal(res.body.accepted, false)
      assert.deepEqual(await runFlags(start.body.runId), ['replay_format'])
    }
    assert.equal(await coins(), before)
    assert.equal(await suspicion(), 3)
  })

  test('edited seed: a run played on another seed replays as what it is on the real one', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, { mutate: (_log, params) => botLog({ ...params, seed: (params.seed + 1) >>> 0 }) })
    // Paid from the server's own result, logged as a desync, no suspicion.
    assert.equal(res.body.accepted, true)
    assert.equal(res.body.desync, true)
    assert.notEqual(res.body.result.hash, res.log.finalHash)
    assert.equal(await suspicion(), 0)
    const rp = await pg.query<{ desync: boolean }>('SELECT desync FROM replays WHERE run_id = $1', [res.runId])
    assert.equal(rp.rows[0].desync, true)
  })

  test('edited log records (aim nudged) desync and are paid from the replay', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, {
      mutate: (log) => ({ ...log, records: log.records.map((r) => (r.input.t === 'fire' ? { ...r, input: { ...r.input, ax: r.input.ax + 160 } } : r)) }),
    })
    assert.equal(res.body.accepted, true)
    assert.equal(res.body.desync, true)
    assert.equal(await suspicion(), 0)
  })

  test('replayed ticket: a log cannot be finished twice, nor reused on a new ticket', async () => {
    const p = await newPlayer()
    const first = await playLevel(p, 1)
    assert.equal(first.body.accepted, true)
    const again = await p.call('POST', `/api/runs/${first.runId}/finish`, finishBody(first.log))
    assert.equal(again.status, 409)
    // The same winning log on a fresh ticket meets a fresh seed.
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(Math.ceil(first.log.endTick / 60) + 5)
    const reuse = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(first.log))
    assert.equal(reuse.body.desync, true)
    assert.notEqual(reuse.body.result?.hash, first.body.result.hash)
  })

  test('log too long: over the byte, record or tick limits never reaches the simulation', async () => {
    const p = await newPlayer()
    // Bytes: refused by the schema before decoding.
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(60)
    const big = await p.call('POST', `/api/runs/${start.body.runId}/finish`, { simVersion: SIM_VERSION, log: Buffer.alloc(LOG_LIMITS.maxBytes + 10).toString('base64') })
    assert.equal(big.status, 400)
    // Ticks: a log longer than the simulation's cap.
    const long = await playLevel(p, 1, { mutate: (log) => ({ ...log, endTick: LOG_LIMITS.maxTicks + 1 }), seconds: 3600 })
    assert.equal(long.body.accepted, false)
    // Records: more inputs than a run can hold.
    const many = await playLevel(p, 1, {
      mutate: (log) => ({ ...log, records: Array.from({ length: LOG_LIMITS.maxRecords + 1 }, (_, i) => ({ tick: i, input: { t: 'swap' as const } })) }),
    })
    assert.equal(many.body.accepted, false)
  })

  test('a ticket for another simulation version must update first', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1 })
    assert.equal(start.body.simVersion, SIM_VERSION)
    advance(60)
    const res = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog(), { simVersion: SIM_VERSION + 1 }))
    assert.equal(res.status, 409)
    assert.deepEqual(res.body, { error: 'update_required' })
    assert.equal(await suspicion(), 0)
  })

  test('session values are bounded; boosters, assist and streak are the server\'s', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1, lives: 99, scoreBefore: 5000, nextLifeAt: 99_999_999, boosters: ['startBomb'] })
    const params = start.body.params as SimParams
    assert.ok(params.lives <= 9)
    assert.ok(params.nextLifeAt <= 5000 + BALANCE.extraLifeEvery)
    assert.equal(params.boosters.startBomb, false) // none owned
    assert.equal(params.assistFails, 0)
    assert.equal(params.winStreak, 0)
  })

  test('leaderboard hides flagged accounts', async () => {
    const p = await newPlayer()
    await p.call('PUT', '/api/me/name', { name: 'Cheater' })
    await playLevel(p, 1)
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
      p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog())),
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
    await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog()))
    const thief = await newPlayer()
    assert.equal((await thief.call('POST', `/api/runs/${start.body.runId}/double`, {})).status, 409)
    const twice = await Promise.all([1, 2, 3].map(() => p.call('POST', `/api/runs/${start.body.runId}/double`, {})))
    assert.equal(twice.filter((r) => r.status === 200).length, 1)

    const s2 = await p.call('POST', '/api/runs', { level: 1 })
    advance(60)
    await p.call('POST', `/api/runs/${s2.body.runId}/finish`, finishBody(idleLog()))
    advance(11 * 60)
    assert.equal((await p.call('POST', `/api/runs/${s2.body.runId}/double`, {})).status, 409)
  })

  test('rejected run cannot be doubled', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1 })
    advance(2)
    const log = botLog(start.body.params)
    await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody({ ...log, endTick: Math.max(log.endTick, 1200) }))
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
    const a = await playLevel(p, 1)
    assert.equal(a.body.stars, 3)
    const after = await gems()
    assert.ok(after >= 1)
    await playLevel(p, 1)
    // A replay adds no star gem (achievements may still add their own).
    const ach = (await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM achievements')).rows[0].n
    assert.equal(await gems(), 1 + ach)
  })
})

describe('accounts: login code and second device', () => {
  let ipSeq = 0
  /** Logs in from a fresh IP (the login route is limited per IP). */
  async function login(id: string, code: string, cookie?: string, ip = `198.51.100.${++ipSeq % 250}`) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/session/login',
      payload: { id, code },
      headers: { origin: ORIGIN, 'x-requested-with': 'marble', 'x-forwarded-for': ip, ...(cookie ? { cookie } : {}) },
    })
    const set = res.headers['set-cookie'] as string | undefined
    return {
      status: res.statusCode,
      body: JSON.parse(res.body) as Record<string, any>,
      device: set ? client(set.split(';')[0]) : null,
      set,
    }
  }
  const me = async (p: ReturnType<typeof client>) => (await p.call('GET', '/api/me')).body.profile
  async function codeFor(p: ReturnType<typeof client>): Promise<string> {
    const res = await p.call('POST', '/api/account/code')
    assert.equal(res.status, 200)
    assert.match(res.body.code, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/)
    return res.body.code
  }

  test('second device gets EVERYTHING back after login', async () => {
    const a = await newPlayer()
    const id = (await me(a)).id
    // Build up every kind of per-player state on device A.
    await a.call('PUT', '/api/me/name', { name: 'Kurbağa Ali' })
    await playLevel(a, 1)
    await playLevel(a, 2)
    await pg.query('UPDATE users SET coins = coins + 5000, gems = gems + 200 WHERE public_id = $1', [id])
    for (const itemId of ['aimLine', 'aimLine', 'startBomb', 'skinCoral', 'frog_king', 'marbles_neon']) {
      assert.equal((await a.call('POST', '/api/shop/buy', { itemId })).status, 200, itemId)
    }
    assert.equal((await a.call('POST', '/api/shop/equip', { itemId: 'frog_king' })).status, 200)
    assert.equal((await a.call('POST', '/api/shop/equip-marbles', { itemId: 'marbles_neon' })).status, 200)
    assert.equal((await a.call('POST', '/api/daily/claim')).status, 200)
    const code = await codeFor(a)
    const onA = await me(a)
    assert.equal(onA.hasLoginCode, true)
    assert.equal(onA.equipped.frogSkin, 'frog_king')
    assert.ok(onA.achievements.length > 0)
    assert.ok(onA.missions.list.some((m: { progress: number }) => m.progress > 0))

    // Device B: a fresh install that already became a guest, then logs in.
    const guest = await newPlayer()
    const guestId = (await me(guest)).id
    const res = await login(id, code, guest.cookie)
    assert.equal(res.status, 200)
    assert.match(res.set!, /HttpOnly/i)
    // The login answer and a later /me both carry the full profile, identical to device A's.
    assert.deepEqual(res.body.profile, onA)
    assert.deepEqual(await me(res.device!), onA)
    for (const key of ['id', 'name', 'createdAt', 'coins', 'gems', 'levelReached', 'stats', 'owned', 'equipped',
      'inventory', 'levelStars', 'bestScores', 'missions', 'daily', 'achievements']) {
      assert.ok(key in res.body.profile, key)
    }
    assert.equal(res.body.profile.name, 'Kurbağa Ali')
    assert.deepEqual(res.body.profile.inventory, { aimLine: 2, startBomb: 1 })
    assert.equal(res.body.profile.daily.claimedToday, true)
    assert.equal(res.body.profile.levelReached, 3)
    assert.equal(res.body.profile.levelStars[1], 3)

    // The guest's session on device B is revoked; the guest account itself is kept, not merged.
    assert.equal((await guest.call('GET', '/api/me')).status, 401)
    const kept = await pg.query<{ coins: number }>('SELECT coins FROM users WHERE public_id = $1', [guestId])
    assert.equal(kept.rows.length, 1)
    assert.equal((await me(res.device!)).coins, onA.coins)

    // Both devices now act on the same account, in either direction.
    await res.device!.call('POST', '/api/shop/equip', { itemId: 'skinCoral' })
    assert.equal((await me(a)).equipped.frogSkin, 'skinCoral')
  })

  test('the payload never exposes secrets or internal ids', async () => {
    const a = await newPlayer()
    await codeFor(a)
    const profile = await me(a)
    const text = JSON.stringify(profile)
    assert.ok(!/login_hash|token|suspicion|banned/.test(text))
    const uuid = (await pg.query<{ id: string }>('SELECT id FROM users')).rows[0].id
    assert.ok(!text.includes(uuid))
  })

  test('one player cannot load another player’s data', async () => {
    const a = await newPlayer()
    const b = await newPlayer()
    const idA = (await me(a)).id
    const idB = (await me(b)).id
    await pg.query('UPDATE users SET coins = 777 WHERE public_id = $1', [idA])
    const codeB = await codeFor(b)
    // B's own code does not open A, with or without B's session.
    assert.equal((await login(idA, codeB)).status, 401)
    assert.equal((await login(idA, codeB, b.cookie)).status, 401)
    // A has no code yet: nothing opens it, not even an empty or guessed code.
    for (const code of ['', 'AAAA-AAAA-AAAA', codeB.toLowerCase()]) assert.equal((await login(idA, code)).status, 401)
    // A failed login leaves the caller's own session working and unchanged.
    const stillB = await me(b)
    assert.equal(stillB.id, idB)
    assert.notEqual(stillB.coins, 777)
    // Errors are generic: unknown id and wrong code look the same.
    const unknown = await login('MS-22222222', codeB)
    const wrong = await login(idA, codeB)
    assert.deepEqual(unknown.body, wrong.body)
    assert.equal(unknown.set, undefined)
  })

  test('the code is stored hashed; a new code cancels the old one', async () => {
    const a = await newPlayer()
    const id = (await me(a)).id
    const first = await codeFor(a)
    const row = await pg.query<{ login_hash: Uint8Array }>('SELECT login_hash FROM users')
    const stored = Buffer.from(row.rows[0].login_hash)
    assert.equal(stored.length, 48)
    assert.ok(!stored.toString('latin1').includes(first.replace(/-/g, '')))
    const second = await codeFor(a)
    assert.notEqual(first, second)
    assert.equal((await login(id, first)).status, 401)
    assert.equal((await login(id, second)).status, 200)
  })

  test('id and code are forgiving about case and dashes', async () => {
    const a = await newPlayer()
    const id = (await me(a)).id
    const code = await codeFor(a)
    const res = await login(id.toLowerCase().replace('ms-', ''), code.toLowerCase().replace(/-/g, ' '))
    assert.equal(res.status, 200)
    assert.equal(res.body.profile.id, id)
  })

  test('login cannot be used to push state: unknown fields are rejected', async () => {
    const a = await newPlayer()
    const id = (await me(a)).id
    const code = await codeFor(a)
    const res = await app.inject({
      method: 'POST',
      url: '/api/session/login',
      payload: { id, code, coins: 1e6, profile: { gems: 999 } },
      headers: { origin: ORIGIN, 'x-requested-with': 'marble', 'x-forwarded-for': '198.51.100.251' },
    })
    assert.equal(res.statusCode, 400)
  })

  test('login needs the site origin and header (CSRF)', async () => {
    const a = await newPlayer()
    const id = (await me(a)).id
    const code = await codeFor(a)
    const res = await app.inject({
      method: 'POST',
      url: '/api/session/login',
      payload: { id, code },
      headers: { origin: 'https://evil.example', 'x-requested-with': 'marble', 'x-forwarded-for': '198.51.100.252' },
    })
    assert.equal(res.statusCode, 403)
  })

  test('a banned account cannot log in', async () => {
    const a = await newPlayer()
    const id = (await me(a)).id
    const code = await codeFor(a)
    await pg.query('UPDATE users SET banned = true')
    assert.equal((await login(id, code)).status, 403)
  })

  test('login attempts are rate-limited per IP', async () => {
    const a = await newPlayer()
    const id = (await me(a)).id
    const statuses: number[] = []
    for (let i = 0; i < 12; i++) statuses.push((await login(id, 'AAAA-AAAA-AAAA', undefined, '203.0.113.77')).status)
    assert.ok(statuses.includes(429))
  })

  test('code issuing needs a session and is rate-limited', async () => {
    assert.equal((await client().call('POST', '/api/account/code')).status, 401)
    const a = await newPlayer()
    const statuses: number[] = []
    for (let i = 0; i < 7; i++) statuses.push((await a.call('POST', '/api/account/code')).status)
    assert.ok(statuses.includes(429))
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
    const res = await playLevel(p, 1)
    assert.equal(res.body.accepted, true)
    assert.equal(res.body.coinsEarned, 5)
    const again = await playLevel(p, 1)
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
    const res = await playLevel(p, 1)
    assert.ok(res.body.coinsEarned > 0)
  })

  test('stars come from the replayed shots, never from a claim', async () => {
    const p = await newPlayer()
    const res = await playLevel(p, 1, { skill: HUMAN })
    assert.equal(res.body.stars, starsFor(1, res.body.result.shots, res.body.result.cleared))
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

describe('shop v0.8: characters, bundles, cosmetics, mystery chests', () => {
  const user = async () =>
    (await pg.query<{ coins: number; gems: number; owned: string[]; inventory: Record<string, number> }>(
      'SELECT coins, gems, owned, inventory FROM users LIMIT 1',
    )).rows[0]

  test('a character is bought with its own currency and worn in the shooter slot', async () => {
    const p = await newPlayer()
    await setCoins(5000)
    const bought = await p.call('POST', '/api/shop/buy', { itemId: 'char_fox' })
    assert.equal(bought.status, 200)
    assert.equal((await user()).coins, 5000 - itemById('char_fox')!.price)
    assert.equal(bought.body.profile.owned.includes('char_fox'), true)
    const worn = await p.call('POST', '/api/shop/equip', { itemId: 'char_fox' })
    assert.equal(worn.body.profile.equipped.frogSkin, 'char_fox')
    // Gem characters refuse coins.
    await setCoins(1_000_000)
    assert.equal((await p.call('POST', '/api/shop/buy', { itemId: 'char_dragon' })).status, 402)
  })

  test('a bundle fills the inventory and charges once, even in parallel', async () => {
    const p = await newPlayer()
    const price = itemById('bundle_starter')!.price
    await setCoins(price * 2 + 10)
    await Promise.all(Array.from({ length: 6 }, () => p.call('POST', '/api/shop/buy', { itemId: 'bundle_starter' })))
    const u = await user()
    assert.equal(u.coins, 10)
    assert.equal(u.inventory.aimLine, 6)
    assert.equal(u.inventory.startBomb, 4)
    assert.equal(u.inventory.extraLife, 2)
  })

  test('trail and aim slots only take owned items of that kind', async () => {
    const p = await newPlayer()
    const eq = (slot: string, itemId: string | null) => p.call('POST', '/api/shop/equip-cosmetic', { slot, itemId })
    assert.equal((await eq('trail', 'trail_sparkle')).status, 403)
    await setCoins(10_000)
    await p.call('POST', '/api/shop/buy', { itemId: 'trail_sparkle' })
    assert.equal((await eq('aimStyle', 'trail_sparkle')).status, 403)
    assert.equal((await eq('trail', 'trail_sparkle')).body.profile.equipped.trail, 'trail_sparkle')
    assert.equal((await eq('trail', null)).body.profile.equipped.trail, undefined)
    assert.equal((await p.call('POST', '/api/shop/equip-cosmetic', { slot: 'owned', itemId: null })).status, 400)
  })

  test('the chest is rolled on the server, by the published odds, never a duplicate', async () => {
    const p = await newPlayer()
    await setCoins(1_000_000)
    // A dice of 0.999 lands in the last rarity of the scarab chest (epic, coins only).
    dice = () => 0.999
    const res = await p.call('POST', '/api/shop/buy', { itemId: 'chest_scarab' })
    assert.equal(res.status, 200)
    const prize = itemById(res.body.prize)!
    assert.equal(prize.rarity, 'epic')
    assert.equal(prize.currency ?? 'coins', 'coins')
    const u = await user()
    assert.ok(u.owned.includes(prize.id))
    assert.equal(u.coins, 1_000_000 - itemById('chest_scarab')!.price)
    // Ten more chests: ten new items.
    dice = Math.random
    for (let i = 0; i < 10; i++) await p.call('POST', '/api/shop/buy', { itemId: 'chest_scarab' })
    const owned = (await user()).owned
    assert.equal(new Set(owned).size, owned.length)
    assert.equal(owned.length, 11)
  })

  test('a complete collection cannot buy the chest and is not charged', async () => {
    const p = await newPlayer()
    const all = FULL_CATALOG.filter((i) => i.price > 0 && ['frogSkin', 'character', 'marbleSet', 'trail', 'aimStyle'].includes(i.kind)).map((i) => i.id)
    await pg.query('UPDATE users SET owned = $1, coins = 50000', [all])
    const res = await p.call('POST', '/api/shop/buy', { itemId: 'chest_pharaoh' })
    assert.equal(res.status, 409)
    assert.equal(res.body.error, 'collection_complete')
    assert.equal((await user()).coins, 50000)
  })

  test('parallel chest opens with coins for one chest pay once and grant one prize', async () => {
    const p = await newPlayer()
    const price = itemById('chest_pharaoh')!.price
    await pg.query('UPDATE users SET coins = $1', [price])
    const results = await Promise.all(Array.from({ length: 5 }, () => p.call('POST', '/api/shop/buy', { itemId: 'chest_pharaoh' })))
    assert.equal(results.filter((r) => r.status === 200).length, 1)
    const u = await user()
    assert.equal(u.coins, 0)
    assert.equal(u.owned.length, 1)
  })
})

describe('chapter chests', () => {
  test('a chest opens only after its chapter is cleared, exactly once', async () => {
    const p = await newPlayer()
    await setReached(10)
    const early = await p.call('POST', '/api/chapters/1/claim')
    assert.equal(early.status, 409)

    await setReached(11)
    const before = await coins()
    const open = await p.call('POST', '/api/chapters/1/claim')
    assert.equal(open.status, 200)
    assert.equal(open.body.coins, chestOf(1).coins)
    assert.equal((await coins()) - before, chestOf(1).coins)
    assert.deepEqual(open.body.profile.chests, [1])

    const again = await p.call('POST', '/api/chapters/1/claim')
    assert.equal(again.status, 409)
    const parallel = await Promise.all([1, 2, 3].map(() => p.call('POST', '/api/chapters/1/claim')))
    assert.ok(parallel.every((r) => r.status === 409))
  })

  test('chest item is granted, or paid as gems when already owned', async () => {
    const p = await newPlayer()
    await setReached(101)
    const ten = await p.call('POST', '/api/chapters/10/claim')
    assert.equal(ten.status, 200)
    assert.equal(ten.body.item, 'frog_king')
    assert.ok(ten.body.profile.owned.includes('frog_king'))

    await pg.query("UPDATE users SET owned = array_append(owned, 'frog_crystal')")
    const five = await p.call('POST', '/api/chapters/5/claim')
    assert.equal(five.body.item, undefined)
    assert.equal(five.body.gems, chestOf(5).gems + fallbackGems('frog_crystal'))
  })

  test('bad chapter numbers are refused', async () => {
    const p = await newPlayer()
    for (const bad of ['0', '11', 'x', '-1', '1.5']) {
      const res = await p.call('POST', `/api/chapters/${bad}/claim`)
      assert.ok(res.status >= 400 && res.status < 500, bad)
    }
  })
})

describe('hero powers', () => {
  const equip = (id: string | null) => pg.query('UPDATE users SET equipped_skin = $1', [id])

  test('the equipped hero rides in the ticket and its casts are replayed', async () => {
    const p = await newPlayer()
    await setReached(47)
    await equip('char_dragon')
    const res = await playLevel(p, 47, { skill: HUMAN })
    assert.equal(res.body.accepted, true)
    const run = await pg.query<{ params: SimParams; hero: string; result: { heroPowers: number } }>('SELECT params, hero, result FROM runs WHERE id = $1', [res.runId])
    assert.equal(run.rows[0].params.hero, 'dragon')
    assert.equal(run.rows[0].hero, 'dragon')
    assert.ok(run.rows[0].result.heroPowers >= 1, 'the bot cast the fire breath')
    assert.ok(res.log.records.some((r) => r.input.t === 'power'))
  })

  test('a cast before the meter is full is an illegal input', async () => {
    const p = await newPlayer()
    await equip('char_lion')
    const res = await playLevel(p, 1, {
      mutate: (log) => ({ ...log, records: [{ tick: 0, input: { t: 'power' as const, ax: 0, ay: -800 } }, ...log.records] }),
    })
    assert.equal(res.body.accepted, false)
    assert.deepEqual(await runFlags(res.runId), ['illegal_inputs'])
  })

  test('the hero is read when the ticket opens: swapping before finishing does not help', async () => {
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1 })
    assert.equal(start.body.params.hero, null)
    await equip('char_dragon')
    const log = botLog(start.body.params)
    advance(Math.ceil(log.endTick / 60) + 5)
    await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(log))
    const run = await pg.query<{ result: { heroPowers: number } }>('SELECT result FROM runs WHERE id = $1', [start.body.runId])
    // The frog's own power (colour pick) is all this run had.
    assert.ok(run.rows[0].result.heroPowers >= 0)
    assert.equal((await pg.query<{ hero: string | null }>('SELECT hero FROM runs WHERE id = $1', [start.body.runId])).rows[0].hero, null)
  })

  test('Fox pickpocket pays +25% level coins when cast', async () => {
    const { clearBase, clearPerLevel, coinPerPickup } = BALANCE.economy
    const p = await newPlayer()
    await setReached(30)
    await equip('char_fox')
    const res = await playLevel(p, 30, { skill: HUMAN })
    const r = (await pg.query<{ coins_paid: number; result: { heroPowers: number; coinsCollected: number; cleared: boolean } }>('SELECT coins_paid, result FROM runs WHERE id = $1', [res.runId])).rows[0]
    const base = r.result.coinsCollected * coinPerPickup + (r.result.cleared ? clearBase + clearPerLevel * 30 : 0)
    assert.ok(r.result.heroPowers >= 1)
    assert.equal(r.coins_paid, Math.floor((base * 125) / 100))
  })
})

// ------------------------------------------------------------ Daily Tomb

describe('Daily Tomb', () => {
  const day = () => tombDayOf(clock)
  /** Ranked entry needs an account a day old with three campaign clears (H1): age every account so far. */
  async function newPlayer() {
    const p = await newPlayerBase()
    await pg.query("UPDATE users SET created_at = '2026-01-01', level_reached = GREATEST(level_reached, 4)")
    return p
  }

  async function tombRun(p: ReturnType<typeof client>, opts: { mutate?: (log: RunLog) => RunLog; seconds?: number } = {}) {
    const start = await p.call('POST', '/api/runs', { level: 1, mode: 'tomb' })
    if (start.status !== 200) return { start, finish: null }
    let log = botLog(start.body.params, HUMAN)
    if (opts.mutate) log = opts.mutate(log)
    advance(opts.seconds ?? Math.ceil(log.endTick / 60) + 5)
    const finish = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(log))
    return { start, finish }
  }

  test('one tomb a day for everyone: level, hero, seed and parameters are shared', async () => {
    const a = await newPlayer()
    const b = await newPlayer()
    const ta = await a.call('GET', '/api/tomb')
    const tb = await b.call('GET', '/api/tomb')
    assert.equal(ta.status, 200)
    assert.equal(ta.body.level, tombLevel(day()))
    assert.equal(ta.body.hero, tombHero(day()))
    assert.equal(ta.body.seed, tb.body.seed)
    // The lobby only ever carries the public practice seed.
    assert.equal(ta.body.seed, publicTombSeed(day()))
    assert.deepEqual(ta.body.ranked, { eligible: true, reason: null, readyAt: null })
    const ra = await a.call('POST', '/api/runs', { level: 1, mode: 'tomb', boosters: ['startBomb'] })
    const rb = await b.call('POST', '/api/runs', { level: 1, mode: 'tomb', squash32: 43 })
    assert.deepEqual(ra.body.params, rb.body.params)
    assert.deepEqual(ra.body.params, tombParams(day(), tombSeed('dev-only-tomb-secret', day()), 43))
    assert.notEqual(ra.body.params.seed, ta.body.seed)
    // Ranked: no boosters, no continue, no rewarded bomb, no assist, no golden marble.
    const p = ra.body.params as SimParams
    assert.deepEqual(p.boosters, { startBomb: false, aimLine: false, extraLife: false })
    assert.equal(p.continues, 0)
    assert.equal(p.adBomb, false)
    assert.equal(p.assistFails, 0)
    assert.equal(p.golden, false)
    assert.equal(p.hero, tombHero(day()))
  })

  test('the seed is secret and changes every day', () => {
    const d = '2026-12-09'
    assert.notEqual(tombSeed('a'.repeat(32), d), tombSeed('b'.repeat(32), d))
    assert.notEqual(tombSeed('a'.repeat(32), d), tombSeed('a'.repeat(32), shiftDay(d, 1)))
  })

  test('one ranked attempt: starting it spends the day, even when abandoned', async () => {
    const p = await newPlayer()
    const first = await p.call('POST', '/api/runs', { level: 1, mode: 'tomb' })
    assert.equal(first.status, 200)
    await p.call('POST', '/api/runs', { level: 1 }) // abandons the tomb ticket
    const again = await p.call('POST', '/api/runs', { level: 1, mode: 'tomb' })
    assert.equal(again.status, 409)
    assert.deepEqual(again.body, { error: 'tomb_played' })
    const parallel = await newPlayer()
    const all = await Promise.all(Array.from({ length: 5 }, () => parallel.call('POST', '/api/runs', { level: 1, mode: 'tomb' })))
    assert.equal(all.filter((r) => r.status === 200).length, 1)
  })

  test('a finished attempt is ranked, paid from the row, and never touches the campaign', async () => {
    const p = await newPlayer()
    await p.call('PUT', '/api/me/name', { name: 'Nefer' })
    const { finish } = await tombRun(p)
    assert.equal(finish!.body.accepted, true)
    assert.equal(finish!.body.tomb.rank, 1)
    assert.deepEqual(finish!.body.tomb.reward, TOMB_ROW[0])
    assert.equal(finish!.body.tomb.score, finish!.body.result.levelScore)
    assert.equal(finish!.body.profile.levelReached, 4)
    assert.equal(finish!.body.profile.coins, TOMB_ROW[0].coins)
    const info = await p.call('GET', '/api/tomb')
    assert.equal(info.body.me.status, 'done')
    assert.equal(info.body.me.rank, 1)
    assert.equal(info.body.top[0].name, 'Nefer')
    assert.equal(info.body.top[0].score, finish!.body.tomb.score)
    assert.ok(info.body.me.timeline.length > 0)
    assert.deepEqual(info.body.tomorrow.reward, TOMB_ROW[1])
  })

  test('the 7-day row moves one step per tomb and never resets on missed days', async () => {
    const p = await newPlayer()
    const got: number[] = []
    for (const gap of [0, 1, 4, 1, 1, 1, 1, 1]) {
      advance(gap * 86_400)
      const { start, finish } = await tombRun(p)
      assert.ok(finish, JSON.stringify(start.body))
      got.push(finish.body.tomb.reward.coins)
    }
    assert.deepEqual(got, [...TOMB_ROW.map((r) => r.coins), TOMB_ROW[0].coins])
  })

  test('a forged tomb run is void: not ranked, not paid', async () => {
    const p = await newPlayer()
    await p.call('PUT', '/api/me/name', { name: 'Forger' })
    const { finish } = await tombRun(p, { mutate: (log) => ({ ...log, endTick: Math.max(log.endTick, 1200) }), seconds: 2 })
    assert.equal(finish!.body.accepted, false)
    const info = await p.call('GET', '/api/tomb')
    assert.equal(info.body.me.status, 'void')
    assert.equal(info.body.top.length, 0)
    assert.equal(await coins(), 0)
  })

  test('board: best score first, hero badge shown, flagged accounts hidden', async () => {
    const scores: number[] = []
    for (const name of ['Ahmose', 'Bastet', 'Cheops']) {
      const p = await newPlayer()
      await p.call('PUT', '/api/me/name', { name })
      if (name === 'Bastet') await pg.query("UPDATE users SET equipped_skin = 'char_phoenix' WHERE name = 'Bastet'")
      const { finish } = await tombRun(p)
      scores.push(finish!.body.tomb.score)
      if (name === 'Cheops') await pg.query("UPDATE users SET suspicion = 9 WHERE name = 'Cheops'")
    }
    const viewer = await newPlayer()
    const info = await viewer.call('GET', '/api/tomb')
    assert.equal(info.body.top.length, 2)
    assert.ok(info.body.top[0].score >= info.body.top[1].score)
    assert.equal(info.body.top.find((r: { name: string }) => r.name === 'Bastet').badge, 'phoenix')
    assert.equal(info.body.me, null)
  })
})

// ------------------------------------------------------------ duels

describe('friend ghost duels', () => {
  async function challenge() {
    const host = await newPlayer()
    await host.call('PUT', '/api/me/name', { name: 'Hatshepsut' })
    const run = await playLevel(host, 1, { skill: HUMAN })
    const made = await host.call('POST', '/api/duels', { runId: run.runId })
    assert.equal(made.status, 200, JSON.stringify(made.body))
    return { host, run, duelId: made.body.duelId as string }
  }

  test('a link carries the run: the friend gets the same parameters and the ghost replays to its score', async () => {
    const { run, duelId } = await challenge()
    const friend = await newPlayer()
    const info = await friend.call('GET', `/api/duels/${duelId}`)
    assert.equal(info.status, 200)
    assert.equal(info.body.challenger.name, 'Hatshepsut')
    assert.equal(info.body.challenger.score, run.body.result.levelScore)
    const ghost = replay(info.body.ghost.params, decodeLog(fromBase64(info.body.ghost.log)))
    assert.equal(ghost.summary.levelScore, info.body.challenger.score)
    assert.deepEqual(ghost.timeline, info.body.challenger.timeline)

    const start = await friend.call('POST', '/api/runs', { level: 1, mode: 'duel', duelId })
    assert.equal(start.status, 200)
    assert.deepEqual(start.body.params, info.body.ghost.params)
    const log = botLog(start.body.params, PERFECT)
    advance(Math.ceil(log.endTick / 60) + 5)
    const done = await friend.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(log))
    assert.equal(done.body.accepted, true)
    assert.equal(done.body.duel.them, run.body.result.levelScore)
    assert.equal(done.body.duel.you, done.body.result.levelScore)
    assert.equal(done.body.duel.won, done.body.duel.you > done.body.duel.them)
    // Duels pay nothing and move no campaign progress.
    assert.equal(done.body.coinsEarned, undefined)
  })

  test('one attempt per friend, never against yourself, only your own finished runs', async () => {
    const { host, duelId } = await challenge()
    assert.deepEqual((await host.call('POST', '/api/runs', { level: 1, mode: 'duel', duelId })).body, { error: 'own_duel' })
    const friend = await newPlayer()
    assert.equal((await friend.call('POST', '/api/runs', { level: 1, mode: 'duel', duelId })).status, 200)
    assert.deepEqual((await friend.call('POST', '/api/runs', { level: 1, mode: 'duel', duelId })).body, { error: 'duel_played' })
    // Someone else's run, an open run, a made-up id.
    const other = await playLevel(friend, 1)
    assert.equal((await host.call('POST', '/api/duels', { runId: other.runId })).status, 404)
    const open = await host.call('POST', '/api/runs', { level: 1 })
    assert.equal((await host.call('POST', '/api/duels', { runId: open.body.runId })).status, 404)
    assert.equal((await friend.call('GET', '/api/duels/00000000-0000-4000-8000-000000000000')).status, 404)
  })

  test('a rejected run cannot become a duel; duels expire', async () => {
    const p = await newPlayer()
    const forged = await playLevel(p, 1, { seconds: 2, mutate: (log) => ({ ...log, endTick: Math.max(log.endTick, 1200) }) })
    assert.equal(forged.body.accepted, false)
    assert.equal((await p.call('POST', '/api/duels', { runId: forged.runId })).status, 404)
    const { duelId } = await challenge()
    advance(8 * 86_400)
    const friend = await newPlayer()
    assert.equal((await friend.call('GET', `/api/duels/${duelId}`)).status, 404)
    assert.equal((await friend.call('POST', '/api/runs', { level: 1, mode: 'duel', duelId })).status, 404)
  })
})

// ------------------------------------------------------------ automation heuristics

describe('automation heuristics', () => {
  test('are stored with the replay, never acted on', async () => {
    const p = await newPlayer()
    await setReached(40)
    const res = await playLevel(p, 40, { skill: PERFECT })
    assert.equal(res.body.accepted, true, 'a high score never rejects a run')
    const rep = (await pg.query<{ suspicion: number; signals: { shots: number; instant: number } }>('SELECT suspicion, signals FROM replays WHERE run_id = $1', [res.runId])).rows[0]
    assert.ok(rep.suspicion >= 70, JSON.stringify(rep))
    assert.ok(rep.signals.shots >= 15)
    assert.equal(await suspicion(), 0, "the account's counter is untouched")
    assert.deepEqual(await runFlags(res.runId), [])
  })
})

describe('live-ops events', () => {
  // Saturday 12 Dec 2026, 13:00 in Istanbul/Baku/Moscow: the weekend fair runs.
  const SAT = '2026-12-12T10:00:00Z'
  const WEEKEND = 'weekend-2026-12-12'

  async function eventRun(p: ReturnType<typeof client>, eventId: string, stage: number, opts: { skill?: BotSkill } = {}) {
    const start = await p.call('POST', '/api/runs', { level: 1, mode: 'event', eventId, stage })
    if (start.status !== 200) return { start, finish: null }
    const log = botLog(start.body.params, opts.skill ?? PERFECT)
    advance(Math.ceil(log.endTick / 60) + 5)
    const finish = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(log))
    return { start, finish }
  }

  test('the server says which event runs, by its own clock', async () => {
    clock = new Date(SAT)
    const p = await newPlayer()
    const r = await p.call('GET', '/api/events')
    assert.equal(r.status, 200)
    assert.equal(r.body.serverNow, clock.getTime())
    assert.deepEqual(r.body.events, [{ id: WEEKEND, progress: { tokens: 0, stages: 0, claimed: [] } }])
  })

  test('a stage plays its level, pays tokens from the replay, opens the next stage', async () => {
    clock = new Date(SAT)
    const p = await newPlayer()
    const { start, finish } = await eventRun(p, WEEKEND, 1)
    assert.equal(start.status, 200, JSON.stringify(start.body))
    const ev = eventById(WEEKEND)!
    assert.equal(start.body.params.level, ev.stages[0])
    assert.equal(finish!.status, 200, JSON.stringify(finish!.body))
    const e = finish!.body.event
    assert.equal(e.eventId, WEEKEND)
    assert.equal(e.tokens, runTokens(e.stars, true, 1))
    assert.deepEqual(e.progress, { tokens: e.tokens, stages: 1, claimed: [] })
    // Campaign progress is untouched by an event stage.
    assert.equal(finish!.body.profile.levelReached, 1)
  })

  test('stages open in order; a closed or unknown event never starts', async () => {
    clock = new Date(SAT)
    const p = await newPlayer()
    assert.equal((await p.call('POST', '/api/runs', { level: 1, mode: 'event', eventId: WEEKEND, stage: 2 })).status, 403)
    assert.equal((await p.call('POST', '/api/runs', { level: 1, mode: 'event', eventId: 'weekend-2026-12-19', stage: 1 })).status, 409)
    assert.equal((await p.call('POST', '/api/runs', { level: 1, mode: 'event', eventId: 'ramadan-2027', stage: 1 })).status, 409)
    assert.equal((await p.call('POST', '/api/runs', { level: 1, mode: 'event', eventId: 'gold-2026', stage: 1 })).status, 400)
    assert.equal((await p.call('POST', '/api/runs', { level: 1, mode: 'event', eventId: WEEKEND, stage: 99 })).status, 400)
  })

  test('a lost stage pays nothing and opens nothing', async () => {
    clock = new Date(SAT)
    const p = await newPlayer()
    const start = await p.call('POST', '/api/runs', { level: 1, mode: 'event', eventId: WEEKEND, stage: 1 })
    advance(5)
    const finish = await p.call('POST', `/api/runs/${start.body.runId}/finish`, finishBody(idleLog()))
    if (finish.status === 200) {
      assert.equal(finish.body.event?.tokens ?? 0, 0)
      assert.equal(finish.body.event?.progress.stages ?? 0, 0)
    }
  })

  test('claims are validated and idempotent', async () => {
    clock = new Date(SAT)
    const p = await newPlayer()
    await setCoins(0)
    assert.equal((await p.call('POST', `/api/events/${WEEKEND}/claim/0`)).status, 409) // nothing earned yet
    const { finish } = await eventRun(p, WEEKEND, 1)
    const tokens = finish!.body.event.progress.tokens as number
    const ev = eventById(WEEKEND)!
    assert.ok(tokens >= ev.tiers[0].points, `bot earned ${tokens}`)
    const before = await coins()
    const first = await p.call('POST', `/api/events/${WEEKEND}/claim/0`)
    assert.equal(first.status, 200, JSON.stringify(first.body))
    assert.equal(first.body.coins, ev.tiers[0].reward.coins)
    assert.equal(await coins(), before + ev.tiers[0].reward.coins!)
    const again = await p.call('POST', `/api/events/${WEEKEND}/claim/0`)
    assert.equal(again.status, 200)
    assert.equal(again.body.already, true)
    assert.equal(await coins(), before + ev.tiers[0].reward.coins!, 'a repeat claim never pays twice')
    // Concurrent repeats: still one payment.
    await Promise.all([1, 2, 3].map(() => p.call('POST', `/api/events/${WEEKEND}/claim/0`)))
    assert.equal(await coins(), before + ev.tiers[0].reward.coins!)
    // Out of range and unreached tiers.
    assert.ok([400, 404].includes((await p.call('POST', `/api/events/${WEEKEND}/claim/9`)).status))
    assert.equal((await p.call('POST', `/api/events/gold-2026/claim/0`)).status, 404)
    if (tokens < ev.tiers[2].points) assert.equal((await p.call('POST', `/api/events/${WEEKEND}/claim/2`)).status, 409)
  })

  test('rewards stay claimable for a few days, then the window closes', async () => {
    clock = new Date(SAT)
    const p = await newPlayer()
    await eventRun(p, WEEKEND, 1)
    clock = new Date('2026-12-15T10:00:00Z') // Tuesday: event over, grace running
    assert.equal((await p.call('POST', '/api/runs', { level: 1, mode: 'event', eventId: WEEKEND, stage: 2 })).status, 409)
    const list = await p.call('GET', '/api/events')
    assert.ok(list.body.events.some((e: { id: string }) => e.id === WEEKEND))
    assert.equal((await p.call('POST', `/api/events/${WEEKEND}/claim/0`)).status, 200)
    clock = new Date('2026-12-20T10:00:00Z')
    assert.equal((await p.call('POST', `/api/events/${WEEKEND}/claim/1`)).status, 409)
  })

  test('event-only items cannot be bought, only earned', async () => {
    const p = await newPlayer()
    await setCoins(1_000_000)
    for (const id of EVENT_ITEM_IDS) {
      const r = await p.call('POST', '/api/shop/buy', { itemId: id })
      assert.notEqual(r.status, 200, id)
    }
  })

  test('the festival item tier grants the item once, coins if already owned', async () => {
    clock = new Date('2026-12-26T10:00:00Z') // New Year festival (Saturday: double tokens)
    const p = await newPlayer()
    const ev = eventById('newyear-2026')!
    const top = ev.tiers.length - 1
    await pg.query(
      `INSERT INTO event_progress (user_id, event_id, tokens, stages, updated_at) SELECT id, $1, $2, 0, now() FROM users`,
      [ev.id, ev.tiers[top].points],
    )
    const r = await p.call('POST', `/api/events/${ev.id}/claim/${top}`)
    assert.equal(r.status, 200, JSON.stringify(r.body))
    assert.equal(r.body.item, ev.tiers[top].reward.item)
    const owned = (await pg.query<{ owned: string[] }>('SELECT owned FROM users LIMIT 1')).rows[0].owned
    assert.ok(owned.includes(ev.tiers[top].reward.item!))
    assert.equal(tokenMultiplier(ev, clock.getTime()), 2)
  })
})
