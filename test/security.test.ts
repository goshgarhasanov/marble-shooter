/**
 * Regression tests for the v0.16.0 security review (H1, M1–M4, L1–L7).
 * Each test failed on v0.16.0. Same harness style as test/server.test.ts:
 * real Postgres via PGlite, the real HTTP stack via inject.
 */
import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../server/app'
import { migrate, type Db, type Queryable } from '../server/db'
import { ReplayPool, type Replayer } from '../server/replay/pool'
import type { ReplayJob, ReplayOutcome } from '../server/replay/job'
import { BusyError, Semaphore, ipKey } from '../server/limits'
import { foldConfusables, normalizeName } from '../server/names'
import { tombSeed } from '../server/tomb'
import { publicTombSeed, tombDayOf } from '../src/core'
import { LOG_LIMITS, SIM_VERSION, encodeLog, toBase64, type RunLog, type SimParams } from '../src/core/sim'
import { HUMAN, playLevel } from '../scripts/simBot'
import { devHost } from '../vite.config'

const ORIGIN = 'https://marble.test'
const SECRET = 'x'.repeat(32)
function pgliteDb(pg: PGlite): Db {
  const wrap = (q: { query: PGlite['query'] }): Queryable => ({ query: (sql, params) => q.query(sql, params as unknown[]) as never })
  return { ...wrap(pg), tx: (fn) => pg.transaction((tx) => fn(wrap(tx))), close: () => pg.close() }
}

let pg: PGlite
let app: FastifyInstance
let clock = new Date('2026-12-09T10:00:00Z')
const advance = (seconds: number): void => {
  clock = new Date(clock.getTime() + seconds * 1000)
}
/** The real worker pool, wrapped: counts replays, can inject failures or hold a replay. */
const pool = new ReplayPool(1)
let replays = 0
let faults: Array<'busy' | 'timeout' | 'crash'> = []
let gate: Promise<void> | null = null
const replayer: Replayer = {
  run: async (job: ReplayJob): Promise<ReplayOutcome> => {
    replays++
    if (gate) await gate
    const fault = faults.shift()
    if (fault) return { ok: false, error: fault, detail: 'injected' }
    return pool.run(job)
  },
  close: () => pool.close(),
}

before(async () => {
  pg = new PGlite()
  await migrate(pgliteDb(pg))
  app = await buildApp(pgliteDb(pg), { origin: ORIGIN, secureCookies: true, trustProxy: true, logger: false, now: () => clock, replayer, tombSecret: SECRET })
})
after(async () => {
  await app.close()
  await pool.close()
})
beforeEach(async () => {
  await pg.exec('TRUNCATE users CASCADE')
  clock = new Date('2026-12-09T10:00:00Z')
  replays = 0
  faults = []
  gate = null
})

let ipSeq = 0
async function req(method: string, url: string, cookie?: string, payload?: unknown, ip = `203.0.113.${++ipSeq % 250}`) {
  const res = await app.inject({ method: method as never, url, payload: payload as never, headers: { origin: ORIGIN, 'x-requested-with': 'marble', 'x-forwarded-for': ip, ...(cookie ? { cookie } : {}) } })
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : {}, setCookie: res.headers['set-cookie'] as string | undefined, headers: res.headers }
}
async function newPlayer(ip?: string): Promise<string> {
  const r = await req('POST', '/api/session', undefined, undefined, ip)
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return r.setCookie!.split(';')[0]
}
async function publicId(cookie: string): Promise<string> {
  return (await req('GET', '/api/me', cookie)).body.profile.id
}
/** An account old enough, with enough campaign clears, for the ranked tomb. */
async function veteran(cookie: string): Promise<string> {
  const id = await publicId(cookie)
  await pg.query("UPDATE users SET created_at = '2026-01-01', level_reached = GREATEST(level_reached, 4) WHERE public_id = $1", [id])
  return id
}
const botLog = (params: SimParams): RunLog => playLevel(params, HUMAN, 7, LOG_LIMITS.maxTicks).rec.log()
const finishBody = (log: RunLog) => ({ simVersion: SIM_VERSION, log: toBase64(encodeLog(log)) })
const idleBody = (endTick = 3000) => finishBody({ simVersion: SIM_VERSION, endTick, finalHash: 0, records: [], checkpoints: [] })
const runStatus = async (runId: string): Promise<string> => ((await pg.query<{ status: string }>('SELECT status FROM runs WHERE id = $1', [runId])).rows[0]?.status ?? '')

