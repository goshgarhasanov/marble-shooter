import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterLoad } from '../src/afterLoad'

/**
 * Client fixes from the v0.17 review (bugs.md / code.md): each test pins
 * one regression.
 */

test('afterLoad: runs at once when the page already loaded (the service worker registers)', () => {
  let ran = 0
  let listened = 0
  afterLoad(() => ran++, { readyState: 'complete' }, { addEventListener: () => listened++ } as never)
  assert.equal(ran, 1)
  assert.equal(listened, 0)
})

test('afterLoad: waits for load while the page is still loading', () => {
  let ran = 0
  let handler: (() => void) | null = null
  afterLoad(() => ran++, { readyState: 'interactive' }, {
    addEventListener: (type: string, fn: () => void) => {
      assert.equal(type, 'load')
      handler = fn
    },
  } as never)
  assert.equal(ran, 0)
  handler!()
  assert.equal(ran, 1)
})

test('audio lifecycle: visibilitychange + pagehide (bfcache) still restarts the music on return', async () => {
  const { makeLifecycle } = await import('../src/audio/lifecycle')
  const music = { isPlaying: true, starts: 0, start() { this.starts++; this.isPlaying = true } }
  const menuMusic = { isPlaying: false, starts: 0, start() { this.starts++ } }
  const audio = {
    music,
    menuMusic,
    stopAll() { music.isPlaying = false },
    engine: { suspend() {}, unlock() {} },
  }
  const lc = makeLifecycle(audio as never, () => undefined)
  lc.hide() // visibilitychange(hidden)
  lc.hide() // pagehide: the music is already stopped
  lc.show() // pageshow
  assert.equal(music.starts, 1)
  assert.equal(menuMusic.starts, 0)
  lc.show() // visibilitychange(visible) right after: no second start
  assert.equal(music.starts, 1)
})

// ------------------------------------------------------------ canonical board (bugs.md HIGH-3)

test('the board is the same on every screen: an old client squash changes nothing', async () => {
  const { defaultParams, LevelSim } = await import('../src/core/sim/LevelSim')
  const { CANON_SQUASH32 } = await import('../src/core/sim/paths')
  const { playLevel, HUMAN } = await import('../scripts/simBot')
  for (const level of [1, 46, 65]) {
    const base = defaultParams(level, 4242)
    assert.equal(base.squash32, CANON_SQUASH32)
    const lengths = (sq: number) => new LevelSim({ ...base, squash32: sq }).paths.map((p) => Math.round(p.length))
    assert.deepEqual(lengths(16), lengths(61), `level ${level}`)
    const portrait = playLevel({ ...base, squash32: 16 }, HUMAN, 3)
    const desktop = playLevel({ ...base, squash32: 61 }, HUMAN, 3)
    assert.equal(portrait.rec.sim.hash(), desktop.rec.sim.hash(), `level ${level}`)
    assert.equal(portrait.result, desktop.result)
  }
})

test('the Daily Tomb and event boards do not depend on the device', async () => {
  const { tombParams } = await import('../src/core/tomb')
  const { CANON_SQUASH32 } = await import('../src/core/sim/paths')
  assert.equal(tombParams('2026-12-12', 99).squash32, CANON_SQUASH32)
})

// ------------------------------------------------------------ Anubis judgement clamp (known item)

test('Anubis judgement never shoves a short or young chain into the start tunnel', async () => {
  const { judgement } = await import('../src/core/powers/strikes')
  const { TUNING } = await import('../src/core/powers/tuning')
  const board = (d: number, length = 2000) => ({ tracks: [{ length, segments: [{ balls: [{ d }] }] }] })
  const cast = (d: number, length?: number) =>
    (judgement({ rt: { magnitude: 25 }, board: board(d, length) } as never) as { effects: Array<{ distance: number }> }).effects[0].distance
  // Near the hole: the full 25% of the track.
  assert.equal(cast(1800), 500)
  // Just out of the start: at most 35% of the way the front came; it stays on the track.
  assert.equal(cast(200), (200 * TUNING.judgementMaxShare) / 100)
  assert.ok(200 - cast(200) > 0)
  // Nothing visible yet: no push.
  assert.equal(cast(-50), 0)
})

// ------------------------------------------------------------ golden marble pays coins (known item)

test('the golden marble pays coins, the same on the device and on the server', async () => {
  const { levelCoinReward } = await import('../src/core/powers')
  const { FROG_POWER, BALANCE } = await import('../src/core')
  const base = { coinsCollected: 2, cleared: true, level: 10 }
  const without = levelCoinReward({ ...base, goldenPopped: 0 }, FROG_POWER, 0)
  const withGold = levelCoinReward({ ...base, goldenPopped: 1 }, FROG_POWER, 0)
  assert.equal(withGold - without, BALANCE.economy.goldenCoins)
  assert.ok(BALANCE.economy.goldenCoins > 0)
  // A forged count never pays more than one golden marble.
  assert.equal(levelCoinReward({ ...base, goldenPopped: 5 }, FROG_POWER, 0), withGold)
})

