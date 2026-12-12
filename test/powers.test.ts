/**
 * Hero powers: every rule in src/core/powers, without Phaser. The board is
 * a straight track along y = 0 (front = largest d, the skull at x = 1000)
 * and the hero sits below it at (500, 400).
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { BALANCE, CHARACTER_POWERS, Chain, FROG_POWER, Polyline, mulberry32, type Ball } from '../src/core'
import {
  ColorQueue,
  POWER_IDS,
  TUNING,
  addPops,
  armedShots,
  bankActive,
  bankPath,
  bombTargets,
  bounce,
  canCast,
  castPower,
  fireTargets,
  foresightActive,
  heroCoinReward,
  heroPower,
  isCharged,
  lockTarget,
  magnetActive,
  marchFactorAt,
  meterFraction,
  onFire,
  powerBounds,
  powersFor,
  reloadScale,
  resolveImpact,
  riddleColor,
  shotSpeedScale,
  stepPowers,
  timedLeft,
  venomTargets,
  vSpread,
  wildColor,
  type PowerBoard,
  type PowerEffect,
  type PowerRuntime,
} from '../src/core/powers'

const [R, B, G, Y, P] = BALANCE.colors
const S = 34
const LEN = 1000
const path = new Polyline([
  { x: 0, y: 0 },
  { x: LEN, y: 0 },
])

let nextId = 1
/** Segments given front to back; the first marble of the first segment sits at `lead`. */
function track(segs: number[][], lead = 900, gap = 3): { segments: Array<{ balls: Ball[] }>; length: number; pointAt: (d: number) => { x: number; y: number } } {
  let d = lead
  const segments = segs.map((colors) => {
    const balls = colors.map((color) => {
      const b: Ball = { id: nextId++, color, d }
      d -= S
      return b
    })
    d -= S * gap
    return { balls }
  })
  return { segments, length: LEN, pointAt: (x) => path.pointAt(x) }
}

function board(segs: number[][], extra: Partial<PowerBoard> = {}, lead?: number): PowerBoard {
  return {
    tracks: [track(segs, lead)],
    spacing: S,
    shooter: { x: 500, y: 400 },
    loaded: R,
    next: B,
    bounds: { x0: 0, y0: -200, x1: LEN, y1: 600 },
    ...extra,
  }
}

const rng = mulberry32(7)

function charged(hero: string): PowerRuntime {
  const rt = powersFor(hero)
  addPops(rt, rt.charge)
  assert.ok(isCharged(rt))
  return rt
}

/** Aim straight at a marble. */
function at(bd: PowerBoard, ball: Ball): { x: number; y: number } {
  return bd.tracks[0].pointAt(ball.d)
}

const pops = (effects: PowerEffect[]): number[] =>
  effects.flatMap((e) => (e.kind === 'pop' ? e.ids : []))

// ------------------------------------------------------------ catalog

test('every hero in the catalog has a working power rule', () => {
  for (const [hero, power] of Object.entries(CHARACTER_POWERS)) {
    assert.ok((POWER_IDS as readonly string[]).includes(power.id), `${hero}: ${power.id}`)
    assert.equal(powersFor(hero).id, power.id)
    assert.equal(powersFor(`char_${hero}`).id, power.id)
  }
  assert.equal(powersFor(undefined).id, FROG_POWER.id)
  assert.equal(powersFor('frog_king').id, 'colorPick')
  assert.equal(heroPower('char_lion').id, 'roar')
})

test('every power can be cast on a normal board', () => {
  for (const hero of [...Object.keys(CHARACTER_POWERS), 'frog']) {
    const bd = board([[R, R, B, G, G, Y, B, B, R, P, P, G, R, Y, Y, B, R, G]])
    const rt = charged(hero)
    const cast = castPower(rt, 100, bd, at(bd, bd.tracks[0].segments[0].balls[2]), rng)
    assert.ok(cast, `${hero} (${rt.id}) did nothing`)
    assert.equal(cast.paid, true)
    assert.equal(rt.uses, 1)
    assert.equal(rt.meter, 0)
  }
})

