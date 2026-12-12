/**
 * Daily Tomb, server side: the day's secret seed and the leaderboard.
 * Rules shared with the client (level, hero, rewards) are in src/core/tomb.ts.
 */
import { createHmac } from 'node:crypto'
import { TOMB_ROW, shiftDay, tombHero, tombLevel, tombNumber, tombRowReward, TOMB_HERO_LEVEL } from '../src/core'
import type { Queryable } from './db'

/**
 * The day's seed: HMAC of the date under a server secret. Stable across
 * restarts and servers (same secret), unknowable before the day comes.
 */
export function tombSeed(secret: string, day: string): number {
  // 31 bits: runs.seed is a signed integer column.
  return createHmac('sha256', secret).update('tomb:' + day).digest().readUInt32LE(0) >>> 1
}

/** Leaderboard rows hide banned and flagged accounts and nameless guests. */
const VISIBLE = `t.status = 'done' AND u.banned = false AND u.suspicion < 5`

export interface TombBoardRow {
  name: string
  score: number
  cleared: boolean
  badge: string | null
}

export async function tombBoard(q: Queryable, day: string, limit = 20): Promise<{ top: TombBoardRow[]; players: number }> {
  const { rows } = await q.query<{ name: string; score: number; cleared: boolean; badge: string | null }>(
    `SELECT u.name, t.score, t.cleared, t.badge FROM tomb_entries t JOIN users u ON u.id = t.user_id
     WHERE t.day = $1 AND ${VISIBLE} AND u.name <> ''
     ORDER BY t.score DESC, t.started_at ASC LIMIT $2`,
    [day, limit],
  )
  const count = await q.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tomb_entries t JOIN users u ON u.id = t.user_id WHERE t.day = $1 AND ${VISIBLE}`,
    [day],
  )
  return { top: rows.map((r) => ({ name: r.name, score: r.score, cleared: r.cleared, badge: r.badge })), players: count.rows[0]?.n ?? 0 }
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

/** Everything the tomb screen shows. */
export async function tombInfo(q: Queryable, secret: string, userId: string, day: string, steps: number) {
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
    seed: tombSeed(secret, day),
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