// ------------------------------------------------------------ H1

describe('H1 Daily Tomb: the ranked seed is never handed out before the ranked run', () => {
  test('GET /api/tomb practice seed differs from the ranked ticket seed', async () => {
    const a = await newPlayer()
    const info = await req('GET', '/api/tomb', a)
    const b = await newPlayer() // another player starts the ranked run
    await veteran(b)
    const ranked = await req('POST', '/api/runs', b, { level: 1, mode: 'tomb' })
    assert.equal(ranked.status, 200)
    assert.notEqual(info.body.seed, ranked.body.params.seed)
    // Practice: the public seed; ranked: the secret one, revealed only now.
    assert.equal(info.body.seed, publicTombSeed(tombDayOf(clock)))
    assert.equal(ranked.body.params.seed, tombSeed(SECRET, tombDayOf(clock)))
  })

  test('a fresh account cannot start the ranked attempt (no throwaway seed leaks)', async () => {
    const p = await newPlayer()
    let info = await req('GET', '/api/tomb', p)
    assert.deepEqual(info.body.ranked, { eligible: false, reason: 'progress', readyAt: null })
    let start = await req('POST', '/api/runs', p, { level: 1, mode: 'tomb' })
    assert.equal(start.status, 403)
    assert.deepEqual(start.body, { error: 'tomb_locked' })
    // Progress alone is not enough: the account must also be a day old.
    const id = await publicId(p)
    await pg.query('UPDATE users SET level_reached = 4, created_at = $2 WHERE public_id = $1', [id, new Date(clock.getTime() - 3_600_000)])
    info = await req('GET', '/api/tomb', p)
    assert.equal(info.body.ranked.eligible, false)
    assert.equal(info.body.ranked.reason, 'account_age')
    assert.equal(info.body.ranked.readyAt, new Date(clock.getTime() + 23 * 3_600_000).toISOString())
    assert.equal((await req('POST', '/api/runs', p, { level: 1, mode: 'tomb' })).status, 403)
    // The lock spends nothing: once eligible, the day's attempt is still there.
    advance(23 * 3600)
    start = await req('POST', '/api/runs', p, { level: 1, mode: 'tomb' })
    assert.equal(start.status, 200, JSON.stringify(start.body))
  })
})

// ------------------------------------------------------------ M2 / L2