// ------------------------------------------------------------ meter

test('the meter fills from pops, +50% in combos, and a cast empties it', () => {
  const rt = powersFor('lion') // charge 60
  assert.equal(meterFraction(rt), 0)
  assert.equal(addPops(rt, 30), false)
  assert.equal(meterFraction(rt), 0.5)
  assert.equal(addPops(rt, 20, 2), true) // 20 combo pops count as 30
  assert.ok(isCharged(rt))
  addPops(rt, 50)
  assert.equal(meterFraction(rt), 1, 'the meter never overfills')
  const bd = board([[R, G, B]])
  assert.ok(castPower(rt, 0, bd, { x: 0, y: 0 }, rng))
  assert.equal(meterFraction(rt), 0)
  assert.equal(castPower(rt, 1, bd, { x: 0, y: 0 }, rng), null, 'no second cast without charge')
})

test('a cast that finds nothing to act on keeps the charge', () => {
  const rt = charged('sobek')
  const empty: PowerBoard = { ...board([[R]]), tracks: [{ segments: [], length: LEN, pointAt: (d) => path.pointAt(d) }] }
  assert.equal(castPower(rt, 0, empty, { x: 0, y: 0 }, rng), null)
  assert.ok(isCharged(rt))
})

test('casts are deterministic and never touch Math.random', () => {
  const real = Math.random
  Math.random = () => {
    throw new Error('Math.random used in a power rule')
  }
  try {
    for (const hero of Object.keys(CHARACTER_POWERS)) {
      const outs = [1, 2].map(() => {
        nextId = 1
        const bd = board([[R, R, B, G, G, Y, B, B, R], [P, P, G, R, Y, Y]])
        const rt = charged(hero)
        const cast = castPower(rt, 50, bd, { x: 700, y: 0 }, mulberry32(3))
        return JSON.stringify({ cast, rt })
      })
      assert.equal(outs[0], outs[1], hero)
    }
  } finally {
    Math.random = real
  }
})

