# Developer guide

How to work on Marble Shooter by hand: set up, run, find your way around,
change things safely, test, release and deploy. Deeper background lives in
[TECHNICAL.md](TECHNICAL.md) (how the systems work) and
[SECURITY.md](SECURITY.md) (the online threat model); portal submission is
in [PUBLISHING.md](PUBLISHING.md).

- [1. Prerequisites and first setup](#1-prerequisites-and-first-setup)
- [2. Daily workflow: run.sh](#2-daily-workflow-runsh)
- [3. Project map](#3-project-map)
- [4. How to ...](#4-how-to)
- [5. Testing strategy](#5-testing-strategy)
- [6. Release process](#6-release-process)
- [7. Deploying the online server](#7-deploying-the-online-server)
- [8. Debugging tips and pitfalls](#8-debugging-tips-and-pitfalls)
- [9. Conventions](#9-conventions)

## 1. Prerequisites and first setup

| Need | Why | Check |
|---|---|---|
| **Node.js 22+** and npm | everything (run.sh refuses older Node) | `node -v` |
| bash, curl | `run.sh` | |
| Chromium or Chrome | `test:smoke`, `test:engines` | see below |
| Firefox | `test:engines` | see below |
| Python 3 + `pip install fonttools brotli` | only for `npm run fonts` (hieroglyph subset) | `pyftsubset --help` |

```bash
git clone <repo> && cd marble-shooter
./run.sh setup        # = npm ci
./run.sh dev          # offline game on http://localhost:5173
```

Browsers are found by `scripts/browsers.ts`, in this order: the `CHROMIUM` /
`FIREFOX` environment variables, Playwright's cache (`~/.cache/ms-playwright`,
Chromium only), then the system install (`/usr/bin/google-chrome`,
`/usr/bin/chromium`, `/usr/bin/firefox`, the Firefox snap). The repo does
not depend on Playwright; if you have no system Chrome, either install one
or fetch a Chromium into the cache with `npx playwright install chromium`.
Firefox must be a system install (or point `FIREFOX` at a binary).

No database is needed for development: the local API runs on PGlite (an
embedded Postgres), data in `.data/pglite/` (git-ignored).

## 2. Daily workflow: run.sh

`run.sh` is the one entry point (`./run.sh help` prints its header). Without
an argument it runs `online`.

| Command | What it does |
|---|---|
| `./run.sh setup` | `npm ci` |
| `./run.sh dev` | Offline game only (no server), Vite hot reload, foreground, on `PORT`. Fails if the port is busy. |
| `./run.sh online` | Starts the local API (`tsx server/dev.ts`, PGlite in `.data/pglite`) on `API_PORT`, waits for `/api/health`, then the game in server mode (`VITE_SERVER=1 vite`) on `PORT`, both **in the background**. Vite proxies `/api` to `API_PORT`. |
| `./run.sh stop` | Stops what `online` started (`web` then `api`, whole process groups). |
| `./run.sh status` | Shows whether `api` and `web` are running (with PIDs). |
| `./run.sh logs [api\|web]` | `tail -f` the background logs (both without an argument). |
| `./run.sh test` | `npx tsc --noEmit && npm test` |
| `./run.sh check` | Everything CI runs: tsc, `npm test`, `test:engines`, `test:builds`, `test:smoke`. Run it before every release. |
| `./run.sh build [target]` | Production build. `web` (default, `dist/`), `online` (game in server mode + `dist-server/`), `yandex`, `crazygames`, `poki`, `telegram` (`dist-<target>/`). |
| `./run.sh preview` | `vite preview` of the last web build on `PORT` (proxy to `API_PORT`). |
| `./run.sh admin <args>` | Operator CLI (`server/admin.ts`) against the local dev database, e.g. `./run.sh admin show MS-XXXXXXXX`. Stop the API first: PGlite is single-process. |
| `./run.sh reset-db` | Deletes `.data/pglite` (all local accounts) after a `y` confirmation; refuses while the API runs. |

Options (environment variables):

| Variable | Default | Effect |
|---|---|---|
| `PORT` | 5173 | game (Vite) port |
| `API_PORT` | 8787 | API port (also used by the Vite proxy) |
| `LAN=1` | off | also serve on this machine's LAN IPv4 addresses and accept them as API origins (test on a phone) |
| `FG=1` | off | run `online` in the foreground; Ctrl+C stops both |

Background PIDs and logs are in `.run/` (git-ignored). The API's CSRF check
only accepts the origins `run.sh` passes as `SITE_ORIGIN` (localhost,
127.0.0.1 and, with `LAN=1`, the LAN addresses on `PORT`), so open the game
through one of those URLs.

The npm scripts underneath (`package.json`) still work directly:
`npm run dev`, `npm run api:dev`, `npm test`, `npm run test:engines`,
`npm run test:builds`, `npm run test:smoke`, `npm run build[:target]`,
`npm run build:online`, `npm run admin -- <args>`, `npm run fonts`,
`npm run assets`, `npm run size`, `npm run pack` (itch.io zip).

## 3. Project map

```
src/
  core/          pure rules, no Phaser/DOM; shared with the server
    sim/         the deterministic level simulation (LevelSim), replay log, RNG, maths, tracks
    powers/      hero powers (pure, deterministic)
    clips/       highlight detection and clip timing (pure)
    Chain.ts     the 1-D marble chain        levels.ts  level specs + mechanics
    balance.ts   every tunable number         shop.ts / catalog.ts  what is sold
    events.ts    live-ops calendar            tomb.ts    Daily Tomb rules
  game/          Phaser scenes and views (render + input only)
    scenery/ characters/ marbles/ shop/ worldMap/ clips/ juice/
  audio/         Web Audio synthesis: sfx, voice, title theme, level music
  i18n/          tr / az / ru / en dictionaries (typed)
  net/           online API client + response guards (VITE_SERVER=1 only)
  platform/      portal back-ends (web, Yandex, CrazyGames, Poki, Telegram), AdPolicy, cloud save
  ads/           AdProvider abstraction and the gameplay start/stop session
  profile.ts settings.ts storage.ts wallet.ts missions.ts achievements.ts liveEvents.ts
  main.ts        boot sequence and scene registration
server/          Fastify API, Postgres schema, replay workers, admin CLI
  replay/        worker pool that re-runs every finished level
scripts/         golden fixtures, sim bot, smoke and engine tests, icons, fonts
test/            node:test suites (+ builds/, engines/, replays/golden.json)
deploy/          Ubuntu setup, nginx, systemd units, Postgres roles, backups, deploy script
public/sw.js     service worker (self-hosted build only)
```

### Architecture

```
 src/core/sim/LevelSim  (pure, deterministic: same params + inputs -> same hash)
        |  state + events (read only)            ^ SimInput via Recorder
        v                                        |
 src/game/GameScene + views (ChainView, Shooter, Hud, Fx, heroView ...)
        |  run ticket / input log
        v
 src/net/server.ts  --HTTP-->  server/app.ts  -->  server/replay (worker threads)
                                    |                    re-runs LevelSim
                                    v
                         server/verify.ts + validate.ts + heuristics.ts -> pays rewards
```

The scenes never decide anything: every rule that changes a result lives in
`src/core`, so the browser, the tests and the server run the same code.

### Data flow of one online run

1. **Ticket**: `GameScene` asks `net.startRun` -> `POST /api/runs {level,
   boosters, mode}`. The server picks the **seed**, builds `SimParams` from
   its own records (`server/runParams.ts`: lives, boosters actually owned,
   assist, golden marble, equipped hero) and stores them on the `runs` row
   with `sim_version`. One open ticket per account (`runs_one_open` index).
2. **Play**: the client builds `LevelSim(params)` and plays through a
   `Recorder`: every tap is a logged `SimInput` (tick + input), checkpoint
   hashes every 300 ticks. Offline builds make the params locally
   (`GameScene` with `defaultParams` and `RunExtras.paramsFor` in `runModes.ts`).
3. **Finish**: `POST /api/runs/:id/finish {log, trace, ...}` with the
   base64 `MRPL` log and the `MTRC` aim telemetry.
4. **Replay**: `ReplayPool` replays the log against the stored params in a
   worker (2 s timeout; slow ones are deferred to `verifyDeferred`, 30 s).
5. **Verdict and payout**: `judge()` (time vs simulated time, slow motion,
   `validateRun` bounds) -> paid or rejected; `suspicionOf` scores
   automation (review only). Coins, stars, gems, missions and achievements
   are computed on the server and written in one transaction; the reply's
   profile snapshot **replaces** the local one (`replaceProfile`).

### Where state lives

| Where | What |
|---|---|
| `localStorage` via `src/storage.ts` only | `ms.profile` (stats, progress, coins, gems, inventory, equipped), `ms.settings`, `ms.locale`, `ms.missions`, `ms.achievements`, `ms.events`, `ms.tomb`, `ms.moments`, `ms.seenMechanics` (`ms.best`, `ms.muted`: legacy, migration only). Portal cloud saves mirror these keys (`platform/cloudSync.ts`). |
| Server tables (`server/db.ts` `SCHEMA`) | `users`, `sessions` (token hashes), `runs` (tickets, params, results), `replays` (logs, hashes, suspicion), `level_results`, `missions`, `daily_rewards`, `achievements`, `chapter_chests`, `tomb_entries`, `duels`, `duel_entries`, `event_progress`, `event_claims`, `purchase_requests`, `ad_rewards`, `admin_log` (append-only). |

Online, the server is authoritative; local writes are optimistic and are
overwritten by the next accepted reply.

## 4. How to ...

Every recipe ends the same way: `./run.sh test`, then `./run.sh check`
before you release. If a step changes gameplay numbers or rules, also do
[Changing the simulation safely](#change-the-simulation-safely).

### Add a level mechanic

1. `src/core/levels.ts`: add the id to `Mechanic`, its teaching level to
   `MECHANIC_INTRO`, its fields to `LevelRules` and its numbers to `RULES`;
   let `mechanicsOf` draw it (respect the existing rules: teaching level
   alone, no two rules that clash).
2. Implement it in the engine-free layer: `src/core/mechanics.ts` (board
   level), `src/core/Chain.ts` (per marble) and/or `src/core/sim/LevelSim.ts`
   (ticks, scoring, win/lose). Randomness only from a sim stream
   (`src/core/sim/rng.ts`; add a new stream name rather than drawing from
   another subsystem's).
3. Draw it: `src/game/LockView.ts` / `mechanicArt.ts` (marble overlays,
   icons), `GoalHud.ts` (goal chip), `MechanicCard.ts` (first-time card).
4. Text: `src/i18n/variety.ts` (name + explanation in all four languages).
5. Server: if it changes what a legal run can score or how long it lasts,
   adjust `server/validate.ts` and check `test/validate.test.ts`.
6. Tests: `test/mechanics.test.ts`, `test/levels.test.ts`; add a golden case
   in `scripts/golden.ts`. Then bump `SIM_VERSION` (level specs changed).
7. Balance: `npx tsx scripts/simBot.ts <levels>` (and `SKILL=human`) to see
   clears and durations around the new levels.

### Add a hero and its power

1. `src/core/powers/types.ts`: add the id to `POWER_IDS`.
2. Write the rule (`PowerRule`, see `context.ts`) in `timed.ts`, `shots.ts`
   or `strikes.ts` and register it in the `RULES` table of
   `src/core/powers/index.ts`. Pure: no `Math.random` (use `ctx.rng`), no
   trig, durations via `ticksOf`.
3. `src/core/powers/tuning.ts`: shape numbers, `MAX_POPS_PER_CAST` (a
   `Record<PowerId>`, so the compiler reminds you) and, if it adds marbles,
   `EXTRA_MARBLES_PER_CAST` (server bounds read them).
4. `src/core/catalog.ts`: the shop item (`character(...)`, rarity, price)
   and its `CHARACTER_POWERS` entry (charge, magnitude, duration).
5. Art: paint it in `src/game/characters/` (`mammals.ts` / `creatures.ts`,
   built on `kit.ts`) and register it in `characters/index.ts`. Visuals of
   the cast: `powerFx.ts`, `heroView.ts`; shop demo: `powerDemo.ts`.
6. Text: `src/i18n/shop.ts` rows (`char_<id>`, power name and description).
7. Tests: `test/powers.test.ts` (rule, determinism, banned-API scan). Existing
   goldens should not move; if they do, bump `SIM_VERSION`.

### Add a marble set

1. Painter: add a `SetDef` to `SETS` in `src/game/marbles/sets.ts` (still
   texture; `living` sets animate). Older premium sets live in
   `marbleStyles.ts`.
2. Shop entry: `marbles('<id>', rarity, price)` in `src/core/catalog.ts`
   (or `marbleSet(...)` in `shop.ts` for gem sets with a price in
   `BALANCE.economy.gemPrices`). Event-only sets go in `EVENT_ITEMS`
   (`shop.ts`) and are never sold.
3. Text: `src/i18n/shop.ts` row `marbles_<id>`.
4. Look at it: `OUT=/tmp/marbles.png npx tsx scripts/marble-sheet.ts` writes a
   contact sheet (always pass `OUT`; the default path is a scratch folder).
   Cosmetics never touch the simulation: no `SIM_VERSION` bump.

### Add a scene (level background) or a regional world

- **Level scene archetype**: add the id to `ARCHETYPES` in
  `src/core/scenes.ts`, paint it in `src/game/scenery/archetypesA.ts` or
  `archetypesB.ts` with the helpers in `scenery/kit.ts` (record anchors for
  `life.ts` effects), give it a music style in `src/audio/levelMusic.ts`, a
  name in `SCENE_NAMES` (`src/i18n/index.ts`). The level -> scene mapping
  changes, so update `test/scenes.test.ts` (all 100 (archetype, variant)
  pairs distinct, neighbours never share an archetype). Scenes are look and
  sound only; the simulation does not read them.
- **Regional (event) world**: add it to `WORLDS` in `src/core/events.ts`,
  paint it in `src/game/scenery/regional.ts` (three moods), add its music
  style in `levelMusic.ts` (`test/regionalMusic.test.ts`). Landmarks stay
  in the background: no religious symbol is ever a target, a marble or a
  reward.
- **A new screen (Phaser scene)**: create `src/game/XScene.ts` with a
  unique key, register it in the `scene` list in `src/main.ts` (and in
  `SYNCED_SCENES` if it shows server data), reach it from `MenuScene` with
  `transitionTo`, build widgets with `ui.ts`, lay out from `layoutOf()`.

### Add a live-ops event

Events are computed from the date; the server keeps no event table.

1. `src/core/events.ts`: a `FestivalTheme`, its `FESTIVALS` entry (world,
   stages, tier track, event-only item) and its dates (fixed date, or a
   row in `LUNAR_DATES` per year for moving festivals).
2. Its item: an event marble set (see above) listed in `EVENT_ITEMS`.
3. Text: `src/i18n/events.ts` (all four languages); tone rules in
   PUBLISHING.md, "Event copy and tone".
4. Tests: `test/events.test.ts` (windows, ids round-trip, tokens). The
   server validates tokens and claims with the same functions and its own
   clock (`/api/events`), no server change needed.

### Add a shop item

1. Price in `BALANCE.economy` (`src/core/balance.ts`; economy numbers come
   from docs/research/economy-and-heroes.md, keep sinks and faucets in that
   balance), item in `CATALOG` / `PREMIUM` (`src/core/shop.ts`) or the v0.7
   shelf (`src/core/catalog.ts`).
2. Client: `ShopScene.ts` shows it by `kind` (art in `src/game/shop/art.ts`);
   owning/equipping goes through `src/profile.ts` offline and
   `net.buy` / equip calls online.
3. Server: `/api/shop/buy` sells from `FULL_CATALOG` by `kind`
   (consumable booster, ownable cosmetic, bundle, mystery). A new `kind`
   needs a branch there and a red-team test in `test/server.test.ts`
   (double spend, wrong currency, not owned).
4. Text: name key in `src/i18n/shop.ts` (or `src/i18n/index.ts` for the
   original items).
5. Tests: `test/shop.test.ts`, `test/wallet.test.ts`. A **booster that
   changes play** also needs a `SimBoosters` field (`LevelSim.ts`), the
   wire check in `src/core/sim/guard.ts`, `server/runParams.ts`, and a
   `SIM_VERSION` bump.

### Add a language

1. `src/i18n/index.ts`: add the code to `LOCALES`; the compiler then lists
   every dictionary that is missing it (`Dict`, `SCENE_NAMES`, and the
   `STRINGS` of `tomb.ts`, `events.ts`, `clips.ts`, `variety.ts`). In
   `shop.ts` extend the `Row` tuple and the `INDEX` map.
2. Detection (`detect()`): saved choice, then the portal's language, then
   the browser's; nothing to do if the code is a plain 2-letter one.
3. Check the fonts: the carved title face (Cinzel Decorative) is latin
   only; body text uses system fonts. Long words: test the HUD badge, the
   settings rows and the shop at 390 px width.
4. Store texts: PUBLISHING.md "Descriptions".

### Change the simulation safely

Anything under `src/core/sim/`, `src/core/powers/`, `Chain.ts`,
`mechanics.ts`, `levels.ts`, `balance.ts` (gameplay numbers),
`powerups.ts` and `config.ts` can change replays.

Rules inside that code (tested by `test/powers.test.ts` and the goldens):
- no `Math.random`, `Date`, timers or DOM; randomness only from the named
  sfc32 streams of the run seed (`src/core/sim/rng.ts`);
- no `Math.sin/cos/tan/atan2/pow/exp/log/tanh`: use `src/core/sim/dmath.ts`
  (`Math.sqrt`, `+ - * /`, `Math.round/floor` are fine);
- time in integer 60 Hz ticks, aim as integer vectors (`AIM_UNIT` per px),
  positions on the canonical board, never screen px.

When a change alters any replay:

```bash
# 1. bump the version
$EDITOR src/core/sim/version.ts            # SIM_VERSION += 1
# 2. regenerate the golden fixtures with the new rules
npx tsx scripts/golden.ts                  # rewrites test/replays/golden.json
# 3. Node and both browser engines must agree
npm test && npm run test:engines
# 4. honest play must still pass the server bounds
npx tsx --test test/validate.test.ts
```

`test/sim.golden.test.ts` fails if a hash moved without a bump. If difficulty
or scoring moved, re-check the plausibility bounds: `test/validate.test.ts`
holds runs recorded from real play and they must never be rejected; widen
`server/validate.ts` with new data instead of weakening the test (see the
calibration note in the test header). After a bump, open tickets of the
old version get `409 update_required` and saved moments of the old version
are dropped.

Pure refactors must leave the goldens untouched: if `npm test` passes
without regenerating, behaviour is unchanged.

## 5. Testing strategy

| Command | Covers | Needs |
|---|---|---|
| `npm test` | every `test/*.test.ts` with node:test: chain and levels, simulation and golden replays, powers, mechanics, economy (shop, wallet, profile, missions, achievements, events, tomb, meta), audio composition, storage and platform/ads rules, the online client against the real API on PGlite (`sync`, `session`, `netGuards`), and the API red-team suites (`server`, `security`, `accounts`, `replay`, `validate`, `heuristics`) | Node only |
| `npm run test:engines` | the golden replays inside headless Chromium and Firefox, hashes compared with Node (cross-engine determinism) | Chromium + Firefox |
| `npm run test:builds` | the five portal builds compile and each ships only its own SDK glue | Node only |
| `npm run test:smoke` | builds with `VITE_EXPOSE_GAME=1`, serves on loopback, drives headless Chromium over CDP: boot, menu, level 1 with real clicks, shop, map, Daily Tomb; fails on any page error or a missing service worker | Chromium |

Smoke options: `SMOKE_DIST=<dir>` serves an existing build,
`SMOKE_SHOTS=<dir>` saves a screenshot per step, `SMOKE_TIMEOUT_SCALE=4`
stretches waits on slow machines (CI uses 4). Run one file with
`npx tsx --test test/chain.test.ts`.

- **Golden replays** (`test/replays/golden.json`): bot runs covering every
  mechanic. Regenerate ONLY together with a `SIM_VERSION` bump.
- **Validate calibration** (`test/validate.test.ts`): real recorded runs
  that the server bounds must accept.
- **Balance**: `scripts/simBot.ts` (PERFECT / HUMAN / WEAK skill) plays
  levels headless; use it for difficulty questions instead of hand play.
- **CI** (`.github/workflows/ci.yml`, every push and PR): tsc, `npm test`,
  `test:engines`, `test:builds`, assets + `test:smoke` (uploads smoke
  screenshots on failure). `./run.sh check` runs the same locally.

Write a test for every logic change; anything in `src/core` and `server/`
is testable without a browser.

## 6. Release process

1. `./run.sh check` passes.
2. Bump `version` in `package.json` (the single source; the About screen
   shows it). Patch for fixes, minor for features.
3. Add a `CHANGELOG.md` entry at the top: `## X.Y.Z — YYYY-MM-DD`, player-
   facing bullets.
4. Commit, tag and push:
   ```bash
   git commit -am "vX.Y.Z: <summary>"
   git tag vX.Y.Z
   git push origin main --tags
   ```
5. Pushing to `main` runs `.github/workflows/deploy.yml`: `npm ci`,
   `npm test`, `npm run build`, then publishes `dist/` (the **offline**
   build) to GitHub Pages. Portal builds are uploaded by hand
   (`./run.sh build poki`, ...; checklists in PUBLISHING.md). The online
   server is deployed separately (below).

## 7. Deploying the online server

Target: Ubuntu 24.04/26.04, nginx in front, the API on 127.0.0.1:8787 as a
systemd service, Postgres on localhost. Security background: SECURITY.md.

**First install** (on the server, as root, from a copy of `deploy/`):

```bash
sudo DOMAIN=marble.example.com EMAIL=you@example.com \
     BACKUP_AGE_RECIPIENT=age1...  ./deploy/setup-ubuntu.sh
```

It hardens SSH (keys only, no root login: make sure your key works first),
sets up ufw, fail2ban, unattended upgrades, Postgres with two roles
(`deploy/postgres.sql`: `marble_owner` owns the schema, `marble_app` has
DML only), TLS via Let's Encrypt, nginx (`nginx.conf`, `marble-proxy.conf`,
`marble-headers.conf`, `nginx -t` is run for you), the `marble-api` and
`marble-backup` units, and writes:

| File (mode 600) | Contents |
|---|---|
| `/etc/marble/api.env` | `NODE_ENV=production`, `DATABASE_URL` (app role), `SITE_ORIGIN=https://<domain>`, `HOST=127.0.0.1`, `PORT=8787`, `TOMB_SECRET` (random, derives the Daily Tomb seeds: never change it mid-day, never commit it) |
| `/etc/marble/owner.env` | `DATABASE_URL` of the owner role (migrations and backups only) |
| `/etc/marble/backup.pub` | public age key for backups (keep the private key off the server) |

**Each deploy** (from your machine):

```bash
SERVER=deploy@marble.example.com ./deploy/deploy.sh
```

It runs `npm ci`, `npm test`, `npm audit`, `npm run build:online`, uploads
`dist/` to `/srv/marble/web` and the bundled API to `/srv/marble/api`,
runs the **migration** with the owner role
(`node /srv/marble/api/index.mjs --migrate-only`), restarts `marble-api`
and checks `/api/health`. Schema changes are additive statements appended
to `SCHEMA` in `server/db.ts`; the running service never holds the owner
password. After editing nginx files by hand: `sudo nginx -t && sudo
systemctl reload nginx`.

**Backups**: `marble-backup.timer` runs `deploy/backup.sh` nightly
(`pg_dump | gzip | age`, 14 days in `/var/backups/marble`). Pull them to
another machine; restore drill: SECURITY.md, "Restore".

**Admin CLI** (no HTTP admin API by design; every change goes to `admin_log`):

```bash
sudo sh -c 'set -a; . /etc/marble/api.env; set +a; node /srv/marble/api/admin.mjs show MS-7K3F9QXA'
# show <id> | grant <id> [--coins N] [--gems N] [--level N] | ban <id> | unban <id> | top [N] | suspects [N]
```

Locally the same commands are `./run.sh admin ...`. More SQL for
investigations is in SECURITY.md, "Runbook". Logs: `journalctl -u
marble-api -f`.

## 8. Debugging tips and pitfalls

- **Console access**: in dev (and builds with `VITE_EXPOSE_GAME=1`) the
  game is `window.__game`. Jump to a level:
  `__game.scene.getScenes(true).forEach(s => s.scene.stop()); __game.scene.start('game', { fresh: true, level: 40 })`.
  To unlock levels on the map offline, set `levelReached` in the
  `ms.profile` localStorage JSON and reload; online, use
  `./run.sh admin grant <id> --level 40`.
- **URL parameters**: `?duel=<id>` opens a ghost duel, `?tomb` opens
  today's Daily Tomb. Portal builds read their own SDK parameters.
- **Build flags**: `VITE_SERVER=1` (online client), `VITE_TARGET=yandex |
  crazygames | poki | telegram` (portal back-end), `VITE_EXPOSE_GAME=1`
  (`__game` in a production build), `VITE_LAN=1` (dev server on the LAN).
- **Ads in dev**: `NullAdProvider` shows nothing and counts every rewarded
  ad as watched, so rewarded flows can be tried without an SDK.
- **Inspect a replay**: the server stores the ticket params (`runs.params`)
  and the log (`replays.log`). Replay them in Node:
  ```ts
  // npx tsx inspect.ts   (params: JSON of runs.params, log: base64 of replays.log)
  import { decodeLog, fromBase64, replay } from './src/core/sim'
  const r = replay(params, decodeLog(fromBase64(logBase64)), { events: true })
  console.log(r.summary, r.firstDesync, r.shots.length)
  ```
  `firstDesync >= 0` means the client and the server disagreed from that
  checkpoint (300 ticks each): a modified client, or a determinism bug.
  Quick balance runs: `SKILL=human npx tsx scripts/simBot.ts 10 20 30`.

Pitfalls:

- **Determinism**: a `Math.random()` or `Math.sin()` slipped into the sim
  or powers passes locally and fails `test:engines` or, worse, rejects
  honest players' runs. See "Change the simulation safely".
- **Never let a scene change the outcome**: views read `LevelSim`, players
  act through logged inputs. Visual randomness in `src/game` may use
  `Math.random()`.
- **Texture eviction**: `textureBudget.ts` drops textures keyed per level
  or screen size between levels. Painters are lazy (`textures.exists`
  check); never keep a texture key or frame across levels or resizes, ask
  the painter again.
- **i18n**: every UI string goes through `t()` / the feature dictionaries,
  in all four languages (the types make a missing one a compile error).
  Combo callouts stay English on purpose. A new hieroglyph in `src/`
  needs `npm run fonts` or `test/fonts.test.ts` fails.
- **Storage**: only through `src/storage.ts`; portals may throw on
  `localStorage` access.
- **Ads**: decided by `AdPolicy` (`src/platform/adPolicy.ts`): never after a
  loss, never two levels in a row, none in the first levels, time gap and
  session cap, rewarded only on the player's tap, none in ranked runs.
  `gameplayStart` only on the first real input.
- **Naming**: the game is a "marble shooter". Never use the trademark
  "Zuma" in the game, store pages or marketing (PUBLISHING.md).
- **Ports**: `run.sh` refuses busy ports; `./run.sh status` / `stop`, or
  pick others with `PORT=... API_PORT=...`.

## 9. Conventions

- Code, comments, commit messages and logs in **English**. Every file
  starts with a short header (purpose, place in the architecture, gotchas);
  exported APIs get a JSDoc; comments explain WHY, not what.
- **No `Math.random` or trigonometry in `src/core/sim` and
  `src/core/powers`**; integer ticks; canonical board coordinates.
- **All UI text through i18n**, in tr / az / ru / en.
- **Tests for logic**: `src/core` and `server/` changes come with tests;
  server changes with a red-team case when they touch money or access.
- **Server-authoritative rewards**: the client may show optimistic values,
  but coins, gems, stars, unlocks and claims are computed and stored by
  the server, inside a `db.tx` that locks the user row (`lockUser`).
  Never trust a number the client sends.
- No image or audio files: graphics are Canvas 2D painters, sound is Web
  Audio synthesis.
- Every change: version bump, CHANGELOG entry, tag (section 6).
