/**
 * Operator CLI — runs ON the server with direct database access. There is no
 * HTTP admin endpoint on purpose: an API that can mint coins is a cheat
 * vector no matter how it is protected. Every change is written to
 * `admin_log` (who, when, what).
 *
 * Production:  sudo sh -c 'set -a; . /etc/marble/api.env; set +a; node /srv/marble/api/admin.mjs show MS-7K3F9QXA'
 * Local dev:   npm run admin -- show MS-7K3F9QXA      (stop `npm run api:dev` first: PGlite is single-process)
 *
 *   show   <id>                           profile, balance, suspicion
 *   grant  <id> [--coins N] [--gems N] [--level N]   add currency (negative N subtracts); unlock up to level N
 *   ban    <id> | unban <id>
 *   top    [N]                            richest / most suspicious accounts
 *   suspects [N]                         accounts by automation heuristics (avg replay suspicion; review only)
 */
import { userInfo } from 'node:os'
import type { Db } from './db'
import { migrate, pgDb } from './db'

const MAX_GRANT = 100_000_000

async function open(): Promise<Db> {
  if (process.env.DATABASE_URL) return pgDb(process.env.DATABASE_URL)
  const { PGlite } = await import('@electric-sql/pglite')
  const pg = new PGlite(process.env.PGLITE_DIR ?? '.data/pglite')
  const wrap = (q: { query: typeof pg.query }) => ({ query: (sql: string, p?: readonly unknown[]) => q.query(sql, p as unknown[]) as never })
  const db: Db = { ...wrap(pg), tx: (fn) => pg.transaction((tx) => fn(wrap(tx))), close: () => pg.close() }
  await migrate(db)
  return db
}

function flag(args: string[], name: string): number {
  const i = args.indexOf(`--${name}`)
  if (i < 0) return 0
  const n = Number(args[i + 1])
  if (!Number.isInteger(n) || Math.abs(n) > MAX_GRANT) throw new Error(`--${name} must be an integer up to ±${MAX_GRANT}`)
  return n
}

function publicId(raw: string | undefined): string {
  const id = (raw ?? '').trim().toUpperCase()
  if (!/^MS-[2-9A-HJ-NP-Z]{8}$/.test(id)) throw new Error('player id looks like MS-XXXXXXXX')
  return id
}

async function main(): Promise<void> {
  const [cmd, ...args] = process.argv.slice(2)
  const operator = process.env.OPERATOR ?? process.env.SUDO_USER ?? userInfo().username
  const db = await open()
  try {
    if (cmd === 'show') {
      const { rows } = await db.query(
        `SELECT public_id, name, coins, gems, level_reached, suspicion, banned, owned, equipped_skin, equipped_marbles
         FROM users WHERE public_id = $1`,
        [publicId(args[0])],
      )
      console.table(rows)
    } else if (cmd === 'grant') {
      const id = publicId(args[0])
      const coins = flag(args, 'coins')
      const gems = flag(args, 'gems')
      const level = Math.max(0, Math.min(100, flag(args, 'level')))
      if (!coins && !gems && !level) throw new Error('nothing to grant: use --coins N, --gems N and/or --level N')
      await db.tx(async (q) => {
        const { rows } = await q.query<{ id: string; coins: number; gems: number }>(
          `UPDATE users SET coins = GREATEST(0, coins + $2), gems = GREATEST(0, gems + $3),
             level_reached = GREATEST(level_reached, $4)
           WHERE public_id = $1 RETURNING id, coins, gems`,
          [id, coins, gems, level],
        )
        if (!rows[0]) throw new Error(`no player ${id}`)
        await q.query(`INSERT INTO admin_log (operator, user_id, action, detail) VALUES ($1, $2, 'grant', $3)`, [
          operator,
          rows[0].id,
          JSON.stringify({ coins, gems, level }),
        ])
        console.log(`${id}: coins ${rows[0].coins}, gems ${rows[0].gems}`)
      })
    } else if (cmd === 'ban' || cmd === 'unban') {
      const id = publicId(args[0])
      const { rows } = await db.query<{ id: string }>('UPDATE users SET banned = $2 WHERE public_id = $1 RETURNING id', [
        id,
        cmd === 'ban',
      ])
      if (!rows[0]) throw new Error(`no player ${id}`)
      if (cmd === 'ban') await db.query('DELETE FROM sessions WHERE user_id = $1', [rows[0].id])
      await db.query(`INSERT INTO admin_log (operator, user_id, action) VALUES ($1, $2, $3)`, [operator, rows[0].id, cmd])
      console.log(`${id}: ${cmd}ned`)
    } else if (cmd === 'top') {
      const n = Math.min(100, Math.max(1, Number(args[0]) || 20))
      const { rows } = await db.query(
        `SELECT public_id, name, coins, gems, level_reached, suspicion, banned FROM users
         ORDER BY suspicion DESC, coins DESC LIMIT $1`,
        [n],
      )
      console.table(rows)
    } else if (cmd === 'suspects') {
      // Heuristic scores (server/heuristics.ts) over the last 30 days: a list
      // to review by hand, never an automatic verdict.
      const n = Math.min(100, Math.max(1, Number(args[0]) || 20))
      const { rows } = await db.query(
        `SELECT u.public_id, u.name, count(*)::int AS runs, round(avg(p.suspicion))::int AS avg_suspicion,
                max(p.suspicion) AS max_suspicion, count(*) FILTER (WHERE p.suspicion >= 70)::int AS high_runs, u.banned
         FROM replays p JOIN runs r ON r.id = p.run_id JOIN users u ON u.id = r.user_id
         WHERE p.created_at > now() - interval '30 days'
         GROUP BY u.id HAVING count(*) >= 3
         ORDER BY avg(p.suspicion) DESC LIMIT $1`,
        [n],
      )
      console.table(rows)
    } else {
      console.log('usage: admin show|grant|ban|unban|top|suspects …  (see server/admin.ts)')
      process.exitCode = 2
    }
  } finally {
    await db.close()
  }
}

main().catch((err) => {
  console.error(String(err instanceof Error ? err.message : err))
  process.exit(1)
})