test('power rules use no trigonometry, no Math.random and no Phaser', () => {
  const dir = new URL('../src/core/powers/', import.meta.url)
  for (const f of readdirSync(dir)) {
    // Code only: the file headers explain the rules and may name them.
    const src = readFileSync(new URL(f, dir), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
    for (const banned of ['Math.sin', 'Math.cos', 'Math.atan2', 'Math.tan', 'Math.random', 'phaser', 'Date.now', 'performance.now']) {
      assert.ok(!src.includes(banned), `${f} uses ${banned}`)
    }
  }
})

// ------------------------------------------------------------ timed

test('Turtle slowdown: half speed for 6 s, then normal', () => {
  const rt = charged('turtle')
  castPower(rt, 1000, board([[R]]), { x: 0, y: 0 }, rng)
  assert.equal(marchFactorAt(rt, 1000), 0.5)
  assert.equal(marchFactorAt(rt, 1000 + 359), 0.5)
  assert.equal(marchFactorAt(rt, 1000 + 360), 1)
  assert.ok(timedLeft(rt, 1180) > 0.49 && timedLeft(rt, 1180) < 0.51)
  assert.equal(timedLeft(rt, 1360), 0)
})

test('Panda dam: the chain stops for 4 s', () => {
  const rt = charged('panda')
  castPower(rt, 0, board([[R]]), { x: 0, y: 0 }, rng)
  assert.equal(marchFactorAt(rt, 0), 0)
  assert.equal(marchFactorAt(rt, 239), 0)
  assert.equal(marchFactorAt(rt, 240), 1)
})

test('the dam really stops a Chain (marchScale)', () => {
  const chain = new Chain(path)
  for (let i = 0; i < 5; i++) chain.spawn(BALANCE.colors[i])
  chain.update(0.5)
  const before = chain.segments[0].balls[0].d
  chain.marchScale = 0
  for (let i = 0; i < 60; i++) chain.update(1 / 60)
  assert.equal(chain.segments[0].balls[0].d, before)
  chain.marchScale = 1
  chain.update(0.1)
  assert.ok(chain.segments[0].balls[0].d > before)
})

test('Bunny rapid fire: faster reload and shots for 6 s', () => {
  const rt = charged('bunny')
  castPower(rt, 10, board([[R]]), { x: 0, y: 0 }, rng)
  assert.equal(reloadScale(rt, 10), TUNING.rapidReload)
  assert.equal(shotSpeedScale(rt, 369), TUNING.rapidSpeed)
  assert.equal(reloadScale(rt, 370), 1)
  assert.equal(shotSpeedScale(rt, 370), 1)
})

test('Penguin bank shot: 15 s of bouncing; bounce and the aim path reflect off walls', () => {
  const rt = charged('penguin')
  castPower(rt, 0, board([[R]]), { x: 0, y: 0 }, rng)
  assert.ok(bankActive(rt, 899))
  assert.ok(!bankActive(rt, 900))

  const b = { x0: 0, y0: 0, x1: 100, y1: 100 }
  assert.equal(bounce({ x: 50, y: 50 }, { x: 1, y: 0 }, b), null)
  assert.deepEqual(bounce({ x: 104, y: 50 }, { x: 3, y: 1 }, b), { p: { x: 96, y: 50 }, v: { x: -3, y: 1 } })
  assert.deepEqual(bounce({ x: -2, y: -5 }, { x: -1, y: -1 }, b), { p: { x: 2, y: 5 }, v: { x: 1, y: 1 } })

  const pts = bankPath({ x: 50, y: 50 }, { x: 0.6, y: -0.8 }, b, 2, 1000)
  assert.equal(pts.length, 4) // start + 2 bounces + end
  assert.ok(Math.abs(pts[1].y - 0) < 1e-9, 'first leg ends on the top wall')
  assert.ok(Math.abs(pts[2].x - 100) < 1e-9, 'second leg ends on the right wall')
  const short = bankPath({ x: 50, y: 50 }, { x: 1, y: 0 }, b, 2, 20)
  assert.deepEqual(short, [{ x: 50, y: 50 }, { x: 70, y: 50 }])
})

test('Owl foresight: 20 s; the colour queue is seeded, peekable and drops vanished colours', () => {
  const rt = charged('owl')
  castPower(rt, 0, board([[R]]), { x: 0, y: 0 }, rng)
  assert.ok(foresightActive(rt, 1199))
  assert.ok(!foresightActive(rt, 1200))

  const a = new ColorQueue(mulberry32(5))
  const b = new ColorQueue(mulberry32(5))
  const active: number[] = [R, B, G]
  const seen = a.peek(3, active)
  assert.deepEqual(seen, b.peek(3, active))
  assert.deepEqual([a.next(active), a.next(active), a.next(active)], seen, 'what foresight shows is what comes')
  const q = new ColorQueue(mulberry32(9))
  const ahead = q.peek(3, active)
  const gone = ahead[0]
  const left = active.filter((c) => c !== gone)
  for (const c of q.peek(3, left)) assert.ok(left.includes(c), 'a colour that left the board is never handed out')
})

// ------------------------------------------------------------ shots

test('Frog colour pick: the mouth takes the colour the aim touches', () => {
  const bd = board([[R, R, B, G]])
  const blue = bd.tracks[0].segments[0].balls[2]
  const cast = castPower(charged('frog'), 0, bd, at(bd, blue), rng)
  assert.deepEqual(cast?.effects, [{ kind: 'load', color: B }])
  assert.deepEqual(cast?.target, at(bd, blue))
  // Aimed at nothing: the colour of the longest run.
  const miss = castPower(charged('frog'), 0, board([[B, G, G, G, R]]), { x: 500, y: 800 }, rng)
  assert.deepEqual(miss?.effects, [{ kind: 'load', color: G }])
})

test('Cat pounce, Chameleon, Cobra, Scarab, Phoenix arm exactly the next shot', () => {
  const cases: Array<[string, string]> = [
    ['cat', 'pierce'],
    ['chameleon', 'wild'],
    ['cobra', 'venom'],
    ['scarab', 'bomb'],
    ['phoenix', 'fire'],
  ]
  for (const [hero, mod] of cases) {
    const rt = charged(hero)
    castPower(rt, 0, board([[R]]), { x: 0, y: 0 }, rng)
    assert.equal(armedShots(rt), 1, hero)
    assert.equal(onFire(rt), mod)
    assert.equal(onFire(rt), null)
  }
})

test('Octopus double shot and Robot lock-on arm three shots', () => {
  for (const [hero, mod] of [['octopus', 'double'], ['robot', 'lock']] as const) {
    const rt = charged(hero)
    castPower(rt, 0, board([[R]]), { x: 0, y: 0 }, rng)
    assert.deepEqual([onFire(rt), onFire(rt), onFire(rt), onFire(rt)], [mod, mod, mod, null])
  }
})

test('double shot V: two unit vectors mirrored around the aim', () => {
  const [l, r] = vSpread({ x: 0, y: -1 })
  assert.ok(Math.abs(Math.hypot(l.x, l.y) - 1) < 1e-12)
  assert.ok(Math.abs(l.x + r.x) < 1e-12 && Math.abs(l.y - r.y) < 1e-12)
  assert.ok(l.y < -0.99)
})

test('wildcard picks the colour that fits: a bridge, else the longer side', () => {
  const bd = board([[R, R, B, B, B, G]])
  // Between the reds and the blues (front side of the first blue): blue run is longer.
  assert.equal(wildColor(bd, { track: 0, segIndex: 0, ballIndex: 2, side: 'front' }, Y), B)
  // Bridge: R R | R → red.
  const bridge = board([[R, R, R, G]])
  assert.equal(wildColor(bridge, { track: 0, segIndex: 0, ballIndex: 1, side: 'back' }, Y), R)
  // Tie: the side nearer the skull wins.
  const tie = board([[G, B]])
  assert.equal(wildColor(tie, { track: 0, segIndex: 0, ballIndex: 0, side: 'back' }, Y), G)
  const impact = resolveImpact('wild', bd, { track: 0, segIndex: 0, ballIndex: 2, side: 'front' }, Y, 1)
  assert.deepEqual(impact, { insertColor: B, effects: [] })
})

test('venom dissolves the struck run and spreads to the next run of its colour', () => {
  const bd = board([[G, R, R, B, Y, R, P, R, R]])
  const balls = bd.tracks[0].segments[0].balls
  const ids = venomTargets(bd, { track: 0, segIndex: 0, ballIndex: 1, side: 'front' })
  // Struck run (1,2) + the red at 5 (within reach); the reds at 7,8 are further.
  assert.deepEqual(ids.sort(), [balls[1].id, balls[2].id, balls[5].id].sort())
  const imp = resolveImpact('venom', bd, { track: 0, segIndex: 0, ballIndex: 1, side: 'front' }, Y, 1)
  assert.equal(imp.insertColor, null, 'a venom shot is consumed')
  assert.equal(pops(imp.effects).length, 3)
})

test('venom eats a single locked marble too', () => {
  const bd = board([[R, B, G]])
  bd.tracks[0].segments[0].balls[1].lock = 2
  const ids = venomTargets(bd, { track: 0, segIndex: 0, ballIndex: 1, side: 'front' })
  assert.deepEqual(ids, [bd.tracks[0].segments[0].balls[1].id])
})

test('bomb marble blows up two marbles each side, locks included', () => {
  const bd = board([[R, B, G, Y, P, R, B, G]])
  const balls = bd.tracks[0].segments[0].balls
  balls[3].lock = 2
  const ids = bombTargets(bd, { track: 0, segIndex: 0, ballIndex: 4, side: 'front' }, 2)
  assert.deepEqual(ids, [2, 3, 4, 5, 6].map((i) => balls[i].id))
})

test('fire shot burns three and runs along same-coloured neighbours', () => {
  const bd = board([[B, G, G, R, Y, Y, Y, P]])
  const balls = bd.tracks[0].segments[0].balls
  // Struck the red (3): burns 2,3,4, then the fire runs on through the greens and yellows.
  const ids = fireTargets(bd, { track: 0, segIndex: 0, ballIndex: 3, side: 'front' }, 3)
  assert.deepEqual(ids, [1, 2, 3, 4, 5, 6].map((i) => balls[i].id))
  // At the very front it still burns three.
  const edge = fireTargets(board([[R, B, G, Y]]), { track: 0, segIndex: 0, ballIndex: 0, side: 'front' }, 3)
  assert.equal(edge.length, 3)
})

test('lock-on homes on a pair of its colour, nearest the skull', () => {
  const bd = board([[B, R, G, R, R, Y, R, R]])
  const balls = bd.tracks[0].segments[0].balls
  const t = lockTarget(bd, R)
  assert.ok(t)
  assert.equal(t.id, balls[3].id, 'the front pair (3,4) beats the single at 1 and the rear pair')
  assert.equal(lockTarget(bd, P), null)
})

test('Sphinx riddle: five shots whose colour follows the aim', () => {
  const bd = board([[R, G, B]])
  const rt = charged('sphinx')
  const green = bd.tracks[0].segments[0].balls[1]
  const cast = castPower(rt, 0, bd, at(bd, green), rng)
  assert.equal(cast?.color, G)
  assert.equal(rt.riddleShots, 5)
  assert.equal(riddleColor(bd, at(bd, bd.tracks[0].segments[0].balls[2])), B)
  assert.equal(riddleColor(bd, { x: 500, y: 900 }), null)
  for (let i = 0; i < 5; i++) onFire(rt)
  assert.equal(rt.riddleShots, 0)
})

// ------------------------------------------------------------ board strikes

test('Sobek chomp eats the six marbles nearest the skull of the most dangerous track', () => {
  const bd: PowerBoard = { ...board([[R]]), tracks: [track([[R, G, B, Y, P, R, G, B]], 400), track([[Y, Y, B, B, G, G, R, R]], 800)] }
  const rt = charged('sobek')
  const cast = castPower(rt, 0, bd, { x: 0, y: 0 }, rng)
  assert.ok(cast?.effects.some((e) => e.kind === 'push' && e.track === 1 && e.distance === 0), 'the chain holds still')
  assert.deepEqual(stepPowers(rt, TUNING.chompDelay - 1), [])
  const [pop] = stepPowers(rt, TUNING.chompDelay)
  assert.ok(pop && pop.kind === 'pop')
  assert.equal(pop.track, 1)
  assert.deepEqual(pop.ids, bd.tracks[1].segments[0].balls.slice(0, 6).map((b) => b.id))
})

test('Lion roar pushes every chain back six marbles; Anubis a quarter of the track', () => {
  const bd: PowerBoard = { ...board([[R]]), tracks: [track([[R, G]]), track([[B, Y]])] }
  const roar = castPower(charged('lion'), 0, bd, { x: 0, y: 0 }, rng)
  assert.deepEqual(roar?.effects.map((e) => (e.kind === 'push' ? e.distance : -1)), [6 * S, 6 * S])
  const judge = castPower(charged('anubis'), 0, bd, { x: 0, y: 0 }, rng)
  assert.deepEqual(judge?.effects.map((e) => (e.kind === 'push' ? e.distance : -1)), [250, 250])
})

test('a push really drives a Chain back', () => {
  const chain = new Chain(path)
  for (let i = 0; i < 6; i++) chain.spawn(BALANCE.colors[i % 3])
  chain.preFill(6)
  chain.update(1)
  const before = chain.segments[0].balls[0].d
  chain.pushBack(100, 0.5)
  for (let i = 0; i < 30; i++) chain.update(1 / 60)
  assert.ok(chain.segments[0].balls[0].d < before - 90)
})

test('Unicorn purge pops the aimed colour within 15 of the front', () => {
  const colors = [R, B, R, G, R, Y, P, B, G, Y, P, B, G, Y, P, R, R]
  const bd = board([colors])
  const balls = bd.tracks[0].segments[0].balls
  const cast = castPower(charged('unicorn'), 0, bd, at(bd, balls[0]), rng)
  assert.equal(cast?.color, R)
  // Reds at 0, 2, 4 are in reach; 15 and 16 are not.
  assert.deepEqual(pops(cast?.effects ?? []), [0, 2, 4].map((i) => balls[i].id))
  // Fired at nothing: the most common colour at the front.
  const miss = castPower(charged('unicorn'), 0, board([[G, B, G, R, G]]), { x: 500, y: 900 }, rng)
  assert.equal(miss?.color, G)
})

test('Kitsune fox fire: three flames on small groups nearest the skull, landing over time', () => {
  const bd = board([[R, R, R, B, G, G, Y, Y, Y, P, B]])
  const balls = bd.tracks[0].segments[0].balls
  const rt = charged('kitsune')
  const cast = castPower(rt, 100, bd, { x: 0, y: 0 }, rng)
  assert.ok(cast)
  assert.deepEqual(cast.effects, [])
  assert.deepEqual(
    cast.scheduled.map((s) => (s.effect.kind === 'pop' ? s.effect.ids : [])),
    [[balls[3].id], [balls[4].id, balls[5].id], [balls[9].id]],
  )
  assert.deepEqual(stepPowers(rt, 121), [])
  assert.equal(stepPowers(rt, 122).length, 1)
  assert.equal(stepPowers(rt, 200).length, 2)
  assert.equal(rt.pending.length, 0)
})

test('Dragon fire breath burns up to 12 marbles down the aim line, one after another', () => {
  // A vertical column of marbles straight above the hero.
  const col = new Polyline([
    { x: 500, y: 0 },
    { x: 500, y: 1000 },
  ])
  const many = Array.from({ length: 20 }, (_, i) => BALANCE.colors[i % 5])
  const tr = { ...track([many], 990), pointAt: (d: number) => col.pointAt(1000 - d) }
  const bd: PowerBoard = { ...board([[R]]), shooter: { x: 500, y: 1100 }, tracks: [tr] }
  const rt = charged('dragon')
  const cast = castPower(rt, 0, bd, { x: 500, y: 0 }, rng)
  assert.ok(cast)
  assert.equal(cast.scheduled.length, 12)
  const ticks = cast.scheduled.map((s) => s.at)
  assert.deepEqual(ticks, [...ticks].sort((a, b) => a - b))
  // Nearest the hero first: the rear of the chain.
  const first = cast.scheduled[0].effect
  assert.ok(first.kind === 'pop' && first.ids[0] === tr.segments[0].balls[19].id)
  // Aimed away from every marble: keeps the charge.
  assert.equal(castPower(rt, 0, bd, { x: 500, y: 2000 }, rng), null)
})

test('Pharaoh sandstorm stops the chain and unifies ten marbles to their main colour', () => {
  const bd = board([[R, B, R, G, R, R, Y, R, B, R, G, G]])
  const balls = bd.tracks[0].segments[0].balls
  const rt = charged('pharaoh')
  const cast = castPower(rt, 0, bd, { x: 0, y: 0 }, rng)
  assert.equal(cast?.color, R)
  const recolor = cast?.effects.find((e) => e.kind === 'recolor')
  assert.ok(recolor && recolor.kind === 'recolor')
  assert.deepEqual(recolor.ids, [1, 3, 6, 8].map((i) => balls[i].id))
  assert.ok(cast?.effects.some((e) => e.kind === 'load' && e.color === R))
  assert.equal(marchFactorAt(rt, 179), 0)
  assert.equal(marchFactorAt(rt, 180), 1)
})

test('Axolotl stash: a charged store, then a free retrieve', () => {
  const rt = charged('axolotl')
  const bd = board([[R, G]], { loaded: Y, next: B })
  const store = castPower(rt, 0, bd, { x: 0, y: 0 }, rng)
  assert.deepEqual(store?.effects, [{ kind: 'stash', action: 'store', color: Y }])
  assert.equal(rt.stash, Y)
  assert.ok(canCast(rt), 'retrieval needs no charge')
  const back = castPower(rt, 5, { ...bd, loaded: B }, { x: 0, y: 0 }, rng)
  assert.deepEqual(back?.effects, [{ kind: 'stash', action: 'retrieve', color: Y }])
  assert.equal(back?.paid, false)
  assert.equal(rt.uses, 1)
  assert.equal(rt.stash, null)
  assert.ok(!canCast(rt))
})

test('Fox pickpocket grabs the coins, keeps a magnet on and pays +25% level coins', () => {
  const rt = charged('fox')
  const cast = castPower(rt, 0, board([[R]]), { x: 0, y: 0 }, rng)
  assert.deepEqual(cast?.effects, [{ kind: 'grabCoins' }])
  assert.ok(magnetActive(rt, 899) && !magnetActive(rt, 900))
  assert.ok(rt.coinBonus)
  const fox = heroPower('fox')
  assert.equal(heroCoinReward(100, fox, 1), 125)
  assert.equal(heroCoinReward(100, fox, 0), 100)
  assert.equal(heroCoinReward(100, heroPower('lion'), 3), 100)
})

// ------------------------------------------------------------ chain integration

test('popping by id splits the chain and the closing gap chain-reacts', () => {
  const events: number[] = []
  const chain = new Chain(path, { onMatch: (e) => events.push(e.balls.length) })
  for (const c of [R, R, B, R, G, G]) chain.spawn(c)
  chain.preFill(6)
  const blue = chain.segments[0].balls.find((b) => b.color === B) as Ball
  assert.equal(chain.removeIds([blue.id]).length, 1)
  assert.equal(chain.segments.length, 2)
  for (let i = 0; i < 120; i++) chain.update(1 / 60)
  assert.deepEqual(events, [3], 'R R | R closed up and popped')
})

test('hitTest can skip marbles (pounce, lock-on)', () => {
  const chain = new Chain(path)
  for (const c of [R, B, G]) chain.spawn(c)
  chain.preFill(3)
  const [front] = chain.segments[0].balls
  const p = path.pointAt(front.d)
  assert.equal(chain.hitTest(p, 1)?.ballIndex, 0)
  const hit = chain.hitTest(p, BALANCE.ballRadius, (b) => b.id === front.id)
  assert.notEqual(hit?.ballIndex, 0)
})

// ------------------------------------------------------------ server bounds

test('power bounds: casts are limited by pops, and each cast allows its own pops', () => {
  const lion = heroPower('lion')
  assert.equal(powerBounds(lion, 0, 40).maxUses, 1) // 40 pops * 1.5 / 60
  assert.equal(powerBounds(lion, 2, 200).powerPops, 0)
  const dragon = heroPower('dragon')
  assert.equal(powerBounds(dragon, 2, 200).powerPops, 24)
  assert.equal(powerBounds(heroPower('octopus'), 2, 200).extraMarbles, 6)
})

test('the meter scales with the level: ~1-3 casts per cleared level', () => {
  for (const balls of [62, 77, 130, 230]) {
    const units = balls * 0.7 * 1.2 // typical pops of a clear, some in combos
    for (const [hero, power] of Object.entries(CHARACTER_POWERS)) {
      const rt = powersFor(hero, balls)
      const casts = units / rt.charge
      assert.ok(casts >= 0.8 && casts <= 4, `${hero} (${power.charge}) on ${balls}: ${casts.toFixed(1)}`)
    }
  }
  assert.equal(powersFor('lion', 130).charge, 60)
  assert.equal(powersFor('lion').charge, 60)
})
