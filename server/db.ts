/**
 * Minimal database layer: parameterised queries and transactions only.
 *
 * Every query goes through `$1, $2 ...` placeholders — string-built SQL is
 * never used, which rules out SQL injection by construction. The same
 * interface is backed by `pg` in production and by PGlite (real Postgres in
 * WebAssembly) in tests.
 */
import pg from 'pg'

/** Anything that can run a parameterised query (the pool or a transaction). */
export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<{ rows: T[] }>
}

/** The database handle the app uses: queries, transactions, close. */
export interface Db extends Queryable {
  /** Runs `fn` in one transaction; rolls back if it throws. */
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>
  close(): Promise<void>
}

/** Production `Db` on a `pg` pool (10 connections, 5 s statement timeout). */
export function pgDb(connectionString: string): Db {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    // Kill runaway queries instead of letting them pile up.
    statement_timeout: 5_000,
  })
  return {
    query: (sql, params) => pool.query(sql, params as unknown[]) as never,
    async tx(fn) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const out = await fn({ query: (sql, params) => client.query(sql, params as unknown[]) as never })
        await client.query('COMMIT')
        return out
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw err
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}

/**
 * The whole schema, idempotent (`IF NOT EXISTS`, additive `ALTER`s). To
 * change it: append statements here (never edit or drop old ones in place,
 * existing servers replay this text), add a test on PGlite, and on the
 * server run `node index.mjs --migrate-only` with the OWNER role
 * (deploy/deploy.sh does it). The app role has DML rights only.
 */
