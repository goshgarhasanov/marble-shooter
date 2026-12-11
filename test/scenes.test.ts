import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LEVEL_COUNT } from '../src/core/levels'
import { ARCHETYPES, VARIANTS, levelScene } from '../src/core/scenes'

test('20 archetypes x 5 variants cover the 100 levels', () => {
  assert.equal(ARCHETYPES.length, 20)
  assert.equal(new Set(ARCHETYPES).size, 20)
  assert.equal(ARCHETYPES.length * VARIANTS, LEVEL_COUNT)
})

test('every level 1..100 has its own (archetype, variant) pair', () => {
  const seen = new Set<string>()
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const s = levelScene(n)
    assert.ok(s.variant >= 0 && s.variant < VARIANTS, `level ${n}: variant ${s.variant}`)
    const key = `${s.archetype}/${s.variant}`
    assert.ok(!seen.has(key), `level ${n} repeats ${key}`)
    seen.add(key)
  }
  assert.equal(seen.size, 100)
})

test('consecutive levels never share an archetype', () => {
  for (let n = 2; n <= LEVEL_COUNT + 20; n++) {
    assert.notEqual(levelScene(n).archetype, levelScene(n - 1).archetype, `levels ${n - 1} and ${n}`)
  }
})

test('the opening scenes are the ones the player asked for', () => {
  assert.equal(levelScene(1).archetype, 'graveyard')
  assert.equal(levelScene(2).archetype, 'ruins')
  assert.equal(levelScene(3).archetype, 'underwater')
})

test('out-of-range levels still map to a valid scene', () => {
  for (const n of [0, -5, Number.NaN, 101, 250, 1e6]) {
    const s = levelScene(n)
    assert.ok(ARCHETYPES.includes(s.archetype))
    assert.ok(s.variant >= 0 && s.variant < VARIANTS)
  }
})
