<div align="center">

# Marble Shooter

**A Zuma-style marble shooter for web and mobile — with zero asset files.**

Every graphic, sound effect and music note is synthesised at runtime.
No sprites, no audio files, no fonts to download.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Phaser](https://img.shields.io/badge/Phaser-3.90-8a2be2)](https://phaser.io/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)](https://vite.dev/)
[![Tests](https://img.shields.io/badge/tests-62%20passing-30a46c)](#testing)
[![Bundle](https://img.shields.io/badge/gzip-383%20KB-f5d90a)](#size-budget)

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
- [Coins and the shop](#coins-and-the-shop)
- [Accessibility](#accessibility)
- [Gameplay features](#gameplay-features)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Size budget](#size-budget)
- [Ads](#ads)
- [Deploying](#deploying)
- [Technical notes](docs/TECHNICAL.md)
- [Roadmap](#roadmap)
- [Credits](#credits)
- [Support](#support)

## Highlights

**Zero asset files.** Marbles, the stone track, the frog shooter, the mouse
cursor, particle sprites, UI panels — all drawn with the Canvas 2D API at
startup. Music and every sound effect are synthesised with the Web Audio API.
The whole game ships in a single JavaScript bundle.

**Engine-independent game logic.** The entire simulation lives in `src/core/`
and never imports Phaser. It runs headless under `node:test`, so gameplay
rules are verified in milliseconds without opening a browser.

**Genuinely responsive.** The layout is not a fixed design scaled to fit — it
is rebuilt from the real viewport. The spiral reshapes to the screen's aspect
ratio, and ball sizes and speeds scale with it so pacing is identical on a
phone and a desktop.

**Four languages.** Turkish, Azerbaijani, Russian and English, with a typed
dictionary that turns a missing translation into a compile error.

## Screenshots

<table>
<tr>
<td width="50%">
<img src="docs/screenshots/gameplay.jpg" alt="Gameplay with power-ups, coins and laser sight">
<p align="center"><b>Gameplay</b><br><sub>Power-up marbles, coins, laser sight, lives and the Zuma meter</sub></p>
</td>
<td width="50%">
<img src="docs/screenshots/menu.jpg" alt="Main menu">
<p align="center"><b>Main menu</b><br><sub>Drifting marbles, animated title, four languages</sub></p>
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
npm install
npm run dev        # http://localhost:5173
```

| Command | Description |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run build` | Type-check and produce a production bundle |
| `npm run preview` | Serve the production build locally |
| `npm test` | Core simulation tests (no browser needed) |
| `npm run size` | Report bundle size and largest files |

**Controls** — move to aim, click or tap to shoot, right-click or `Space` to
swap the loaded marble, `Esc` for the menu.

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

`ChainView` holds no state. Every frame it reads the core model and moves
pooled sprites; nothing is created or destroyed during play, which keeps
garbage-collection pauses off mobile browsers.

## Levels

**100 levels**, and every one is strictly harder than the one before: the
chain marches faster (×0.9 → ×2.2), carries more marbles (62 → 230), starts
with more of them already on the track (24 → 44) and needs a higher meter
score; the colour count steps up from 3 to 6 along the way. The track and
theme change on every level, and each level gets its own background (a hue
shift of its theme plus one of six motifs), drawn behind animated aurora
glows, turning light rays, rising bokeh and shooting stars.

| | |
|---|---|
| Tracks | spiral · double spiral · serpentine · figure eight · labyrinth · loop |
| Themes | temple · jungle · ice · volcano · dusk · abyss |
| Colours | 3 → 6 |
| Speed | ×0.9 → ×2.2 |

The whole curve lives in `src/core/levels.ts` as plain numbers with no engine
dependency, so `test/levels.test.ts` checks that every level is harder than
the last by reading them rather than by playing. The level map shows ten
levels per page.

## Coins and the shop

Progress is saved: the menu offers **Continue**, a level map shows every level
with its stars, and losing no longer throws the player back to level 1 — the
level is kept, only the score resets.

Coins have two separate roles, and keeping them apart is what makes the economy
tunable. Picking up a coin still adds 500 to the **score** — that is juice, and
it stays. It now also adds **1 to the wallet**, a countable currency. Tie prices
to score and they land in the thousands, where nothing can be balanced.

The shop leads with **boosters**, not cosmetics. Of the portal games that have
coins at all, every one spends them on boosters — and an economy whose only sink
is cosmetics dies the day a player owns them all.

| | Price | Role |
|---|---|---|
| Aim line · Starting bomb · Extra life | 40 · 60 · 80 | The real sink — cheap, repeated, spent every session |
| Coral skin | 200 | First cosmetic goal, ~2 sessions |
| Azure · Violet | 500 · 800 | Mid-term |
| Gold · Frost | 2,000 · 3,000 | Aspirational — fine if never reached |

Earning: 1 coin per pickup, `10 + 2 × level` for finishing a level, and a
rewarded ad that **doubles the level's coins**. That last one matters: it makes
the currency a reason to watch *more* ads, not fewer.

Marble skins are deliberately not sold. A marble's colour is not a look, it is
the matching rule's data type — `BALANCE.colors` uses the value itself as the
colour identity. Letting players change it would turn accessibility into user
error. Frog skins carry the cosmetic axis instead.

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
notch or home indicator, 44×44 touch targets, and pinch-zoom no longer blocked.

## Gameplay features

**Power-ups** attach to a random marble and revert if you do not destroy them
in time.

| Power-up | Effect |
|---|---|
| 💣 Bomb | Destroys every marble within a radius, any colour |
| ⏸ Slow | Chain drops to 32% speed for 8 seconds |
| ◀ Backwards | Chain runs away from the skull for 4.5 seconds |
| ⊕ Accuracy | Laser sight, and fire rate from 300 ms to 110 ms |

**Scoring**

- **Gap shot** — thread a marble between two balls to hit the chain beyond
  them. Each gap crossed multiplies the bonus.
- **Streak** — five or more consecutive shots that all destroy something.
- **Combo** — chain reactions score a flat bonus on top and knock the chain
  further back each step.
- **Coins** appear beyond the chain; hitting one does not break your streak.
- **Level bonus** from the track left between the skull and the last marble.

**Progression** — three lives, an extra life every 12,000 points, and a meter
that stops the ball supply once filled so you only have to clear what is on
screen.

**Player profile** — name asked once on first launch, then persistent stats:
best score, games played, levels cleared, balls popped, longest combo and
streak, power-ups used, coins collected and time played.

## Project structure

```
src/
  core/          Pure TypeScript. Never imports Phaser.
    Chain.ts       chain model: march, insert, match, knockback, power-ups
    Polyline.ts    arc-length parameterised path
    config.ts      screen-scaled constants
    balance.ts     every tunable number, economy included
    levels.ts      the 12 levels: path, colours, speed, theme, par shots
    shop.ts        the catalogue — data only, no engine
  game/          Phaser layer. Draws only, holds no rules.
    GameScene.ts   wires everything together
    ChainView.ts   pooled sprites, stateless renderer
    Shooter.ts     frog, projectiles, gap detection
    textures.ts    every graphic, generated with Canvas 2D
    layout.ts      layout derived from the real viewport
    Fx.ts          particles, shock rings, screen shake
  audio/         Web Audio synthesis: music, SFX, announcer voice
  ads/           Ad provider abstraction
    AdProvider.ts  the interface every portal implements
    session.ts     gameplayStart/Stop pairing — portals reject repeats
    gate.ts        interstitial frequency rules
  i18n/          tr, az, ru, en
  storage.ts     localStorage that cannot throw (portals run in iframes)
  wallet.ts      coin balance, backed by the profile
  profile.ts     player profile, progress, stars, wallet and inventory
scripts/         icon generation (same marble code as the game)
test/            core tests — node:test, no browser
```

### Tuning

Every number lives in `src/core/balance.ts`. It is designed to be loaded from
JSON and driven by remote config later, so balance can change without an app
store release.

> For the rendering pipeline, audio synthesis, responsive-layout maths and the
> genre research behind the mechanics, see **[docs/TECHNICAL.md](docs/TECHNICAL.md)**.

## Testing

```bash
npm test
```

62 tests cover the simulation: arc-length maths, spacing invariants,
match detection, segment splitting, combo chain reactions, knockback
escalation, power-up behaviour and lose conditions. They import `src/core`
directly and run in about 200 ms.

Because the core has no Phaser dependency, balance changes can be validated
by simulating thousands of frames in a test rather than by playing.

## Size budget

Web game portals gate on download size, which shapes the whole technical
approach:

| Portal | Limit |
|---|---|
| Poki | initial download **< 8 MB** |
| CrazyGames | first playable ≤ 50 MB, ≤ 20 MB for mobile homepage |

Current build: **~383 KB gzipped**, with no image or audio files at all.
Generating assets in code instead of shipping them keeps the entire budget
available for future content.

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
by `src/ads/gate.ts`. The `WATCH AD & CONTINUE` button is only drawn when the
provider reports that an ad can actually be shown — a button that does nothing
is worse than no button.

Revenue comes from the portal, not from self-hosting: the portal sells the ad
and shares the revenue. `src/ads/` keeps the game itself unaware of which
portal it is running on.

## Deploying

| Target | Command | Notes |
|---|---|---|
| GitHub Pages | push to `main` | `.github/workflows/deploy.yml` runs tests, then deploys |
| itch.io | `npm run pack` | produces `marble-shooter-web.zip` |
| CrazyGames | `npm run build:crazygames` | SDK optional during Basic Launch |
| Poki | `npm run build:poki` | SDK required |

The self-hosted build is also an installable PWA: manifest, offline service
worker, and icons generated at build time from the same marble-drawing code
the game uses (`scripts/icons.ts` → `src/game/paint.ts`).

## Online mode (server)

`npm run build:online` builds the game plus a Node API (`dist-server/index.mjs`)
for an Ubuntu server with PostgreSQL. In this mode the server owns coins,
progress and rewards, so editing the browser's storage does nothing.
Local try-out without installing Postgres:

```bash
npm run api:dev                  # API on 127.0.0.1:8787 (embedded Postgres)
VITE_SERVER=1 npm run dev        # game, /api proxied to the API
```

Server install and hardening: `deploy/setup-ubuntu.sh`, then `deploy/deploy.sh`.
Threat model, layers and runbook: [docs/SECURITY.md](docs/SECURITY.md).

## Roadmap

- [ ] Grow 12 levels to 60+ — the hand-authored norm on portals is 60-150
- [ ] Tunnels: sections where the chain is hidden, the genre's second difficulty axis
- [ ] Wild marble and colour bomb — the two most-copied power-ups in the genre
- [ ] Levels with two simultaneous chains
- [ ] Ace-time bonus and temple progression
- [ ] GameDistribution provider under `src/ads/`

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
