/**
 * Headless bot that plays the deterministic simulation directly (no
 * browser). Used by tests (golden replays, red-team, heuristics) and by
 * `npx tsx scripts/simBot.ts <level...>` for quick balance checks.
 */
import { AIM_UNIT, Recorder, type SimParams } from '../src/core/sim'
import { defaultParams } from '../src/core/sim/LevelSim'
import { canCast } from '../src/core/powers'

export interface BotSkill {
  /** Ticks between deciding and firing (reaction). */
  delay: number
  /** Random extra delay (ticks). */
  jitter: number
  /** Aim noise (canonical px, gaussian sigma). */
  noise: number
  /** Swap when the next colour has a better target. */
  swaps: boolean
  /** Cast the hero power when it is ready (default true). */
  powers?: boolean
}

export const PERFECT: BotSkill = { delay: 0, jitter: 0, noise: 0, swaps: true }
export const HUMAN: BotSkill = { delay: 21, jitter: 33, noise: 14, swaps: true }
/** A struggling player: slow, imprecise, never swaps (loses lives on later levels). */
export const WEAK: BotSkill = { delay: 30, jitter: 40, noise: 38, swaps: false }

/** Tiny deterministic PRNG for the bot's own noise (not a sim stream). */
function botRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Target {
  x: number
  y: number
  score: number
  run: number
}

function choose(rec: Recorder, color: number): Target | null {
  const sim = rec.sim
  let best: Target | null = null
  sim.chain.chains.forEach((c) => {
    c.segments.forEach((seg) => {
      seg.balls.forEach((b, i) => {
        if (b.d < 0 || b.color !== color || b.lock) return
        let n = 1
        for (let k = i - 1; k >= 0 && seg.balls[k].color === color && !seg.balls[k].lock; k--) n++
        for (let k = i + 1; k < seg.balls.length && seg.balls[k].color === color && !seg.balls[k].lock; k++) n++
        const p = c.pointOf(b)
        const score = Math.min(n, 3) * 10 + b.d / 100
        if (!best || score > best.score) best = { x: p.x, y: p.y, score, run: n }
      })
    })
  })
  return best
}

function anyTarget(rec: Recorder): Target | null {
  let best: Target | null = null
  for (const c of rec.sim.chain.chains) {
    c.forEachBall((b, p) => {
      const score = (b.lock ? 1000 : 0) + b.d
      if (!best || score > best.score) best = { x: p.x, y: p.y, score, run: 0 }
    })
  }
  return best
}

export interface BotRun {
  rec: Recorder
  result: 'win' | 'over'
}

/** Plays one level to the end (win or game over); never continues. */
export function playLevel(params: SimParams, skill: BotSkill, botSeed = 1, maxTicks = 60 * 60 * 8): BotRun {
  const rec = new Recorder(params)
  const sim = rec.sim
  const rnd = botRng(botSeed)
  const gauss = (): number => {
    let s = 0
    for (let i = 0; i < 6; i++) s += rnd()
    return (s - 3) / Math.sqrt(0.5)
  }
  let waitUntil = 0
  while (!sim.finished && sim.tick < maxTicks) {
    if (sim.canAct && sim.tick >= waitUntil) {
      let t = choose(rec, sim.currentColor)
      const alt = skill.swaps ? choose(rec, sim.nextColor) : null
      if ((!t || t.run < 2) && alt && alt.run >= 2) {
        rec.apply({ t: 'swap' })
        t = alt
      }
      t = t ?? anyTarget(rec)
      // Hero power: cast as soon as it is ready, aimed at the chosen target.
      if (t && skill.powers !== false && canCast(sim.hero)) {
        const ax = Math.round((t.x - sim.frog.x) * AIM_UNIT)
        const ay = Math.round((t.y - sim.frog.y) * AIM_UNIT)
        if (ax !== 0 || ay !== 0) rec.apply({ t: 'power', ax, ay })
      }
      if (t && sim.canFire) {
        const x = t.x + gauss() * skill.noise
        const y = t.y + gauss() * skill.noise
        const ax = Math.round((x - sim.frog.x) * AIM_UNIT)
        const ay = Math.round((y - sim.frog.y) * AIM_UNIT)
        rec.noteAim(ax, ay)
        if (ax !== 0 || ay !== 0) rec.apply({ t: 'fire', ax, ay })
        waitUntil = sim.tick + skill.delay + Math.floor(rnd() * (skill.jitter + 1))
      }
    }
    rec.step()
    sim.drainEvents()
  }
  return { rec, result: sim.phase === 'won' ? 'win' : 'over' }
}

// CLI: npx tsx scripts/simBot.ts 1 6 10 13
if (process.argv[1]?.endsWith('simBot.ts')) {
  const skill = process.env.SKILL === 'human' ? HUMAN : PERFECT
  for (const arg of process.argv.slice(2)) {
    const level = Number(arg)
    const t0 = performance.now()
    const { rec, result } = playLevel(defaultParams(level, 12345 + level), skill, level)
    const s = rec.sim.summary()
    console.log(
      JSON.stringify({
        level,
        result,
        attempts: s.attempts,
        sec: Math.round(s.attemptTicks / 6) / 10,
        shots: s.shots,
        pops: s.ballsPopped,
        score: s.levelScore,
        combo: s.longestCombo,
        gaps: s.gapShots,
        coins: s.coinsCollected,
        illegal: s.illegalInputs,
        ms: Math.round(performance.now() - t0),
      }),
    )
  }
}
