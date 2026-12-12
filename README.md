<div align="center">

# Marble Shooter

**A Zuma-style marble shooter for web and mobile — with zero image or audio files.**

Every graphic, sound effect and music note is synthesised at runtime.
No sprites, no audio files; the only downloads besides the code are two
small web fonts.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Phaser](https://img.shields.io/badge/Phaser-3.90-8a2be2)](https://phaser.io/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)](https://vite.dev/)
[![Tests](https://img.shields.io/badge/tests-node%3Atest%20%2B%20browser%20smoke-30a46c)](#testing)
[![Bundle](https://img.shields.io/badge/gzip-~670%20KB-f5d90a)](#size-budget)

[Technical notes →](docs/TECHNICAL.md)

</div>

---

<div align="center">
<img src="docs/screenshots/gameplay.gif" alt="Gameplay recording" width="640">
<br><sub>Live capture — matches, chain reactions, power-ups and the laser sight</sub>
</div>

## Table of contents

- [Highlights](#highlights)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Levels](#levels)
- [Heroes, coins, gems and the shop](#heroes-coins-gems-and-the-shop)
- [Daily Tomb, duels, clips and events](#daily-tomb-duels-clips-and-events)
- [Accessibility](#accessibility)
- [Gameplay features](#gameplay-features)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Size budget](#size-budget)
- [Ads](#ads)
- [Deploying](#deploying)
- [Online mode (server)](#online-mode-server)
- [Technical notes](docs/TECHNICAL.md)
- [Roadmap](#roadmap)
- [Credits](#credits)
- [Support](#support)

## Highlights

**No image or audio files.** Rolling 3D glass marbles, the lit stone track,
the frogs and 22 heroes, 100 living level backgrounds, the Egyptian menu,
particles and UI panels are all painted with the Canvas 2D API at runtime.
The title theme, a different piece of music for every level and every sound
effect are synthesised with the Web Audio API. The only fetched assets are
two web fonts (Cinzel Decorative, and a hieroglyph font subset to the 24
glyphs the menu draws: 8 kB).

**Deterministic, engine-independent rules.** The whole simulation
(`src/core/sim/LevelSim.ts`) never imports Phaser: fixed 60 Hz ticks, seeded
random streams, bit-identical maths in every browser engine. The scene only
draws it, the tests run it headless, and in online mode the server replays
every run's input log to pay rewards.

**Genuinely responsive.** The layout is rebuilt from the real viewport, not a
fixed design scaled to fit. The board is the same on every screen (so a run
can be replayed and compared), fitted and, when that fits better, turned by
90° on a phone held the other way.

**Four languages.** Turkish, Azerbaijani, Russian and English, with typed
dictionaries that turn a missing translation into a compile error.

## Screenshots

<table>
<tr>
<td width="50%">
<img src="docs/screenshots/gameplay.jpg" alt="Gameplay with power-ups, coins and laser sight">
<p align="center"><b>Gameplay</b><br><sub>Power-up marbles, coins, laser sight, lives and the Zuma meter</sub></p>
</td>
<td width="50%">
<img src="docs/screenshots/menu.jpg" alt="Main menu">
<p align="center"><b>Main menu</b><br><sub>Animated title, four languages</sub></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/screenshots/profile.jpg" alt="Player profile and statistics">
<p align="center"><b>Player profile</b><br><sub>Ten persistent statistics, rename and reset</sub></p>
</td>
<td width="50%">
<img src="docs/screenshots/settings.jpg" alt="Settings screen">
<p align="center"><b>Settings</b><br><sub>Music and SFX sliders, announcer toggle, language</sub></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/screenshots/name.jpg" alt="Name entry, reached from the profile screen">
<p align="center"><b>Name entry</b><br><sub>Optional, set from the profile screen</sub></p>
</td>
<td width="50%">
<img src="docs/screenshots/about.jpg" alt="About screen">
<p align="center"><b>About</b><br><sub>Credits with an animated signature</sub></p>
</td>
</tr>
</table>

<div align="center">
<img src="docs/screenshots/mobile.jpg" alt="Portrait phone layout" width="300">
<p><b>Portrait phone</b><br><sub>The spiral reshapes to the aspect ratio — no letterboxing, no shrunken canvas</sub></p>
</div>

## Quick start

```bash
./run.sh           # installs dependencies on first run, then starts the API + game: http://localhost:5173
./run.sh stop      # stop both
```

`run.sh` wraps the everyday tasks (`./run.sh help` lists them):

| Command | Description |
|---|---|
| `./run.sh online` | Local API (embedded Postgres, data in `.data/`) and the game in server mode, in the background |
| `./run.sh dev` | Offline game only, hot reload, no server |
| `./run.sh stop` / `status` / `logs [api\|web]` | Manage the background processes |
| `./run.sh test` | Type check and tests |
| `./run.sh check` | Everything CI runs: tsc, tests, engines, builds, smoke |
| `./run.sh build [web\|online\|yandex\|crazygames\|poki\|telegram]` | Production build for a target |
| `./run.sh admin <args>` | Operator CLI against the local dev database |
| `./run.sh reset-db` | Delete the local dev database |

Options: `PORT=…` (game, default 5173), `API_PORT=…` (default 8787), `LAN=1`
(serve on the LAN to test on a phone), `FG=1` (run `online` in the foreground).
See [docs/DEVELOPING.md](docs/DEVELOPING.md) for the full developer guide.

The underlying npm scripts:

| Command | Description |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run build` | Icons, type check and the production bundle in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Unit, simulation and server tests (no browser needed) |
| `npm run test:engines` | Golden replays in headless Chromium and Firefox vs Node |
| `npm run test:builds` | Every portal build compiles and carries only its own SDK |
| `npm run test:smoke` | Headless browser run of the real game (see [Testing](#testing)) |
| `npm run fonts` | Re-subset the hieroglyph font after adding a glyph |
| `npm run size` | Report bundle size and largest files |

**Controls** — move to aim, click or tap to shoot, right-click, `Space` or
the swap button to swap the loaded marble, `E` / `Q` or the badge to cast the
hero's power, `Esc` to pause.

> Click once before expecting sound: browsers block audio until the first
> user gesture.

## How it works

### The chain is one-dimensional

Balls have no 2D position. Each ball stores a single number: the distance it
has travelled along the path. Screen position is derived every frame with
`path.pointAt(d)`.

```ts
interface Ball {
  id: number
  color: number
  d: number        // distance along the path — the only stored position
  power?: PowerUp
}
```

This one decision collapses the hard parts of the genre into plain
arithmetic. Inserting a marble is an array splice plus an offset. Closing a
gap is a subtraction. Chain reactions fall out of re-running the match check
at the junction where two segments meet. No physics engine is involved, the
simulation is deterministic, and every rule is unit-testable.

Positions are parameterised by **arc length**, not by the curve's `t`
parameter — on a spiral those are very different, and balls would bunch up
in the tight sections otherwise.

### Balls queue outside the track

New marbles are born with a **negative** distance: they wait inside the cave
and emerge as the chain marches. A level's whole supply is queued up front,
and `preFill` puts part of it on the track so the opening is not empty.

### Explosions push the chain back

When a match clears, the part of the chain **closer to the skull retreats**
to close the gap — the section behind it stays put. Each combo adds a
stronger knockback impulse, and after a big chain reaction the whole line
pauses for a moment before rolling forward again. That recoil is the reward
loop the genre is built on.

### Rendering is a pure projection

`ChainView` holds no game state. Every frame it reads the simulation and
moves pooled sprites through reused scratch vectors; nothing is created or
destroyed during play, which keeps garbage-collection pauses off mobile
browsers. The simulation runs at fixed 60 Hz ticks; the view interpolates
between the last two ticks, so motion stays smooth on 120/144 Hz screens.

## Levels

**100 levels in ten chapters** on a world map. The base curve rises on every
level: the chain marches faster (×0.9 → ×2.2), carries more marbles (62 →
230), starts with more of them on the track (24 → 44) and needs a higher
meter score; the colour count steps up from 3 to 6. On top of it every level
gets its own rules:

| Mechanic | From level | What it does |
|---|---|---|
| Ice | 3 | Frozen marbles need one hit to thaw before they match |
| Shot limit | 6 | A shot budget (twice par) |
| Guardian | 10, 20, … 100 | A boss with hit points, surges and attacks; each brings its own twist |
| Timer | 13 | Fewer marbles, a clock |
| Stone | 16 | Petrified marbles take two hits |
| Tide | 23 | The chain surges forward and rolls back |
| Twin | 27 | Two tracks, two chains at once |
| Chameleon | 36 | Marbles that change colour |

Teaching levels carry only their new rule at a slower speed, each chapter
opens with a classic breather, and later chapters mix one or two rules. The
track cycles through six shapes (spiral, double spiral, serpentine, figure
eight, labyrinth, loop) and every level has its own living background (20
scene archetypes × 5 variants: graveyard, ruins, under the sea, volcano, …)
and its own music.

The whole curve lives in `src/core/levels.ts` as plain numbers with no engine
dependency: `test/levels.test.ts` checks it by reading it, and the headless
sim bot (`scripts/simBot.ts`) plays it to find spikes.

## Heroes, coins, gems and the shop

Progress is saved: the world map shows every level with its stars, chapter
chests and secrets, and losing keeps the level (only the score resets).

Two currencies. **Coins** come from coins picked up on the track, level clears
(`10 + 2 × level`), missions, the daily login calendar, events and a rewarded
ad that doubles a level's coins. **Gems** are earned only by achieving things:
a level's first 3-star clear, the all-missions bonus, the 7th login day and
every achievement. (Poki builds run on coins only: gem prices become coin
prices.)

The shop has six tabs:

| Tab | What |
|---|---|
| Boosters | Aim line · starting bomb · extra life (40 · 60 · 80) and bundles: the everyday sink |
| Heroes | 22 characters, each with its own power (slowdown, bank shot, fire breath, colour purge, …) that charges as you pop marbles |
| Frogs | Colour and patterned frogs; gem-priced premium frogs with their own aura |
| Marbles | Premium marble sets (pearl, chrome, neon, gem, galaxy, …) and event-only sets |
| Effects | Shot trails and aim-line styles |
| Chests | Mystery chests |

Colour identity never changes: a marble set changes the material, the colour
(and the colour-blind symbol) is still the matching rule's data.

Also: daily missions, 21 achievements, a profile with persistent statistics,
an optional name and an account screen (online mode).

## Daily Tomb, duels, clips and events

- **Daily Tomb**: one level a day with fixed conditions and the Hero of the
  Day; one ranked attempt (online), unlimited practice, a 7-step reward row
  and a spoiler-free share card.
- **Ghost duels**: a link (`?duel=<id>`) lets a friend race your exact
  verified run against its ghost.
- **Highlight clips**: the game spots your best moment (a near save, a
  guardian kill, a combo burst, …) and renders a 9:16 video of it with the
  game's own audio, ready for TikTok / Shorts / Reels; its link opens a duel.
- **Live events**: festivals (Ramadan, Novruz, Kurban Bayram, Victory Day,
  New Year) and a weekend fair, each in a regional world (Istanbul, Baku, a
  Russian winter city) with its own music and an event-only reward track.

## Accessibility

Marbles carry a **shape as well as a colour** — dot, triangle, diamond, cross,
ring, bar — cut into the glass beneath the caustic so the material still reads.
Without it the game is unsolvable past level 5 for colour-blind players.
Measured pair separation (Machado 2009 simulation, CIE76 ΔE):

| | Closest pair before | After |
|---|---|---|
| Protanopia | 8.3 (indistinguishable) | 32.9 |
| Deuteranopia | 21.9, and *identical* lightness | 32.7 |
| Tritanopia | 11.2 (indistinguishable) | 35.6 |

Alternative palettes for each type are selected by annealing against those
measurements, and only the *drawn* colour is translated — the colour identity
the matching logic uses never changes.

Also: text scale (100/125/150%), `prefers-reduced-motion` honoured everywhere
including the game scene, `env(safe-area-inset-*)` so nothing hides under a
notch or home indicator, and 44×44 touch targets.

## Gameplay features

**Power-up marbles** attach to a random marble and revert if you do not
destroy them in time.

| Power-up | Effect |
|---|---|
| 💣 Bomb | Destroys every marble within a radius, any colour |
| ⚡ Lightning | Clears every marble of the struck colour |
| ⏸ Slow | The chain slows down for a while |
| ◀ Backwards | The chain runs away from the hole for a while |
| ⊕ Accuracy | Laser sight and a much faster fire rate |

**Scoring**

- **Gap shot** — thread a marble between two balls to hit the chain beyond
  them. Each gap crossed multiplies the bonus.
- **Streak** — five or more consecutive shots that all destroy something.
- **Combo** — chain reactions score a flat bonus on top and knock the chain
  further back each step.
- **Coins** appear beyond the chain; hitting one does not break your streak.
  One level in a while carries a **golden marble**.
- **Level bonus** from the track left between the hole and the last marble.

**Progression** — three lives, an extra life every 12,000 points, and a meter
that stops the ball supply once filled so you only have to clear what is on
screen. A cleared level earns one to three stars by the shots used against its par.

## Project structure

```
src/
  core/            Pure TypeScript. Never imports Phaser; shared with the server.
    sim/             LevelSim (the rules), Recorder, input log format, paths, rng, dmath
    powers/          hero powers (pure, deterministic)
    clips/           highlight detection, clip timing, WebM duration patch
    Chain.ts         chain model: march, insert, match, knockback
    Polyline.ts      arc-length parameterised path
    levels.ts        the 100-level curve and each level's rules
    mechanics.ts     ice, stone, chameleon, tide, guardian marble plans
    scenes.ts        level → scene archetype and variant
    balance.ts       every tunable number, economy included
    shop.ts, catalog.ts  the catalogue (data only)
    tomb.ts, events.ts   Daily Tomb and the live-ops calendar
  game/            Phaser layer. Draws the simulation, holds no rules.
    GameScene.ts     a level: input, views, HUD, run flow
    runModes.ts      campaign / Daily Tomb / duel / event add-ons
    ChainView.ts     pooled sprites, stateless renderer
    textures.ts      texture keys, frog and its rig, track, coins, icons
    marble3d.ts, track3d.ts  rolling glass marbles, the lit stone groove
    scenery/         100 painted, animated level backgrounds + regional worlds
    characters/      heroes and shooter textures
    clips/           clip rendering (lazy-loaded chunk) and sharing
    egyptMenu.ts     the title screen
  audio/           Web Audio: menu theme, per-level music, SFX, announcer
  platform/        web, Yandex, CrazyGames, Poki, Telegram behind one interface
  ads/             AdProvider interface, gameplay start/stop pairing
  net/             online client (server.ts) and response guards
  i18n/            tr, az, ru, en
  fonts/           the hieroglyph font subset (scripts/subset-hieroglyphs.ts)
  storage.ts       localStorage that cannot throw (portals run in iframes)
  profile.ts       player profile, progress, stars, wallet and inventory
server/            Fastify + PostgreSQL API, replay verification (online mode)
deploy/            nginx, systemd, Postgres roles, setup and backup scripts
scripts/           icons, font subset, sim bot, goldens, engines and smoke checks
test/              node:test suites (core, sim, server on PGlite, client sync)
```

### Tuning

Every number lives in `src/core/balance.ts`. It is designed to be loaded from
JSON and driven by remote config later, so balance can change without an app
store release.

> For the rendering pipeline, audio synthesis, responsive-layout maths and the
> genre research behind the mechanics, see **[docs/TECHNICAL.md](docs/TECHNICAL.md)**.

## Testing

```bash
npm test               # ~460 tests, node:test, no browser (about 20 s)
npm run test:engines   # golden replays in headless Chromium and Firefox
npm run test:builds    # the five portal builds (five full Vite builds)
npm run test:smoke     # headless Chromium: the real game end to end
```

`npm test` covers the core and the simulation (chain maths, mechanics, hero
powers, determinism against golden replays), the client (storage, sync, API
response guards) and the server against an in-process PGlite Postgres
(security red-team tests, replay verification, accounts, Daily Tomb, events).

`test:smoke` builds the game, serves it on loopback and drives headless
Chromium over the DevTools protocol: boot, menu, level 1 with real clicks,
shop, world map and Daily Tomb, with no uncaught page error and the service
worker registered. `SMOKE_SHOTS=<dir>` keeps a screenshot per step.

All five run in CI on every push (`.github/workflows/ci.yml`).

## Size budget

Web game portals gate on download size, which shapes the whole technical
approach:

| Portal | Limit |
|---|---|
| Poki | initial download **< 8 MB** |
| CrazyGames | first playable ≤ 50 MB, ≤ 20 MB for mobile homepage |
| Yandex Games | 100 MB |

Current build: **~2.3 MB on disk, ~670 KB over the wire** (Phaser 338 KB +
game 252 KB gzipped, ~72 KB of fonts), with no image or audio files at all.
The clip renderer is a separate chunk that only loads when a clip is made.

## Ads

Ads exist, and they stay out of the way. There is **no banner** — nothing is
ever drawn over the HUD, and the layout does not move by a single pixel. Video
only ever plays while the game is already stopped:

| Placement | When | Rule |
|---|---|---|
| Rewarded — *continue* | Game over screen, on a button the player chooses to press | Once per level; declining costs nothing |
| Rewarded — *double coins* | After clearing a level, on the win panel | Opt-in; the coin tap runs through the ad rather than around it |
| Rewarded — *start with a bomb* | Level start, a self-dismissing offer | Never blocks play; gone on the first shot |
| Interstitial | Only after a level is **cleared**, on the way to the next one | Never after a loss. Not in the first two levels, ≥ 3 min apart, ≤ 4 per session |

Frequency rules live in `BALANCE.ads` (`src/core/balance.ts`) and are enforced
by `AdPolicy` (`src/platform/adPolicy.ts`), which also keeps every ad out of
ranked runs (Daily Tomb, duels). The `WATCH AD & CONTINUE` button is only
drawn when the provider reports that an ad can actually be shown — a button
that does nothing is worse than no button.

Revenue comes from the portal, not from self-hosting: the portal sells the ad
and shares the revenue. `src/platform/` keeps the game itself unaware of which
portal it is running on.

## Deploying

| Target | Command | Output |
|---|---|---|
| GitHub Pages | push to `main` | `.github/workflows/deploy.yml` runs the tests, builds and deploys `dist/` |
| Own server (online mode) | `SERVER=user@host ./deploy/deploy.sh` | builds `dist/` + `dist-server/`, uploads, migrates, restarts |
| itch.io | `npm run pack` | `marble-shooter-web.zip` |
| Yandex Games | `npm run build:yandex` | `dist-yandex/` |
| CrazyGames | `npm run build:crazygames` | `dist-crazygames/` |
| Poki | `npm run build:poki` | `dist-poki/` |
| Telegram Mini App | `npm run build:telegram` | `dist-telegram/` |

Each portal build carries only its own SDK glue (`VITE_TARGET`, checked by
`npm run test:builds`); per-portal checklists and store copy are in
[docs/PUBLISHING.md](docs/PUBLISHING.md).

The self-hosted build is also an installable PWA: manifest, offline service
worker, and icons generated at build time from the same marble-drawing code
the game uses (`scripts/icons.ts` → `src/game/paint.ts`). Portal builds do
not register the service worker.

## Online mode (server)

`npm run build:online` builds the game with `VITE_SERVER=1` plus a Node API
(`dist-server/index.mjs`, `admin.mjs`, `replayWorker.mjs`) for an Ubuntu
server with PostgreSQL. In this mode the server owns coins, gems, progress
and rewards: every run is opened with a server ticket (seed and parameters),
and the finished run's input log is replayed on the server, which pays from
its own result. Editing the browser's storage does nothing; every answer
replaces the local profile. Accounts start as anonymous guests and can be
opened on another device with player id + login code. Local try-out without
installing Postgres:

```bash
npm run api:dev                  # API on 127.0.0.1:8787 (embedded Postgres)
VITE_SERVER=1 npm run dev        # game, /api proxied to the API
```

Server install and hardening: `deploy/setup-ubuntu.sh`, then `deploy/deploy.sh`.
Threat model, layers and runbook: [docs/SECURITY.md](docs/SECURITY.md).

## Roadmap

- [ ] Tunnels: sections where the chain is hidden, the genre's second difficulty axis
- [ ] Ace-time bonus
- [ ] GameDistribution platform back-end (`src/platform/`)
- [ ] A level editor (hand-authored paths into `Polyline`)

## Credits

Developed by **Goshgar Hasanzade**.

Built with [Phaser 3](https://phaser.io/), [TypeScript](https://www.typescriptlang.org/)
and [Vite](https://vite.dev/).

> **Naming note:** *Zuma* is a trademark of PopCap/EA. The genre is free to
> build in; the name is not. This project is called Marble Shooter and does
> not use that mark in its title or store listing.

## Support

If you enjoy this project, you can support its development:

<!-- KO-FI: replace <handle> with your Ko-fi username to activate. -->
<!--
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20this%20project-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/<handle>)
-->

Starring the repository also helps more than you would think.

### License

No license is specified yet, so default copyright applies — all rights
reserved. If you want others to reuse the code, add a `LICENSE` file; a
permissive licence such as MIT would let anyone ship this commercially, so
that choice is deliberately left open.
