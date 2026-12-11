/**
 * Local development server: the real API on an embedded Postgres (PGlite),
 * no database install needed. Data lives in .data/pglite (gitignored).
 * NEVER use this in production — see server/index.ts and deploy/.
 *
 *   npm run api:dev        # API on 127.0.0.1:8787
 *   VITE_SERVER=1 npm run dev
 */
import { mkdirSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { PGlite } from '@electric-sql/pglite'
import { buildApp } from './app'
import { migrate, type Db, type Queryable } from './db'

const dir = process.env.PGLITE_DIR ?? '.data/pglite'
if (dir !== 'memory://') mkdirSync(dir, { recursive: true })
const pg = new PGlite(dir)
const wrap = (q: { query: PGlite['query'] }): Queryable => ({
  query: (sql, params) => q.query(sql, params as unknown[]) as never,
})
const db: Db = { ...wrap(pg), tx: (fn) => pg.transaction((tx) => fn(wrap(tx))), close: () => pg.close() }
await migrate(db)

const app = await buildApp(db, {
  // Dev only: the game may be opened as localhost or via this machine's LAN
  // address (Vite runs with --host, e.g. from a phone).
  origin: process.env.SITE_ORIGIN?.split(',') ?? devOrigins(5173),
  secureCookies: false,
  trustProxy: '127.0.0.1',
  logger: true,
})
function devOrigins(port: number): string[] {
  const hosts = ['localhost', '127.0.0.1']
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) hosts.push(a.address)
  }
  return hosts.map((h) => `http://${h}:${port}`)
}

await app.listen({ host: '127.0.0.1', port: Number(process.env.PORT ?? 8787) })
