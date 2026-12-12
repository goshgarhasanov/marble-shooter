# Changelog

Every change bumps the version in `package.json` (shown on the About screen).

## 0.13.0 — 2026-12-12

- Hero powers: every hero now has a working power. Popping marbles fills the meter on the power badge; tap it (or press E/Q) to fire.
- 23 powers in all: slow or stop the chain, bank shots, rapid fire, double/venom/bomb/fire/lock-on shots, Roar and Judgement knock-backs, fire breath, fox fire, sandstorm, stash, pickpocket and more.
- The meter scales with level size, so a power comes about 1–3 times per level.
- The shop's TRY ON shows each hero's power in action.
- The server pins the hero to the run ticket, checks power runs and pays the Fox's coin bonus.

## 0.12.0 — 2026-12-12

- Illustrated Egyptian world map: one painted panorama per chapter, a gold road, carved medallion nodes with mechanic icons, the hero on your current level, sealed chapters in silhouette, swipe between chapters.
- Gilded Egyptian buttons and panels with torch-lit tomb backdrops on every screen; gem balance on the menu; the intro can be skipped with a tap and is interactive within 2.5 s.
- Juicier play: trauma-based screen shake, hit-stop on combos, flashes, shot stretch and recoil, coin flights to the HUD, win and lose sequences (all off with reduced motion).
- Mastered audio: limiter and room reverb, glass and bell marble pops, music ducks under big moments, a new coin sound.
- Premium marble sets now visibly roll; HUD lives and the profile show your equipped hero.

## 0.11.0 — 2026-12-12

- 8 new level mechanics (ice, stone, shot limit, timer, tide, twin tracks, chameleon marbles) and a guardian boss every 10th level, each introduced on its own gentler teaching level; the first new mechanic arrives on level 3.
- World map: 10 tomb chapters, each with a tablet to complete, a story told on papyrus panels with a cliffhanger, and a sealed chapter chest (claimed once, on the server).
- Something to look forward to: a next-level teaser on the win screen, "?" markers on what's new, a rare golden marble, and a menu card naming your next goal.
- Fairer hard levels: an "almost!" bar when you lose, a free aim line after 3 tries, and a win streak that a loss steps back instead of wiping.
- New gameplay rules use a seeded RNG (groundwork for server replay validation). Fixed: a stale hold could freeze the next level; run timers started from a stale clock.

## 0.10.0 — 2026-12-12

- New AAA Egyptian title screen: painted parallax desert with sphinx, obelisk and oasis, god rays, torches, mummies, a falcon, a carved gold logo with a winged-sun emblem and slam intro, gilded plaque buttons.
- Original Egyptian menu theme (double harmonic scale, choir, ney, oud, frame drums) that crossfades into the level music and comes back when you leave a level.
- Classic marbles are now rolling 3D glass with veins, specular highlights, rim light and soft shadows on the track.
- The track is a lit, bevelled stone groove; the end hole is a deep, glowing shaft.
- The frog is alive: it breathes, blinks, follows your aim with its eyes, flicks its tongue on each shot and holds the next marble in its mouth.
- Power marbles glow, and combos send a light pulse across the board. Mipmapped textures.

## 0.9.0 — 2026-12-12

- New shop with six tabs (Boosters, Heroes, Frogs, Marbles, Effects, Chests), rarity frames, live animated previews, a try-on stage, price sorting and paging.
- 22 hand-painted heroes (turtle, penguin, owl, fox, cobra, octopus, lion, dragon, phoenix, Anubis, sphinx, pharaoh frog, …), each with a named power arriving in a later update; the basic frogs are repainted and there are 4 new ones.
- 22 new marble sets (jewels, metals, Egyptian, elemental, galaxy, glass, opal), 8 of them animated, every colour with its own symbol; plus shot trails and aim-line styles.
- Booster bundles and coin-only treasure chests with odds shown and no duplicates.
- The server checks every purchase and rolls chests itself; all items translated into TR/AZ/RU/EN.

## 0.8.0 — 2026-12-11

- 100 unique, living level backgrounds: 20 painted scenes (graveyard with burning braziers, ruins, under the sea, volcano, haunted castle, … pirate cove) × 5 variants of time of day, weather and palette; no two neighbouring levels share a scene.
- Every scene moves: flames, fish and jellyfish, bats and ghosts, aurora, petals, fireflies, rain, snow, fog and lightning, plus a gentle parallax.
- Each level has its own procedural music in the style of its scene, with a crossfade from the menu and extra drums when the chain nears the hole.
- The level intro now names the scene.

