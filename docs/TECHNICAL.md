# Technical notes

Deeper implementation detail than the [README](../README.md) carries. Written
for anyone extending the project — or for future me.

- [Rendering: everything is generated](#rendering-everything-is-generated)
- [Audio: everything is synthesised](#audio-everything-is-synthesised)
- [Responsive layout](#responsive-layout)
- [Genre mechanics and what is missing](#genre-mechanics-and-what-is-missing)
- [Levels: four axes, one file](#levels-four-axes-one-file)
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
  most four per session (`src/ads/gate.ts`).

Statistics are written once per level, and the write is deferred while a
continue is on offer — otherwise a revived level would be recorded twice.

## Next steps

- Power-up expansion and a level editor (`phaser3-plugin-pathbuilder` can
  author paths that feed `Polyline`)
- A GameDistribution provider implementing the `AdProvider` interface
- Multi-level progression, so the interstitial sits at a real level boundary
  rather than at "play again"
