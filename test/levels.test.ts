import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BALANCE } from '../src/core/balance'
import { LEVEL_COUNT, RULES, baseSpec, levelSpec, starsFor } from '../src/core/levels'

/**
 * The difficulty curve is hand-written, so it breaks easily: making the
 * next level easier by mistake while tuning one level's speed wrecks the
 * game from the middle. These tests lock the curve's direction.
 */

test('bölüm numarası ve renk sayısı sınırların içinde', () => {
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const spec = levelSpec(n)
    assert.equal(spec.number, n)
    assert.ok(spec.colors >= 3 && spec.colors <= 6, `${n}. bölümde renk sayısı: ${spec.colors}`)
    assert.ok(spec.balls > 0)
    assert.ok(spec.meterTarget > 0)
  }
})

test('there are exactly 100 levels', () => {
  assert.equal(LEVEL_COUNT, 100)
  assert.equal(levelSpec(100).number, 100)
  assert.equal(levelSpec(101).number, 100, 'past the last level clamps to it')
  assert.equal(levelSpec(500).number, 100)
})

test('the base curve: every level is harder than the one before', () => {
  // Special rules (teaching levels, chapter openers, timed levels) ease the
  // effective numbers on purpose — a sawtooth; the base curve never does.
  for (let n = 2; n <= LEVEL_COUNT; n++) {
    const prev = baseSpec(n - 1)
    const cur = baseSpec(n)
    assert.ok(cur.speed > prev.speed, `level ${n}: speed did not rise`)
    assert.ok(cur.balls > prev.balls, `level ${n}: marble count did not rise`)
    assert.ok(cur.meterTarget > prev.meterTarget, `level ${n}: meter target did not rise`)
    assert.ok(cur.colors >= prev.colors, `level ${n}: colour count dropped`)
    assert.ok(cur.preFill >= prev.preFill, `level ${n}: pre-fill dropped`)
    assert.ok(cur.cluster < prev.cluster, `level ${n}: colour clustering did not fall`)
  }
})

test('neighbouring levels never share a track after the opening', () => {
  for (let n = 13; n <= LEVEL_COUNT; n++) {
    assert.notEqual(levelSpec(n).path, levelSpec(n - 1).path, `level ${n}: same track`)
  }
})

test('first level is far easier than the last', () => {
  const first = levelSpec(1)
  const last = levelSpec(LEVEL_COUNT)
  assert.ok(last.speed > first.speed * 2, 'last level at least twice as fast')
  assert.ok(last.colors > first.colors, 'last level has more colours')
  assert.ok(last.balls > first.balls * 3, 'last level has far more marbles')
  assert.ok(last.speed <= 2.4, `playability ceiling: ${last.speed}`)
})

test('geçersiz bölüm numarası ilk bölüme düşer', () => {
  assert.equal(levelSpec(0).number, 1)
  assert.equal(levelSpec(-5).number, 1)
})

/**
 * The star criterion is SHOT EFFICIENCY, NOT TIME: tying it to time would
 * punish the genre's aiming moment. Par dropping below the theoretical
 * minimum would make 3 stars mathematically impossible; that is what is
 * really protected here.
 */

test('par atış sayısı her bölümde ULAŞILABİLİR', () => {
  for (const n of [1, 2, 7, 10, 13, 50, LEVEL_COUNT]) {
    const spec = levelSpec(n)
    // At best one shot removes `ballsPerShot` marbles from the chain.
    // On a boss level the boss falls after `bossHp` pops.
    const needed = spec.rules.bossHp > 0 ? spec.rules.bossHp : spec.balls
    const minimum = Math.ceil(needed / BALANCE.stars.ballsPerShot)
    const msg = `${n}. bölümde par imkânsız: ${spec.parShots} < ${minimum}`
    assert.ok(spec.parShots >= minimum, msg)
    assert.ok(spec.parShots < spec.balls, `${n}. bölümde par gereksiz cömert`)
  }
})

test('par atışla 3, par*1.3 ile 2, par*1.6 ile 1 yıldız', () => {
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const par = levelSpec(n).parShots
    assert.equal(starsFor(n, par, true), 3, `${n}. bölümde par 3 yıldız vermeli`)
    assert.equal(starsFor(n, Math.round(par * 0.8), true), 3, 'par altı da 3 yıldız')
    assert.equal(starsFor(n, Math.round(par * 1.3), true), 2, `${n}. bölümde 2 yıldız`)
    assert.equal(starsFor(n, Math.round(par * 1.6), true), 1, `${n}. bölümde 1 yıldız`)
  }
})

test('bitirilmeyen bölüm ne kadar iyi oynanırsa oynansın 0 yıldız', () => {
  const par = levelSpec(3).parShots
  assert.equal(starsFor(3, 1, false), 0)
  assert.equal(starsFor(3, par, false), 0)
})

test('bitirilen bölüm par çok aşılsa bile 1 yıldızın altına düşmez', () => {
  // Progress is tied to stars: a player who gets zero for a finished level gets stuck.
  const par = levelSpec(5).parShots
  assert.equal(starsFor(5, par * 10, true), 1)
})

test('par bölüm zorlaştıkça artar (base curve)', () => {
  for (let n = 2; n <= LEVEL_COUNT; n++) {
    assert.ok(
      baseSpec(n).parShots >= baseSpec(n - 1).parShots,
      `${n}. bölümde par düştü — daha çok top, daha az atış olmaz`,
    )
  }
})

test('late serpentine levels get longer colour runs (the level 86 spike), nothing else does', () => {
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const spec = levelSpec(n)
    const eased = spec.path === 'serpentine' && n > RULES.serpentineFrom && spec.rules.bossHp === 0
    const expected = eased ? Math.round((baseSpec(n).cluster + RULES.serpentineCluster) * 1000) / 1000 : baseSpec(n).cluster
    assert.equal(spec.cluster, expected, `level ${n}`)
  }
  assert.ok(levelSpec(86).cluster > levelSpec(85).cluster)
})