describe('M2 finish: the ticket is claimed before the replay', () => {
  test('ten parallel finishes of one ticket cost at most one replay', async () => {
    const p = await newPlayer()
    const start = await req('POST', '/api/runs', p, { level: 1 })
    advance(60)
    const all = await Promise.all(Array.from({ length: 10 }, () => req('POST', `/api/runs/${start.body.runId}/finish`, p, idleBody())))
    assert.equal(all.filter((r) => r.status === 200).length, 1)
    assert.ok(replays <= 1, `replayed ${replays} times for one ticket`)
    assert.ok(all.every((r) => r.status === 200 || r.status === 409 || r.status === 503), JSON.stringify(all.map((r) => r.status)))
  })

  test('one replay in flight per account: a second finish gets 503 + Retry-After', async () => {
    const p = await newPlayer()
    const first = await req('POST', '/api/runs', p, { level: 1 })
    advance(60)
    let release!: () => void
    gate = new Promise((r) => (release = r))
    const pending = req('POST', `/api/runs/${first.body.runId}/finish`, p, idleBody())
    for (let i = 0; i < 100 && (await runStatus(first.body.runId)) !== 'verifying'; i++) await new Promise((r) => setTimeout(r, 10))
    // The first ticket is claimed, so a new run may open while it is verified.
    assert.equal(await runStatus(first.body.runId), 'verifying')
    const second = await req('POST', '/api/runs', p, { level: 1 })
    assert.equal(second.status, 200)
    advance(60)
    const busy = await req('POST', `/api/runs/${second.body.runId}/finish`, p, idleBody())
    assert.equal(busy.status, 503)
    assert.equal(busy.headers['retry-after'], '2')
    assert.equal(await runStatus(second.body.runId), 'open')
    release()
    gate = null
    assert.equal((await pending).status, 200)
    assert.equal((await req('POST', `/api/runs/${second.body.runId}/finish`, p, idleBody())).status, 200)
  })

  test('a full replay queue answers 503 and the ticket stays open; the retry is paid', async () => {
    const p = await newPlayer()
    const start = await req('POST', '/api/runs', p, { level: 1 })
    advance(60)
    faults = ['busy']
    const busy = await req('POST', `/api/runs/${start.body.runId}/finish`, p, idleBody())
    assert.equal(busy.status, 503)
    assert.deepEqual(busy.body, { error: 'busy' })
    assert.equal(busy.headers['retry-after'], '2')
    assert.equal(await runStatus(start.body.runId), 'open')
    const retry = await req('POST', `/api/runs/${start.body.runId}/finish`, p, idleBody())
    assert.equal(retry.status, 200)
    assert.equal(retry.body.accepted, true)
  })

  test('the pool queue is bounded: overflow and long waits are answered busy, not queued', async () => {
    const small = new ReplayPool(1, 5000, 1, 100)
    try {
      const job = (): ReplayJob => ({ params: {} as SimParams, simVersion: SIM_VERSION, log: new Uint8Array([1, 2, 3]), maxTicks: 10 })
      const [a, b, c] = [small.run(job()), small.run(job()), small.run(job())]
      // c: the queue (1) is full already.
      assert.deepEqual(await c, { ok: false, error: 'busy', detail: 'queue full' })
      // b: waited behind a (a worker thread still booting) longer than 100 ms.
      assert.equal(((await b) as { error: string }).error, 'busy')
      assert.notEqual(((await a) as { error?: string }).error, 'busy')
      assert.equal(small.queued, 0)
    } finally {
      await small.close()
    }
  })
})

describe('L2 a replay timeout or crash is our fault: 503, the tomb attempt survives', () => {
  test('timeout, then crash, then the retry is ranked and paid', async () => {
    const p = await newPlayer()
    await veteran(p)
    const start = await req('POST', '/api/runs', p, { level: 1, mode: 'tomb' })
    assert.equal(start.status, 200)
    const log = botLog(start.body.params)
    advance(Math.ceil(log.endTick / 60) + 5)
    faults = ['timeout']
    const first = await req('POST', `/api/runs/${start.body.runId}/finish`, p, finishBody(log))
    assert.equal(first.status, 503)
    assert.equal(await runStatus(start.body.runId), 'open')
    faults = ['crash']
    assert.equal((await req('POST', `/api/runs/${start.body.runId}/finish`, p, finishBody(log))).status, 503)
    const retry = await req('POST', `/api/runs/${start.body.runId}/finish`, p, finishBody(log))
    assert.equal(retry.status, 200, JSON.stringify(retry.body))
    assert.equal(retry.body.accepted, true)
    assert.equal(retry.body.tomb.rank, 1)
    const entry = await pg.query<{ status: string }>('SELECT status FROM tomb_entries WHERE run_id = $1', [start.body.runId])
    assert.equal(entry.rows[0].status, 'done')
  })

  test('a log that keeps timing out is deferred on its third try, then rejected only if the long background replay fails too', async () => {
    const p = await newPlayer()
    const start = await req('POST', '/api/runs', p, { level: 1 })
    advance(60)
    faults = ['timeout', 'timeout', 'timeout']
    assert.equal((await req('POST', `/api/runs/${start.body.runId}/finish`, p, idleBody())).status, 503)
    assert.equal((await req('POST', `/api/runs/${start.body.runId}/finish`, p, idleBody())).status, 503)
    const third = await req('POST', `/api/runs/${start.body.runId}/finish`, p, idleBody())
    assert.equal(third.status, 202)
    assert.equal(third.body.pending, true)
    assert.equal(await runStatus(start.body.runId), 'deferred')
    // No endless retries from the client: the ticket is no longer open.
    assert.equal((await req('POST', `/api/runs/${start.body.runId}/finish`, p, idleBody())).status, 409)
    faults = ['timeout']
    assert.equal(await app.verifyDeferred(), 1)
    assert.equal(await runStatus(start.body.runId), 'rejected')
    // Our fault: no suspicion.
    const id = await publicId(p)
    assert.equal((await pg.query<{ suspicion: number }>('SELECT suspicion FROM users WHERE public_id = $1', [id])).rows[0].suspicion, 0)
  })
})

