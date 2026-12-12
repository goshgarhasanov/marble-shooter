/**
 * Board powers: they act on the chain the moment they are cast (or over
 * the next few ticks). Sobek (chomp), Lion (roar), Anubis (judgement),
 * Unicorn (colour purge), Kitsune (fox fire), Dragon (fire breath),
 * Pharaoh (sandstorm), Axolotl (stash), Fox (pickpocket).
 */
import { aimedMarble, dangerTrack, dominantColor, rayCast, runAt, visible } from './board'
import type { PowerRule } from './context'
import { TUNING } from './tuning'
import { ticksOf, type PowerEffect } from './types'

/**
 * Sobek: eats the `magnitude` marbles nearest the skull. The chain holds
 * still at once; the jaws close `chompDelay` ticks later.
 */
export const chomp: PowerRule = ({ rt, tick, board }) => {
  const t = dangerTrack(board)
  const front = visible(board.tracks[t], t).slice(0, Math.max(1, rt.magnitude))
  if (front.length === 0) return null
  return {
    effects: [{ kind: 'push', track: t, distance: 0, pauseTicks: TUNING.chompDelay + ticksOf(TUNING.roarPause) }],
    scheduled: [{ at: tick + TUNING.chompDelay, effect: { kind: 'pop', track: t, ids: front.map((m) => m.ball.id), by: 'chomp' } }],
    target: board.tracks[t].pointAt(front[0].ball.d),
  }
}

/** Lion: shoves every chain back `magnitude` marble widths. */
export const roar: PowerRule = ({ rt, board }) => ({
  effects: board.tracks.map((_, track) => ({
    kind: 'push' as const,
    track,
    distance: board.spacing * rt.magnitude,
    pauseTicks: ticksOf(TUNING.roarPause),
  })),
})

/**
 * Anubis: drags every chain back `magnitude`% of its track — but at most
 * `judgementMaxShare` of the way its front marble has come. On a short
 * track (or with the chain just out of the start) the full share used to
 * shove the whole visible chain into the start tunnel, out of reach.
 */
export const judgement: PowerRule = ({ rt, board }) => ({
  effects: board.tracks.map((tr, track) => {
    const lead = tr.segments[0]?.balls[0]
    const travelled = lead ? Math.max(0, lead.d) : 0
    return {
      kind: 'push' as const,
      track,
      distance: Math.min((tr.length * rt.magnitude) / 100, (travelled * TUNING.judgementMaxShare) / 100),
      pauseTicks: ticksOf(TUNING.judgementPause),
    }
  }),
})

/**
 * Unicorn: pops every free marble of the aimed colour within the first
 * `purgeReach` marbles of each track. Fired at empty space it purges the
 * colour that is most common at the front of the dangerous track.
 */
export const colorPurge: PowerRule = ({ board, aim }) => {
  const hit = aimedMarble(board, aim)
  let color = hit && !hit.ball.lock ? hit.ball.color : null
  if (color === null) {
    const t = dangerTrack(board)
    const front = visible(board.tracks[t], t)
      .slice(0, TUNING.purgeReach)
      .filter((m) => !m.ball.lock)
      .map((m) => m.ball)
    color = dominantColor(front)
  }
  if (color === null) return null
  const effects: PowerEffect[] = []
  board.tracks.forEach((track, t) => {
    const ids = visible(track, t)
      .slice(0, TUNING.purgeReach)
      .filter((m) => m.ball.color === color && !m.ball.lock)
      .map((m) => m.ball.id)
    if (ids.length) effects.push({ kind: 'pop', track: t, ids, by: 'colorPurge' })
  })
  if (effects.length === 0) return null
  return { effects, target: hit?.at, color }
}

/**
 * Kitsune: `magnitude` spirit flames, each taking one small group (a free
 * run of at most `foxFireGroup` marbles), nearest the skull first. The
 * flames land over the next ticks; popping the singles and pairs that
 * block bigger runs lets the chain close up into chain reactions.
 */
