/**
 * HTTP API. Server-authoritative: the browser asks, the server decides.
 *
 * Security layers (see docs/SECURITY.md):
 *  - Opaque 256-bit session token in an HttpOnly, Secure, SameSite=Strict
 *    cookie; only its SHA-256 is stored, so a database leak leaks no sessions.
 *  - Every mutating request needs the configured Origin and a custom header
 *    (cross-site forms cannot send either) — CSRF defence on top of SameSite.
 *  - Strict zod schemas: unknown fields are rejected, sizes are bounded.
 *  - Per-IP (IPv6 per /64) and per-user rate limits; tiny body limit.
 *  - Parameterised SQL only; atomic conditional updates for money.
 *  - Rewards are computed here from validated counters; runs are single-use
 *    tickets with a server-measured duration.
 *  - Generic error bodies; cookies redacted from logs.
 */
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import Fastify, { type FastifyBaseLogger, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'

declare module 'fastify' {
  interface FastifyInstance {
    /**
     * Replays ONE deferred run (a log whose replay kept failing on our side)
     * with a long timeout and pays or rejects it. Runs every minute; tests
     * call it directly. Resolves to the number of runs settled (0 or 1).
     */
    verifyDeferred(): Promise<number>
  }
}
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import { z } from 'zod'
import { BALANCE, CATALOG, CHAPTER_COUNT, FULL_CATALOG, LEVEL_COUNT, chapterComplete, chestOf, fallbackGems, isPremium, itemById, rollMystery, starsFor } from '../src/core'
import { ALL_DONE_BONUS, advance, dailyReward, missionsFor, type MissionDef } from '../src/core/missions'
import { newlyUnlocked, type Achievement } from '../src/core/achievements'
import type { Db, Queryable } from './db'
import type { SimParams } from '../src/core/sim'
import { SIM_VERSION, LOG_LIMITS, fromBase64 } from '../src/core/sim'
import { campaignParams, SESSION_WINDOW_MS, type PastRun } from './runParams'
import { tombEligibility, tombInfo, tombRank, tombSeed } from './tomb'
import { BusyError, Semaphore, TokenBuckets, blockKey, ipKey } from './limits'
import { normalizeName, playerTag } from './names'
import { tombDayOf, tombParams, tombRowReward } from '../src/core'
import { ReplayPool, type Replayer } from './replay/pool'
import type { ReplayOutcome } from './replay/job'
import { judge, submissionOf, type Verdict } from './verify'
import { suspicionOf } from './heuristics'
import { heroPower, levelCoinReward } from '../src/core/powers'
import {
  OWNED_ITEM_FALLBACK_COINS,
  activeEvent,
  eventById,
  eventParams,
  isClaimable,
  isOpen,
  runTokens,
  stageUnlocked,
  tokenMultiplier,
} from '../src/core/events'
import type { RunSubmission } from './validate'

/** What `buildApp` needs besides the database (server/index.ts fills it from the environment; tests inject clocks and replayers). */
export interface Config {
  /**
   * Exact site origin, e.g. https://marble.example.com. Mutations from other
   * origins are refused. A list is accepted for local dev (localhost + LAN IP).
   */
  origin: string | readonly string[]
  /** Send cookies with the Secure flag (true in production behind TLS). */
  secureCookies: boolean
  /** Trust X-Forwarded-For from these proxies (nginx on localhost). */
  trustProxy: string | boolean
  /** Fastify logger on/off (off in tests). */
  logger: boolean
  /** Clock override for tests. */
  now?: () => Date
  /** Mystery-chest dice override for tests; crypto-backed by default. */
  random?: () => number
  /** Secret behind the Daily Tomb seeds (TOMB_SECRET); a fixed dev value otherwise. */
  tombSecret?: string
  /** Run seed override for tests (reproducible bot runs); CSPRNG by default. */
  seed?: () => number
  /** Run replayer (worker pool by default; tests may inject one). */
  replayer?: Replayer
}

const COOKIE = 'ms_sid'
/**
 * Sessions slide: they end after this many days WITHOUT use, not after this
 * many days of existence. Every use extends them (at most one write a day,
 * see RENEW_EVERY_MS) and re-sends the cookie with a fresh Max-Age.
 */
const SESSION_DAYS = 180
const SESSION_MS = SESSION_DAYS * 86_400_000
/** A session is renewed (expiry pushed back, cookie re-sent) at most this often. */
const RENEW_EVERY_MS = 86_400_000
/**
 * Account creation budget per client (IPv4 address / IPv6 /64) and per
 * block (IPv4 /24 / IPv6 /48): a burst, then a steady refill. A school or a
 * carrier NAT puts many new players behind one address, so the burst is
 * large; the block budget stops rotating through neighbouring addresses.
 */
const CREATE_PER_CLIENT = { burst: 30, perHour: 30 }
const CREATE_PER_BLOCK = { burst: 120, perHour: 120 }
/**
 * Offline progress a brand-new account may adopt from its device, once, at
 * creation (see `adoptionOf` and docs/SECURITY.md "Offline progress").
 */
export const ADOPT_MAX_LEVEL = 21
/** Coin cap of that adoption (see ADOPT_MAX_LEVEL). */
export const ADOPT_MAX_COINS = 1000
/** Replay timeout of a deferred run (background, one at a time; normal finishes get the pool's 2 s). */
const DEFERRED_TIMEOUT_MS = 30_000
/** A deferred replay claimed this long ago without an outcome (a crash, a restart) is taken again. */
const DEFERRED_CLAIM_MS = 10 * 60_000
const RUN_MAX_HOURS = 2
const AD_REWARDS_PER_DAY = 10
const DOUBLE_WINDOW_MIN = 10
/**
 * Coins one account can earn from level results per UTC day. An honest
 * long session (20+ clears on late levels) earns ~4000; a script replaying
 * level 1 forever hits the cap and stops. Missions/daily/achievements are
 * separate and bounded by their own rules.
 */
const RUN_COINS_PER_DAY = 6000
const NAME_RE = /^[\p{L}\p{N} _.-]{2,16}$/u
/**
 * Finish attempts per ticket whose replay timed out or crashed (our side)
 * before the run is DEFERRED: kept with its log and replayed once more in
 * the background with a long timeout (verifyDeferred), never rejected on
 * the spot. A full queue ('busy') does not count as a try.
 */
const MAX_VERIFY_TRIES = 3
const BOOSTER_IDS = CATALOG.filter((i) => i.kind === 'booster').map((i) => i.id)

interface UserRow {
  id: string
  public_id: string
  name: string
  coins: number
  gems: number
  equipped_marbles: string | null
  level_reached: number
  stats: Record<string, number>
  owned: string[]
  equipped_skin: string | null
  equipped_trail: string | null
  equipped_aim: string | null
  inventory: Record<string, number>
  banned: boolean
  tomb_steps: number
  /** level_reached the account was created with (offline progress adopted at creation; 1 if none). */
  adopted_level: number
  suspicion: number
  created_at: Date
  login_hash: Uint8Array | null
}

interface MissionState extends MissionDef {
  progress: number
  claimed: boolean
}

const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest()

/** Short public player code, e.g. MS-7K3F9QXA. No 0/O/1/I to avoid misreading. */
const ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
/** New random public player id (`MS-` + 8 chars, crypto `randomInt`). */
export function newPublicId(): string {
  let out = 'MS-'
  for (let i = 0; i < 8; i++) out += ID_ALPHABET[randomInt(0, ID_ALPHABET.length)]
  return out
}
/**
 * Login code: 12 characters of the same alphabet (60 bits), shown as
 * XXXX-XXXX-XXXX. Together with the public player id it opens the account on
 * another device. Only scrypt(salt, code) is stored.
 */
const CODE_LEN = 12
/** New random login code, formatted `XXXX-XXXX-XXXX`; store only its scrypt hash. */
export function newLoginCode(): string {
  let out = ''
  for (let i = 0; i < CODE_LEN; i++) out += ID_ALPHABET[randomInt(0, ID_ALPHABET.length)]
  return out.replace(/(.{4})(?=.)/g, '$1-')
}
/** Upper-cases and drops separators; null when it cannot be a code. */
export function normalizeLoginCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[\s-]/g, '')
  return new RegExp(`^[${ID_ALPHABET}]{${CODE_LEN}}$`).test(code) ? code : null
}
/**
 * Accepts `MS-XXXXXXXX`, `ms-xxxxxxxx` or the bare 8 characters.
 *
 * Two id formats exist: new ids use ID_ALPHABET (no 0/1/O/I); accounts from
 * before v0.6 were back-filled with 8 HEX digits, which do contain 0 and 1
 * (and never O or I). Both are accepted. O and I appear in neither format,
 * so a typed O is read as 0 and a typed I as 1 (L stays L: new ids use it).
 */
export function normalizePublicId(raw: string): string | null {
  const id = raw.trim().toUpperCase().replace(/^MS-?/, '').replace(/O/g, '0').replace(/I/g, '1')
  return new RegExp(`^[01${ID_ALPHABET}]{8}$`).test(id) ? 'MS-' + id : null
}
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
/**
 * Each scrypt call takes ~16 MB and ~50 ms of a libuv thread. At most two
 * run at once and a short line may wait; beyond that a login is refused
 * with 503 (BusyError) instead of letting a flood of logins eat the
 * service's memory and every thread of the pool.
 */
const SCRYPT_GATE = new Semaphore(2, 32)
function scryptHash(code: string, salt: Buffer): Promise<Buffer> {
  return SCRYPT_GATE.run(
    () =>
      new Promise<Buffer>((resolve, reject) =>
        scrypt(code, salt, 32, SCRYPT, (err, key) => (err ? reject(err) : resolve(key))),
      ),
  )
}
async function hashLoginCode(code: string): Promise<Buffer> {
  const salt = randomBytes(16)
  return Buffer.concat([salt, await scryptHash(code, salt)])
}
async function verifyLoginCode(code: string, stored: Uint8Array | null): Promise<boolean> {
  const buf = stored ? Buffer.from(stored) : null
  // Unknown account or no code set: still pay the scrypt cost, so response
  // time does not reveal which player ids exist.
  const salt = buf && buf.length === 48 ? buf.subarray(0, 16) : Buffer.alloc(16)
  const key = await scryptHash(code, salt)
  return buf !== null && buf.length === 48 && timingSafeEqual(key, buf.subarray(16))
}