## 0.7.1 — 2026-12-11

- Fixed: on every HiDPI/retina/4K screen Phaser silently switched to pixel-art mode (nearest-neighbour textures, pixel-snapped movement), so marbles looked jagged and stepped. Rendering is now smooth and antialiased.
- Research docs: economy and heroes, curiosity (EN+RU sources), premium look and feel, market and players (docs/research/).

## 0.7.0 — 2026-12-11

- Accounts: get a login code on Profile → Account and open the same account on another device with your player ID and that code. Everything comes back: coins, gems, levels, stars, frogs and marble sets (owned and worn), boosters, missions, daily calendar, achievements and name.
- Logging in never merges the guest progress on the device; that guest account stays on the server and can be reopened with its own code.
- Fixed: premium frog and marble skins could switch back to the default on the next level in online mode.
- Rate-limited actions are retried until they go through, and refused ones are corrected on screen right away. Reloading the page no longer uses up the account-creation limit.
- Egyptian main menu, "claim all" on missions, player id on the profile.

## 0.6.0 — 2026-12-09

- Premium shop: 💎 gems as a second, rare currency (first 3-star clear +1, all missions +1, 7th login day +5, every achievement +1).
- 6 premium frogs (Crystal, Magma, Cyber, Galaxy, Prism, King), each painted per part with 3D volume shading; aura, glow, sparkles and breathing in game.
- 6 premium marble sets (Cat's Eye, Pearl, Chrome, Neon, Jewel, Galaxy); colour stays dominant, colour-blind symbols still on top.
- Shop: three tabs (Boosters / Frogs / Marbles), gem balance badge, paged collection grid, premium cards.
- Server: gems column, gem purchases in one atomic statement, `/api/shop/equip-marbles`, kind-checked equips, public player id (MS-XXXXXXXX) shown on the profile screen.
- Operator CLI `server/admin.ts` (show / grant / ban / unban / top), every change logged in `admin_log`. No HTTP admin endpoint by design.
- 5 new server tests (premium economy).

## 0.5.0 — 2026-12-09
Online mode with a server-authoritative backend (see docs/SECURITY.md).
- Fastify API + PostgreSQL: coins, progress, stars, missions, daily reward,
  achievements and the ad double are decided by the server; the browser's copy
  is overwritten on every sync (`VITE_SERVER=1` / `npm run build:online`).
- Single-use run tickets timed by the server; result plausibility checks
  calibrated on real bot play; daily coin cap for level results.
- Row locks on every coin-moving request (no double spend / double claim).
- HttpOnly SameSite=Strict session cookie (hash stored), Origin + header CSRF
  check, zod schemas, per-account rate limits, security headers.
- Service worker never caches /api/.
- Ubuntu deployment: nginx (TLS, CSP, per-IP limits), sandboxed systemd unit,
  two-role PostgreSQL (app role has no DDL), ufw, fail2ban, SSH keys only,
  unattended upgrades, encrypted nightly backups, deploy script.
- Red-team test suite against real Postgres; honest-run regression tests.

## 0.4.1 — 2026-12-09
- Colour clustering falls with the level (0.55 → 0.28): playtests showed late
  levels collapsing in a dozen shots through giant chain reactions.

## 0.4.0 — 2026-12-09
- Achievements: 22 lifetime goals in 8 families, paid automatically on unlock,
  with an Achievements screen (progress bars and tier pips) and an in-game banner.
- Theme ambient particles: snow (ice), embers (volcano), fireflies (jungle,
  dusk), bubbles (abyss), gold dust (temple).
- Level intro calls out a new marble colour.
- Long button labels wrap to two lines before shrinking.
- Version comes from package.json; this changelog.

## 0.3.0 — 2026-12-09
- Daily missions (3 per day), all-done bonus, forgiving 7-day login calendar,
  Missions screen and menu badge.
- Lightning power-up (clears one colour) with bolt effects.
- Hidden assist after repeated failures (up to 18% slower chain).
- First-level coaching for shooting and swapping.
- docs/RESEARCH.md: research sources and a 100-item backlog.

## 0.2.0 — 2026-12-09
- 100 levels, each strictly harder than the last; level map in pages of ten.
- Per-level backgrounds with animated aurora, light rays, bokeh, shooting stars.
- HiDPI / 4K rendering.
- Bigger match explosions.
- Separate music and sound-effect toggles.

## 0.1.0
- Initial Zuma-style marble shooter.