export const foxFire: PowerRule = ({ rt, tick, board }) => {
  const groups: Array<{ track: number; ids: number[]; d: number }> = []
  board.tracks.forEach((track, t) => {
    track.segments.forEach((seg) => {
      let i = 0
      while (i < seg.balls.length) {
        const b = seg.balls[i]
        if (b.lock || b.d < 0) {
          i++
          continue
        }
        const [lo, hi] = runAt(seg.balls, i)
        const n = hi - lo + 1
        if (n <= TUNING.foxFireGroup) {
          const ids = seg.balls.slice(lo, hi + 1).filter((x) => x.d >= 0).map((x) => x.id)
          groups.push({ track: t, ids, d: seg.balls[lo].d / track.length })
        }
        i = hi + 1
      }
    })
  })
  // Nearest the skull first; the order is stable for equal fractions.
  groups.sort((a, b) => b.d - a.d)
  const flames = groups.slice(0, Math.max(1, Math.round(rt.magnitude)))
  if (flames.length === 0) return null
  const scheduled = flames.map((g, i) => ({
    at: tick + TUNING.foxFireLand[Math.min(i, TUNING.foxFireLand.length - 1)],
    effect: { kind: 'pop' as const, track: g.track, ids: g.ids, by: 'foxFire' as const },
  }))
  return { effects: [], scheduled }
}

/**
 * Dragon: a cone of fire down the aim line burns the first `magnitude`
 * marbles it reaches, nearest first, catching one after another.
 */
export const fireBreath: PowerRule = ({ rt, tick, board, aim }) => {
  const r0 = board.spacing * 0.75
  const hits = rayCast(board, board.shooter, aim, (t) => r0 + t * TUNING.breathWiden).slice(0, Math.max(1, rt.magnitude))
  if (hits.length === 0) return null
  const scheduled = hits.map((h, i) => ({
    at: tick + TUNING.breathDelay + i * TUNING.breathStep,
    effect: { kind: 'pop' as const, track: h.track, ids: [h.ball.id], by: 'fireBreath' as const },
  }))
  return { effects: [], scheduled, target: hits[0].at }
}

/**
 * Pharaoh: the chain stops for `durationSec`, and the `magnitude` free
 * marbles nearest the skull all turn the colour most of them already
 * have. The hero's mouth takes that colour too: one shot sets it off.
 */
export const sandstorm: PowerRule = ({ rt, tick, board }) => {
  const t = dangerTrack(board)
  const front = visible(board.tracks[t], t)
    .filter((m) => !m.ball.lock && !m.ball.golden)
    .slice(0, Math.max(1, rt.magnitude))
  const color = dominantColor(front.map((m) => m.ball))
  if (color === null) return null
  rt.marchFactor = 0
  rt.marchUntil = Math.max(rt.marchUntil, tick + rt.durationTicks)
  const ids = front.filter((m) => m.ball.color !== color).map((m) => m.ball.id)
  const effects: PowerEffect[] = []
  if (ids.length) effects.push({ kind: 'recolor', track: t, ids, color })
  effects.push({ kind: 'load', color })
  return { effects, color, target: board.tracks[t].pointAt(front[0].ball.d) }
}

/**
 * Axolotl: a hold slot. Charged: the marble in the mouth goes into the
 * slot. Later (free): it comes back into the mouth.
 */
export const stash: PowerRule = ({ rt, board }) => {
  if (rt.stash !== null) {
    const color = rt.stash
    rt.stash = null
    return { effects: [{ kind: 'stash', action: 'retrieve', color }], color }
  }
  rt.stash = board.loaded
  return { effects: [{ kind: 'stash', action: 'store', color: board.loaded }], color: board.loaded }
}

/** Fox: every path coin flies in, coins keep coming for a while, +25% level coins. */
export const pickpocket: PowerRule = ({ rt, tick }) => {
  rt.magnetUntil = Math.max(rt.magnetUntil, tick + ticksOf(TUNING.magnetSeconds))
  rt.coinBonus = true
  return { effects: [{ kind: 'grabCoins' }] }
}
