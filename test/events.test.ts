import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  activeEvent,
  countdown,
  eventById,
  eventParams,
  FESTIVALS,
  festivalsOf,
  isClaimable,
  isOpen,
  localDate,
  localMidnight,
  nextEvent,
  runTokens,
  stageLevel,
  stageUnlocked,
  tokenMultiplier,
  WORLDS,
} from '../src/core/events'
import { EVENT_ITEMS, FULL_CATALOG, itemById } from '../src/core/shop'
import { isExtraSet } from '../src/game/marbles/sets'
import { EVENT_STRINGS } from '../src/i18n/events'

const at = (iso: string): number => Date.parse(iso)
/** Noon in the event time zone (UTC+3) on a date. */
const noon = (date: string): number => localMidnight(date) + 12 * 3_600_000

test('event days turn at midnight in Istanbul / Baku / Moscow time (UTC+3)', () => {
  assert.equal(localMidnight('2027-03-20'), at('2027-03-19T21:00:00Z'))
  assert.equal(localDate(at('2027-03-19T20:59:59Z')), '2027-03-19')
  assert.equal(localDate(at('2027-03-19T21:00:00Z')), '2027-03-20')
})

test('2027 calendar: Ramadan, Novruz, Kurban Bayram, Victory Day, New Year', () => {
  const ids = festivalsOf(2027).map((e) => e.id)
  assert.deepEqual(ids, ['ramadan-2027', 'novruz-2027', 'kurban-2027', 'zafer-2027', 'newyear-2027'])
  const is = (date: string, id: string): void => assert.equal(activeEvent(noon(date))?.id, id, date)
  is('2027-02-10', 'ramadan-2027')
  is('2027-03-08', 'ramadan-2027')
  is('2027-03-20', 'novruz-2027')
  is('2027-03-24', 'novruz-2027')
  is('2027-05-17', 'kurban-2027')
  is('2027-11-08', 'zafer-2027')
  is('2027-12-31', 'newyear-2027')
  is('2028-01-05', 'newyear-2027')
  is('2026-12-25', 'newyear-2026')
})

test('festivals never overlap each other', () => {
  for (const y of [2027, 2028, 2029, 2030]) {
    const f = festivalsOf(y).sort((a, b) => a.start - b.start)
    for (let i = 1; i < f.length; i++) assert.ok(f[i - 1].end <= f[i].start, `${f[i - 1].id} overlaps ${f[i].id}`)
  }
})

test('weekend fairs run Saturday and Sunday, never on top of a festival', () => {
  const sat = activeEvent(noon('2026-12-12'))!
  assert.equal(sat.id, 'weekend-2026-12-12')
  assert.equal(sat.kind, 'weekend')
  assert.equal(activeEvent(noon('2026-12-13'))?.id, 'weekend-2026-12-12')
  assert.equal(activeEvent(noon('2026-12-14')), null) // Monday
  assert.equal(activeEvent(noon('2026-12-11')), null) // Friday
  // A Saturday inside Ramadan belongs to Ramadan (with double tokens).
  const ram = activeEvent(noon('2027-02-13'))!
  assert.equal(ram.id, 'ramadan-2027')
  assert.equal(tokenMultiplier(ram, noon('2027-02-13')), 2)
  assert.equal(tokenMultiplier(ram, noon('2027-02-15')), 1)
  assert.equal(eventById('weekend-2027-02-13'), null)
  // Weekend worlds rotate through all three cities.
  const worlds = new Set<string>()
  let ms = noon('2026-04-04')
  for (let i = 0; i < 6; i++, ms += 7 * 86_400_000) worlds.add(activeEvent(ms)?.world ?? '')
  for (const w of WORLDS) assert.ok(worlds.has(w), w)
})

test('ids round-trip and reject anything the calendar never made', () => {
  for (const ev of [...festivalsOf(2027), activeEvent(noon('2026-12-12'))!]) {
    assert.deepEqual(eventById(ev.id), ev)
  }
  for (const bad of ['weekend-2026-12-11', 'weekend-2026-13-01', 'ramadan-1999', 'gold-2027', '', 'x'.repeat(80), 'novruz-2027; drop']) {
    assert.equal(eventById(bad), null, bad)
  }
})

test('open window, claim grace, next event and countdown', () => {
  const ev = eventById('novruz-2027')!
  assert.ok(!isOpen(ev, ev.start - 1) && isOpen(ev, ev.start) && !isOpen(ev, ev.end))
  assert.ok(isClaimable(ev, ev.end + 2 * 86_400_000))
  assert.ok(!isClaimable(ev, ev.end + 4 * 86_400_000))
  assert.equal(nextEvent(noon('2027-03-15'))?.id, 'novruz-2027')
  assert.deepEqual(countdown(0, (2 * 24 + 5) * 3_600_000 + 7 * 60_000), { days: 2, hours: 5, minutes: 7 })
})

test('tokens: a cleared stage pays stars + 1, a loss nothing, weekends double', () => {
  assert.equal(runTokens(3, true, 1), 4)
  assert.equal(runTokens(1, true, 1), 2)
  assert.equal(runTokens(0, true, 1), 2)
  assert.equal(runTokens(3, false, 2), 0)
  assert.equal(runTokens(3, true, 2), 8)
  assert.equal(runTokens(99, true, 99), 8)
})

test('stages open in order and play real campaign levels in the event world', () => {
  assert.ok(stageUnlocked(1, 0) && !stageUnlocked(2, 0) && stageUnlocked(2, 1) && stageUnlocked(1, 5))
  for (const ev of [...festivalsOf(2027), activeEvent(noon('2026-12-12'))!]) {
    ev.stages.forEach((lv, i) => {
      assert.equal(stageLevel(ev, i + 1), lv)
      assert.ok(lv >= 1 && lv <= 100)
      const p = eventParams(ev, i + 1, 1234, 32, null)!
      assert.equal(p.level, lv)
      assert.equal(p.seed, 1234)
    })
    assert.equal(stageLevel(ev, 0), null)
    assert.equal(stageLevel(ev, ev.stages.length + 1), null)
  }
})

test('reward tracks: rising tiers, all rewards listed, festival tops with an event-only marble set', () => {
  for (const ev of [...festivalsOf(2027), activeEvent(noon('2026-12-12'))!]) {
    for (let i = 1; i < ev.tiers.length; i++) assert.ok(ev.tiers[i].points > ev.tiers[i - 1].points)
    // One clean pass of every stage at 1 star reaches the first tier.
    assert.ok(ev.stages.length * runTokens(1, true, 1) >= ev.tiers[0].points, ev.id)
  }
  for (const f of Object.values(FESTIVALS)) {
    const item = itemById(f.item)!
    assert.ok(item, f.item)
    assert.equal(item.eventOnly, true)
    assert.ok(!FULL_CATALOG.some((x) => x.id === f.item), 'event items are not sold')
    assert.ok(isExtraSet(item.marbleStyle), `painter for ${f.item}`)
  }
  assert.equal(EVENT_ITEMS.length, Object.keys(FESTIVALS).length)
})

test('event copy exists in all four languages and never says "Zuma"', () => {
  const keys = Object.keys(EVENT_STRINGS.en)
  for (const [loc, dict] of Object.entries(EVENT_STRINGS)) {
    assert.deepEqual(Object.keys(dict).sort(), [...keys].sort(), loc)
    for (const v of Object.values(dict)) {
      assert.ok(v.trim().length > 0, loc)
      assert.ok(!/zuma/i.test(v))
    }
  }
})