// ------------------------------------------------------------ M3

describe('M3 a new login code signs out the other devices', () => {
  test('after regenerating the code, a session opened with the OLD code is gone', async () => {
    const owner = await newPlayer()
    const me = await req('GET', '/api/me', owner)
    const first = await req('POST', '/api/account/code', owner)
    const thief = await req('POST', '/api/session/login', undefined, { id: me.body.profile.id, code: first.body.code })
    assert.equal(thief.status, 200)
    const thiefCookie = thief.setCookie!.split(';')[0]
    await req('POST', '/api/account/code', owner) // owner notices and rotates the code
    const still = await req('GET', '/api/me', thiefCookie)
    assert.equal(still.status, 401, 'leaked-code session survives code rotation')
    assert.equal((await req('GET', '/api/me', owner)).status, 200)
  })
})

// ------------------------------------------------------------ M4 / L1

describe('M4 IPv6 clients are limited per /64; scrypt work is capped', () => {
  test('ipKey: one /64 is one key; IPv4 and IPv4-mapped are per address', () => {
    assert.equal(ipKey('2001:db8::1'), ipKey('2001:db8::ffff'))
    assert.equal(ipKey('2001:db8:0:0:1:2:3:4'), ipKey('2001:0db8::9'))
    assert.equal(ipKey('2001:db8:aa:bb:1::1'), ipKey('2001:db8:aa:bb:ffff:ffff:ffff:ffff'))
    assert.notEqual(ipKey('2001:db8:aa:bb::1'), ipKey('2001:db8:aa:bc::1'))
    assert.equal(ipKey('2001:db8:aa:bb::1'), 'ip6:2001:db8:aa:bb::/64')
    assert.equal(ipKey('::ffff:198.51.100.7'), ipKey('198.51.100.7'))
    assert.notEqual(ipKey('198.51.100.7'), ipKey('198.51.100.8'))
    assert.equal(ipKey('::1'), 'ip6:0:0:0:0::/64')
  })

  test('account creation from many addresses of one /64 shares one budget', async () => {
    const statuses: number[] = []
    for (let i = 1; i <= 32; i++) statuses.push((await req('POST', '/api/session', undefined, undefined, `2001:db8:77:1::${i.toString(16)}`)).status)
    assert.deepEqual(statuses.slice(0, 30), Array(30).fill(200))
    assert.ok(statuses.slice(30).every((s) => s === 429), JSON.stringify(statuses))
    // Another /64 has its own budget.
    assert.equal((await req('POST', '/api/session', undefined, undefined, '2001:db8:77:2::1')).status, 200)
  })

  test('the semaphore runs at most N at once and refuses beyond its waiting line', async () => {
    const sem = new Semaphore(2, 1)
    let running = 0
    let peak = 0
    const releases: Array<() => void> = []
    const job = () =>
      sem.run(async () => {
        running++
        peak = Math.max(peak, running)
        await new Promise<void>((r) => releases.push(r))
        running--
      })
    const jobs = [job(), job(), job()]
    await assert.rejects(job(), BusyError)
    await new Promise((r) => setTimeout(r, 10))
    assert.equal(peak, 2)
    while (sem.load > 0) {
      releases.shift()?.()
      await new Promise((r) => setTimeout(r, 5))
    }
    await Promise.all(jobs)
    assert.equal(peak, 2)
  })
})

describe('L1 the per-account limiter cannot be reset by inventing cookies', () => {
  test('300+ requests with random bogus cookies from one IP are limited', async () => {
    let limited = 0
    for (let i = 0; i < 320; i++) {
      const r = await req('GET', '/api/leaderboard/1', `ms_sid=bogus${i}`, undefined, '198.51.100.7')
      if (r.status === 429) limited++
    }
    assert.ok(limited > 0, 'every bogus cookie got a fresh 300/min bucket')
  })
})

// ------------------------------------------------------------ M1 / M4: nginx

