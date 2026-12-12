# Technical notes

Deeper implementation detail than the [README](../README.md) carries. Written
for anyone extending the project — or for future me.

- [Rendering: everything is generated](#rendering-everything-is-generated)
- [Audio: everything is synthesised](#audio-everything-is-synthesised)
- [Responsive layout](#responsive-layout)
- [Genre mechanics and what is missing](#genre-mechanics-and-what-is-missing)
- [Levels: four axes, one file](#levels-four-axes-one-file)
- [Hero powers](#hero-powers)
- [Balance and tuning](#balance-and-tuning)
- [Release plan](#release-plan)

## Rendering: everything is generated

There is not a single image file in the repository. Every texture is drawn
with the **Canvas 2D API** at startup in `src/game/textures.ts`.

Canvas 2D is used rather than Phaser's `Graphics` because it supports
gradients, real drop shadows (`shadowBlur`) and repeating patterns
(`createPattern`). Those three features are the difference between flat
coloured shapes and surfaces that read as glass and stone.

### Marbles

Each marble is seven stacked layers, and each one corresponds to something
real glass does:

1. Sphere body gradient, light source upper-left
2. Internal scattering — the soft colour density inside the glass
3. Bounce light creeping in from the lower-right rim
4. **Caustic** — the bright crescent light forms after passing through glass
5. Inner edge darkening, which finishes the volume
6. Soft primary specular highlight
7. A small sharp secondary glint

Marbles are rendered at 160 px and scaled down, so they stay crisp on
high-density displays.

### Track

The path is stroked into one full-screen canvas texture, once:

1. A drop shadow onto the floor — this is what makes the channel read as
   carved rather than painted
2. A stone border stroked with a noise pattern
3. A lighter top edge, offset upward, for the lit rim
4. The dark inner channel
5. An inner shadow via `source-atop`, dark at the walls
6. A thin gold guide line so the route stays readable

### Background

Dark base, then large-scale mottling from dozens of soft radial blobs, a fine
grain pattern in `overlay` mode, and finally a vignette that pulls the eye to
the play area.

### Frog and cursor

The shooter is a top-down frog drawn facing up; aiming rotates it. The same
drawing, tinted very dark, becomes the stone idols in the corners. A smaller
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
built once, filters shared per part), on `Music`'s existing lookahead timer.
`Music.setLevel(n)` crossfades from the ambient piece to the level piece;
near the hole, a "hot" drum layer joins and the tempo rises up to 8 %.

## Audio: everything is synthesised

No audio files either. `src/audio/` builds every sound from oscillators and
filtered noise through the **Web Audio API**.

### Music

A procedural loop in **Phrygian dominant** on A — the scale that gives the
genre its "ancient temple" colour. Four bars of sixteenth steps drive a kick,
shaker, woodblock, bass, marimba lead and a pad.

Timing uses **lookahead scheduling** against the audio clock rather than
`setInterval` alone, so timer jitter cannot smear the beat. Tempo rises from
96 to 130 BPM as the chain approaches the skull, and an extra percussion
layer enters — pressure you can hear without looking.

> One subtlety worth keeping: when a tab is backgrounded, `setInterval` is
> throttled and the scheduler falls behind the audio clock. Without a resync
> guard, returning to the tab schedules hundreds of past-dated notes that all
> fire at once. `Music.schedule()` resyncs when it detects that gap.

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

The canvas always fills the window (`Scale.RESIZE`) — no letterboxing. The
layout is **derived from the real viewport** in `src/game/layout.ts` rather
than being a fixed design that gets scaled.

```
ui      = clamp(min(w / 900, h / 620), 0.62, 1.3)   // text and button scale
squash  = clamp(availW / availH, 0.5, 1.9)          // spiral aspect ratio
outer   = min(availW / 2 / squash, availH / 2) * 0.97
scale   = outer / 244                                // world scale factor
```

That `scale` feeds `scaledConfig()`, which multiplies every distance-based
constant: ball size, spacing, march speed, pullback speed, projectile speed
and bomb radius. Because they all scale together, the time it takes the chain
to cross the board is identical on every device.

Verified at 390×844, 844×390, 820×1180 and 1600×900 — the canvas fills the
window at all four, and the spiral reshapes from a tall ellipse in portrait
to a wide one in landscape.

Rotating mid-game does not restart the level: the camera refits to the new
viewport and progress is preserved. The next level is built for the new size.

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
- Levels with two simultaneous tracks
- Temple/stage progression with rising speed
- Ace-time bonus

All four need authored levels and a path editor. They are a separate piece of
work from the mechanics, which is why the current build uses one procedural
spiral.

## Levels: four axes, one file

A level changes four things at once — track shape, colour count, march speed
and visual theme. Changing one reads as the same level with a tweak; changing
all four makes one mechanic feel like twelve places.

The split is deliberate. `src/core/levels.ts` holds only numbers and has no
engine dependency, so the difficulty curve is verified by reading it
(`test/levels.test.ts`) rather than by playing. The pieces it names are built
elsewhere: `src/game/levelPath.ts` turns a `PathKind` into a polyline,
`src/game/theme.ts` turns a `ThemeId` into a palette, and `GameScene` is the
only place that knows about both.

Two decisions worth keeping:

- **Only march speed scales with the level.** Pullback, projectile speed and
  knockback stay fixed. Scaling everything together makes the game faster
  without making it harder, and the shot stops feeling like the player's.
- **The frog is never the theme's own colour.** A green frog vanishes against
  the jungle floor, so that level's frog is pink; the amber frog belongs to the
  purple dusk level. Measured frog-to-floor contrast runs 3.8–8.4.

Track textures are cached by a key that includes the theme *and* a cheap
fingerprint of the path — the old key (size plus spacing) considered two
different levels the same track and served the first one's stone channel for
both.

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
  canonical (fixed size; the screen's aspect ratio is a quantised
  `squash32` parameter), aim is an integer vector (`AIM_UNIT = 8` per px).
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
carries only its own portal's code (tested in `test/buildTargets.test.ts`).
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
validated by simulating thousands of frames in a test instead of playing.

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

- Power-up expansion and a level editor (`phaser3-plugin-pathbuilder` can
  author paths that feed `Polyline`)
- A GameDistribution provider implementing the `AdProvider` interface
- Multi-level progression, so the interstitial sits at a real level boundary
  rather than at "play again"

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