export const SCHEMA = /* sql */ `
CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  coins         integer NOT NULL DEFAULT 0 CHECK (coins >= 0),
  level_reached integer NOT NULL DEFAULT 1 CHECK (level_reached BETWEEN 1 AND 101),
  stats         jsonb NOT NULL DEFAULT '{}'::jsonb,
  owned         text[] NOT NULL DEFAULT '{}',
  equipped_skin text,
  inventory     jsonb NOT NULL DEFAULT '{}'::jsonb,
  banned        boolean NOT NULL DEFAULT false,
  suspicion     integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  bytea PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  last_seen   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS runs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level       integer NOT NULL CHECK (level BETWEEN 1 AND 100),
  seed        integer NOT NULL,
  boosters    text[] NOT NULL DEFAULT '{}',
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'abandoned', 'rejected')),
  result      jsonb,
  coins_paid  integer NOT NULL DEFAULT 0,
  doubled     boolean NOT NULL DEFAULT false,
  flags       text[] NOT NULL DEFAULT '{}'
);
-- v0.12: deterministic replay. The ticket stores the exact simulation input.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS sim_version integer;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS params jsonb;
CREATE INDEX IF NOT EXISTS runs_user_status ON runs(user_id, status);
-- At most one live ticket per account, enforced by the database itself.
CREATE UNIQUE INDEX IF NOT EXISTS runs_one_open ON runs(user_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS level_results (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level      integer NOT NULL CHECK (level BETWEEN 1 AND 100),
  stars      integer NOT NULL DEFAULT 0 CHECK (stars BETWEEN 0 AND 3),
  best_score integer NOT NULL DEFAULT 0 CHECK (best_score >= 0),
  PRIMARY KEY (user_id, level)
);
CREATE INDEX IF NOT EXISTS level_results_board ON level_results(level, best_score DESC);

CREATE TABLE IF NOT EXISTS missions (
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day           text NOT NULL,
  state         jsonb NOT NULL,
  bonus_claimed boolean NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS daily_rewards (
  user_id   uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  claims    integer NOT NULL DEFAULT 0,
  last_day  text
);

CREATE TABLE IF NOT EXISTS achievements (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id          text NOT NULL,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

-- v0.6: gems, public player id, marble sets.
ALTER TABLE users ADD COLUMN IF NOT EXISTS gems integer NOT NULL DEFAULT 0 CHECK (gems >= 0);
ALTER TABLE users ADD COLUMN IF NOT EXISTS public_id text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS equipped_marbles text;
-- Back-fill: 8 hex digits of md5(id). 32 bits can collide (about 1 % at
-- 10k accounts), and a collision used to fail the unique index below and
-- with it every boot. Now a clash takes md5(id || ':' || n) for the next n,
-- oldest account first, so an id never changes once given. Duplicates left
-- by an older back-fill whose index creation failed are re-issued the same
-- way (the oldest account keeps the id). These hex ids contain 0 and 1,
-- which new ids never do; login accepts both forms (normalizePublicId).
DO $$ DECLARE r record; cand text; n int; BEGIN FOR r IN SELECT u.id FROM users u WHERE u.public_id IS NULL OR EXISTS (SELECT 1 FROM users o WHERE o.public_id = u.public_id AND (o.created_at, o.id) < (u.created_at, u.id)) ORDER BY u.created_at, u.id LOOP n := 0; LOOP cand := 'MS-' || upper(substr(md5(r.id::text || CASE WHEN n = 0 THEN '' ELSE ':' || n END), 1, 8)); EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE public_id = cand AND id <> r.id); n := n + 1; END LOOP; UPDATE users SET public_id = cand WHERE id = r.id; END LOOP; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS users_public_id ON users(public_id);

-- v0.7: login code, so one account can be opened on another device.
-- Stored as scrypt(salt, code): salt (16 bytes) || hash (32 bytes).
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_hash bytea;
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_set_at timestamptz;

-- v0.8: shop slots for shot trails and aim-line styles.
ALTER TABLE users ADD COLUMN IF NOT EXISTS equipped_trail text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS equipped_aim text;
-- Hero equipped when the run ticket opened: its power bounds the result.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS hero text;

-- v0.8: chapter chests on the world map, one claim per chapter.
CREATE TABLE IF NOT EXISTS chapter_chests (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chapter    integer NOT NULL CHECK (chapter BETWEEN 1 AND 10),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, chapter)
);

-- Every manual balance change by an operator, for the record.
CREATE TABLE IF NOT EXISTS admin_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  operator   text NOT NULL,
  user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  action     text NOT NULL,
  detail     jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- Input logs of finished runs, replayed by the server (ghosts, audits, heuristics).
CREATE TABLE IF NOT EXISTS replays (
  run_id       uuid PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
  sim_version  integer NOT NULL,
  log          bytea NOT NULL,
  trace        bytea,
  server_hash  bigint NOT NULL,
  client_hash  bigint NOT NULL,
  desync       boolean NOT NULL DEFAULT false,
  sim_ticks    integer NOT NULL,
  wall_ms      integer NOT NULL,
  suspicion    integer NOT NULL DEFAULT 0,
  signals      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- v0.12: run modes (campaign, tomb, duel).
ALTER TABLE runs ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'campaign';

-- Daily Tomb: one ranked attempt per account and UTC day. The row is
-- written when the attempt STARTS, so quitting a bad start burns it.
CREATE TABLE IF NOT EXISTS tomb_entries (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        text NOT NULL,
  run_id     uuid REFERENCES runs(id) ON DELETE SET NULL,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'void')),
  score      integer NOT NULL DEFAULT 0,
  cleared    boolean NOT NULL DEFAULT false,
  badge      text,
  timeline   jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS tomb_board ON tomb_entries(day, score DESC);
-- Steps on the 7-day tomb reward row (never reset).
ALTER TABLE users ADD COLUMN IF NOT EXISTS tomb_steps integer NOT NULL DEFAULT 0;

-- Friend ghost duels: a finished, replayed run anyone with the link can race.
CREATE TABLE IF NOT EXISTS duels (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenger  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  run_id      uuid NOT NULL UNIQUE REFERENCES runs(id) ON DELETE CASCADE,
  level       integer NOT NULL,
  params      jsonb NOT NULL,
  score       integer NOT NULL,
  cleared     boolean NOT NULL,
  timeline    jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS duels_challenger ON duels(challenger, created_at);
CREATE TABLE IF NOT EXISTS duel_entries (
  duel_id    uuid NOT NULL REFERENCES duels(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  run_id     uuid REFERENCES runs(id) ON DELETE SET NULL,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'void')),
  score      integer NOT NULL DEFAULT 0,
  cleared    boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (duel_id, user_id)
);

-- v0.15: live-ops events (src/core/events.ts). Event runs carry the event
-- and stage; progress counts tokens from replayed runs only; every tier is
-- paid at most once (primary key).
ALTER TABLE runs ADD COLUMN IF NOT EXISTS event_id text;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS event_stage integer;
CREATE TABLE IF NOT EXISTS event_progress (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id   text NOT NULL,
  tokens     integer NOT NULL DEFAULT 0 CHECK (tokens >= 0),
  stages     integer NOT NULL DEFAULT 0 CHECK (stages BETWEEN 0 AND 12),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);
CREATE TABLE IF NOT EXISTS event_claims (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id   text NOT NULL,
  tier       integer NOT NULL CHECK (tier BETWEEN 0 AND 7),
  coins      integer NOT NULL DEFAULT 0,
  item       text,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id, tier)
);

-- v0.17: a finish claims its ticket (open -> verifying) before the replay,
-- so parallel finishes of one ticket cost one replay. verify_tries counts
-- replays that failed on our side (timeout, crash): the ticket reopens for
-- a retry, up to a limit. NOT VALID: existing rows already satisfy it, and
-- re-adding it on every migrate must not scan the table.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS verify_tries integer NOT NULL DEFAULT 0;
ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_status_check;
ALTER TABLE runs ADD CONSTRAINT runs_status_check CHECK (status IN ('open', 'verifying', 'deferred', 'done', 'abandoned', 'rejected')) NOT VALID;

-- v0.17: the audit trail is append-only for the app role (the owner's
-- default privileges grant it UPDATE/DELETE on every new table). Only where
-- that role exists: dev and test databases have no marble_app.
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'marble_app') THEN REVOKE UPDATE, DELETE, TRUNCATE ON admin_log FROM marble_app; END IF; END $$;

-- v0.18: a run whose replay failed on OUR side (timeout, crash) on every
-- try is not rejected: it is 'deferred' with its log and replayed later in
-- the background with a long timeout, then paid or rejected.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS deferred_log bytea;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS deferred_trace bytea;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS deferred_paused integer;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS deferred_at timestamptz;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS deferred_claimed timestamptz;
CREATE INDEX IF NOT EXISTS runs_deferred ON runs(deferred_at) WHERE status = 'deferred';

-- v0.18: offline progress a new account adopted from its device (the
-- level it was created at). Only levels past it count as replayed clears.
ALTER TABLE users ADD COLUMN IF NOT EXISTS adopted_level integer NOT NULL DEFAULT 1;

-- v0.18: purchase de-duplication. A purchase that carries a request id is
-- answered from here on a repeat (double tap, retried request), not paid
-- twice. Swept after a day.
CREATE TABLE IF NOT EXISTS purchase_requests (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  answer     jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, request_id)
);
CREATE INDEX IF NOT EXISTS purchase_requests_age ON purchase_requests(created_at);

-- Daily caps for actions the server cannot verify (rewarded ads).
CREATE TABLE IF NOT EXISTS ad_rewards (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     text NOT NULL,
  count   integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
`

/** Runs `SCHEMA` one statement at a time (PGlite's `query` is single-statement). */
export async function migrate(db: Queryable): Promise<void> {
  // One statement per call: works on every driver (PGlite's `query` is single-statement).
  const statements = SCHEMA.split(/;\s*\n/)
    .map((s) => s.replace(/--.*$/gm, '').trim())
    .filter(Boolean)
  for (const sql of statements) await db.query(sql)
}
