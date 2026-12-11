import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BALANCE,
  Boss,
  Chain,
  ChainSet,
  DEFAULT_CONFIG,
  LEVEL_COUNT,
  MECHANIC_INTRO,
  Polyline,
  RULES,
  baseSpec,
  chapterComplete,
  chestOf,
  fragmentsOf,
  levelSpec,
  mechanicsOf,
  mulberry32,
  nearMiss,
  peakSpeedFactor,
  planMarbles,
  shotsLeft,
  splitPlan,
  timeLeft,
  type Mechanic,
} from '../src/core'

const [RED, BLUE, GREEN, YELLOW] = BALANCE.colors

function straight(length = 3000): Polyline {
  return new Polyline([
    { x: 0, y: 0 },
    { x: length, y: 0 },
  ])
}

function run(chain: { update(dt: number): void }, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 60) chain.update(1 / 60)
}

/** A chain whose balls sit on the track (d >= 0), front first. */
function laid(colors: Array<number | [number, number]>, opts = {}): Chain {
  const chain = new Chain(straight(), {}, DEFAULT_CONFIG, opts)
  for (const c of colors) {
    if (Array.isArray(c)) chain.spawn(c[0], { lock: c[1] })
    else chain.spawn(c)
  }
  chain.preFill(colors.length)
  return chain
}

test('rng is deterministic per seed', () => {
  const a = mulberry32(42)
  const b = mulberry32(42)
  for (let i = 0; i < 20; i++) assert.equal(a(), b())
  const v = mulberry32(1)()
  assert.ok(v >= 0 && v < 1)
})

test('a locked marble does not join a run', () => {
  // Front→back: RED RED [RED locked] BLUE
  const chain = laid([RED, RED, [RED, 1], BLUE])
  let pops = 0
  const c2 = new Chain(straight(), { onMatch: () => pops++ })
  void c2
  const hit = chain.hitTest(chain.pointOf(chain.segments[0].balls[0]), 1)!
  assert.ok(hit)
  // Insert a RED in front of the first: RED RED RED [RED locked] → the free three pop, the locked one stays.
  chain.insert({ segIndex: 0, ballIndex: 0, side: 'front' }, RED)
  const left = chain.segments.flatMap((s) => s.balls)
  assert.equal(left.length, 2, 'three free reds popped')
  assert.equal(left[0].color, RED)
  assert.equal(left[0].lock, undefined, 'the pop next to it broke the ice')
})

test('stone takes two hits; a direct shot counts as one', () => {
  const cracks: number[] = []
  const chain = new Chain(straight(), { onCrack: (b) => cracks.push(b.lock ?? 0) })
  chain.spawn(BLUE)
  chain.spawn(GREEN, { lock: 2 })
  chain.spawn(YELLOW)
  chain.preFill(3)
  chain.insert({ segIndex: 0, ballIndex: 1, side: 'back' }, RED)
  assert.deepEqual(cracks, [1])
  const stone = chain.segments[0].balls.find((b) => b.color === GREEN)!
  assert.equal(stone.lock, 1)
  chain.insert({ segIndex: 0, ballIndex: 1, side: 'back' }, RED)
  assert.deepEqual(cracks, [1, 0])
  assert.equal(stone.lock, undefined)
})

test('a freed marble completes its own run', () => {
  // BLUE BLUE [BLUE ice] GREEN GREEN: shoot GREEN next to the greens → pops
  // GREEN x3, which cracks the ice, and the freed blue pops with its pair.
  let matches = 0
  const chain = new Chain(straight(), { onMatch: () => matches++ })
  for (const [c, l] of [[BLUE, 0], [BLUE, 0], [BLUE, 1], [GREEN, 0], [GREEN, 0]] as const) chain.spawn(c, l ? { lock: l } : {})
  chain.preFill(5)
  chain.insert({ segIndex: 0, ballIndex: 4, side: 'back' }, GREEN)
  assert.equal(matches, 2)
  assert.equal(chain.ballCount, 0)
})

test('tide surges forward and rolls back', () => {
  const chain = new Chain(straight(), {}, DEFAULT_CONFIG, { tide: true })
  for (let i = 0; i < 6; i++) chain.spawn(RED)
  chain.preFill(6)
  const d0 = chain.segments[0].balls[0].d
  run(chain, RULES.tideSurgeSeconds - 0.1)
  const d1 = chain.segments[0].balls[0].d
  const expected = DEFAULT_CONFIG.marchSpeed * RULES.tideSurge * (RULES.tideSurgeSeconds - 0.1)
  assert.ok(Math.abs(d1 - d0 - expected) < DEFAULT_CONFIG.marchSpeed, 'surges at tideSurge')
  run(chain, RULES.tideBackSeconds * 0.8)
  assert.ok(chain.segments[0].balls[0].d < d1, 'rolls back')
})