describe('nginx: finish bodies get through, IPv6 keyed by /64', () => {
  const conf = readFileSync(new URL('../deploy/nginx.conf', import.meta.url), 'utf8')
  test('M1 the finish route allows 160k (as the API does); the rest of /api stays 16k', () => {
    const finish = conf.match(/location\s+~[^{]*finish[^{]*\{[^}]*client_max_body_size\s+(\d+)k/)
    assert.ok(finish && Number(finish[1]) >= 160, 'no finish location with client_max_body_size >= 160k; /api/ caps at 16k')
    const api = conf.match(/location\s+\/api\/\s*\{[^}]*client_max_body_size\s+(\d+)k/)
    assert.equal(api?.[1], '16')
    // The finish location keeps the per-IP limit and the proxy settings.
    const block = conf.match(/location\s+~[^{]*finish[^{]*\{([^}]*)\}/)![1]
    assert.match(block, /limit_req zone=marble_api/)
    assert.match(block, /include \/etc\/nginx\/snippets\/marble-proxy\.conf/)
  })
  test('M4 per-IP zones key IPv6 clients by /64, not by full address', () => {
    assert.doesNotMatch(conf, /limit_req_zone\s+\$binary_remote_addr\s+zone=marble_session/)
    assert.match(conf, /map \$binary_remote_addr \$marble_client \{[^}]*\.\{8\}\)\.\{8\}\$"\s+\$v6net;/)
    const zones = [...conf.matchAll(/limit_(?:req|conn)_zone\s+(\S+)/g)].map((m) => m[1])
    assert.ok(zones.length >= 4)
    assert.ok(zones.every((k) => k === '$marble_client'), zones.join(' '))
  })
})

// ------------------------------------------------------------ L3–L6: deploy and tooling

describe('deploy and tooling', () => {
  test('L3 deploy.sh stages in a mktemp -d directory, not a predictable /tmp path', () => {
    const sh = readFileSync(new URL('../deploy/deploy.sh', import.meta.url), 'utf8')
    assert.match(sh, /STAGE="\$\(ssh "\$SERVER" 'mktemp -d [^']+'\)"/)
    assert.doesNotMatch(sh, /marble-deploy-\$\$/)
    assert.doesNotMatch(sh, /mkdir -p \$STAGE/)
  })

  test('L4 the app role may only INSERT and SELECT on admin_log', async () => {
    const db = new PGlite()
    try {
      await db.exec('CREATE ROLE marble_app NOLOGIN; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO marble_app')
      await migrate(pgliteDb(db))
      const priv = async (table: string, p: string) =>
        (await db.query<{ ok: boolean }>('SELECT has_table_privilege($1, $2, $3) AS ok', ['marble_app', table, p])).rows[0].ok
      assert.equal(await priv('admin_log', 'INSERT'), true)
      assert.equal(await priv('admin_log', 'SELECT'), true)
      assert.equal(await priv('admin_log', 'UPDATE'), false)
      assert.equal(await priv('admin_log', 'DELETE'), false)
      assert.equal(await priv('admin_log', 'TRUNCATE'), false)
      // Other tables keep their row access.
      assert.equal(await priv('users', 'UPDATE'), true)
      // Migrations run on every deploy: still append-only afterwards.
      await migrate(pgliteDb(db))
      assert.equal(await priv('admin_log', 'DELETE'), false)
    } finally {
      await db.close()
    }
  })

  test('L5 the backup unit is sandboxed and needs no sudo; the restore runs as the owner role', () => {
    const unit = readFileSync(new URL('../deploy/marble-backup.service', import.meta.url), 'utf8')
    for (const line of ['NoNewPrivileges=yes', 'ProtectSystem=strict', 'ReadWritePaths=/var/backups/marble', 'PrivateTmp=yes', 'CapabilityBoundingSet=', 'IPAddressAllow=localhost']) {
      assert.ok(unit.split('\n').includes(line), line)
    }
    assert.doesNotMatch(unit, /NoNewPrivileges=no/)
    const sh = readFileSync(new URL('../deploy/backup.sh', import.meta.url), 'utf8')
    assert.doesNotMatch(sh, /\bsudo\b/)
    assert.match(sh, /owner\.env/)
    const doc = readFileSync(new URL('../docs/SECURITY.md', import.meta.url), 'utf8')
    assert.match(doc, /psql[^\n]*marble_owner/)
  })

  test('L6 the dev server binds localhost unless VITE_LAN=1; vite is patched', () => {
    assert.equal(devHost({}), 'localhost')
    assert.equal(devHost({ VITE_LAN: '1' }), true)
    const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')) as { packages: Record<string, { version: string }> }
    const v = lock.packages['node_modules/vite'].version
    const [maj, min, patch] = v.split('.').map(Number)
    assert.ok(maj > 6 || (maj === 6 && (min > 4 || (min === 4 && patch >= 4))), v)
  })
})

// ------------------------------------------------------------ L7

describe('L7 duels and names', () => {
  test('a rejected duel run closes the friend entry; boards and duels show the player tag', async () => {
    const host = await newPlayer()
    const hostId = await publicId(host)
    await req('PUT', '/api/me/name', host, { name: 'Hatshepsut' })
    const run = await req('POST', '/api/runs', host, { level: 1 })
    const log = botLog(run.body.params)
    advance(Math.ceil(log.endTick / 60) + 5)
    const done = await req('POST', `/api/runs/${run.body.runId}/finish`, host, finishBody(log))
    assert.equal(done.body.accepted, true)
    const duel = await req('POST', '/api/duels', host, { runId: run.body.runId })
    assert.equal(duel.status, 200)

    const friend = await newPlayer()
    const start = await req('POST', '/api/runs', friend, { level: 1, mode: 'duel', duelId: duel.body.duelId })
    assert.equal(start.status, 200)
    advance(2)
    // Far more simulated time than the ticket has existed: rejected.
    const forged = await req('POST', `/api/runs/${start.body.runId}/finish`, friend, idleBody(60 * 600))
    assert.equal(forged.body.accepted, false)
    const view = await req('GET', `/api/duels/${duel.body.duelId}`, friend)
    assert.equal(view.body.me.status, 'void')
    assert.equal(view.body.challenger.tag, hostId.slice(-4))
    const board = await req('GET', '/api/leaderboard/1', friend)
    assert.deepEqual(board.body.top[0], { name: 'Hatshepsut', tag: hostId.slice(-4), score: done.body.result.levelScore })
  })

  test('names are NFKC-normalised, invisible characters stripped, look-alikes folded', async () => {
    assert.equal(normalizeName('Ｐａｖｅｌ'), 'Pavel') // full-width
    assert.equal(normalizeName('Pa​vel⁦'), 'Pavel') // zero-width, bidi isolate
    assert.equal(normalizeName('  Pa   vel '), 'Pa vel')
    assert.equal(normalizeName('ㅤPavel'), 'Pavel') // Hangul filler
    assert.equal(normalizeName('Pаvel'), 'Pavel') // Cyrillic a in a Latin name
    assert.equal(normalizeName('Андрей'), 'Андрей') // pure Cyrillic stays
    assert.equal(foldConfusables('Aндрей'), 'Андрей') // Latin A in a Cyrillic name
    assert.equal(normalizeName('Gülnar Əliyeva'), 'Gülnar Əliyeva')
    assert.equal(normalizeName('Şükrü_07'), 'Şükrü_07')
    const p = await newPlayer()
    const res = await req('PUT', '/api/me/name', p, { name: 'Pаv​el' })
    assert.equal(res.status, 200)
    assert.equal(res.body.profile.name, 'Pavel')
    assert.equal((await req('PUT', '/api/me/name', p, { name: '​​​' })).status, 400)
  })

  test('the tomb board shows each name with the player id tag', async () => {
    const p = await newPlayer()
    const id = await veteran(p)
    await req('PUT', '/api/me/name', p, { name: 'Nefer' })
    const start = await req('POST', '/api/runs', p, { level: 1, mode: 'tomb' })
    const log = botLog(start.body.params)
    advance(Math.ceil(log.endTick / 60) + 5)
    assert.equal((await req('POST', `/api/runs/${start.body.runId}/finish`, p, finishBody(log))).body.accepted, true)
    const info = await req('GET', '/api/tomb', p)
    assert.equal(info.body.top[0].name, 'Nefer')
    assert.equal(info.body.top[0].tag, id.slice(-4))
  })
})
