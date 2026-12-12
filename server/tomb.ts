/**
 * Daily Tomb, server side: the day's secret seed and the leaderboard.
 * Rules shared with the client (level, hero, rewards) are in src/core/tomb.ts.
 */
import { createHmac } from 'node:crypto'
import { TOMB_MIN_ACCOUNT_HOURS, TOMB_MIN_CLEARS, TOMB_ROW, publicTombSeed, shiftDay, tombHero, tombLevel, tombNumber, tombRowReward, TOMB_HERO_LEVEL } from '../src/core'
import type { Queryable } from './db'
import { playerTag } from './names'

/**
 * The day's RANKED seed: HMAC of the date under a server secret. Stable
 * across restarts and servers (same secret), unknowable before the day
 * comes, and only ever sent in the answer that opens a ranked attempt
 * (POST /api/runs {mode:'tomb'}). Practice plays `publicTombSeed(day)`:
 * same chamber and hero, different marbles, so practice is no rehearsal of
 * the ranked board.
 *
 * One board for everyone is the point of the tomb (same marbles, same
 * luck), so the seed is NOT varied per player. The cost is that an account
 * that has started today's ranked attempt knows the seed and could pass it
 * on; `tombEligibility` makes such accounts cost a day's wait and real
 * play each (docs/SECURITY.md, "Honest limits").
 */
export function tombSeed(secret: string, day: string): number {
  // 31 bits: runs.seed is a signed integer column.
  return createHmac('sha256', secret).update('tomb:' + day).digest().readUInt32LE(0) >>> 1
}

/** Why ranked tomb play is refused (403 `tomb_locked`). */
export type TombLock = 'account_age' | 'progress'

/**
 * Whether an account may start a ranked attempt. A fresh throwaway account
 * cannot: it would be a free way to learn the day's ranked seed and hand it
 * to a main account. `readyAt` is when the age rule stops blocking.
 */
export function tombEligibility(
  user: { created_at: Date | string; level_reached: number; adopted_level?: number | null },
  at: Date,
): { eligible: boolean; reason: TombLock | null; readyAt: string | null } {
  const readyAt = new Date(new Date(user.created_at).getTime() + TOMB_MIN_ACCOUNT_HOURS * 3_600_000)
  // Only levels cleared on THIS server count: levels a new account adopted
  // from its device's offline save (adopted_level) were never replayed.
  if (user.level_reached - Math.max(1, user.adopted_level ?? 1) < TOMB_MIN_CLEARS) return { eligible: false, reason: 'progress', readyAt: null }
  if (readyAt.getTime() > at.getTime()) return { eligible: false, reason: 'account_age', readyAt: readyAt.toISOString() }
  return { eligible: true, reason: null, readyAt: null }
}

/** Leaderboard rows hide banned and flagged accounts and nameless guests. */
const VISIBLE = `t.status = 'done' AND u.banned = false AND u.suspicion < 5`

/** One leaderboard row (public name, id tag, score, hero badge). */
export interface TombBoardRow {
  name: string
  /** End of the player id: two players never look the same. */
  tag: string
  score: number
  cleared: boolean
  badge: string | null
}

/** The day's top `limit` paid tomb runs and the player count. */
export async function tombBoard(q: Queryable, day: string, limit = 20): Promise<{ top: TombBoardRow[]; players: number }> {
  const { rows } = await q.query<{ name: string; public_id: string; score: number; cleared: boolean; badge: string | null }>(
    `SELECT u.name, u.public_id, t.score, t.cleared, t.badge FROM tomb_entries t JOIN users u ON u.id = t.user_id
     WHERE t.day = $1 AND ${VISIBLE} AND u.name <> ''
     ORDER BY t.score DESC, t.started_at ASC LIMIT $2`,
    [day, limit],
  )
  const count = await q.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tomb_entries t JOIN users u ON u.id = t.user_id WHERE t.day = $1 AND ${VISIBLE}`,
    [day],
  )
  return { top: rows.map((r) => ({ name: r.name, tag: playerTag(r.public_id), score: r.score, cleared: r.cleared, badge: r.badge })), players: count.rows[0]?.n ?? 0 }
}

/** 1-based rank of a score among the day's visible finished attempts. */
export async function tombRank(q: Queryable, day: string, score: number): Promise<number> {
  const { rows } = await q.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tomb_entries t JOIN users u ON u.id = t.user_id
     WHERE t.day = $1 AND ${VISIBLE} AND t.score > $2`,
    [day, score],
  )
  return (rows[0]?.n ?? 0) + 1
}

/**
 * Everything the tomb screen shows. `seed` is the PRACTICE seed (public);
 * the ranked one is revealed only when the ranked attempt starts.
 */
export async function tombInfo(q: Queryable, user: { id: string; tomb_steps: number; created_at: Date | string; level_reached: number }, day: string, at: Date) {
  const userId = user.id
  const steps = user.tomb_steps
  const mine = await q.query<{ status: string; score: number; cleared: boolean; timeline: number[] | null }>(
    'SELECT status, score, cleared, timeline FROM tomb_entries WHERE user_id = $1 AND day = $2',
    [userId, day],
  )
  const me = mine.rows[0]
  const board = await tombBoard(q, day)
  const tomorrow = shiftDay(day, 1)
  // A finished attempt already moved the row; an attempt that was started
  // (even abandoned) means today's step is spent.
  const doneToday = me?.status === 'done'
  return {
    day,
    number: tombNumber(day),
    level: tombLevel(day),
    hero: tombHero(day),
    heroLevel: TOMB_HERO_LEVEL,
    seed: publicTombSeed(day),
    ranked: tombEligibility(user, at),
    reward: tombRowReward(doneToday ? steps - 1 : steps),
    me: me
      ? {
          status: me.status,
          score: me.score,
          cleared: me.cleared,
          timeline: me.timeline ?? [],
          rank: me.status === 'done' ? await tombRank(q, day, me.score) : null,
        }
      : null,
    players: board.players,
    top: board.top,
    row: { steps, rewards: TOMB_ROW },
    tomorrow: {
      day: tomorrow,
      number: tombNumber(tomorrow),
      level: tombLevel(tomorrow),
      reward: tombRowReward(me ? steps : steps + 1),
    },
  }
}