const GEMS = BALANCE.economy.gems
const dayOf = (d: Date): string => d.toISOString().slice(0, 10)

// ------------------------------------------------------------ schemas

const levelSchema = z.number().int().min(1).max(LEVEL_COUNT)
const runStartSchema = z
  .object({
    level: levelSchema,
    /** campaign (default), the ranked Daily Tomb attempt, or a friend duel. */
    mode: z.enum(['campaign', 'tomb', 'duel', 'event']).default('campaign'),
    duelId: z.uuid().optional(),
    /** Event runs: which event (an id the calendar makes) and stage. */
    eventId: z.string().max(40).regex(/^[a-z0-9-]+$/).optional(),
    stage: z.number().int().min(1).max(12).optional(),
    boosters: z.array(z.enum(BOOSTER_IDS as [string, ...string[]])).max(3).default([]),
    // Session values the client carries between levels (bounded by the server).
    squash32: z.number().int().min(16).max(61).optional(),
    lives: z.number().int().min(0).max(99).optional(),
    scoreBefore: z.number().int().min(0).max(100_000_000).optional(),
    nextLifeAt: z.number().int().min(0).max(100_000_000).optional(),
  })
  .strict()
/** base64 of at most `bytes` bytes. */
const b64 = (bytes: number) =>
  z
    .string()
    .max(Math.ceil(bytes / 3) * 4)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/)
const runFinishSchema = z
  .object({
    simVersion: z.number().int().min(1).max(1000),
    log: b64(LOG_LIMITS.maxBytes),
    trace: b64(LOG_LIMITS.maxTraceBytes).optional(),
    /** Wall-clock ms the client spent paused or hidden (slow-motion check; claimed). */
    pausedMs: z.number().int().min(0).max(RUN_MAX_HOURS * 3_600_000).default(0),
  })
  .strict()
const duelCreateSchema = z.object({ runId: z.uuid() }).strict()
const DUEL_DAYS = 7
const loginSchema = z.object({ id: z.string().max(20), code: z.string().max(32) }).strict()
/** Normalised first (NFKC, no invisible characters, look-alikes folded; see names.ts), then checked. */
const nameSchema = z.object({ name: z.string().max(64).transform(normalizeName).pipe(z.string().regex(NAME_RE)) }).strict()
/** requestId: one per purchase intent; a repeat of it is answered without paying again. */
const itemSchema = z.object({ itemId: z.string().max(32), requestId: z.uuid().optional() }).strict()
/**
 * Offline progress of the device, offered when its first account is
 * created (bounded and mostly discarded by `adoptionOf`).
 */
const adoptSchema = z
  .object({
    name: z.string().max(64).optional(),
    levelReached: z.number().int().min(1).max(LEVEL_COUNT + 1),
    levelStars: z.record(z.string().regex(/^\d{1,3}$/), z.number().int().min(0).max(3)).optional(),
    coins: z.number().int().min(0).max(1_000_000_000),
  })
  .strict()
const sessionSchema = z.object({ adopt: adoptSchema.optional() }).strict()
type Adopt = z.infer<typeof adoptSchema>

/**
 * What a new account takes over from its device's offline progress. The
 * device's word is not trusted, only bounded:
 *  - levels: at most ADOPT_MAX_LEVEL, and never past the first level the
 *    device itself has no stars for (it cannot have reached level n
 *    without clearing 1..n-1);
 *  - stars: only on those levels, at most 3;
 *  - coins: at most ADOPT_MAX_COINS and at most twice the clear rewards of
 *    the adopted levels;
 *  - nothing else: no gems, items, boosters, stats or scores.
 */
export function adoptionOf(a: Adopt | undefined): { level: number; stars: Array<[number, number]>; coins: number; name: string } | null {
  if (!a) return null
  const stars = new Map<number, number>()
  for (const [k, v] of Object.entries(a.levelStars ?? {})) {
    const level = Number(k)
    if (level >= 1 && level <= LEVEL_COUNT && v >= 1) stars.set(level, Math.min(3, v))
  }
  let contiguous = 0
  while (stars.has(contiguous + 1)) contiguous++
  const level = Math.max(1, Math.min(a.levelReached, contiguous + 1, ADOPT_MAX_LEVEL))
  const { clearBase, clearPerLevel } = BALANCE.economy
  let clearCoins = 0
  for (let l = 1; l < level; l++) clearCoins += clearBase + clearPerLevel * l
  const coins = Math.max(0, Math.min(a.coins, ADOPT_MAX_COINS, 2 * clearCoins))
  let name = ''
  try {
    const n = normalizeName(a.name ?? '')
    if (NAME_RE.test(n)) name = n
  } catch {
    name = ''
  }
  const kept = [...stars].filter(([l]) => l < level).sort((x, y) => x[0] - y[0])
  if (level === 1 && coins === 0 && !name) return null
  return { level, stars: kept, coins, name }
}
const equipSchema = z.object({ itemId: z.string().max(32).nullable() }).strict()
const cosmeticSchema = z
  .object({ slot: z.enum(['trail', 'aimStyle']), itemId: z.string().max(32).nullable() })
  .strict()
/** Equip slot → column; a fixed map, never built from input. */
const COSMETIC_COLUMN = { trail: 'equipped_trail', aimStyle: 'equipped_aim' } as const
/**
 * Uniform [0, 1) from the CSPRNG: the chest roll must not be predictable.
 * 48 random bits read directly: `randomInt` refuses a range of 2^48 (its
 * limit is 2^48 - 1), which made every online chest purchase a 500 until v0.17.
 */
export const cryptoRandom = (): number => randomBytes(6).readUIntBE(0, 6) / 2 ** 48
const OWNABLE = new Set(['frogSkin', 'character', 'marbleSet', 'trail', 'aimStyle'])
const uuidParam = z.object({ id: z.uuid() }).strict()
const indexParam = z.object({ index: z.coerce.number().int().min(0).max(9) }).strict()
const levelParam = z.object({ level: z.coerce.number().int().min(1).max(LEVEL_COUNT) }).strict()
const eventClaimParam = z
  .object({ id: z.string().max(40).regex(/^[a-z0-9-]+$/), tier: z.coerce.number().int().min(0).max(7) })
  .strict()
const chapterParam = z.object({ chapter: z.coerce.number().int().min(1).max(CHAPTER_COUNT) }).strict()

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code)
  }
}

/**
 * Route rate limit. Without a key generator the app-wide one applies: the
 * account when the request carries a VALID session, else the client
 * address (IPv6 per /64). Per-IP buckets alone would lock out whole mobile
 * carriers (CGNAT puts thousands of players behind one address); per-IP
 * flood control also lives in nginx (`limit_req`), in front of this process.
 */
const limit = (max: number, timeWindow: string, keyGenerator?: (req: FastifyRequest) => string | Promise<string>) => ({
  config: { rateLimit: keyGenerator ? { max, timeWindow, keyGenerator } : { max, timeWindow } },
})
const byIp = (req: FastifyRequest): string => ipKey(req.ip)

/**
 * Builds the Fastify app with every route, hook and limit. Used by
 * server/index.ts (production, `pg`), server/dev.ts (PGlite) and the tests
 * (test/server.test.ts, security.test.ts, accounts.test.ts, session.test.ts
 * drive it with `app.inject`). A new route must keep the rules in the file
 * header: CSRF guard, zod-validated body, account-keyed rate limit,
 * `lockUser()` inside a `db.tx` for anything that moves money, and a
 * red-team test in test/server.test.ts.
 */