test('the simulation counts the golden marble in its summary', async () => {
  const { defaultParams, LevelSim } = await import('../src/core/sim/LevelSim')
  const { playLevel, PERFECT } = await import('../scripts/simBot')
  let seen = false
  for (let seed = 1; seed < 40 && !seen; seed++) {
    const p = defaultParams(20, seed)
    p.golden = true
    const { rec } = playLevel(p, PERFECT, seed)
    const events: string[] = []
    const replayed = new LevelSim(p)
    const log = rec.log()
    let i = 0
    for (;;) {
      while (i < log.records.length && log.records[i].tick === replayed.tick) replayed.apply(log.records[i++].input)
      for (const e of replayed.drainEvents()) events.push(e.e)
      if (replayed.tick >= log.endTick) break
      replayed.step()
    }
    const golden = events.includes('golden')
    if (!golden) assert.equal(rec.sim.summary().goldenPopped, 0)
    if (golden && rec.sim.attempt === 0) {
      assert.equal(rec.sim.summary().goldenPopped, 1)
      seen = true
    }
  }
  assert.ok(seen, 'a run that pops the golden marble')
})

// ------------------------------------------------------------ run flow (bugs.md HIGH-1, HIGH-2)

test('"Play again" keeps the mode: an event stage, tomb or duel never turns into a campaign level', async () => {
  const { againTarget } = await import('../src/game/runFlow')
  const event = { kind: 'event', eventId: 'weekend-2026-12-12', stage: 1 } as const
  assert.deepEqual(againTarget(event, 'lose', 9, false), { scene: 'game', data: { fresh: true, level: 9, mode: event } })
  assert.deepEqual(againTarget(event, 'win', 9, false), { scene: 'game', data: { fresh: true, level: 9, mode: event } })
  const tomb = { kind: 'daily', day: '2026-12-12', ranked: true } as const
  assert.deepEqual(againTarget(tomb, 'lose', 40, false), { scene: 'game', data: { fresh: true, level: 40, mode: { ...tomb, ranked: false } } })
  const practice = { kind: 'daily', day: '2026-12-12', ranked: false } as const
  assert.deepEqual((againTarget(practice, 'lose', 40, false) as { data: { mode: unknown } }).data.mode, practice)
  const duel = { kind: 'duel', duelId: 'x' } as const
  assert.deepEqual((againTarget(duel, 'win', 5, false) as { data: { mode: unknown } }).data.mode, { ...duel, practice: true })
  // Campaign as before.
  const camp = { kind: 'campaign' } as const
  assert.deepEqual(againTarget(camp, 'win', 5, false), { scene: 'game', data: { fresh: false, level: 6, mode: camp } })
  assert.deepEqual(againTarget(camp, 'lose', 5, false), { scene: 'game', data: { fresh: true, level: 5, mode: camp } })
  assert.deepEqual(againTarget(camp, 'win', 100, true), { scene: 'levels' })
})

test('ranked runs cannot be restarted, and a refused ranked ticket becomes practice', async () => {
  const { pauseRestartKind, modeWithoutTicket } = await import('../src/game/runFlow')
  const tomb = { kind: 'daily', day: '2026-12-12', ranked: true } as const
  const duel = { kind: 'duel', duelId: 'x' } as const
  assert.equal(pauseRestartKind(tomb), 'forfeit')
  assert.equal(pauseRestartKind(duel), 'forfeit')
  assert.equal(pauseRestartKind({ ...tomb, ranked: false }), 'restart')
  assert.equal(pauseRestartKind({ kind: 'campaign' }), 'restart')
  assert.deepEqual(modeWithoutTicket(tomb, true), { ...tomb, ranked: false })
  assert.deepEqual(modeWithoutTicket(duel, true), { ...duel, practice: true })
  // Offline builds play the tomb on the device (its record stays local).
  assert.equal(modeWithoutTicket(tomb, false), tomb)
})

