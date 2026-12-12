# Technical notes

Deeper implementation detail than the [README](../README.md) carries. Written
for anyone extending the project — or for future me. For the practical side
(setup, `run.sh`, step-by-step recipes, testing, release and deploy) see the
[developer guide](DEVELOPING.md).

- [Rendering: everything is generated](#rendering-everything-is-generated)
- [Audio: everything is synthesised](#audio-everything-is-synthesised)
- [Responsive layout](#responsive-layout)
- [Genre mechanics and what is missing](#genre-mechanics-and-what-is-missing)
- [Levels: one curve, many rules](#levels-one-curve-many-rules)
- [Hero powers](#hero-powers)
- [Deterministic simulation and server replay](#deterministic-simulation-and-server-replay)
- [Balance and tuning](#balance-and-tuning)
- [Startup and bundle](#startup-and-bundle)
- [Testing and CI](#testing-and-ci)
- [Release plan](#release-plan)
- [Accounts, sessions and days (online)](#accounts-sessions-and-days-online)

## Rendering: everything is generated

The game ships no image file. Every texture is drawn with the **Canvas 2D
API** at runtime: `src/game/textures.ts` (texture keys, frog, coins, icons),
`marble3d.ts`, `track3d.ts`, `scenery/`, `characters/`, `egyptMenu.ts` /
`egyptPaint.ts` (the title screen) and the shop art. Painters are lazy: each
checks whether its texture exists, so `textureBudget.ts` can drop textures
keyed by level or screen size (a level's track, theme frogs, the menu
backdrop per viewport size) and they are repainted when needed again.

Canvas 2D is used rather than Phaser's `Graphics` because it supports
gradients, real drop shadows (`shadowBlur`) and repeating patterns
(`createPattern`). Those three features are the difference between flat
coloured shapes and surfaces that read as glass and stone.

### Marbles

Glass marbles that really roll (`src/game/marble3d.ts`). A chain marble is
three batched sprites plus a shadow:

1. **Roll**: a grey albedo frame from a 32-frame, 128 px atlas (the veins
   and bubbles inside the glass, sphere-mapped), tinted with the marble
   colour and turned to the path tangent; the frame follows the distance
   travelled, so the pattern turns over as the marble moves.
2. **Symbol**: the colour-blind mark, carved in, never rotating.
3. **Shade**: one shared lighting overlay that never rotates (limb
   darkening, key light, subsurface glow, caustic, environment reflection,
   Fresnel rim, specular and glints).

Grey plus tint means one atlas serves every colour and every colour-blind
palette. Premium sets (`marbleStyles.ts`, `marbles/sets.ts`) paint their own
material into a still texture instead. Textures are power-of-two, so WebGL
builds mipmaps and scaled-down marbles stay clean.

### Track

A carved stone groove lit on the CPU from a height map (`track3d.ts`): the
path is stroked many times with shrinking widths to build the cross-section
(floor, raised polished lip, concave groove); normals come from the height
map's gradient, lit by the same upper-left key light as the marbles, with
ambient occlusion from depth, a tight specular on the lip and a soft drop
and contact shadow. Baked once per level into one texture; no per-frame
cost. The palette (`src/game/theme.ts`: stone, channel, guide line, the air
tint of the groove, the frog colour) is one of six measured themes; the
scenery picks the theme (`sceneryTrack`), and `levelTheme` hue-shifts only
the air tint per level.

### Frog and cursor

The shooter is a top-down frog drawn facing up at 3× (660 px); aiming
rotates it. `frogRig` splits it into a body and moving parts, so the eyes
follow the aim, the lids blink and the tongue flicks; patterned and premium
frogs painted elsewhere register their source so they get the same rig. A
32 px version is exported as a `data:` URI and set as the CSS cursor.

### Level scenery: one hundred living backgrounds

`src/core/scenes.ts` maps level n to one of 20 scene archetypes (graveyard,
ruins, under the sea, volcano, ... pirate cove) and one of 5 variants. Level n
walks the archetypes in order and moves to the next variant every 20 levels,
so all 100 (archetype, variant) pairs are distinct and neighbouring levels
never share an archetype (`test/scenes.test.ts`).

`src/game/scenery/` paints each scene on canvas: a far layer (sky, sun or
moon, distant silhouettes) at half resolution, which gives a soft depth blur
for a quarter of the memory, and a near layer at full device resolution,
slightly wider than the screen so it can drift with the pointer (parallax).
While painting, props record anchors (fire, glow, blink, smoke, gear, kelp,
beam, waterfall, lava) that `life.ts` brings to life with small cached
sprites, capped particle emitters and tweens, plus per-variant weather
(rain, snow, fog, lightning, ash, dust). Reduced motion keeps the glows and
drops the motion. A radial scrim, scaled by how bright the sky is, darkens
the play field so the track and marbles stay readable. The track and frog
palette comes from the measured `theme.ts` palette that suits the scene.
Painting costs at most ~15 ms per level even at 4K. The previous level's
layers are evicted, so memory stays flat across 100 levels. Contact sheets
are in `docs/screenshots/backgrounds/`.

### Level music

`src/audio/levelMusic.ts` composes each level's piece from its scene:
the archetype sets the style (mode, tempo range, instruments, groove), and
the variant sets the key, tempo, motif seed and section order. A piece is
a two-bar motif that repeats and varies over a chord progression, laid out
in 8-bar A/B/C sections and looping in 62-90 s. `levelSynth.ts` plays the
score with one or two oscillators per note (tone colour from PeriodicWaves
built once, filters shared per part), on `Music`'s lookahead timer.
`Music.setLevel(n)` crossfades from the previous piece; leaving the level
hands over to the title theme. Near the hole, a "hot" drum layer joins and
the tempo rises up to 8 %.

## Audio: everything is synthesised

No audio files either. `src/audio/` builds every sound from oscillators and
filtered noise through the **Web Audio API**.

### Music

Two engines, no audio files:

- **Title theme** (`menuMusic.ts`): an original "temple of the gods" piece
  in the double harmonic scale on D, 24 bars at 76 BPM (~76 s): drone,
  formant choir, ney, oud, low horns, frame drums and gongs, in six 4-bar
  sections. Ornaments, octave lifts and fills come from a PRNG seeded by the
  loop number, so no two passes are identical. The arrangement is pure and
  unit-tested; `MenuMusic` only plays it.
- **Level music** (`levelMusic.ts` + `levelSynth.ts`, see
  [Level music](#level-music)): one piece per level or event world, hosted
  by `Music.ts` (the lookahead timer, a shared convolution reverb and the
  crossfade between pieces).

Timing uses **lookahead scheduling** against the audio clock rather than
`setInterval` alone, so timer jitter cannot smear the beat. Danger never
changes the title theme; in a level it adds the hot drum layer and up to 8 %
tempo.

> One subtlety worth keeping: when a tab is backgrounded, `setInterval` is
> throttled and the scheduler falls behind the audio clock. Without a resync
> guard, returning to the tab schedules hundreds of past-dated notes that all
> fire at once. The schedulers resync when they detect that gap, and
> `audio/lifecycle.ts` suspends all audio while the tab is hidden.

### Sound effects

Shot, marble impact, explosion, swap, danger pulse, lose, win and UI sounds.
The explosion is pitched **up with the combo level**, so chain reactions are
audible without watching the score.

### Announcer

Combo callouts ("Double!", "Triple!", "Quadruple!") use the browser's
`speechSynthesis` at a lowered pitch. Zero bytes of payload. If the API is
unavailable the announcer disables itself silently. Callouts stay English on
purpose: it is the genre convention, and per-language voice availability is
not guaranteed.

## Responsive layout

The canvas always fills the window, sized in device pixels and shown at CSS
size (`game/dpr.ts`), so it stays sharp on HiDPI screens — no letterboxing.
The layout (HUD, text scale, safe-area insets, the free play area) is
**derived from the real viewport** in `src/game/layout.ts` rather than being
a fixed design that gets scaled.

The board itself is **canonical**: the simulation always plays the same
board (outer radius 244, fixed aspect `CANON_SQUASH32`), so a run is the
same on every screen and can be replayed and compared (Daily Tomb, duels,
server verification). `src/game/simView.ts` only fits it into the play area
with one uniform scale and an offset, and turns it by 90° when that fits
noticeably better (a landscape board on a portrait phone). Uniform scaling
keeps every relation the rules care about, so rendering never touches
gameplay.

Rotating mid-game does not restart the level: the views are rebuilt for the
new fit and the run goes on.

## Genre mechanics and what is missing

Mechanics were taken from primary documentation of the original rather than
from memory. Notable detail that shaped the implementation:

> *"...it also generates a backward momentum which gets stronger each time.
> After a triple or quadruple combo, you will have a significant knockback and
> the balls will pause for a few moments before beginning to roll forward
> again."*

The first implementation had a fixed pullback and no pause, which made combos
feel flat. Knockback now scales with the combo level and the chain halts
briefly afterwards.

Two subtleties that are easy to get wrong:

- **Gap shots must be threaded between marbles.** Counting every crossing of
  an empty stretch of track means the shooter — which sits at the centre of a
  spiral — earns a bonus on nearly every shot. A crossing only counts when
  there are marbles nearby.
- **The level-completion bonus must be measured before the chain empties.**
  Reading the remaining distance after the last marble is gone returns the
  full track length, so every clear would score the maximum.

### Deliberately not implemented

- Tunnels that hide sections of the chain
- Ace-time bonus

Both need authored paths (a path editor); two simultaneous tracks (twin
levels) and chapter progression with rising speed are in.

## Levels: one curve, many rules

`src/core/levels.ts` holds only numbers and has no engine dependency, so the
difficulty curve is verified by reading it (`test/levels.test.ts`) and by
playing it headless (`scripts/simBot.ts`), never by hand.

- **Base curve** (`baseSpec`): speed, marble count, meter target, pre-fill
  rise on every level; colour clustering falls; colours step 3 → 6.
- **Track**: the first twelve levels keep the original hand-made order, then
  six shapes cycle, so neighbours never share one. Shapes are built in
  `src/core/sim/paths.ts` (shared with the server).
- **Rules** (`mechanicsOf`): each mechanic has a teaching level
  (`MECHANIC_INTRO`) that carries only it, slower; every tenth level is a
  guardian with a fixed set of extras; a chapter's first level is a classic
  breather; the rest draw one or two unlocked rules, deterministic per level,
  never the same set twice in a row, never the clock and the shot limit
  together.
- **Spikes are tuned with the sim bot**: e.g. late serpentine levels (its
  rows hide each other) get longer colour runs (`RULES.serpentineCluster`).
  Level 86 had been won 4 of 12 by the HUMAN bot between neighbours at
  12 of 12; now 7 of 12. A slower chain did not help there.
- **Look and sound** come from the scenery (`src/core/scenes.ts`), not from
  the level table: 20 archetypes × 5 variants, each with its own music.

Two decisions worth keeping:

- **Only march speed scales with the level.** Pullback, projectile speed and
  knockback stay fixed. Scaling everything together makes the game faster
  without making it harder, and the shot stops feeling like the player's.
- **The frog is never the theme's own colour.** A green frog vanishes against
  the jungle floor, so that level's frog is pink; the amber frog belongs to the
  purple dusk level. Measured frog-to-floor contrast runs 3.8–8.4.

Changing a level's numbers changes its replays: golden levels must not move
(`test/sim.golden.test.ts`), and a change that alters any replay needs a
`SIM_VERSION` bump.

## Hero powers

Each shop hero (and the default frog) has one power (`CHARACTER_POWERS` in
`src/core/catalog.ts`). The rules live in `src/core/powers/` and are
**pure and deterministic**: no Phaser, no DOM, no `Math.random` (an `Rng`
is injected), no `sin`/`cos`/`atan2` (directions are vectors normalised
with `Math.sqrt`; the double-shot V uses a constant unit vector), and every
duration is an integer count of 60 Hz ticks. `test/powers.test.ts` checks
each power, determinism, and that the folder never names a banned API.

| File | Powers |
|---|---|
| `timed.ts` | slowdown, dam, rapidFire, bankShot, foresight |
| `shots.ts` | wildcard, venom, bombMarble, pounce, doubleShot, lockOn, fireShot, colorPick, riddle + in-flight geometry (`vSpread`, `bounce`, `bankPath`, `lockTarget`) and `resolveImpact` |
| `strikes.ts` | chomp, roar, judgement, colorPurge, foxFire, fireBreath, sandstorm, stash, pickpocket |
| `runtime.ts` | `PowerRuntime` (plain JSON: meter, timers, shot modifiers, pending effects) and its queries |
| `board.ts` | read-only queries: rays, colour runs, the most dangerous track |
| `queue.ts` | `ColorQueue`: seeded upcoming shooter colours (Foresight shows them) |
| `tuning.ts` | shapes around the catalog numbers; server bounds per cast |

### The interface a host (scene or sim) uses

```ts
import * as P from './core/powers'
const rt = P.powersFor(heroId, spec.balls)        // per level attempt; meter resets
// every player pop (not power pops): +1, +1.5 in a combo
P.addPops(rt, n, combo)
// POWER input at tick T, aimed at a world point (the input log records it like FIRE)
const cast = P.castPower(rt, tick, board, aim, rng) // null: not charged / nothing to hit
for (const e of cast?.effects ?? []) apply(e)
// every tick, before the chain moves
for (const e of P.stepPowers(rt, tick)) apply(e)
chain.marchScale = P.marchFactorAt(rt, tick)
// shooter: reload × P.reloadScale(rt, tick), speed × P.shotSpeedScale(rt, tick),
// P.bankActive(rt, tick) → shots bounce (P.bounce), aim line P.bankPath
// on FIRE: const mod = P.onFire(rt)  ('double' → two shots in P.vSpread(dir),
//   'pierce' → skip the first marble hit, 'lock' → steer to P.lockTarget each tick)
// on impact of a modified shot:
const imp = P.resolveImpact(mod, board, hit, colour, rt.magnitude)
if (imp.insertColor !== null) chain.insert(hit, imp.insertColor)
imp.effects.forEach(apply)
// riddle: while rt.riddleShots > 0, loaded = P.riddleColor(board, aim) ?? loaded
```

`board: PowerBoard` is a view: per track its segments (front → back), length
and `pointAt`; spacing; shooter centre; loaded/next colours; play bounds.
`PowerEffect` is plain data: `pop` (remove ids; scored like a bomb, ×2; never
charges the meter), `recolor`, `push` (knock back + pause ticks), `load`
(mouth colour), `stash` (store/retrieve), `grabCoins`. `Chain` gained the
host hooks `marchScale`, `removeIds`, `pushBack` and a `skip` filter on
`hitTest`. The host is `LevelSim` (`src/core/sim/LevelSim.ts`): casts are
`POWER` inputs in the log, effects, bank bounces and lock-on steering run
inside the sim, so replays cover powers. In the scene, `src/game/heroView.ts`
only draws (`powerFx.ts` visuals, `PowerHud.ts` the badge: tap it or press E / Q).

**Charge** scales with the level: `chargeFor(power, balls) =
round(catalogCharge × balls / 130)` (min 8), so a cheap power comes ~3 times
in a cleared level and a legendary ~1 time, on level 1 as on level 100.

**Server** (`server/validate.ts`): runs report `heroPowers` (paid casts);
the hero is stored on the run ticket when it opens (`runs.hero`). Bounds:
casts ≤ pops × 1.5 / charge; each cast may remove `MAX_POPS_PER_CAST[id]`
marbles without a shot and add `EXTRA_MARBLES_PER_CAST` (double shot); the
per-shot, score-per-second, meter-time and boss-time bounds widen by that.
Fox's +25 % level coins is applied on the server (`heroCoinReward`).

## Deterministic simulation and server replay

The rules of a level run in `LevelSim` (`src/core/sim/`), which the scene
only draws. The server runs the same file to check every run.

- **Time:** fixed 60 Hz integer ticks. The scene feeds at most 8 steps per
  frame from an accumulator; hit-stop and slow motion change only what is
  drawn, never the tick rate.
- **Randomness:** one `sfc32` stream per subsystem (chain, shooter, powers,
  coins, mechanics, hero), all derived from the run seed. Adding a draw in
  one subsystem cannot shift another.
- **Maths:** `dmath.ts` (polynomial `sin/cos/exp/log/tanh`, built from
  `+ − × ÷` only), so every engine gets bit-identical results. The board is
  canonical (fixed size and aspect; `squash32` stays in the wire format but
  the simulation ignores any value but `CANON_SQUASH32`), aim is an integer
  vector (`AIM_UNIT = 8` per px).
- **Inputs** (`SimInput`): `fire {ax, ay}`, `swap`, `power {ax, ay}`,
  `continue`, `adBomb`. Inputs recorded at tick *t* apply
  before step *t+1*. `Recorder` logs them and a state hash every 300 ticks.
- **Log format** (`log.ts`, `MRPL` v1): magic, version, varint tick deltas,
  zigzag aim, checkpoints, end tick and final hash, base64 on the wire.
  Telemetry (`MTRC`): aim samples every 6 ticks while the pointer moves,
  pause time.
- **Server** (`server/replay/`): `ReplayPool` runs `replay()` in
  `worker_threads` (bundled as `replayWorker.mjs`), 2 s timeout (a job
  may set `timeoutMs`: deferred runs get 30 s in the once-a-minute
  background pass `app.verifyDeferred()`, see docs/SECURITY.md §2);
  `verify.ts → judge()` turns the outcome into paid / rejected and flags;
  `heuristics.ts` scores automation; `runParams.ts` builds a campaign
  run's `SimParams` from the account (lives, carried score, assist from
  recent runs, golden marble salt, granted boosters, equipped hero).
- **Versioning:** `SIM_VERSION` in `version.ts`. Any change that alters a
  replay must bump it; `test/sim.golden.test.ts` fails otherwise.
  Regenerate goldens with `npx tsx scripts/golden.ts`, check engines with
  `npm run test:engines`.
- **Bots:** `scripts/simBot.ts` plays a level headless (perfect / human /
  weak skill, casts hero powers when charged); the tests and goldens use it.

### Daily Tomb and ghost duels

- `src/core/tomb.ts`: day → level (8..100), Hero of the Day (no repeat on
  consecutive days), fixed parameters (`tombParams`: hero level 3, three
  lives, no boosters / continue / ad bomb / assist), the 7-step reward row,
  and the spoiler-free share card (an emoji grid of score growth per tenth of
  the run, never the layout or the moves).
- Server: `GET /api/tomb` (today, the PUBLIC practice seed `publicTombSeed`,
  whether this account may play ranked, my attempt, board with hero badges
  and player-id tags, row, tomorrow), `POST /api/runs {mode: 'tomb'}` (the
  one ranked ticket; the only answer that carries the secret HMAC seed;
  403 `tomb_locked` for accounts under a day old or with fewer than 3
  campaign clears), `POST /api/duels {runId}` and
  `GET /api/duels/:id` (the challenger's params, log and score curve),
  `POST /api/runs {mode: 'duel', duelId}`.
- Client: `TombScene` (`daily`) is the lobby, `DuelScene` (`duel`) the
  intro a `?duel=<id>` link opens; `runModes.ts` pins the parameters, draws
  the ghost race bar and the result card. Offline builds play the public
  seed and keep the tomb record on the device (`ms.tomb`).

### Shareable highlight clips

The viral loop: a player's best seconds become a 9:16 clip (TikTok, Shorts,
Reels, Telegram, VK, WhatsApp) whose link opens a ghost duel against that
very run.

- **Detection** (`src/core/clips/highlights.ts`, pure): `HighlightTracker`
  watches a `LevelSim` through its read-only `listener` (every event, as it
  is emitted) plus one `afterStep()` sample per tick. Kinds: near save (the
  front marble came within 5 marbles of the hole, then was pushed back past
  12 or the board was cleared, with no life lost), guardian kill, combo
  burst (matches within 100 ticks; the top combo), big hero power (5+
  marbles), gap shot, level clear. `scoreOf` ranks them (a save beats a
  kill beats any combo); `pickTop` keeps 3, at least 4 s apart. The
  GameScene runs it live; `detectHighlights(params, log)` gets the same
  answer from a replay (tested).
- **Timing** (`plan.ts`): `clipWindow` takes ~3 s of set-up before the
  moment (never more than 6 s), 2–4 s after it, then a 2.5 s end card:
  8–12 s in all, never crossing into another attempt. `framingZoom` pushes
  the camera in towards the moment.
- **Rendering** (`src/game/clips/`): only on request, after the level. The
  simulation is fast-forwarded invisibly (in slices) to the window start;
  `ClipScene` then plays the window in a hidden 1080×1710 Phaser game with
  the GameScene's views (scenery, track, marbles, frog, effects, hero
  visuals), driven by the input log and the recorded aim, and no side
  effects (profile, server, ads, speakers). `compose.ts` draws each frame
  into a 1080×1920 canvas: logo strip, level / display name / score, a hook
  caption in the first seconds, the moment's caption, combo callouts, and
  the end card ("Can you beat this?", score, link). `canvas.captureStream`
  + MediaRecorder record it with the clip's own `AudioEngine`, whose master
  bus feeds a `MediaStreamDestination` (`AudioEngine(ctx, destination)`).
  Format: H.264 MP4 where available (Safari, Chrome with its codecs), else
  WebM VP9/Opus with a Duration patched in (`webm.ts`; live WebM has none,
  and uploaders choke on it). Memory: one hidden game, one canvas, chunks
  capped at 40 MB; everything (WebGL context included) is torn down after.
  Without MediaRecorder the same path stops at the moment and returns a
  still PNG share card.
- **Sharing** (`share.ts`, `ClipButton.ts`): first tap renders (progress in
  the label), second tap shares: Web Share level 2 with the file where the
  platform accepts files, else download + copy the link. Links: a verified
  campaign run becomes `?duel=` (existing endpoint), a duel shares itself,
  a Daily Tomb clip links `?tomb` (opens today's tomb). No new server
  endpoint.
- **My best moments** (`moments.ts`, `MomentsScene`): the last 10 epic
  moments (score ≥ 270) as params + input log + a slice of the aim trace,
  a few KB each, in `ms.moments`. Validated on load; logs from another
  `SIM_VERSION` are dropped (they would no longer replay the same run).
- **Privacy**: nothing personal in a clip or a moment beyond the display
  name the player chose (guests: none); file names are `marble-l12-combo.mp4`.

### Live-ops events and regional worlds

- `src/core/events.ts` is the calendar, pure and shared with the server:
  festivals (Ramadan evenings, Novruz, Kurban Bayram, 8 November Victory
  Day, New Year) plus a weekend fair on every Saturday and Sunday that is
  not inside a festival. Days turn at midnight UTC+3 (Istanbul, Baku,
  Moscow). Lunar dates are a table (2027–2030), not a computation. An id
  (`novruz-2027`, `weekend-2026-12-12`) rebuilds the whole event, so the
  server keeps no event table.
- Each event plays in a regional world (`src/game/scenery/regional.ts`:
  Istanbul, Baku, a Russian winter city; three moods each, living effects
  `ferry`, `troika`, `flame`, `seagulls`, `fireworks`) with its own music
  (`levelMusic.ts` world styles: makam on ney/oud over doum-tek, mugham on
  tar/kamancha over nagara, folk on balalaika/bells; quarter tones are
  fractional MIDI). Landmarks are background only: no religious symbol is
  ever a target, a marble or a reward.
- Stages are campaign levels with campaign rules (`eventParams`), opened in
  order. A cleared stage pays stars + 1 tokens (doubled on festival
  weekends); tokens fill a tier track of coins and, for festivals, an
  event-only marble set (`EVENT_ITEMS`, never sold). Nothing is random.
- Server: `POST /api/runs {mode: 'event', eventId, stage}` (only while the
  event runs by the server's clock, only unlocked stages), the replay pays
  the tokens, `GET /api/events` (server time + progress), `POST
  /api/events/:id/claim/:tier` (idempotent: a repeat answers what was paid;
  claims stay open three days after the end). Offline builds keep the same
  progress on the device (`src/liveEvents.ts`, `ms.events`).
- Client: `EventScene` (`event`) is the lobby, `eventBanner.ts` the menu
  banner with the countdown and a dot when a tier waits.

### Platforms

`src/platform/` puts every portal behind one interface (`Platform`):
ads (an `AdProvider` handed to `src/ads`), loading and gameplay events,
language, server clock, cloud save, share and login. Back-ends: web,
Yandex Games, CrazyGames v3, Poki, Telegram Mini App. `buildPlatform()`
compares `import.meta.env.VITE_TARGET` against constants, so each build
carries only its own portal's code (tested in `test/builds/buildTargets.test.ts`,
`npm run test:builds`).
Ad cadence is one pure class, `AdPolicy`: never after a loss, never two
levels in a row, none in the first levels, a time gap and a session cap,
rewarded only on the player's tap, no ads in ranked runs. Poki builds run
on one currency: gem prices become coin prices and gem payouts arrive as
coins. Submission details: `docs/PUBLISHING.md`.

## Balance and tuning

Every tunable number lives in `src/core/balance.ts` — ball spacing, speeds,
score values, power-up durations, meter target, lives, extra-life threshold.

The object is shaped to be loaded from JSON and driven by remote config, so
balance can be changed without shipping an app store update. That matters
more than it sounds: getting difficulty right needs real player data, and
waiting on review cycles to test a curve is how balancing stalls.

Because `src/core/` has no engine dependency, a balance change can be
validated by simulating thousands of frames in a test instead of playing:
`scripts/simBot.ts` plays levels with PERFECT / HUMAN / WEAK skill, and the
same bot calibrates the server's plausibility bounds (`server/validate.ts`):
honest bot runs must never be rejected.

## Startup and bundle

- Phaser is its own chunk (cached across game updates); the game chunk is
  ~250 KB gzipped; the clip renderer (`src/game/clips/render.ts`, the hidden
  game, composer and recorder) is a separate chunk imported on the first
  clip request.
- Fonts: Cinzel Decorative (two weights, ~15 kB each) and Noto Sans Egyptian
  Hieroglyphs **subset to the glyphs the game draws** (`src/fonts/`, 8 kB
  instead of ~400 kB). `npm run fonts` (`scripts/subset-hieroglyphs.ts`,
  needs `pyftsubset` from fonttools + brotli) scans `src/` and regenerates
  it; `test/fonts.test.ts` fails when a new glyph is missing. Fonts are
  never inlined as `data:` URLs (the CSP has `font-src 'self'`).
- Boot (`src/main.ts`) starts the font loads first, then waits for the
  platform SDK and cloud save, then for the fonts (bounded at 2.5 s).
  Throttled to 1.6 Mbps / 150 ms, the menu is up after ~5.3 s (it was
  ~7.3 s with the full hieroglyph face).
- Hot paths allocate nothing per frame: `ChainView` draws through one bound
  callback and scratch vectors (`Polyline.pointAtInto` / `tangentAtInto`),
  projectile views are kept per flying marble.

## Testing and CI

| Command | What |
|---|---|
| `npm test` | node:test: core, sim (golden replays), powers, client sync and API guards, server on PGlite |
| `npm run test:engines` | the golden replays in headless Chromium and Firefox, hashes compared with Node |
| `npm run test:builds` | the five portal builds compile and carry only their own SDK |
| `npm run test:smoke` | `scripts/smoke.ts`: builds with `VITE_EXPOSE_GAME=1`, serves on loopback, drives headless Chromium over CDP (no Playwright dependency): boot, menu, level 1 with real clicks, shop, map, Daily Tomb; fails on any uncaught page error or a missing service worker |

Browsers come from `scripts/browsers.ts` (env `CHROMIUM` / `FIREFOX`,
Playwright's cache, then the system install). `.github/workflows/ci.yml`
runs `tsc` and all four on every push and pull request; `deploy.yml` runs
`npm test` before publishing to GitHub Pages.

### The client's trust boundary

Online, every API answer is `unknown` until a per-endpoint guard
(`src/net/guards.ts`) accepts its shape; a malformed body counts as a failed
call, which every caller already treats as offline. Profile snapshots are
applied only when well-formed. `isSimParams` (`src/core/sim/guard.ts`)
checks run tickets and duel ghosts before they reach a `LevelSim`. Local
storage goes only through `src/storage.ts` (tested), so the in-memory
fallback and the cloud save cover every key.

## Release plan

The app-store route was dropped deliberately. Google Play's marble-shooter
category is saturated — hundreds of titles, the top results years old with
millions of installs — so a new listing is a shelf nobody walks past. Web
portals invert that: the portal's own front page brings the traffic, so the
game does not have to be searched for by name.

| Channel | Gate | Notes |
|---|---|---|
| GitHub Pages | none | Own link, deployed on push. Also an installable PWA |
| itch.io | none | `npm run pack` → zip upload |
| CrazyGames Basic Launch | none | SDK optional; real traffic without integration work |
| CrazyGames Full Launch | invitation | SDK required, revenue share |
| Poki | submission review | Highest volume, strictest QA |

### What portals actually reject

Three things had to change before any of this could be submitted, and all three
are invisible until the game runs inside a portal:

1. **`localStorage` may throw.** Portals serve the game from a cross-origin —
   often sandboxed — iframe. In Safari's tracking protection, in private
   windows, and behind third-party storage blocking, touching `localStorage`
   raises `SecurityError`. The old code read the saved locale during boot, so
   the failure mode was a black screen before the first frame. `src/storage.ts`
   now wraps every access and falls back to an in-memory map: the game stays
   fully playable, it just forgets settings when the tab closes.

2. **SDK event order.** Poki requires `gameplayStart()` on the player's first
   input — not on load — and `gameplayStop()` on every interruption, with no
   two identical events in a row. `src/ads/session.ts` owns that flag so no
   scene can break the contract by accident.

3. **Nothing may block the first play.** The name prompt used to be a gate on
   first launch. It is now optional and lives in the profile screen.

The same sandbox test also caught a real bug: reading `navigator.serviceWorker`
*itself* throws in a sandboxed iframe, so the `'serviceWorker' in navigator`
guard was not enough — the access has to sit inside a `try`.

### Ad placement

No banners. Nothing is drawn over the HUD and the layout never shifts; video
plays only while the game is already stopped, and the portal renders it above
our iframe rather than inside our canvas.

- **Rewarded, "continue"** — a button on the game-over panel. Entirely opt-in,
  once per level. Watching pushes the chain back by nine ball-widths and grants
  a life (`Chain.revive`). Declining costs nothing.
- **Interstitial** — only after a level is *cleared*, on the way to the next
  one. Never after a loss: a forced ad on top of losing is what makes people
  close the tab. Not in the first two levels, at least three minutes apart, at
  most four per session, never two levels in a row, never in a ranked run
  (`src/platform/adPolicy.ts`).

Statistics are written once per level, and the write is deferred while a
continue is on offer — otherwise a revived level would be recorded twice.

## Next steps

- A level editor (`phaser3-plugin-pathbuilder` can author paths that feed
  `Polyline`), then tunnels and the ace-time bonus
- A GameDistribution back-end implementing the `Platform` interface
- Lazy-load more rarely used screens and the shop art

## Accounts, sessions and days (online)

- Sessions slide: 180 days after the LAST use (`lookupSession` renews at most
  once a day and re-sends the cookie; `POST /api/session` renews a valid one).
- Client (`src/net/server.ts`, `ensureSession`): a 401 on a device that holds
  an account's progress marks it lost (`sessionLost()`, `onSessionLost`);
  `main.ts` opens the Account screen (outside a level), which offers log in
  again or `startFresh(true)`. Without progress a new guest is made silently;
  a device that never had an account sends its offline progress for adoption
  (`adoptionOf`, bounded; docs/SECURITY.md §3c). A refused creation is not
  retried before its `Retry-After`.
- Account creation budget: `TokenBuckets` per address and per /24 (/48).
- Days: the profile carries `serverNow`; online, `src/missions.ts` counts days
  in UTC by the server clock (`followServerDay`, `msUntilNextDay`), and the
  Missions screen shows the countdown to the next day. Offline builds keep
  local midnight.
- Ad double: `net.doubleLastRun()` only sends for the run just finished and
  accepted (cleared on `openRun`); the server only doubles the latest run.
- Purchases send a `requestId`; `net.openChest` shares one request between
  double taps.
