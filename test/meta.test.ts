import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  GREAT_TABLET,
  LEVEL_COUNT,
  MECHANIC_INTRO,
  greatTabletPieces,
  hasGoldenMarble,
  nextWinStreak,
  noveltyOf,
  pickSessionHook,
  upcomingNovelties,
} from '../src/core'

test('first mechanic lands by level 3 (first session)', () => {
  assert.ok(Math.min(...Object.values(MECHANIC_INTRO)) <= 3)
})

test('only the next two novelties ahead are teased', () => {
  const ahead = upcomingNovelties(1)
  assert.equal(ahead.length, 2)
  assert.equal(ahead[0], MECHANIC_INTRO.ice)
  for (const n of ahead) assert.ok(noveltyOf(n))
  assert.ok(upcomingNovelties(LEVEL_COUNT + 1).length === 0)
  // Every guardian level counts as a novelty.
  assert.deepEqual(noveltyOf(20), { kind: 'boss' })
})

test('great tablet starts with one piece (endowed) and gains one per chapter', () => {
  assert.equal(greatTabletPieces(1), 1)
  assert.equal(greatTabletPieces(11), 2)
  assert.equal(greatTabletPieces(LEVEL_COUNT + 1), GREAT_TABLET)
})

test('golden marble: ~1 in 12, never early, never twice in a row, deterministic', () => {
  let total = 0
  for (let salt = 1; salt <= 200; salt++) {
    for (let n = 1; n <= LEVEL_COUNT; n++) {
      const g = hasGoldenMarble(n, salt)
      assert.equal(g, hasGoldenMarble(n, salt))
      if (n <= 5) assert.equal(g, false)
      if (g) {
        total++
        assert.equal(hasGoldenMarble(n - 1, salt), false)
      }
    }
  }
  const rate = total / (200 * (LEVEL_COUNT - 5))
  assert.ok(rate > 0.06 && rate < 0.1, `rate ${rate}`)
})

test('a loss steps the win streak back by one, never to zero at once', () => {
  assert.equal(nextWinStreak(4, true), 5)
  assert.equal(nextWinStreak(4, false), 3)
  assert.equal(nextWinStreak(0, false), 0)
})

test('session hook picks the most concrete open thread', () => {
  const none = () => 0
  assert.deepEqual(pickSessionHook({ levelReached: 12, chestsOpened: [], stars: none }), { kind: 'chestReady', chapter: 1 })
  assert.deepEqual(pickSessionHook({ levelReached: MECHANIC_INTRO.timer, chestsOpened: [1], stars: none }), {
    kind: 'novelty',
    level: MECHANIC_INTRO.timer,
    mechanic: 'timer',
  })
  assert.deepEqual(pickSessionHook({ levelReached: 18, chestsOpened: [1], stars: none }), { kind: 'chest', chapter: 2, levelsLeft: 3 })
  assert.deepEqual(pickSessionHook({ levelReached: 14, chestsOpened: [1], stars: (n) => (n === 12 ? 2 : 3) }), {
    kind: 'stars',
    level: 12,
    missing: 1,
  })
})
