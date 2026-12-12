# Changelog

Every change bumps the version in `package.json` (shown on the About screen).

## 1.0.1

- `run.sh`: one entry point for setup, the offline game, the local API + online game, tests, the full CI check, builds, admin CLI and resetting the dev database.
- Every source file now explains itself: module headers, JSDoc on public APIs and the reasons behind tricky logic (determinism, server security checks, economy numbers, ad rules, texture memory). All remaining Turkish code comments translated to English.
- New developer guide: `docs/DEVELOPING.md` (setup, run.sh, project map, recipes, testing, release, server deploy, debugging).
- Fix: on a slow device, a window resize during the menu fade restarted the menu and swallowed the PLAY tap.
- CI: smoke test waits for real progress on GPU-less runners and uploads step screenshots on failure.
- The original GitHub history is merged into `main`.

## 1.0.0 — 2026-12-12

Release candidate after full code, deep bug and security reviews.
- Faster start: the hieroglyph font is subset to the glyphs the game uses (400 kB → 8 kB), fonts load alongside the platform SDK, and the clip renderer loads only when a clip is made (throttled time-to-menu 7.3 s → 5.3 s).
- Smoother late game: serpentine levels after 60 (including the level 86 spike) get longer colour runs.
- Sturdier online client: every server answer is shape-checked, and duel ghosts are validated before they are replayed; the Daily Tomb record is now kept in sandboxed portals and in the cloud save.
- New `npm run test:smoke` (headless game run) and `test:builds`; CI runs tsc, tests, engines, builds and smoke on every push.
- Removed dead code (old floor painter, ambient music piece, old ad gate, unused helpers and texts); README and technical notes updated.

## 0.19.0 — 2026-12-12

Bug and code review fixes (client and gameplay):
- Every screen now plays the same board (sim v2): phones and desktops race fairly, and replays verify the same way everywhere.
- Event, Tomb and Duel runs stay in their mode after a loss or "Play again". A ranked Tomb run can be given up (with a confirm) but no longer silently burned by a restart.
- Name and login inputs now sit in the right place on phones and retina screens, and the "log in again" path works there.
- Memory stays flat over long sessions: old level textures are released (100 levels: 25 → 30 MB). The offline service worker now registers.
- Paid frogs blink and follow your aim. Golden marbles pay coins online too. Clips share through Poki, CrazyGames and Telegram links. The leftover dark corner frog idols are gone.
- Smaller fixes: rotation on the result panel, the duel race bar, chest double-taps, the corrupt-save backup, music after returning to the tab, the shop's power charge per level, Anubis's push clamped, "Reset stats" hidden online, best score means best single level.

## 0.18.0 — 2026-12-12

Bug review fixes (server and accounts):
- Fixed: every online mystery-chest purchase failed with a server error (CSPRNG range off by one).
- Sessions no longer expire while you play: they end only after 180 days unused, and a lost session never wipes your progress. You can log in again or keep this device's progress.
- Busy school or mobile networks can create many more accounts, and progress made while account creation was refused is kept within strict bounds (levels, stars, some coins).
- Old player ids with 0/1 can log in again, and a database upgrade can no longer fail on duplicate ids.
- The coins ×2 ad applies only to the run you just finished; chests can't be bought twice by a double tap.
- Missions and the daily reward follow the server's day, with a countdown; runs the server could not check in time are checked later instead of being rejected.

## 0.17.0 — 2026-12-12

Security audit fixes (docs/SECURITY.md, test/security.test.ts):
- Daily Tomb practice now uses its own public marbles; the ranked board is revealed only when your ranked attempt starts, and ranked needs an account a day old with 3 cleared levels.
- Taking a new login code signs out your other devices; the Account screen can switch this device to a new guest.
- Long late-level runs are no longer lost to a 413 from nginx; a busy server answers "retry" (503) and the game resends, so a tomb attempt is never voided by our overload. Each ticket is replayed once; the replay queue is bounded.
- Tighter abuse limits: IPv6 is limited per /64, scrypt logins are capped, invented cookies no longer get their own rate-limit bucket.
- Names are cleaned of invisible and lookalike characters, and boards show a player tag; rejected duel entries are closed.
- Server hardening: sandboxed backups with a working restore runbook, mktemp deploy staging, append-only audit log for the app role, dev tooling CVEs fixed, dev server binds localhost unless VITE_LAN=1.

## 0.16.0 — 2026-12-12

- New seasonal worlds: Istanbul at dusk, Baku's Flame Towers and a snowy winter city, each with its own music (ney and oud, tar and kamancha, balalaika and bells).
- Live events: Lantern Evenings, Novruz Fires, Bayram Morning, Victory Day Lights, New Year Frost and weekend fairs, with a countdown, a reward track and event-only marble sets.
- Event rewards are replayed and checked on the server and paid once; event dates follow the server clock. Event-only items can no longer be bought in the shop.
- Ready for Yandex Games, CrazyGames, Poki (coins only) and Telegram via one platform layer, with fair ad rules (no ad after a loss, never every level, no ads in ranked modes). Publishing checklist in docs/PUBLISHING.md.

## 0.15.0 — 2026-12-12

- Share clips of your best moments: near saves, boss kills, big combos, hero powers and gap shots are found automatically and turned into 8–12 s vertical (9:16) videos with game sound, for TikTok, Shorts, Reels, Telegram, VK and WhatsApp.
- A "Share clip" button on the win screen and the Daily Tomb / duel result card renders the clip after the level, then shares it through the system share sheet, or downloads it and copies the link.
- The clip's link opens a ghost duel against your run (Daily Tomb clips open today's tomb).
- Profile → "My best moments" keeps your last 10 epic moments on the device, each ready to become a clip again.

## 0.14.0 — 2026-12-12

- Deterministic simulation: fixed 60 Hz ticks, seeded random streams, a canonical board independent of screen size, no engine-dependent maths; the scene only draws. Golden replays match in Chromium, Firefox and Node.
- Every online run is now replayed on the server from its input log, so results can't be forged; hero powers are part of the replay.
- New Daily Tomb: one tomb per day for everyone, Hero of the Day, one ranked try, unlimited practice, leaderboard with hero badges, spoiler-free share card, and a 7-step reward row that never resets.
- New ghost duels: after a win, send a friend a link; they play the same seed while racing your ghost, and the server checks both runs.
- Automation heuristics score suspicious runs for manual review only (`admin suspects`); nobody is banned automatically.
- Deploy: `TOMB_SECRET` (32+ chars) in api.env, generated by setup-ubuntu.sh.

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
