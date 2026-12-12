/**
 * Production entry point. Configuration comes only from the environment
 * (systemd EnvironmentFile, mode 600) — never from the repository.
 *
 *   DATABASE_URL   postgres://marble_app:...@127.0.0.1:5432/marble  (DML only)
 *
 * Schema changes are a separate, root-run deploy step with the OWNER role:
 *   DATABASE_URL=postgres://marble_owner:... node index.mjs --migrate-only
 * so the long-running process never holds a password that can alter tables.
 *   SITE_ORIGIN    https://marble.example.com   (exact, no trailing slash)
 *   PORT           8787 (default)
 *   HOST           127.0.0.1 (default — only nginx may talk to us)
 *   TOMB_SECRET    32+ random characters: the Daily Tomb seeds derive from it
 */
import { buildApp } from './app'
import { migrate, pgDb } from './db'

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback
  if (!v) {
    console.error(`missing required environment variable ${name}`)
    process.exit(1)
  }
  return v
}

if (process.argv.includes('--migrate-only')) {
  const owner = pgDb(env('DATABASE_URL'))
  await migrate(owner)
  await owner.close()
  console.log('schema up to date')
  process.exit(0)
}

const origin = env('SITE_ORIGIN')
if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin) && process.env.ALLOW_HTTP_ORIGIN !== '1') {
  console.error('SITE_ORIGIN must be an https:// origin (set ALLOW_HTTP_ORIGIN=1 only for local testing)')
  process.exit(1)
}
const host = env('HOST', '127.0.0.1')
const port = Number(env('PORT', '8787'))

if (env('TOMB_SECRET').length < 32) {
  console.error('TOMB_SECRET must be at least 32 characters')
  process.exit(1)
}
const db = pgDb(env('DATABASE_URL'))

const app = await buildApp(db, {
  origin,
  secureCookies: origin.startsWith('https://'),
  // Only the local reverse proxy may set X-Forwarded-For.
  trustProxy: '127.0.0.1',
  logger: true,
  tombSecret: env('TOMB_SECRET'),
})

// Housekeeping: expired sessions (sliding: unused for 180 days), stale
// tickets, purchase answers kept for de-duplication.
const sweep = async (): Promise<void> => {
  try {
    await db.query('DELETE FROM sessions WHERE expires_at < now()')
    await db.query(
      "UPDATE runs SET status = 'abandoned' WHERE status IN ('open', 'verifying') AND deferred_log IS NULL AND started_at < now() - interval '2 hours'",
    )
    await db.query("DELETE FROM purchase_requests WHERE created_at < now() - interval '1 day'")
  } catch (err) {
    app.log.error(err, 'sweep failed')
  }
}
// A finish claims its ticket ('verifying') for the length of one replay. A
// ticket still claimed at boot was cut off by a restart: give it back to
// its player (or abandon it when they already opened another run).
// A deferred run cut off in its background replay goes back to the queue.
try {
  await db.query("UPDATE runs SET status = 'deferred', deferred_claimed = NULL WHERE status = 'verifying' AND deferred_log IS NOT NULL")
  await db.query(
    `UPDATE runs r SET status = 'open' WHERE r.status = 'verifying'
       AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.user_id = r.user_id AND o.status = 'open')`,
  )
  await db.query("UPDATE runs SET status = 'abandoned' WHERE status = 'verifying'")
} catch (err) {
  app.log.error(err, 'reopening claimed tickets failed')
}
const timer = setInterval(sweep, 15 * 60_000)
timer.unref()
await sweep()

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    clearInterval(timer)
    app
      .close()
      .then(() => db.close())
      .finally(() => process.exit(0))
  })
}

await app.listen({ host, port })
