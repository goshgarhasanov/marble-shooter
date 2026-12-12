/**
 * Server-side replay: the worker pool (timeouts, recovery), the verdict
 * rules and the server-decided run parameters.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ReplayPool, inlineReplayer } from '../server/replay/pool'
import { judge } from '../server/verify'
import { accountSalt, assistFailsFrom, campaignParams, winStreakFrom } from '../server/runParams'
import { LOG_LIMITS, SIM_VERSION, defaultParams, encodeLog, encodeTrace, type RunLog } from '../src/core/sim'
import { HUMAN, PERFECT, playLevel } from '../scripts/simBot'

const idle = (endTick: number): RunLog => ({ simVersion: SIM_VERSION, endTick, finalHash: 0, records: [], checkpoints: [] })

test('pool replays a bot run to the same result as the client', async () => {
  const params = defaultParams(13, 4242)
  const { rec } = playLevel(params, PERFECT, 3, LOG_LIMITS.maxTicks)
  const pool = new ReplayPool(2, 5000)
  try {
    const [a, b] = await Promise.all([
      pool.run({ params, simVersion: SIM_VERSION, log: encodeLog(rec.log()), trace: encodeTrace(rec.trace()), maxTicks: LOG_LIMITS.maxTicks }),
      inlineReplayer.run({ params, simVersion: SIM_VERSION, log: encodeLog(rec.log()), maxTicks: LOG_LIMITS.maxTicks }),
    ])
    assert.ok(a.ok && b.ok)
    assert.equal(a.summary.hash, rec.sim.summary().hash)
    assert.equal(a.summary.hash, b.summary.hash)
    assert.equal(a.firstDesync, -1)
    assert.ok(a.trace && a.trace.aim.length > 0)
  } finally {
    await pool.close()
  }
})

test('a job over the time budget is killed; the pool keeps working', async () => {
  const pool = new ReplayPool(1, 1)
  try {
    const slow = await pool.run({ params: defaultParams(99, 1), simVersion: SIM_VERSION, log: encodeLog(idle(LOG_LIMITS.maxTicks)), maxTicks: LOG_LIMITS.maxTicks })
    assert.equal(slow.ok, false)
    assert.equal(!slow.ok && slow.error, 'timeout')
  } finally {
    await pool.close()
  }
  const roomy = new ReplayPool(1, 5000)
  try {
    // A fresh worker answers after a killed one (the replacement path).
    const kill = new ReplayPool(1, 1)
    await kill.run({ params: defaultParams(99, 1), simVersion: SIM_VERSION, log: encodeLog(idle(LOG_LIMITS.maxTicks)), maxTicks: LOG_LIMITS.maxTicks })
    const after = await roomy.run({ params: defaultParams(1, 1), simVersion: SIM_VERSION, log: encodeLog(idle(60)), maxTicks: 100 })
    assert.ok(after.ok)
    await kill.close()
  } finally {
    await roomy.close()
  }
})

test('the tick cap and the version are enforced before simulating', async () => {
  const over = await inlineReplayer.run({ params: defaultParams(1, 1), simVersion: SIM_VERSION, log: encodeLog(idle(5000)), maxTicks: 1000 })
  assert.equal(!over.ok && over.error, 'early')
  assert.equal(judge(20, over, 60_000).flags[0], 'sim_faster_than_wall')
  const version = await inlineReplayer.run({ params: defaultParams(1, 1), simVersion: SIM_VERSION + 1, log: encodeLog(idle(60)), maxTicks: 1000 })
  assert.equal(!version.ok && version.error, 'version')
})

test('verdict: time, illegal inputs, desync and slow motion', async () => {
  const params = defaultParams(20, 103)
  const { rec } = playLevel(params, HUMAN, 1, LOG_LIMITS.maxTicks)
  const log = rec.log()
  assert.ok(log.endTick > 1200, 'a run long enough for the time checks')
  const ok = await inlineReplayer.run({ params, simVersion: SIM_VERSION, log: encodeLog(log), maxTicks: LOG_LIMITS.maxTicks })
  const simMs = (log.endTick * 1000) / 60
  assert.equal(judge(20, ok, simMs + 1000).status, 'paid')
  assert.equal(judge(20, ok, simMs + 1000).desync, false)
  const early = judge(20, ok, simMs / 3)
  assert.equal(early.status, 'rejected')
  assert.equal(early.suspicious, true)
  assert.ok(judge(20, ok, simMs * 10 + 120_000).flags.includes('slow_motion'))
  assert.ok(!judge(20, ok, simMs * 10 + 120_000, simMs * 10 + 100_000).flags.includes('slow_motion'))
  const forgedHash = await inlineReplayer.run({ params, simVersion: SIM_VERSION, log: encodeLog({ ...log, finalHash: log.finalHash ^ 1 }), maxTicks: LOG_LIMITS.maxTicks })
  const v = judge(20, forgedHash, simMs + 1000)
  assert.equal(v.status, 'paid')
  assert.equal(v.desync, true)
  assert.equal(v.suspicious, false)
  // Refused inputs: forgery when in sync, expected after a desync.
  const extra = { ...log, records: [...log.records, { tick: log.endTick, input: { t: 'fire' as const, ax: 0, ay: 800 } }] }
  const inSync = await inlineReplayer.run({ params, simVersion: SIM_VERSION, log: encodeLog(extra), maxTicks: LOG_LIMITS.maxTicks })
  assert.equal(judge(20, inSync, simMs + 1000).suspicious, true)
  const outOfSync = await inlineReplayer.run({ params, simVersion: SIM_VERSION, log: encodeLog({ ...extra, finalHash: 1 }), maxTicks: LOG_LIMITS.maxTicks })
  const v2 = judge(20, outOfSync, simMs + 1000)
  assert.equal(v2.status, 'paid')
  assert.equal(v2.suspicious, false)
  const bad = judge(20, { ok: false, error: 'format', detail: '' }, 60_000)
  assert.equal(bad.suspicious, true)
  const timeout = judge(20, { ok: false, error: 'timeout', detail: '' }, 60_000)
  assert.equal(timeout.status, 'rejected')
  assert.equal(timeout.suspicious, false)
})

test('server-decided parameters: assist, streak, golden, bounds', () => {
  assert.equal(assistFailsFrom([{ level: 5, cleared: false, fails: 2 }, { level: 5, cleared: false, fails: 3 }], 5), 3)
  assert.equal(assistFailsFrom([{ level: 4, cleared: false, fails: 2 }], 5), 0)
  assert.equal(assistFailsFrom([{ level: 5, cleared: true, fails: 0 }, { level: 5, cleared: false, fails: 2 }], 5), 0)
  // Oldest first: win, win, win, loss → 2.
  const recent = [false, true, true, true].map((cleared) => ({ level: 1, cleared, fails: 0 }))
  assert.equal(winStreakFrom(recent), 2)
  const p = campaignParams({ level: 7, seed: 9, userId: 'u', boosters: ['aimLine'], equipped: 'char_lion', session: { lives: 50, scoreBefore: 100, nextLifeAt: 1 }, recent: [] })
  assert.equal(p.lives, 9)
  assert.equal(p.nextLifeAt, 101)
  assert.deepEqual(p.boosters, { startBomb: false, aimLine: true, extraLife: false })
  assert.equal(typeof accountSalt('abc'), 'number')
})