export async function buildApp(db: Db, config: Config): Promise<FastifyInstance> {
  const now = config.now ?? (() => new Date())
  const random = config.random ?? cryptoRandom
  const replayer = config.replayer ?? new ReplayPool()
  const tombSecret = config.tombSecret ?? 'dev-only-tomb-secret'
  const app = Fastify({
    logger: config.logger
      ? { redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] }
      : false,
    bodyLimit: 16 * 1024,
    trustProxy: config.trustProxy,
    // Never echo internals in errors.
    return503OnClosing: true,
  })

  await app.register(helmet, {
    // JSON API: nothing to load, nothing to frame.
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  })
  await app.register(cookie)

  /**
   * The signed-in account of a request, looked up once per request (the
   * rate limiter needs it before the handler does).
   */
  const sessionOf = new WeakMap<FastifyRequest, Promise<UserRow | null>>()
  function userFromRequest(req: FastifyRequest): Promise<UserRow | null> {
    let p = sessionOf.get(req)
    if (!p) {
      p = lookupSession(req)
      sessionOf.set(req, p)
    }
    return p
  }
  /**
   * Rate-limit bucket: the account behind a session that exists, else the
   * client address. An invented or expired cookie gets the address bucket,
   * so rotating bogus cookies cannot buy fresh per-account buckets.
   */
  async function accountKey(req: FastifyRequest): Promise<string> {
    const user = await userFromRequest(req)
    return user ? 'uid:' + user.id : ipKey(req.ip)
  }

  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    keyGenerator: accountKey,
  })

  // --- CSRF: Origin + custom header on every state-changing request.
  app.addHook('onRequest', async (req) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return
    const origin = req.headers.origin
    const allowed = typeof config.origin === 'string' ? [config.origin] : config.origin
    if (!origin || !allowed.includes(origin)) throw new HttpError(403, 'bad_origin')
    if (req.headers['x-requested-with'] !== 'marble') throw new HttpError(403, 'bad_request_header')
  })

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      // Temporary overload: the client retries after this many seconds.
      if (err.status === 503) reply.header('retry-after', '2')
      return reply.code(err.status).send({ error: err.code })
    }
    if (err instanceof BusyError) return reply.code(503).header('retry-after', '2').send({ error: 'busy' })
    if (err instanceof z.ZodError) return reply.code(400).send({ error: 'bad_request' })
    const status = (err as { statusCode?: number }).statusCode
    if (status === 429) return reply.code(429).send({ error: 'rate_limited' })
    if (status && status >= 400 && status < 500) return reply.code(status).send({ error: 'bad_request' })
    req.log.error(err)
    return reply.code(500).send({ error: 'server_error' })
  })
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found' }))

  // ------------------------------------------------------------ sessions

  /** Requests whose session was just renewed: the cookie is sent again with a fresh Max-Age. */
  const renewed = new WeakSet<FastifyRequest>()

  async function lookupSession(req: FastifyRequest): Promise<UserRow | null> {
    const token = req.cookies?.[COOKIE]
    if (!token || token.length > 128) return null
    const { rows } = await db.query<UserRow & { last_seen: Date; expires_at: Date }>(
      `SELECT u.*, s.last_seen, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > $2`,
      [hashToken(token), now()],
    )
    const user = rows[0]
    if (!user) return null
    const at = now().getTime()
    // Sliding expiry: a session in use is pushed back to a full SESSION_DAYS,
    // at most once a day (one write), and its cookie is re-sent.
    if (new Date(user.expires_at).getTime() < at + SESSION_MS - RENEW_EVERY_MS) {
      await db.query('UPDATE sessions SET last_seen = $2, expires_at = $3 WHERE token_hash = $1', [hashToken(token), now(), new Date(at + SESSION_MS)])
      renewed.add(req)
    } else if (at - new Date(user.last_seen).getTime() > 60_000) {
      await db.query('UPDATE sessions SET last_seen = $2 WHERE token_hash = $1', [hashToken(token), now()])
    }
    return user
  }

  /** Pushes a valid session's expiry back to a full SESSION_DAYS (POST /session). */
  async function renewSession(token: string): Promise<void> {
    await db.query('UPDATE sessions SET last_seen = $2, expires_at = $3 WHERE token_hash = $1', [hashToken(token), now(), new Date(now().getTime() + SESSION_MS)])
  }

  // The session routes set their own cookie; every other route re-sends
  // the cookie when its session was renewed by this request.
  const OWN_COOKIE_ROUTES = new Set(['/api/session', '/api/session/login', '/api/session/logout'])
  app.addHook('preHandler', async (req, reply) => {
    const token = req.cookies?.[COOKIE]
    if (!token || OWN_COOKIE_ROUTES.has(req.routeOptions.url ?? '')) return
    await userFromRequest(req)
    if (renewed.has(req)) setSessionCookie(reply, token)
  })

  async function requireUser(req: FastifyRequest): Promise<UserRow> {
    const user = await userFromRequest(req)
    if (!user) throw new HttpError(401, 'no_session')
    if (user.banned) throw new HttpError(403, 'banned')
    return user
  }

  function setSessionCookie(reply: FastifyReply, token: string): void {
    reply.setCookie(COOKIE, token, {
      httpOnly: true,
      secure: config.secureCookies,
      sameSite: 'strict',
      path: '/api',
      maxAge: SESSION_DAYS * 86_400,
    })
  }

  const createPerClient = new TokenBuckets(CREATE_PER_CLIENT.burst, CREATE_PER_CLIENT.perHour)
  const createPerBlock = new TokenBuckets(CREATE_PER_BLOCK.burst, CREATE_PER_BLOCK.perHour)

  // ------------------------------------------------------------ helpers

  async function loadMissions(q: Queryable, user: UserRow): Promise<{ day: string; state: MissionState[]; bonusClaimed: boolean }> {
    const day = dayOf(now())
    const { rows } = await q.query<{ state: MissionState[]; bonus_claimed: boolean }>(
      'SELECT state, bonus_claimed FROM missions WHERE user_id = $1 AND day = $2',
      [user.id, day],
    )
    if (rows[0]) return { day, state: rows[0].state, bonusClaimed: rows[0].bonus_claimed }
    const state = missionsFor(day, user.level_reached).map((m) => ({ ...m, progress: 0, claimed: false }))
    await q.query(
      'INSERT INTO missions (user_id, day, state) VALUES ($1, $2, $3) ON CONFLICT (user_id, day) DO NOTHING',
      [user.id, day, JSON.stringify(state)],
    )
    return { day, state, bonusClaimed: false }
  }

  async function profile(q: Queryable, userId: string): Promise<Record<string, unknown>> {
    const { rows } = await q.query<UserRow>('SELECT * FROM users WHERE id = $1', [userId])
    const user = rows[0]
    const stars = await q.query<{ level: number; stars: number; best_score: number }>(
      'SELECT level, stars, best_score FROM level_results WHERE user_id = $1',
      [userId],
    )
    const missions = await loadMissions(q, user)
    const daily = await q.query<{ claims: number; last_day: string | null }>(
      'SELECT claims, last_day FROM daily_rewards WHERE user_id = $1',
      [userId],
    )
    const ach = await q.query<{ id: string }>('SELECT id FROM achievements WHERE user_id = $1', [userId])
    const chests = await q.query<{ chapter: number }>('SELECT chapter FROM chapter_chests WHERE user_id = $1 ORDER BY chapter', [userId])
    const claims = daily.rows[0]?.claims ?? 0
    const claimedToday = daily.rows[0]?.last_day === dayOf(now())
    return {
      id: user.public_id,
      name: user.name,
      createdAt: new Date(user.created_at).toISOString(),
      hasLoginCode: user.login_hash !== null,
      coins: user.coins,
      gems: user.gems,
      levelReached: user.level_reached,
      stats: user.stats,
      owned: user.owned,
      equipped: {
        frogSkin: user.equipped_skin ?? undefined,
        marbleSet: user.equipped_marbles ?? undefined,
        trail: user.equipped_trail ?? undefined,
        aimStyle: user.equipped_aim ?? undefined,
      },
      inventory: user.inventory,
      levelStars: Object.fromEntries(stars.rows.map((r) => [r.level, r.stars])),
      bestScores: Object.fromEntries(stars.rows.map((r) => [r.level, r.best_score])),
      missions: { day: missions.day, list: missions.state, bonusClaimed: missions.bonusClaimed },
      daily: { ...dailyReward(claimedToday ? claims - 1 : claims), claimedToday },
      achievements: ach.rows.map((r) => r.id),
      chests: chests.rows.map((r) => r.chapter),
      // The server's clock: missions, the login calendar and the daily caps
      // roll over at UTC midnight BY THIS CLOCK, and the client follows it.
      serverNow: now().getTime(),
    }
  }

  /**
   * Locks the account row for the rest of the transaction and returns its
   * fresh state. Every request that changes coins, progress or missions
   * takes this lock first, so parallel requests of one player run one after
   * another — no lost updates, no double claims.
   */
  async function lockUser(q: Queryable, userId: string): Promise<UserRow> {
    const { rows } = await q.query<UserRow>('SELECT * FROM users WHERE id = $1 FOR UPDATE', [userId])
    if (!rows[0]) throw new HttpError(401, 'no_session')
    return rows[0]
  }

  async function addCoins(q: Queryable, userId: string, amount: number): Promise<void> {
    if (amount <= 0) return
    await q.query('UPDATE users SET coins = coins + $2 WHERE id = $1', [userId, amount])
  }

  /** Atomic spend: fails without touching the balance when it is too low. */
  async function spendCoins(q: Queryable, userId: string, amount: number): Promise<boolean> {
    const { rows } = await q.query(
      'UPDATE users SET coins = coins - $2 WHERE id = $1 AND coins >= $2 RETURNING coins',
      [userId, amount],
    )
    return rows.length === 1
  }

  // ------------------------------------------------------------ routes

  /**
   * The device's session. A valid one is RENEWED (expiry pushed back, cookie
   * re-sent) and its profile returned. Without one, a new guest account is
   * created, within the per-client and per-block creation budget. A new
   * account may adopt the device's offline progress ONCE, here, within the
   * bounds of `adoptionOf`.
   */
  app.post('/api/session', limit(120, '1 hour'), async (req, reply) => {
    const existing = await userFromRequest(req)
    if (existing) {
      const token = req.cookies[COOKIE] as string
      await renewSession(token)
      setSessionCookie(reply, token)
      return { profile: await profile(db, existing.id) }
    }
    const body = sessionSchema.safeParse(req.body ?? {})
    const adopt = adoptionOf(body.success ? body.data.adopt : undefined)

    const at = now().getTime()
    const ck = ipKey(req.ip)
    const bk = blockKey(req.ip)
    if (!createPerClient.has(ck, at) || !createPerBlock.has(bk, at)) {
      reply.header('retry-after', String(Math.max(createPerClient.retryAfter(ck, at), createPerBlock.retryAfter(bk, at), 1)))
      throw new HttpError(429, 'account_budget')
    }
    createPerClient.take(ck, at)
    createPerBlock.take(bk, at)

    const token = randomBytes(32).toString('base64url')
    const userId = await db.tx(async (q) => {
      let id: string | undefined
      // A public id is 40 random bits: a clash is rare, but never a 500.
      for (let i = 0; !id && i < 5; i++) {
        const { rows } = await q.query<{ id: string }>(
          `INSERT INTO users (public_id, name, coins, level_reached, adopted_level) VALUES ($1, $2, $3, $4, $4)
           ON CONFLICT (public_id) DO NOTHING RETURNING id`,
          [newPublicId(), adopt?.name ?? '', adopt?.coins ?? 0, adopt?.level ?? 1],
        )
        id = rows[0]?.id
      }
      if (!id) throw new HttpError(503, 'busy')
      if (adopt) await adoptProgress(q, id, adopt)
      await q.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
        hashToken(token),
        id,
        new Date(at + SESSION_MS),
      ])
      return id
    })
    setSessionCookie(reply, token)
    return { profile: await profile(db, userId), adopted: adopt ? { levelReached: adopt.level, coins: adopt.coins } : null }
  })

  /**
   * Stars of the adopted levels; the achievements and chapter chests the
   * adopted state already satisfies are marked as had, WITHOUT paying them
   * (the device paid them locally; paying again would turn adoption into a
   * gem and coin source).
   */
  async function adoptProgress(q: Queryable, userId: string, adopt: NonNullable<ReturnType<typeof adoptionOf>>): Promise<void> {
    for (const [level, stars] of adopt.stars) {
      await q.query('INSERT INTO level_results (user_id, level, stars, best_score) VALUES ($1, $2, $3, 0)', [userId, level, stars])
    }
    const totalStars = adopt.stars.reduce((sum, [, n]) => sum + n, 0)
    const had = newlyUnlocked(
      { levelsCleared: 0, ballsPopped: 0, longestCombo: 0, longestStreak: 0, powerUpsUsed: 0, coinsCollected: 0, totalStars, levelReached: adopt.level },
      new Set(),
    )
    for (const a of had) await q.query('INSERT INTO achievements (user_id, id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, a.id])
    for (let chapter = 1; chapter <= CHAPTER_COUNT; chapter++) {
      if (chapterComplete(chapter, adopt.level)) {
        await q.query('INSERT INTO chapter_chests (user_id, chapter) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, chapter])
      }
    }
  }

  /**
   * Log in to an existing account with its player id and login code (a
   * second device, or back to a saved account). The device's current
   * account is NOT merged into it: that account stays on the server as it
   * is and can be reopened with its own code. A fresh session token is
   * issued (no session fixation) and the old one on this device is revoked.
   */
  app.post('/api/session/login', limit(10, '15 minutes', byIp), async (req, reply) => {
    const body = loginSchema.parse(req.body)
    const publicId = normalizePublicId(body.id)
    const code = normalizeLoginCode(body.code)
    if (!publicId || !code) throw new HttpError(401, 'bad_login')
    const { rows } = await db.query<UserRow>('SELECT * FROM users WHERE public_id = $1', [publicId])
    const user = rows[0]
    const ok = await verifyLoginCode(code, user?.login_hash ?? null)
    if (!user || !ok) throw new HttpError(401, 'bad_login')
    if (user.banned) throw new HttpError(403, 'banned')

    const old = req.cookies[COOKIE]
    const token = randomBytes(32).toString('base64url')
    await db.tx(async (q) => {
      if (old && old.length <= 128) await q.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(old)])
      await q.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
        hashToken(token),
        user.id,
        new Date(now().getTime() + SESSION_MS),
      ])
    })
    setSessionCookie(reply, token)
    return { profile: await profile(db, user.id) }
  })

  /**
   * Issues a new login code for the signed-in account and returns it ONCE.
   * The previous code stops working, and every OTHER session of the account
   * is signed out: a player who fears the old code leaked takes a new one,
   * and whoever logged in with the leaked code is out too. This device
   * stays signed in.
   */
  app.post('/api/account/code', limit(5, '1 hour'), async (req) => {
    const user = await requireUser(req)
    const code = newLoginCode()
    const hash = await hashLoginCode(normalizeLoginCode(code) as string)
    const current = hashToken(req.cookies[COOKIE] as string)
    await db.tx(async (q) => {
      await q.query('UPDATE users SET login_hash = $2, login_set_at = $3 WHERE id = $1', [user.id, hash, now()])
      await q.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [user.id, current])
    })
    return { code, profile: await profile(db, user.id) }
  })

  app.post('/api/session/logout', async (req, reply) => {
    const token = req.cookies[COOKIE]
    if (token && token.length <= 128) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)])
    reply.clearCookie(COOKIE, { path: '/api' })
    return { ok: true }
  })

  app.get('/api/me', async (req) => {
    const user = await requireUser(req)
    return { profile: await profile(db, user.id) }
  })

  app.put('/api/me/name', limit(10, '1 hour'), async (req) => {
    const user = await requireUser(req)
    const { name } = nameSchema.parse(req.body)
    await db.query('UPDATE users SET name = $2 WHERE id = $1', [user.id, name])
    return { profile: await profile(db, user.id) }
  })

  /** This session's finished campaign runs, newest first (assist, win streak). */
  async function recentRuns(q: Queryable, userId: string): Promise<PastRun[]> {
    const { rows } = await q.query<{ level: number; result: { cleared?: boolean; lives?: number; attempts?: number } | null }>(
      `SELECT level, result FROM runs
       WHERE user_id = $1 AND status = 'done' AND finished_at > $2 AND params IS NOT NULL
       ORDER BY finished_at DESC LIMIT 40`,
      [userId, new Date(now().getTime() - SESSION_WINDOW_MS)],
    )
    return rows.map((r) => ({
      level: r.level,
      cleared: r.result?.cleared === true,
      fails: Math.max(0, (r.result?.attempts ?? 1) - (r.result?.cleared ? 1 : 0)),
    }))
  }

  /**
   * The ranked Daily Tomb attempt: today's level, hero and secret seed,
   * the same parameters for everyone. Starting it spends the day's attempt.
   * This answer is the only place the ranked seed is ever sent. Fresh
   * accounts cannot start one (see tombEligibility).
   */
  async function startTomb(userId: string, _squash32: number) {
    return db.tx(async (q) => {
      const user = await lockUser(q, userId)
      if (!tombEligibility(user, now()).eligible) throw new HttpError(403, 'tomb_locked')
      const day = tombDayOf(now())
      await q.query("UPDATE runs SET status = 'abandoned' WHERE user_id = $1 AND status = 'open'", [user.id])
      const params = tombParams(day, tombSeed(tombSecret, day))
      const run = await q.query<{ id: string }>(
        `INSERT INTO runs (user_id, level, seed, boosters, started_at, sim_version, params, mode, hero)
         VALUES ($1, $2, $3, '{}', $4, $5, $6, 'tomb', $7) RETURNING id`,
        [user.id, params.level, params.seed, now(), SIM_VERSION, JSON.stringify(params), params.hero],
      )
      const badge = user.equipped_skin?.startsWith('char_') ? user.equipped_skin.slice(5) : null
      const entry = await q.query(
        `INSERT INTO tomb_entries (user_id, day, run_id, badge, started_at) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id, day) DO NOTHING RETURNING day`,
        [user.id, day, run.rows[0].id, badge, now()],
      )
      if (!entry.rows.length) throw new HttpError(409, 'tomb_played')
      return { runId: run.rows[0].id, seed: params.seed, simVersion: SIM_VERSION, params, boosters: [], day }
    })
  }

  // ------------------------------------------------------------ live-ops events

  /**
   * An event stage: only while the event runs by THIS clock, only the next
   * stage or one already cleared. Campaign rules of the stage's level, the
   * equipped hero, no boosters.
   */
  async function startEvent(userId: string, eventId: string | undefined, stage: number | undefined, _squash32: number) {
    const ev = eventId ? eventById(eventId) : null
    if (!ev || stage === undefined) throw new HttpError(400, 'bad_request')
    const at = now()
    if (!isOpen(ev, at.getTime())) throw new HttpError(409, 'event_closed')
    return db.tx(async (q) => {
      const user = await lockUser(q, userId)
      const prog = await q.query<{ stages: number }>('SELECT stages FROM event_progress WHERE user_id = $1 AND event_id = $2', [user.id, ev.id])
      if (!stageUnlocked(stage, prog.rows[0]?.stages ?? 0)) throw new HttpError(403, 'stage_locked')
      await q.query("UPDATE runs SET status = 'abandoned' WHERE user_id = $1 AND status = 'open'", [user.id])
      const seed = config.seed ? config.seed() >>> 0 : randomInt(0, 2 ** 31 - 1)
      const hero = user.equipped_skin?.startsWith('char_') ? user.equipped_skin.slice(5) : null
      const params = eventParams(ev, stage, seed, hero)
      if (!params) throw new HttpError(400, 'bad_request')
      const run = await q.query<{ id: string }>(
        `INSERT INTO runs (user_id, level, seed, boosters, started_at, sim_version, params, mode, hero, event_id, event_stage)
         VALUES ($1, $2, $3, '{}', $4, $5, $6, 'event', $7, $8, $9) RETURNING id`,
        [user.id, params.level, seed, at, SIM_VERSION, JSON.stringify(params), params.hero, ev.id, stage],
      )
      return { runId: run.rows[0].id, seed, simVersion: SIM_VERSION, params, boosters: [], eventId: ev.id, stage }
    })
  }

  async function eventProgress(q: Queryable, userId: string, eventId: string) {
    const p = await q.query<{ tokens: number; stages: number }>('SELECT tokens, stages FROM event_progress WHERE user_id = $1 AND event_id = $2', [userId, eventId])
    const c = await q.query<{ tier: number }>('SELECT tier FROM event_claims WHERE user_id = $1 AND event_id = $2 ORDER BY tier', [userId, eventId])
    return { tokens: p.rows[0]?.tokens ?? 0, stages: p.rows[0]?.stages ?? 0, claimed: c.rows.map((r) => r.tier) }
  }

  /** A replayed event run: tokens from the server's own result, stage progress in order. */
  async function finishEvent(q: Queryable, userId: string, runId: string, sub: RunSubmission, verified: Record<string, unknown>) {
    const { rows } = await q.query<{ event_id: string | null; event_stage: number | null; level: number; started_at: Date }>(
      'SELECT event_id, event_stage, level, started_at FROM runs WHERE id = $1',
      [runId],
    )
    const run = rows[0]
    const ev = run?.event_id ? eventById(run.event_id) : null
    if (!run || !ev || !run.event_stage) return { ...verified, profile: await profile(q, userId) }
    const stars = starsFor(run.level, sub.shots, sub.cleared)
    // The multiplier is the one in force when the stage STARTED (a run may end after midnight).
    const tokens = runTokens(stars, sub.cleared, tokenMultiplier(ev, new Date(run.started_at).getTime()))
    const stageDone = sub.cleared ? run.event_stage : 0
    await q.query(
      `INSERT INTO event_progress (user_id, event_id, tokens, updated_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, event_id) DO UPDATE SET tokens = event_progress.tokens + EXCLUDED.tokens, updated_at = EXCLUDED.updated_at`,
      [userId, ev.id, tokens, now()],
    )
    // Stages open in order: clearing stage n counts only right after n - 1.
    if (stageDone > 0) {
      await q.query('UPDATE event_progress SET stages = $3 WHERE user_id = $1 AND event_id = $2 AND stages = $3 - 1', [userId, ev.id, stageDone])
    }
    return {
      ...verified,
      stars,
      event: { eventId: ev.id, tokens, stars, progress: await eventProgress(q, userId, ev.id) },
      profile: await profile(q, userId),
    }
  }

  /** The server's clock and my progress on the events that still matter. */
  app.get('/api/events', async (req) => {
    const user = await requireUser(req)
    const at = now().getTime()
    const ids = new Set<string>()
    const live = activeEvent(at)
    if (live) ids.add(live.id)
    // Finished events whose claim window is still open.
    const recent = await db.query<{ event_id: string }>('SELECT event_id FROM event_progress WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 6', [user.id])
    for (const r of recent.rows) {
      const ev = eventById(r.event_id)
      if (ev && isClaimable(ev, at)) ids.add(ev.id)
    }
    const events = []
    for (const id of ids) events.push({ id, progress: await eventProgress(db, user.id, id) })
    return { serverNow: at, events }
  })

  /**
   * Claims a reached tier. Idempotent: the first call pays (coins, or the
   * event item; coins if it is already owned), every repeat answers what
   * was paid without paying again. Only inside the claim window.
   */
  app.post('/api/events/:id/claim/:tier', limit(30, '1 minute'), async (req) => {
    const session = await requireUser(req)
    const { id, tier } = eventClaimParam.parse(req.params)
    const ev = eventById(id)
    if (!ev || !ev.tiers[tier]) throw new HttpError(404, 'not_found')
    if (!isClaimable(ev, now().getTime())) throw new HttpError(409, 'event_closed')
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      const prev = await q.query<{ coins: number; item: string | null }>(
        'SELECT coins, item FROM event_claims WHERE user_id = $1 AND event_id = $2 AND tier = $3',
        [user.id, ev.id, tier],
      )
      if (prev.rows[0]) {
        return { already: true, coins: prev.rows[0].coins, item: prev.rows[0].item ?? undefined, progress: await eventProgress(q, user.id, ev.id), profile: await profile(q, user.id) }
      }
      const prog = await eventProgress(q, user.id, ev.id)
      const def = ev.tiers[tier]
      if (prog.tokens < def.points) throw new HttpError(409, 'tier_not_reached')
      let coins = def.reward.coins ?? 0
      let item: string | null = null
      if (def.reward.item) {
        if (user.owned.includes(def.reward.item)) coins += OWNED_ITEM_FALLBACK_COINS
        else {
          item = def.reward.item
          await q.query('UPDATE users SET owned = array_append(owned, $2) WHERE id = $1 AND NOT ($2 = ANY(owned))', [user.id, item])
        }
      }
      await q.query('INSERT INTO event_claims (user_id, event_id, tier, coins, item) VALUES ($1, $2, $3, $4, $5)', [user.id, ev.id, tier, coins, item])
      if (coins > 0) await addCoins(q, user.id, coins)
      return { coins, item: item ?? undefined, progress: await eventProgress(q, user.id, ev.id), profile: await profile(q, user.id) }
    })
  })

  // ------------------------------------------------------------ friend duels

  /**
   * A duel opens on the challenger's run exactly as the server replayed it:
   * same parameters (seed, level, boosters), its log as the ghost. One
   * attempt per friend; nobody races their own run.
   */
  async function startDuel(userId: string, duelId: string | undefined, _squash32: number) {
    if (!duelId) throw new HttpError(400, 'bad_request')
    return db.tx(async (q) => {
      const user = await lockUser(q, userId)
      const { rows } = await q.query<{ challenger: string; params: SimParams; level: number }>(
        'SELECT challenger, params, level FROM duels WHERE id = $1 AND expires_at > $2',
        [duelId, now()],
      )
      const duel = rows[0]
      if (!duel) throw new HttpError(404, 'not_found')
      if (duel.challenger === user.id) throw new HttpError(409, 'own_duel')
      await q.query("UPDATE runs SET status = 'abandoned' WHERE user_id = $1 AND status = 'open'", [user.id])
      const run = await q.query<{ id: string }>(
        `INSERT INTO runs (user_id, level, seed, boosters, started_at, sim_version, params, mode, hero)
         VALUES ($1, $2, $3, '{}', $4, $5, $6, 'duel', $7) RETURNING id`,
        [user.id, duel.level, duel.params.seed, now(), SIM_VERSION, JSON.stringify(duel.params), duel.params.hero],
      )
      const entry = await q.query(
        `INSERT INTO duel_entries (duel_id, user_id, run_id, started_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT (duel_id, user_id) DO NOTHING RETURNING duel_id`,
        [duelId, user.id, run.rows[0].id, now()],
      )
      if (!entry.rows.length) throw new HttpError(409, 'duel_played')
      return { runId: run.rows[0].id, seed: duel.params.seed, simVersion: SIM_VERSION, params: duel.params, boosters: [] }
    })
  }

  async function finishDuel(q: Queryable, userId: string, runId: string, sub: RunSubmission, verified: Record<string, unknown>) {
    const { rows } = await q.query<{ duel_id: string; score: number; cleared: boolean }>(
      `UPDATE duel_entries e SET status = 'done', score = $2, cleared = $3
       FROM duels d WHERE e.run_id = $1 AND e.status = 'open' AND d.id = e.duel_id
       RETURNING e.duel_id, d.score, d.cleared`,
      [runId, sub.levelScore, sub.cleared],
    )
    const d = rows[0]
    return {
      ...verified,
      duel: d ? { duelId: d.duel_id, you: sub.levelScore, them: d.score, won: sub.levelScore > d.score } : null,
      profile: await profile(q, userId),
    }
  }

  /** Turns one of my finished, replayed campaign runs into a duel link. */
  app.post('/api/duels', limit(20, '1 hour'), async (req) => {
    const user = await requireUser(req)
    const { runId } = duelCreateSchema.parse(req.body)
    return db.tx(async (q) => {
      const { rows } = await q.query<{ level: number; params: SimParams; result: RunSubmission }>(
        `SELECT r.level, r.params, r.result FROM runs r JOIN replays p ON p.run_id = r.id
         WHERE r.id = $1 AND r.user_id = $2 AND r.status = 'done' AND r.mode = 'campaign' AND r.params IS NOT NULL`,
        [runId, user.id],
      )
      const run = rows[0]
      if (!run) throw new HttpError(404, 'not_found')
      const existing = await q.query<{ id: string }>('SELECT id FROM duels WHERE run_id = $1', [runId])
      if (existing.rows[0]) return { duelId: existing.rows[0].id }
      // The ghost's per-second score comes from the stored log, replayed again here.
      const log = await q.query<{ log: Buffer }>('SELECT log FROM replays WHERE run_id = $1', [runId])
      const ghost = await replayer.run({ params: run.params, simVersion: SIM_VERSION, log: new Uint8Array(log.rows[0].log), maxTicks: LOG_LIMITS.maxTicks })
      if (!ghost.ok) throw new HttpError(409, 'not_duelable')
      const { rows: made } = await q.query<{ id: string }>(
        `INSERT INTO duels (challenger, run_id, level, params, score, cleared, timeline, created_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [user.id, runId, run.level, JSON.stringify(run.params), ghost.summary.levelScore, ghost.summary.cleared, JSON.stringify(ghost.timeline), now(), new Date(now().getTime() + DUEL_DAYS * 86_400_000)],
      )
      return { duelId: made[0].id }
    })
  })

  /** A duel as the friend sees it: who, which level, the ghost's log and score curve. */
  app.get('/api/duels/:id', async (req) => {
    const user = await requireUser(req)
    const { id } = uuidParam.parse(req.params)
    const { rows } = await db.query<{ challenger: string; name: string; public_id: string; level: number; params: SimParams; score: number; cleared: boolean; timeline: number[]; log: Buffer; run_id: string }>(
      `SELECT d.challenger, u.name, u.public_id, d.level, d.params, d.score, d.cleared, d.timeline, p.log, d.run_id
       FROM duels d JOIN users u ON u.id = d.challenger JOIN replays p ON p.run_id = d.run_id
       WHERE d.id = $1 AND d.expires_at > $2`,
      [id, now()],
    )
    const d = rows[0]
    if (!d) throw new HttpError(404, 'not_found')
    const mine = await db.query<{ status: string; score: number; cleared: boolean }>(
      'SELECT status, score, cleared FROM duel_entries WHERE duel_id = $1 AND user_id = $2',
      [id, user.id],
    )
    return {
      duelId: id,
      level: d.level,
      own: d.challenger === user.id,
      challenger: { name: d.name, tag: playerTag(d.public_id), score: d.score, cleared: d.cleared, timeline: d.timeline },
      ghost: { params: d.params, log: Buffer.from(d.log).toString('base64') },
      me: mine.rows[0] ?? null,
    }
  })

  /**
   * Today's tomb: level, hero, the PUBLIC practice seed, whether I may play
   * ranked, my attempt, the leaderboard, the reward row. Never the ranked seed.
   */
  app.get('/api/tomb', async (req) => {
    const user = await requireUser(req)
    return tombInfo(db, user, tombDayOf(now()), now())
  })

  /**
   * Opens a run: the server picks the seed and the full simulation input
   * and keeps them. The client plays exactly this and sends its inputs back.
   */
  app.post('/api/runs', limit(40, '1 minute'), async (req) => {
    const session = await requireUser(req)
    const body = runStartSchema.parse(req.body ?? {})
    const boosters = [...new Set(body.boosters)]

    if (body.mode === 'tomb') return startTomb(session.id, body.squash32 ?? 43)
    if (body.mode === 'duel') return startDuel(session.id, body.duelId, body.squash32 ?? 43)
    if (body.mode === 'event') return startEvent(session.id, body.eventId, body.stage, body.squash32 ?? 43)

    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      if (body.level > user.level_reached) throw new HttpError(403, 'level_locked')
      // One live ticket per account: starting a level abandons the previous one.
      await q.query("UPDATE runs SET status = 'abandoned' WHERE user_id = $1 AND status = 'open'", [user.id])

      // Boosters are consumed here, atomically, or not at all.
      const granted: string[] = []
      for (const id of boosters) {
        const { rows } = await q.query(
          `UPDATE users SET inventory = jsonb_set(inventory, ARRAY[$2::text], to_jsonb((inventory->>$2)::int - 1))
           WHERE id = $1 AND COALESCE((inventory->>$2)::int, 0) > 0 RETURNING id`,
          [user.id, id],
        )
        if (rows.length) granted.push(id)
      }
      const seed = config.seed ? config.seed() >>> 0 : randomInt(0, 2 ** 31 - 1)
      const params = campaignParams({
        level: body.level,
        seed,
        userId: user.id,
        boosters: granted,
        equipped: user.equipped_skin,
        session: body,
        recent: await recentRuns(q, user.id),
      })
      const { rows } = await q.query<{ id: string }>(
        `INSERT INTO runs (user_id, level, seed, boosters, started_at, sim_version, params, hero)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [user.id, body.level, seed, granted, now(), SIM_VERSION, JSON.stringify(params), params.hero],
      )
      return { runId: rows[0].id, seed, simVersion: SIM_VERSION, params, boosters: granted }
    })
  })

  /** Accounts with a replay in flight: at most one per account. */
  const replaying = new Set<string>()

  /**
   * A claimed ticket goes back to 'open' so the client can send it again.
   * If the player has meanwhile opened another run, it cannot (one open
   * ticket per account) and is abandoned, like any ticket a new run replaces.
   */
  async function reopenTicket(runId: string, userId: string): Promise<void> {
    try {
      const { rows } = await db.query(
        `UPDATE runs SET status = 'open' WHERE id = $1 AND status = 'verifying'
           AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.user_id = $2 AND o.status = 'open') RETURNING id`,
        [runId, userId],
      )
      if (rows.length) return
    } catch {
      // A new ticket of the same account won the one-open-ticket index.
    }
    await db.query("UPDATE runs SET status = 'abandoned' WHERE id = $1 AND status = 'verifying'", [runId]).catch(() => undefined)
  }

  /**
   * Closes a run by REPLAYING its input log. The reward is computed from
   * the server's own simulation; nothing the client claims is paid.
   *
   * The ticket is claimed (open → verifying) BEFORE the replay, so parallel
   * finishes of one ticket cost one replay; each account has at most one
   * replay in flight. When the replay could not be done on our side (pool
   * full, timeout, crash) the ticket is reopened and the answer is 503 with
   * Retry-After: the client sends it again, and a tomb attempt is not lost.
   */
  app.post('/api/runs/:id/finish', { ...limit(40, '1 minute'), bodyLimit: 160 * 1024 }, async (req, reply) => {
    const session = await requireUser(req)
    const { id } = uuidParam.parse(req.params)
    const sub0 = runFinishSchema.parse(req.body)
    const arrived = now()

    let log: Uint8Array
    let trace: Uint8Array | undefined
    try {
      log = fromBase64(sub0.log)
      trace = sub0.trace ? fromBase64(sub0.trace) : undefined
    } catch {
      throw new HttpError(400, 'bad_request')
    }

    if (replaying.has(session.id)) throw new HttpError(503, 'busy')
    replaying.add(session.id)
    let claimed = false
    let settled = false
    try {
      const found = await db.query<{ level: number; started_at: Date; sim_version: number | null; params: SimParams | null; mode: string; verify_tries: number }>(
        `UPDATE runs SET status = 'verifying'
         WHERE id = $1 AND user_id = $2 AND status = 'open'
         RETURNING level, started_at, sim_version, params, mode, verify_tries`,
        [id, session.id],
      )
      const ticket = found.rows[0]
      if (!ticket) throw new HttpError(409, 'run_not_open')
      claimed = true
      const wallMs = arrived.getTime() - new Date(ticket.started_at).getTime()
      if (wallMs > RUN_MAX_HOURS * 3600_000) {
        await db.query("UPDATE runs SET status = 'abandoned' WHERE id = $1 AND status = 'verifying'", [id])
        settled = true
        throw new HttpError(409, 'run_expired')
      }
      // Tickets from before the replay protocol, or for another simulation build.
      if (!ticket.params || ticket.sim_version !== SIM_VERSION || sub0.simVersion !== ticket.sim_version) {
        await db.query("UPDATE runs SET status = 'rejected', flags = $2 WHERE id = $1 AND status = 'verifying'", [id, ['sim_version']])
        settled = true
        throw new HttpError(409, 'update_required')
      }
      const params = ticket.params

      const outcome = await replayer.run({
        params,
        simVersion: ticket.sim_version,
        log,
        trace,
        maxTicks: maxTicksFor(wallMs),
      })
      // Our failure, not the run's. A full queue: just retry later. A
      // timeout or a crash: retry, and after MAX_VERIFY_TRIES of them the run
      // is deferred to a background replay instead of being rejected (an
      // honest run under an overloaded host must not be lost).
      if (!outcome.ok && outcome.error === 'busy') {
        req.log.warn({ user: session.id, run: id }, 'replay queue full: ticket reopened, client retries')
        await reopenTicket(id, session.id)
        settled = true
        throw new HttpError(503, 'busy')
      }
      if (!outcome.ok && (outcome.error === 'timeout' || outcome.error === 'crash')) {
        const tries = ticket.verify_tries + 1
        await db.query('UPDATE runs SET verify_tries = $2 WHERE id = $1', [id, tries])
        if (tries < MAX_VERIFY_TRIES) {
          req.log.warn({ user: session.id, run: id, error: outcome.error, tries }, 'replay not done: ticket reopened, client retries')
          await reopenTicket(id, session.id)
          settled = true
          throw new HttpError(503, 'busy')
        }
        await db.query(
          `UPDATE runs SET status = 'deferred', deferred_log = $2, deferred_trace = $3, deferred_paused = $4, deferred_at = $5, deferred_claimed = NULL
           WHERE id = $1 AND status = 'verifying'`,
          [id, Buffer.from(log), trace ? Buffer.from(trace) : null, sub0.pausedMs, arrived],
        )
        settled = true
        req.log.warn({ user: session.id, run: id, error: outcome.error }, 'replay deferred to the background')
        reply.code(202)
        return { accepted: false, pending: true, profile: await profile(db, session.id) }
      }
      const verdict = judge(ticket.level, outcome, wallMs, sub0.pausedMs, params.hero ?? null)
      // Automation heuristics: stored for review, never acted on (see heuristics.ts).
      const sus = outcome.ok ? suspicionOf(outcome.shots, outcome.trace) : null
      const out = await closeRun(req.log, session.id, id, { ...ticket, params }, arrived, wallMs, log, trace, outcome, verdict, sus)
      settled = true
      return out
    } finally {
      if (claimed && !settled) await reopenTicket(id, session.id)
      replaying.delete(session.id)
    }
  })

  /** Ticks a replay may simulate: the ticket's age at arrival, with slack. */
  const maxTicksFor = (wallMs: number): number => Math.min(LOG_LIMITS.maxTicks, Math.ceil((wallMs / 1000) * 60 * 1.1) + 600)

  /**
   * Settles ONE deferred run: replays its stored log with a long timeout
   * (the pool is otherwise idle more often than not by then) and pays or
   * rejects it exactly like a finish would. A timeout or crash even now is
   * a pathological log (honest runs replay in well under 100 ms): rejected,
   * without suspicion. A full queue leaves it for the next round.
   */
  async function verifyDeferred(): Promise<number> {
    if (replaying.size > 0) return 0
    const { rows } = await db.query<{
      id: string; user_id: string; level: number; started_at: Date; sim_version: number | null; params: SimParams | null; mode: string
      deferred_log: Uint8Array; deferred_trace: Uint8Array | null; deferred_paused: number | null; deferred_at: Date
    }>(
      `UPDATE runs SET deferred_claimed = $1
       WHERE id = (SELECT id FROM runs WHERE status = 'deferred' AND (deferred_claimed IS NULL OR deferred_claimed < $2)
                   ORDER BY deferred_at LIMIT 1)
         AND status = 'deferred'
       RETURNING id, user_id, level, started_at, sim_version, params, mode, deferred_log, deferred_trace, deferred_paused, deferred_at`,
      [now(), new Date(now().getTime() - DEFERRED_CLAIM_MS)],
    )
    const run = rows[0]
    if (!run) return 0
    if (!run.params || run.sim_version !== SIM_VERSION) {
      await db.query("UPDATE runs SET status = 'rejected', flags = $2 WHERE id = $1 AND status = 'deferred'", [run.id, ['sim_version']])
      return 1
    }
    const params = run.params
    const log = new Uint8Array(run.deferred_log)
    const trace = run.deferred_trace ? new Uint8Array(run.deferred_trace) : undefined
    const arrived = new Date(run.deferred_at)
    const wallMs = arrived.getTime() - new Date(run.started_at).getTime()
    const outcome = await replayer.run({ params, simVersion: run.sim_version, log, trace, maxTicks: maxTicksFor(wallMs), timeoutMs: DEFERRED_TIMEOUT_MS })
    if (!outcome.ok && outcome.error === 'busy') {
      await db.query('UPDATE runs SET deferred_claimed = NULL WHERE id = $1', [run.id])
      return 0
    }
    // closeRun settles a 'verifying' ticket; a failure puts the run back.
    const moved = await db.query("UPDATE runs SET status = 'verifying' WHERE id = $1 AND status = 'deferred' RETURNING id", [run.id])
    if (!moved.rows.length) return 0
    try {
      const verdict = judge(run.level, outcome, wallMs, run.deferred_paused ?? 0, params.hero ?? null)
      const sus = outcome.ok ? suspicionOf(outcome.shots, outcome.trace) : null
      await closeRun(app.log, run.user_id, run.id, { ...run, params }, arrived, wallMs, log, trace, outcome, verdict, sus)
    } catch (err) {
      await db.query("UPDATE runs SET status = 'deferred', deferred_claimed = NULL WHERE id = $1 AND status = 'verifying'", [run.id])
      throw err
    }
    await db.query('UPDATE runs SET deferred_log = NULL, deferred_trace = NULL WHERE id = $1', [run.id])
    return 1
  }
  app.decorate('verifyDeferred', verifyDeferred)
  const deferredTimer = setInterval(() => {
    void verifyDeferred().catch((err) => app.log.error(err, 'deferred replay failed'))
  }, 60_000)
  deferredTimer.unref()
  app.addHook('onClose', async () => clearInterval(deferredTimer))

  /** Pays (or rejects) a claimed, replayed ticket: one transaction. */
  async function closeRun(
    logger: FastifyBaseLogger,
    userId: string,
    id: string,
    ticket: { level: number; sim_version: number | null; params: SimParams; mode: string },
    arrived: Date,
    wallMs: number,
    log: Uint8Array,
    trace: Uint8Array | undefined,
    outcome: ReplayOutcome,
    verdict: Verdict,
    sus: ReturnType<typeof suspicionOf> | null,
  ) {
    const session = { id: userId }
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      const summary = verdict.summary
      const result = summary ? { ...submissionOf(summary), attempts: summary.attempts, lives: summary.lives, ticks: summary.ticks } : null
      // Single use: only the ticket THIS finish claimed is closed, exactly once.
      const { rows } = await q.query<{ level: number; started_at: Date }>(
        `UPDATE runs SET status = $5, finished_at = $3, result = $4, flags = $6
         WHERE id = $1 AND user_id = $2 AND status = 'verifying' RETURNING level, started_at`,
        [id, user.id, arrived, JSON.stringify(result), verdict.status === 'paid' ? 'done' : 'rejected', verdict.flags],
      )
      const run = rows[0]
      if (!run) throw new HttpError(409, 'run_not_open')
      await q.query(
        `INSERT INTO replays (run_id, sim_version, log, trace, server_hash, client_hash, desync, sim_ticks, wall_ms, suspicion, signals)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          id,
          ticket.sim_version,
          Buffer.from(log),
          trace ? Buffer.from(trace) : null,
          summary?.hash ?? 0,
          outcome.ok ? outcome.claimedHash : 0,
          verdict.desync,
          outcome.ok ? outcome.endTick : 0,
          Math.min(wallMs, 2 ** 31 - 1),
          sus?.score ?? 0,
          JSON.stringify(sus?.signals ?? {}),
        ],
      )
      if (sus && sus.score >= 70) logger.info({ user: user.id, run: id, suspicion: sus.score }, 'automation heuristics')
      if (verdict.desync) logger.warn({ user: user.id, run: id }, 'replay desync (paid from the server result)')
      if (verdict.flags.length) logger.info({ user: user.id, run: id, flags: verdict.flags }, 'run flags')

      if (verdict.status === 'rejected' || !summary) {
        if (verdict.suspicious) await q.query('UPDATE users SET suspicion = suspicion + 1 WHERE id = $1', [user.id])
        if (ticket.mode === 'tomb') await q.query("UPDATE tomb_entries SET status = 'void' WHERE run_id = $1", [id])
        // A rejected duel run closes the friend's entry (it stays spent).
        if (ticket.mode === 'duel') await q.query("UPDATE duel_entries SET status = 'void' WHERE run_id = $1 AND status = 'open'", [id])
        logger.warn({ user: user.id, run: id, flags: verdict.flags }, 'run rejected')
        return { accepted: false, profile: await profile(q, user.id) }
      }
      const sub = submissionOf(summary)
      const verified = { accepted: true, verified: true, desync: verdict.desync, result: { cleared: sub.cleared, levelScore: sub.levelScore, shots: sub.shots, hash: summary.hash } }
      if (ticket.mode === 'tomb') {
        // Ranked tomb: the score goes on the day's board; the row moves one step.
        const entry = await q.query<{ day: string }>(
          `UPDATE tomb_entries SET status = 'done', score = $2, cleared = $3, timeline = $4
           WHERE run_id = $1 AND status = 'open' RETURNING day`,
          [id, sub.levelScore, sub.cleared, JSON.stringify(outcome.ok ? outcome.timeline : [])],
        )
        const day = entry.rows[0]?.day
        if (!day) return { ...verified, profile: await profile(q, user.id) }
        const reward = tombRowReward(user.tomb_steps)
        await q.query('UPDATE users SET coins = coins + $2, gems = gems + $3, tomb_steps = tomb_steps + 1 WHERE id = $1', [user.id, reward.coins, reward.gems])
        return {
          ...verified,
          tomb: { day, score: sub.levelScore, cleared: sub.cleared, rank: await tombRank(q, day, sub.levelScore), reward },
          profile: await profile(q, user.id),
        }
      }
      if (ticket.mode === 'duel') return finishDuel(q, user.id, id, sub, verified)
      if (ticket.mode === 'event') return finishEvent(q, user.id, id, sub, verified)
      const seconds = summary.ticks / 60

      // --- Rewards, computed here from the validated counters.
      const level = run.level
      const stars = starsFor(level, sub.shots, sub.cleared)
      // Shared with the client (src/core/powers): path coins, clear reward,
      // the golden marble, Pickpocket's +25% (replayed casts).
      const rawCoins = levelCoinReward(
        { coinsCollected: sub.coinsCollected, cleared: sub.cleared, level, goldenPopped: summary.goldenPopped ?? 0 },
        heroPower(ticket.params?.hero ?? null),
        sub.heroPowers ?? 0,
      )
      const today = await q.query<{ sum: string | null }>(
        `SELECT SUM(coins_paid) AS sum FROM runs WHERE user_id = $1 AND finished_at >= $2`,
        [user.id, new Date(dayOf(now()) + 'T00:00:00Z')],
      )
      const coinsEarned = Math.max(0, Math.min(rawCoins, RUN_COINS_PER_DAY - Number(today.rows[0]?.sum ?? 0)))

      const s = { ...user.stats } as Record<string, number>
      const inc = (k: string, v: number): void => {
        s[k] = (s[k] ?? 0) + v
      }
      inc('gamesPlayed', 1)
      if (sub.cleared) inc('levelsCleared', 1)
      inc('totalScore', sub.levelScore)
      inc('ballsPopped', sub.ballsPopped)
      inc('powerUpsUsed', sub.powerUpsUsed)
      inc('coinsCollected', sub.coinsCollected)
      inc('playSeconds', Math.round(seconds))
      s.longestCombo = Math.max(s.longestCombo ?? 0, sub.longestCombo)
      s.longestStreak = Math.max(s.longestStreak ?? 0, sub.longestStreak)
      s.bestScore = Math.max(s.bestScore ?? 0, sub.levelScore)

      const reached = sub.cleared ? Math.min(LEVEL_COUNT + 1, Math.max(user.level_reached, level + 1)) : user.level_reached
      await q.query('UPDATE users SET stats = $2, level_reached = $3, coins = coins + $4 WHERE id = $1', [
        user.id,
        JSON.stringify(s),
        reached,
        coinsEarned,
      ])
      await q.query('UPDATE runs SET coins_paid = $2 WHERE id = $1', [id, coinsEarned])
      const prevStars = await q.query<{ stars: number }>(
        'SELECT stars FROM level_results WHERE user_id = $1 AND level = $2',
        [user.id, level],
      )
      const gemsEarned = stars === 3 && (prevStars.rows[0]?.stars ?? 0) < 3 ? GEMS.firstThreeStars : 0
      await q.query(
        `INSERT INTO level_results (user_id, level, stars, best_score) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, level) DO UPDATE
         SET stars = GREATEST(level_results.stars, EXCLUDED.stars),
             best_score = GREATEST(level_results.best_score, EXCLUDED.best_score)`,
        [user.id, level, stars, sub.cleared ? sub.levelScore : 0],
      )

      // --- Missions.
      const missions = await loadMissions(q, { ...user, level_reached: reached })
      const tally = { ...sub, stars }
      const completed: MissionState[] = []
      for (const m of missions.state) {
        const before = m.progress >= m.target
        m.progress = Math.min(m.target, advance(m.kind, m.progress, tally))
        if (!before && m.progress >= m.target) completed.push(m)
      }
      await q.query('UPDATE missions SET state = $3 WHERE user_id = $1 AND day = $2', [
        user.id,
        missions.day,
        JSON.stringify(missions.state),
      ])

      // --- Achievements (auto-paid).
      const totalStars = await q.query<{ sum: string | null }>(
        'SELECT SUM(stars) AS sum FROM level_results WHERE user_id = $1',
        [user.id],
      )
      const have = await q.query<{ id: string }>('SELECT id FROM achievements WHERE user_id = $1', [user.id])
      const unlocked: Achievement[] = newlyUnlocked(
        {
          levelsCleared: s.levelsCleared ?? 0,
          ballsPopped: s.ballsPopped ?? 0,
          longestCombo: s.longestCombo ?? 0,
          longestStreak: s.longestStreak ?? 0,
          powerUpsUsed: s.powerUpsUsed ?? 0,
          coinsCollected: s.coinsCollected ?? 0,
          totalStars: Number(totalStars.rows[0]?.sum ?? 0),
          levelReached: reached,
        },
        new Set(have.rows.map((r) => r.id)),
      )
      for (const a of unlocked) {
        await q.query('INSERT INTO achievements (user_id, id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user.id, a.id])
        await addCoins(q, user.id, a.reward)
      }
      const gemTotal = gemsEarned + unlocked.length * GEMS.perAchievement
      if (gemTotal > 0) await q.query('UPDATE users SET gems = gems + $2 WHERE id = $1', [user.id, gemTotal])

      return {
        ...verified,
        stars,
        coinsEarned,
        gemsEarned: gemTotal,
        missionsCompleted: completed.length,
        achievements: unlocked.map((a) => ({ id: a.id, reward: a.reward })),
        profile: await profile(q, user.id),
      }
    })
  }

  /**
   * Rewarded ad: "double the coins of this run". The server cannot see the
   * ad, so this is capped: once per run, within minutes of finishing, and a
   * daily limit per account. Only the account's LATEST run can be doubled
   * (no run opened after it, whatever became of that one), and only one
   * that paid coins: a double for a run the server never saw must not land
   * on an older one, and a run paid 0 does not spend one of the day's ads.
   */
  app.post('/api/runs/:id/double', limit(10, '1 minute'), async (req) => {
    const session = await requireUser(req)
    const { id } = uuidParam.parse(req.params)
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      const { rows } = await q.query<{ coins_paid: number }>(
        `UPDATE runs r SET doubled = true
         WHERE r.id = $1 AND r.user_id = $2 AND r.status = 'done' AND r.doubled = false
           AND r.finished_at > $3 AND r.coins_paid > 0
           AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.user_id = r.user_id AND o.id <> r.id AND o.started_at >= r.started_at)
         RETURNING coins_paid`,
        [id, user.id, new Date(now().getTime() - DOUBLE_WINDOW_MIN * 60_000)],
      )
      if (!rows[0]) throw new HttpError(409, 'not_doublable')
      const day = dayOf(now())
      const cap = await q.query(
        `INSERT INTO ad_rewards (user_id, day, count) VALUES ($1, $2, 1)
         ON CONFLICT (user_id, day) DO UPDATE SET count = ad_rewards.count + 1
         WHERE ad_rewards.count < $3 RETURNING count`,
        [user.id, day, AD_REWARDS_PER_DAY],
      )
      if (!cap.rows.length) throw new HttpError(429, 'ad_cap')
      const extra = rows[0].coins_paid * (BALANCE.economy.rewardedMultiplier - 1)
      await addCoins(q, user.id, extra)
      return { coins: extra, profile: await profile(q, user.id) }
    })
  })

  // Generous: boosters are bought in bursts. Each buy is still atomic and paid.
  app.post('/api/shop/buy', limit(120, '1 minute'), async (req) => {
    const session = await requireUser(req)
    const { itemId, requestId } = itemSchema.parse(req.body)
    const item = itemById(itemId)
    // Event items are earned on the event track only, never sold.
    if (!item || item.eventOnly) throw new HttpError(404, 'no_item')
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      // A repeat of a purchase already made (double tap, a retried request):
      // the first answer again, nothing paid. The account lock above makes a
      // parallel repeat wait for the first one and then see its row.
      if (requestId) {
        const prev = await q.query<{ answer: Record<string, unknown> }>(
          'SELECT answer FROM purchase_requests WHERE user_id = $1 AND request_id = $2',
          [user.id, requestId],
        )
        if (prev.rows[0]) return { ...prev.rows[0].answer, repeated: true, profile: await profile(q, user.id) }
      }
      const answer = await purchase(q, user, item)
      if (requestId) {
        await q.query('INSERT INTO purchase_requests (user_id, request_id, answer, created_at) VALUES ($1, $2, $3, $4)', [
          user.id,
          requestId,
          JSON.stringify({ itemId: item.id, ...answer }),
          now(),
        ])
      }
      return { ...answer, profile: await profile(q, user.id) }
    })
  })

  /** One purchase, inside the caller's transaction (account row locked). */
  async function purchase(q: Queryable, user: UserRow, item: NonNullable<ReturnType<typeof itemById>>): Promise<{ prize?: string }> {
    {
      if (item.kind === 'mystery') {
        // The server rolls, from the same published odds the shop shows;
        // never a duplicate. Payment and grant are one statement.
        const prize = rollMystery(item, FULL_CATALOG, user.owned, random)
        if (!prize) throw new HttpError(409, 'collection_complete')
        const sql = isPremium(item)
          ? `UPDATE users SET owned = array_append(owned, $2), gems = gems - $3
             WHERE id = $1 AND NOT ($2 = ANY(owned)) AND gems >= $3 RETURNING id`
          : `UPDATE users SET owned = array_append(owned, $2), coins = coins - $3
             WHERE id = $1 AND NOT ($2 = ANY(owned)) AND coins >= $3 RETURNING id`
        const { rows } = await q.query(sql, [user.id, prize.id, item.price])
        if (!rows.length) throw new HttpError(402, isPremium(item) ? 'not_enough_gems' : 'not_enough_coins')
        return { prize: prize.id }
      }
      if (item.kind === 'bundle' && item.bundle) {
        const paid = isPremium(item)
          ? await q.query('UPDATE users SET gems = gems - $2 WHERE id = $1 AND gems >= $2 RETURNING id', [user.id, item.price])
          : { rows: (await spendCoins(q, user.id, item.price)) ? [1] : [] }
        if (!paid.rows.length) throw new HttpError(402, isPremium(item) ? 'not_enough_gems' : 'not_enough_coins')
        for (const [booster, count] of Object.entries(item.bundle)) {
          if (!BOOSTER_IDS.includes(booster)) continue
          await q.query(
            `UPDATE users SET inventory = jsonb_set(inventory, ARRAY[$2::text], to_jsonb(COALESCE((inventory->>$2)::int, 0) + $3))
             WHERE id = $1`,
            [user.id, booster, count],
          )
        }
        return {}
      }
      if (OWNABLE.has(item.kind)) {
        // One statement: ownership check, payment and grant cannot be split
        // by a parallel request. The currency column is chosen from a fixed
        // pair — never from input.
        const sql = isPremium(item)
          ? `UPDATE users SET owned = array_append(owned, $2), gems = gems - $3
             WHERE id = $1 AND NOT ($2 = ANY(owned)) AND gems >= $3 RETURNING id`
          : `UPDATE users SET owned = array_append(owned, $2), coins = coins - $3
             WHERE id = $1 AND NOT ($2 = ANY(owned)) AND coins >= $3 RETURNING id`
        const { rows } = await q.query(sql, [user.id, item.id, item.price])
        if (!rows.length) {
          const owned = await q.query('SELECT 1 FROM users WHERE id = $1 AND $2 = ANY(owned)', [user.id, item.id])
          if (owned.rows.length) throw new HttpError(409, 'already_owned')
          throw new HttpError(402, isPremium(item) ? 'not_enough_gems' : 'not_enough_coins')
        }
      } else {
        if (item.kind !== 'booster') throw new HttpError(404, 'no_item')
        if (!(await spendCoins(q, user.id, item.price))) throw new HttpError(402, 'not_enough_coins')
        await q.query(
          `UPDATE users SET inventory = jsonb_set(inventory, ARRAY[$2::text], to_jsonb(COALESCE((inventory->>$2)::int, 0) + 1))
           WHERE id = $1`,
          [user.id, item.id],
        )
      }
      return {}
    }
  }

  app.post('/api/shop/equip', async (req) => {
    const session = await requireUser(req)
    const { itemId } = equipSchema.parse(req.body)
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      const kind = itemId === null ? undefined : itemById(itemId)?.kind
      if (itemId !== null && ((kind !== 'frogSkin' && kind !== 'character') || !user.owned.includes(itemId))) {
        throw new HttpError(403, 'not_owned')
      }
      await q.query('UPDATE users SET equipped_skin = $2 WHERE id = $1', [user.id, itemId])
      return { profile: await profile(q, user.id) }
    })
  })

  app.post('/api/shop/equip-marbles', async (req) => {
    const session = await requireUser(req)
    const { itemId } = equipSchema.parse(req.body)
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      if (itemId !== null && (itemById(itemId)?.kind !== 'marbleSet' || !user.owned.includes(itemId))) {
        throw new HttpError(403, 'not_owned')
      }
      await q.query('UPDATE users SET equipped_marbles = $2 WHERE id = $1', [user.id, itemId])
      return { profile: await profile(q, user.id) }
    })
  })

  app.post('/api/shop/equip-cosmetic', async (req) => {
    const session = await requireUser(req)
    const { slot, itemId } = cosmeticSchema.parse(req.body)
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      if (itemId !== null && (itemById(itemId)?.kind !== slot || !user.owned.includes(itemId))) {
        throw new HttpError(403, 'not_owned')
      }
      await q.query(`UPDATE users SET ${COSMETIC_COLUMN[slot]} = $2 WHERE id = $1`, [user.id, itemId])
      return { profile: await profile(q, user.id) }
    })
  })

  app.post('/api/missions/:index/claim', async (req) => {
    const session = await requireUser(req)
    const { index } = indexParam.parse(req.params)
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      const day = dayOf(now())
      await loadMissions(q, user)
      const { rows } = await q.query<{ state: MissionState[] }>(
        'SELECT state FROM missions WHERE user_id = $1 AND day = $2 FOR UPDATE',
        [user.id, day],
      )
      const state = rows[0]?.state
      const m = state?.[index]
      if (!m || m.claimed || m.progress < m.target) throw new HttpError(409, 'not_claimable')
      m.claimed = true
      await q.query('UPDATE missions SET state = $3 WHERE user_id = $1 AND day = $2', [user.id, day, JSON.stringify(state)])
      await addCoins(q, user.id, m.reward)
      return { coins: m.reward, profile: await profile(q, user.id) }
    })
  })

  app.post('/api/missions/bonus', async (req) => {
    const session = await requireUser(req)
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      const day = dayOf(now())
      await loadMissions(q, user)
      const { rows } = await q.query<{ state: MissionState[] }>(
        `UPDATE missions SET bonus_claimed = true
         WHERE user_id = $1 AND day = $2 AND bonus_claimed = false RETURNING state`,
        [user.id, day],
      )
      if (!rows[0] || !rows[0].state.every((m) => m.claimed)) throw new HttpError(409, 'not_claimable')
      await addCoins(q, user.id, ALL_DONE_BONUS)
      await q.query('UPDATE users SET gems = gems + $2 WHERE id = $1', [user.id, GEMS.allMissionsBonus])
      return { coins: ALL_DONE_BONUS, profile: await profile(q, user.id) }
    })
  })

  app.post('/api/daily/claim', async (req) => {
    const session = await requireUser(req)
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      const day = dayOf(now())
      await q.query('INSERT INTO daily_rewards (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [user.id])
      const { rows } = await q.query<{ claims: number }>(
        `UPDATE daily_rewards SET claims = claims + 1, last_day = $2
         WHERE user_id = $1 AND (last_day IS NULL OR last_day <> $2) RETURNING claims`,
        [user.id, day],
      )
      if (!rows[0]) throw new HttpError(409, 'already_claimed')
      const { coins, day: slot } = dailyReward(rows[0].claims - 1)
      await addCoins(q, user.id, coins)
      if (slot === 7) await q.query('UPDATE users SET gems = gems + $2 WHERE id = $1', [user.id, GEMS.dailyDay7])
      return { coins, profile: await profile(q, user.id) }
    })
  })

  /**
   * Chapter chest: opens once the chapter's ten levels are cleared. The
   * contents are fixed per chapter (src/core/chapters.ts) and paid here,
   * exactly once per account (primary key on user + chapter).
   */
  app.post('/api/chapters/:chapter/claim', limit(20, '1 minute'), async (req) => {
    const session = await requireUser(req)
    const { chapter } = chapterParam.parse(req.params)
    return db.tx(async (q) => {
      const user = await lockUser(q, session.id)
      if (!chapterComplete(chapter, user.level_reached)) throw new HttpError(409, 'chapter_incomplete')
      const { rows } = await q.query(
        'INSERT INTO chapter_chests (user_id, chapter) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING chapter',
        [user.id, chapter],
      )
      if (!rows[0]) throw new HttpError(409, 'already_claimed')
      const chest = chestOf(chapter)
      let gems = chest.gems
      let item: string | undefined
      if (chest.item) {
        if (user.owned.includes(chest.item)) gems += fallbackGems(chest.item)
        else {
          item = chest.item
          await q.query('UPDATE users SET owned = array_append(owned, $2) WHERE id = $1', [user.id, item])
        }
      }
      await addCoins(q, user.id, chest.coins)
      await q.query('UPDATE users SET gems = gems + $2 WHERE id = $1', [user.id, gems])
      return { coins: chest.coins, gems, item, profile: await profile(q, user.id) }
    })
  })

  app.get('/api/leaderboard/:level', async (req) => {
    const { level } = levelParam.parse(req.params)
    const { rows } = await db.query<{ name: string; public_id: string; best_score: number }>(
      `SELECT u.name, u.public_id, r.best_score FROM level_results r JOIN users u ON u.id = r.user_id
       WHERE r.level = $1 AND r.best_score > 0 AND u.banned = false AND u.suspicion < 5 AND u.name <> ''
       ORDER BY r.best_score DESC LIMIT 20`,
      [level],
    )
    return { level, top: rows.map((r) => ({ name: r.name, tag: playerTag(r.public_id), score: r.best_score })) }
  })

  app.get('/api/health', async () => ({ ok: true }))

  // A pool we created is ours to stop; an injected one belongs to the caller.
  if (!config.replayer) app.addHook('onClose', async () => replayer.close())

  return app
}