test('end-screen buttons never cover the top HUD; the race bar stays out of the stat panels', async () => {
  const { endButtonSlots, raceGeometry } = await import('../src/game/runFlow')
  const screens = [
    { w: 390, h: 844, ui: 0.62 }, // phone portrait
    { w: 844, h: 390, ui: 0.63 }, // phone landscape
    { w: 1280, h: 800, ui: 1.29 },
    { w: 1170, h: 2532, ui: 1.86 }, // phone at dpr 3 (device pixels)
  ]
  for (const s of screens) {
    const l = { ...s, hudTop: 96 * s.ui, safeLeft: 0, safeRight: 0, safeTop: 0 }
    const panelH = Math.min(s.h * 0.62, 330 * s.ui)
    const panelW = Math.min(s.w * 0.9, 560 * s.ui)
    for (const slot of endButtonSlots(l, 2)) {
      const top = slot.y - 23 * s.ui
      const insidePanel = Math.abs(slot.x - s.w / 2) < panelW / 2 + slot.w / 2 && Math.abs(slot.y - s.h / 2) < panelH / 2 + 23 * s.ui
      assert.ok(top >= l.hudTop - 0.5, `${s.w}x${s.h}: slot top ${top} under hud ${l.hudTop}`)
      assert.ok(!insidePanel, `${s.w}x${s.h}: slot over the panel`)
      assert.ok(slot.x - slot.w / 2 >= 0 && slot.x + slot.w / 2 <= s.w, `${s.w}x${s.h}: on screen`)
    }
    const r = raceGeometry(l)
    const statW = Math.min(210 * s.ui, s.w * 0.3)
    const statBottom = 7 + 10 * s.ui + 74 * s.ui
    const right = r.x + r.w + 98 * s.ui
    const overlapsStat = r.y < statBottom && (r.x < statW || right > s.w - statW)
    assert.ok(!overlapsStat, `${s.w}x${s.h}: race bar over a stat panel`)
    assert.ok(right <= s.w && r.x >= 0)
  }
})

// ------------------------------------------------------------ DOM inputs on HiDPI (bugs.md HIGH-5)

test('form fields map canvas pixels to CSS pixels at any DPR', async () => {
  const { canvasToCss } = await import('../src/game/domOverlay')
  // dpr 1: canvas = CSS size.
  assert.deepEqual(canvasToCss({ left: 0, top: 0, width: 1280, height: 800 }, { width: 1280, height: 800 }, 640, 400), { left: 640, top: 400, k: 1 })
  // dpr 2 (retina): a 2560-px canvas shown at 1280 CSS px — the centre stays the centre.
  assert.deepEqual(canvasToCss({ left: 0, top: 0, width: 1280, height: 800 }, { width: 2560, height: 1600 }, 1280, 800), { left: 640, top: 400, k: 0.5 })
  // Phone dpr 3 (RS capped at 2), with a page offset.
  const p = canvasToCss({ left: 10, top: 20, width: 390, height: 844 }, { width: 780, height: 1688 }, 390, 844)
  assert.deepEqual(p, { left: 205, top: 442, k: 0.5 })
})

// ------------------------------------------------------------ texture budget (bugs.md M4, code.md P2)

test('stale level/size textures are dropped, live and shared ones kept', async () => {
  const { staleKeys } = await import('../src/game/textureBudget')
  const all = [
    'track_temple_1280x800_34_abc', 'track_reef_1280x800_34_def', 'frog', 'frog_ff8800', 'frog_ff8800_rig', 'frog_33aa55_eye',
    'frog_pupil', 'frog_tongue', 'frog_p_king', 'frog_pat_tiger', 'cursor_frog', 'cursor_frog_ff8800', 'eg_sky_1280x800',
    'btn_plq_200x54_gold', 'marble_3d', 'scn_1_back', 'coin', 'mech_card_300x200_ff0000',
  ]
  const inUse = new Set(['track_reef_1280x800_34_def', 'frog_33aa55_eye', 'btn_plq_200x54_gold', 'frog'])
  const stale = staleKeys(all, inUse, new Set(['cursor_frog_ff8800']))
  assert.deepEqual(stale.sort(), ['eg_sky_1280x800', 'frog_ff8800', 'frog_ff8800_rig', 'mech_card_300x200_ff0000', 'track_temple_1280x800_34_abc'].sort())
})

// ------------------------------------------------------------ clip share through the platform (known item)

test('portal links keep the duel id: Poki shareable URL, CrazyGames invite link', async () => {
  const g = globalThis as Record<string, unknown>
  const hadLoc = 'location' in g
  const hadWin = 'window' in g
  if (!hadLoc) g.location = { href: 'https://game.example/', origin: 'https://game.example', pathname: '/' }
  if (!hadWin) g.window = g
  try {
    const seen: Array<Record<string, string>> = []
    g.PokiSDK = { shareableURL: async (p: Record<string, string>) => { seen.push(p); return `https://poki.com/x?${new URLSearchParams(p)}` } }
    const { PokiPlatform } = await import('../src/platform/poki')
    assert.equal(await new PokiPlatform().linkFor('https://game.example/?duel=abc'), 'https://poki.com/x?duel=abc')
    assert.deepEqual(seen[0], { duel: 'abc' })
    const { WebPlatform } = await import('../src/platform/web')
    assert.equal(await new WebPlatform().linkFor('https://game.example/?tomb'), 'https://game.example/?tomb')
    // No file sharing available (node): the caller saves the file instead.
    const file = { name: 'clip.webm' } as unknown as File
    assert.equal(await new WebPlatform().shareFile(file, 'u', 't'), 'unsupported')
  } finally {
    delete g.PokiSDK
    if (!hadLoc) delete g.location
    if (!hadWin) delete g.window
  }
})