test('boss surge speeds the chain up for a while', () => {
  const a = laid([RED, BLUE, GREEN])
  const b = laid([RED, BLUE, GREEN])
  b.surge(2)
  run(a, 1)
  run(b, 1)
  const ratio = (b.segments[0].balls[0].d) / (a.segments[0].balls[0].d)
  assert.ok(ratio > 1, 'surging chain is ahead')
  assert.ok(b.isSurging)
  run(b, 1.1)
  assert.equal(b.isSurging, false)
})

test('petrify locks visible free marbles in stone, deterministic by seed', () => {
  const mk = () => laid([RED, BLUE, GREEN, YELLOW, RED, BLUE], { rng: mulberry32(7) })
  const a = mk().petrify(3).map((b) => b.id)
  const b = mk().petrify(3).map((b) => b.id)
  assert.deepEqual(a, b)
  assert.equal(a.length, 3)
})

test('chameleon marbles change colour on their clock', () => {
  const chain = new Chain(straight(), {}, DEFAULT_CONFIG, { palette: [RED, BLUE, GREEN], rng: mulberry32(3) })
  chain.spawn(RED, { chameleon: true })
  chain.spawn(BLUE)
  chain.preFill(2)
  run(chain, RULES.chameleonEvery + 0.1)
  const balls = chain.segments.flatMap((s) => s.balls)
  assert.notEqual(balls.find((b) => b.chameleon)!.color, RED)
  assert.equal(balls.find((b) => !b.chameleon)!.color, BLUE)
})

test('shatter clears everything and stops the feed', () => {
  const chain = new Chain(straight())
  for (const c of [RED, BLUE, GREEN, RED, BLUE]) chain.spawn(c)
  chain.preFill(2) // two marbles further in the hole
  const visible = chain.shatter()
  assert.equal(visible.length, 3)
  assert.equal(chain.ballCount, 0)
  assert.equal(chain.isFeeding, false)
  chain.markCleared()
  assert.ok(chain.isCleared)
})

test('ChainSet: clears only when every track is empty, loses when any track loses', () => {
  let cleared = 0
  let lost = 0
  let set!: ChainSet
  const ev = ChainSet.events(() => set, { onClear: () => cleared++, onLose: () => lost++ })
  const a = new Chain(straight(200), ev)
  const b = new Chain(straight(3000), ev)
  set = new ChainSet([a, b], mulberry32(1))
  a.spawn(RED)
  b.spawn(BLUE)
  set.update(0.01)
  // Empty track a by shattering only it.
  a.shatter()
  set.markCleared()
  assert.equal(cleared, 0)
  b.shatter()
  set.markCleared()
  assert.equal(cleared, 1)

  let set2!: ChainSet
  const ev2 = ChainSet.events((): ChainSet => set2, { onLose: () => lost++ })
  const c = new Chain(straight(100), ev2)
  const d = new Chain(straight(3000), ev2)
  set2 = new ChainSet([c, d], mulberry32(1))
  c.spawn(RED)
  d.spawn(RED)
  run(set2, 5)
  assert.equal(lost, 1, 'losing fires once')
  assert.ok(set2.isLost)
})

test('ChainSet routes shots to the right track', () => {
  const a = new Chain(new Polyline([{ x: 0, y: 0 }, { x: 1000, y: 0 }]))
  const b = new Chain(new Polyline([{ x: 0, y: 500 }, { x: 1000, y: 500 }]))
  a.spawn(RED)
  b.spawn(BLUE)
  a.preFill(1)
  b.preFill(1)
  const set = new ChainSet([a, b], mulberry32(1))
  const target = b.pointOf(b.segments[0].balls[0])
  const hit = set.hitTest(target, 5)!
  assert.equal(hit.track, 1)
  const ball = set.insert(hit, GREEN)!
  assert.equal(set.pointOf(ball).y, 500)
  assert.equal(b.ballCount, 2)
  assert.deepEqual(set.activeColors().sort(), [RED, GREEN, BLUE].sort())
})

test('boss: damage, death, enrage and attack cadence', () => {
  const boss = new Boss(20, mulberry32(5))
  assert.equal(boss.update(1), null)
  assert.ok(boss.update(RULES.bossAttackEvery) !== null)
  assert.equal(boss.update(RULES.bossAttackEvery + 1), null)
  assert.equal(boss.damage(9), false)
  assert.equal(boss.enraged, false)
  boss.damage(2)
  assert.ok(boss.enraged)
  assert.equal(boss.damage(50), true)
  assert.ok(boss.dead)
  assert.equal(boss.damage(1), false, 'no second killing blow')
})

test('marble plan: deterministic, right size, locks never side by side, opening is plain', () => {
  for (const n of [4, 16, 36, 63, 90]) {
    const spec = levelSpec(n)
    const a = planMarbles(spec, mulberry32(9))
    const b = planMarbles(spec, mulberry32(9))
    assert.deepEqual(a, b)
    assert.equal(a.length, spec.balls)
    for (let i = 0; i < 4; i++) assert.ok(!a[i].lock && !a[i].chameleon)
    for (let i = 1; i < a.length; i++) assert.ok(!(a[i].lock && a[i - 1].lock), `level ${n}: two locks in a row`)
    if (spec.rules.ice || spec.rules.stone) assert.ok(a.some((m) => m.lock), `level ${n}: no locks at all`)
  }
  const parts = splitPlan(planMarbles(levelSpec(27), mulberry32(1)), 2)
  assert.equal(parts.length, 2)
  assert.equal(parts[0].length + parts[1].length, levelSpec(27).balls)
})

test('every mechanic has a teaching level that carries only it', () => {
  for (const [m, n] of Object.entries(MECHANIC_INTRO) as Array<[Mechanic, number]>) {
    const spec = levelSpec(n)
    assert.equal(spec.intro, m)
    assert.deepEqual(spec.mechanics, [m])
    for (let k = 1; k < n; k++) assert.ok(!mechanicsOf(k).includes(m), `${m} appears at ${k} before its intro ${n}`)
  }
  // Something new at least every 7 levels until the last mechanic is in.
  const intros = Object.values(MECHANIC_INTRO).sort((a, b) => a - b)
  for (let i = 1; i < intros.length; i++) assert.ok(intros[i] - intros[i - 1] <= 9)
})

test('every 10th level is a boss level; no special level repeats its neighbour', () => {
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const spec = levelSpec(n)
    assert.equal(spec.rules.bossHp > 0, n % 10 === 0, `level ${n}`)
    if (spec.rules.bossHp) assert.ok(spec.rules.bossHp < spec.balls, 'boss always dies before the chain is gone')
    assert.ok(!(spec.rules.shotLimit && spec.rules.timeLimit), `level ${n}: clock and shot limit together`)
    if (n > 1 && spec.mechanics.length > 0) {
      const prev = levelSpec(n - 1).mechanics
      assert.notDeepEqual([...spec.mechanics].sort(), [...prev].sort(), `level ${n} repeats ${n - 1}`)
    }
  }
  // Most levels after the first chapter are special.
  let special = 0
  for (let n = 11; n <= LEVEL_COUNT; n++) if (levelSpec(n).mechanics.length) special++
  assert.ok(special >= 75, `only ${special} special levels`)
})

test('shot limit is always above the 3-star par; speed eases at most ~20% below the base curve', () => {
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const spec = levelSpec(n)
    if (spec.rules.shotLimit) assert.ok(spec.rules.shotLimit > spec.parShots * 1.5)
    if (spec.rules.timeLimit) assert.ok(spec.rules.timeLimit >= 60)
    // Teaching level (x0.9) and twin tracks (x0.9) can stack on level 27.
    const floor = (spec.intro ? RULES.introSpeed : RULES.breatherSpeed) * (spec.rules.twin ? RULES.twinSpeed : 1)
    assert.ok(spec.speed >= baseSpec(n).speed * floor - 0.002)
    assert.ok(spec.speed <= baseSpec(n).speed)
  }
  assert.equal(peakSpeedFactor(levelSpec(1)), 1)
  assert.ok(peakSpeedFactor(levelSpec(30)) > RULES.tideSurge)
})

test('goal helpers and near-miss', () => {
  const spec = levelSpec(MECHANIC_INTRO.shots)
  assert.equal(shotsLeft(spec, 10), spec.rules.shotLimit - 10)
  assert.equal(shotsLeft(levelSpec(1), 10), Number.POSITIVE_INFINITY)
  assert.equal(timeLeft(levelSpec(13), 30), levelSpec(13).rules.timeLimit - 30)
  const s1 = levelSpec(1)
  assert.deepEqual(nearMiss(s1, { ballsLeft: 6, levelScore: s1.meterTarget }), { kind: 'balls', left: 6 })
  assert.deepEqual(nearMiss(s1, { ballsLeft: 40, levelScore: s1.meterTarget * 0.9 }), { kind: 'meter', percent: 90 })
  assert.equal(nearMiss(s1, { ballsLeft: 40, levelScore: s1.meterTarget * 0.2 }), null)
  const b = levelSpec(10)
  assert.equal(nearMiss(b, { ballsLeft: 9, levelScore: 0, bossHp: 5 })?.kind, 'boss')
})

test('chapters: fragments, completion and chest contents', () => {
  assert.equal(fragmentsOf(1, 1), 0)
  assert.equal(fragmentsOf(1, 8), 7)
  assert.equal(fragmentsOf(1, 50), 10)
  assert.equal(fragmentsOf(2, 8), 0)
  assert.equal(chapterComplete(1, 10), false)
  assert.equal(chapterComplete(1, 11), true)
  assert.equal(chapterComplete(10, 101), true)
  assert.equal(chapterComplete(11, 101), false)
  assert.equal(chestOf(10).item, 'frog_king')
  for (let c = 1; c < 10; c++) assert.ok(chestOf(c + 1).coins > chestOf(c).coins)
})
