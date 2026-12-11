# Research and backlog

Findings from genre and design research (December 2026) and from automated
playtests, turned into a numbered backlog. `[x]` = done, `[ ]` = open.

## Sources

- Deconstructor of Fun, *Daily Missions in Puzzles* (2024) — explicit daily
  missions engage more than plain login gifts.
  https://www.deconstructoroffun.com/blog/2024/9/23/daily-missions-in-puzzles-why-should-we-see-them-more-often
- Deconstructor of Fun, *The Making Of A Mechanic: Daily Goals* — goals push
  players to branch out across mechanics.
  https://deconstructoroffun.com/blog//2016/07/the-making-of-mechanic-daily-goals.html
- Supersonic, retention guides — small early streak rewards, bigger on day 7;
  keep LiveOps systems light and tied to the core loop.
  https://supersonic.com/learn/blog/6-ways-to-boost-your-games-retention-from-d1-d7/
- GameAnalytics, *Why Daily Bonus Won't Boost Your Retention* — economy and
  balance matter more than gimmicks.
  https://medium.com/strike-the-pixels/why-daily-bonus-wont-boost-your-retention-8dfdcf357ea1
- StrategyWiki, Zuma Deluxe / Zuma's Revenge bonuses; Wikipedia, Luxor series —
  standard power-ups: bomb, slow, reverse, accuracy, lightning, fireball,
  colour bomb, chain lightning, wild ball, tri-shot, laser.
  https://strategywiki.org/wiki/Zuma_Deluxe/Bonuses ·
  https://strategywiki.org/wiki/Zuma%27s_Revenge!/Bonuses ·
  https://en.wikipedia.org/wiki/Luxor_3
- GameSpot / GamesRadar Zuma Deluxe reviews — the fun is a precise,
  skill-based loop; criticism is late-game difficulty and repetition.
  https://gamespot.com/reviews/zuma-deluxe-review/1900-6141193/
- App store / aggregator reviews of marble shooters — top complaint is ads
  after every level, second is difficulty spikes that need ads to pass.
  https://gamebrain.co/game/marble-mission
- Game Accessibility Guidelines — never convey essential information by
  colour alone; luminance over hue.
  https://gameaccessibilityguidelines.com/ensure-no-essential-information-is-conveyed-by-a-fixed-colour-alone/
- Unity / GameAnalytics / Apple FTUE guidance — get to the fun fast, teach by
  doing, give a goal reachable in one session and a reason to come back.
  https://unity.com/how-to/10-first-time-user-experience-tips-games
- Dynamic difficulty research (arXiv 2007.07220) — adjust moderately and
  invisibly after failures; avoid rubber-banding.
  https://arxiv.org/pdf/2007.07220
- Game-feel articles (Game Developer, itch.io) — every meaningful action needs
  feedback; ease-out UI animation; don't clutter.
  https://gamedeveloper.com/design/the-single-most-useful-advice-i-can-give-for-making-any-game-better-feedback

## Playtest bot

`scratchpad` bot (not shipped) reads the chain, aims with lead prediction and
line of sight, and models a human with ~750 ms reaction time and aim error of
0.45 ball spacings. First results: a perfect bot clears every level with all
lives; the human-model bot cleared 1, 10 and 50 without losing a life, so the
early and middle game is forgiving. The model still chooses targets perfectly,
so real players will find it harder than the bot does.

## Backlog (100)

### Progression and difficulty
1. [x] 100 levels, every level strictly harder (speed, marbles, pre-fill, meter).
2. [x] Colour count steps 3 → 6.
3. [x] Track and theme never repeat on neighbouring levels.
4. [x] Hidden assist after repeated failures (≤18% slower, resets on win).
5. [x] Level map with 10 pages and total progress badges.
6. [x] Game ends at level 100 and returns to the map.
7. [ ] "World" banner every 10 levels (new chapter feeling) without breaking the monotonic curve.
8. [ ] Per-level best score shown on the map tile.
9. [ ] Star gates: require N stars to open each page (optional, test first).
12. [ ] Endless mode after level 100 with a leaderboard.
11. [ ] Bot-based balance report generated on every release.
12. [ ] Track length variants (short fast tracks vs long slow ones).
13. [ ] Two-track levels (two chains, two holes) for late levels.
14. [ ] Tunnels where marbles are hidden and cannot be hit.
15. [ ] Moving shooter on a rail for some levels.
16. [ ] Gap-shot targets highlighted for one level as a teaching moment.
17. [ ] Time-attack challenge levels.
18. [ ] Boss levels: a chain that spawns a second chain.
19. [ ] Colour-change marbles that cycle colour.
20. [ ] Stone marbles that need two hits.

### Power-ups and boosters
21. [x] Bomb, slow, reverse, accuracy.
22. [x] Lightning: clears every marble of the struck colour.
23. [ ] Fireball shot (burns through and pops what it touches).
24. [ ] Wild marble that matches any colour.
25. [ ] Tri-shot (three marbles at once).
26. [ ] Chain lightning (arcs to same-colour neighbours).
27. [ ] Power-up upgrade levels bought with coins.
28. [x] Start-with-bomb booster and extra life in the shop.
29. [ ] Booster tutorial the first time each power-up appears.
30. [ ] Power-up icons legend in the pause menu.

### Meta, missions and rewards
31. [x] Three daily missions, different kinds, deterministic per day.
32. [x] Mission targets grow with the player's progress.
33. [x] All-done bonus.
34. [x] 7-day login calendar with growing rewards.
35. [x] Forgiving streak: missing a day does not reset it.
36. [x] Menu badge for claimable rewards.
37. [x] "Mission complete" banner in game.
38. [ ] Achievements (lifetime goals) with badges on the profile.
39. [ ] Weekly challenge with a bigger reward.
40. [ ] Chest that fills with stars and opens for coins/boosters.
41. [ ] Season pass style track (free only, no pay-to-win).
42. [ ] Collection of frog skins with set bonuses.
43. [ ] Lucky spin once a day.
44. [ ] Mission reroll (once a day, for coins).
45. [ ] Notification-free: never nag; badges only.
46. [ ] Star total unlocks cosmetic themes.
47. [ ] Personal best history graph in profile.
48. [ ] Daily level: one special level per day, same for everyone.
49. [ ] Friend / local multiplayer score duel.
50. [ ] Share result card (image) after a level.

### Onboarding and UX
51. [x] First-level coaching: how to shoot, then how to swap.
52. [x] Long button labels shrink instead of being cut off.
53. [x] Separate music and sound-effect toggles.
54. [ ] Coaching for gap shots the first time a gap appears.
55. [ ] Show next level's difficulty change (e.g. "new colour!") on the intro card.
56. [ ] Undo accidental level exit (confirm only when progress would be lost).
57. [ ] Remember the last viewed page on the level map.
58. [ ] Haptics on mobile for pops and combos.
59. [ ] Hold-to-aim with release-to-shoot option for touch.
60. [ ] Left-handed HUD layout option.
61. [ ] Larger tap target for swap on small phones.
62. [ ] Pause automatically when the tab is hidden (verify on all portals).
63. [ ] Loading time budget check (< 2 s on mid phones).
64. [ ] Offline play (service worker) verified.
65. [ ] Clear "why did I lose" replay of the last second.

### Visuals and feel
66. [x] Per-level background: hue shift + motif.
67. [x] Animated aurora, light rays, bokeh, shooting stars.
68. [x] HiDPI / 4K rendering.
69. [x] Big match explosions: bloom, streaks, glitter, rings.
70. [x] Lightning bolts effect.
71. [ ] Combo counter that grows and shakes with the combo.
72. [ ] Danger glow on the track near the hole.
73. [ ] Marble roll animation (rotation along the track).
74. [ ] Chain slow-motion on the last marble of a level.
75. [ ] Level-clear fireworks themed per world.
76. [ ] Theme-specific ambient particles (leaves, snow, embers, bubbles).
77. [ ] Animated frog idle (blink, breathe).
78. [ ] Screen-space light flash limited by a "reduce flashes" setting.
79. [ ] Tile previews on the level map show the track shape.
80. [ ] Coin fly-to-counter animation.

### Audio
81. [x] Generated music and effects, separate switches.
82. [ ] Per-theme music mode/scale.
83. [ ] Rising pitch on consecutive pops within a combo.
84. [ ] Danger heartbeat that speeds up near the hole.
85. [ ] Distinct sound per power-up.

### Accessibility
86. [x] Colour-blind palettes and symbols on marbles.
87. [x] Text scale setting.
88. [x] Reduced-motion support.
89. [ ] "Reduce flashes" setting separate from reduced motion.
90. [ ] High-contrast track option.
91. [ ] One-handed mode (auto-swap on double tap).
92. [ ] Screen-reader labels for menus (DOM overlay).

### Monetisation and fairness
93. [x] No ads after losing; interstitials rate-limited.
94. [ ] Ad-free one-time purchase option on portals that allow it.
95. [ ] Never require an ad to pass a level (verify with the bot).
96. [ ] Coin economy simulation (earn vs spend per day).

### Quality
97. [x] Unit tests lock the difficulty curve and mission rules.
98. [ ] Automated playtest in CI (headless bot on sample levels).
99. [ ] Performance budget test with 230-marble chains on low-end GPU.
100. [ ] Error reporting hook for portal builds.

---

## 2026-12-11: What is missing? Variety, motivation and curiosity

The question from the user: "we go from one level to the next and everything
is the same", "how does a game motivate the player and lead them to get
coins?", and "people should be dying to get to the next level". These are
research notes on competitors and design writing, then a prioritised list.
We learn mechanics only. No names, art or levels are copied.

### How the genre's best keep 100 levels fresh

- **Zuma Deluxe**: 76 levels in 4 temples × 3 stages. Each stage has a fixed
  set of layouts, and a hidden fourth temple is revealed after the first
  clear. Every level has an *ace time*, a time bonus for clearing fast
  (30 s to 4 min). There is also a separate Gauntlet/survival mode.
  [StrategyWiki](https://strategywiki.org/wiki/Zuma_Deluxe/Stages) ·
  [Modes](https://strategywiki.org/wiki/Zuma_Deluxe/Modes)
- **Zuma's Revenge**: 6 areas × 10 levels, and **every area ends in a boss
  fight**. You hurt the boss by shooting while keeping the chain away from the
  skull. Bosses summon minions and shield themselves, and boss levels have
  unlimited retries. Other levels add their own twists:
  - lily pads the frog jumps between;
  - a frog that slides on a rail instead of rotating;
  - stone shields over parts of the path;
  - a "Zuma goal" where reaching the score makes the strings briefly move
    backward.

  It also has an Iron Frog mode (one life) and Boss Rush.
  [Wikipedia](https://en.wikipedia.org/wiki/Zuma%27s_Revenge!) ·
  [StrategyWiki](https://strategywiki.org/wiki/Zuma%27s_Revenge!) ·
  [Kotaku review](https://kotaku.com/zumas-revenge-micro-review-bridging-the-mom-and-son-ga-5364678)
- **Luxor series**:
  - Maps with **two paths and two pyramids** (two holes to defend).
  - Coins drop from explosions; collecting them gives extra lives.
  - The colour count rises with the difficulty tier.
  - After a lost life you restart with the meter reset.

  [Luxor wiki](https://luxor-game-series.fandom.com/wiki/Luxor:_Amun_Rising?oldid=541) ·
  [Luxor 2 guide](https://www.trueachievements.com/game/Luxor-2/walkthrough/1)
- **Candy-Crush-style puzzle games (the mobile standard)**:
  - New blockers arrive "every few episodes".
  - The level that introduces a blocker is **easier**, so it works as a
    silent tutorial.
  - Later levels mix new blockers with old ones.
  - Difficulty is **varied deliberately** rather than always rising: a hard
    level is followed by a lighter one.
  - Harder levels come from tighter constraints (moves or time) and from
    objectives, not only from speed.

  [PocketGamer.biz: Candy Crush difficulty and blockers](http://www.pocketgamer.biz/crafting-candy-crushs-difficulty-blockers-level-design-ai-and-the-complexity-staircase/) ·
  [Game Developer: designing levels for mobile puzzle games](https://gamedeveloper.com/design/the-player-s-progress-designing-levels-for-mobile-puzzle-games)
- **Sawtooth difficulty**:
  - Peaks (often bosses) close a passage of play.
  - The next set starts a bit easier.
  - A new mechanic should first appear at low stakes; stacking novelty on
    peak difficulty creates spikes.

  [Game Developer: difficulty curves](https://gamedeveloper.com/design/difficulty-curves) ·
  [bugnet: difficulty curves](https://bugnet.io/blog/difficulty-curves-how-to-get-them-right)

### What motivates players (and leads them to coins)

- **Win streaks** are "the most crucial player motivation" in puzzle games.
  - A ladder of free power-ups grows over the first 3–5 consecutive wins,
    then caps. Failing resets it.
  - It works because rewards are immediate, it teaches booster use (which
    later drives spending), and the badge signals status.

  [Deconstructor of Fun: Win Streak](https://www.deconstructoroffun.com/blog/2024/8/5/win-streak-the-gift-that-keeps-on-giving) ·
  [Naavik: Royal Match](https://naavik.co/digest/royal-match-finding-success-through-iteration)
- **Near misses**:
  - In Candy Crush, losses by one or two moves are more arousing than plain
    losses.
  - In Wordle, the *first* near miss raised motivation and lowered
    frustration.
  - In skill games, a near miss is honest feedback. A *faked* near miss is
    the gambling trick to avoid.

  [J. Gambling Studies 2017](https://link.springer.com/article/10.1007/s10899-016-9633-7) ·
  [Scientific Reports 2024](https://doaj.org/article/cdde8b4e865c4a929ed8887df870cf17) ·
  [Game Developer: gambling and the near miss](https://gamedeveloper.com/design/liberty-bell-liberty-bell-cherry-gaming-gambling-and-the-near-miss)
- **Economy**: think in faucets, sinks and converters.
  - Non-payers need a free game that is satisfying on its own.
  - Inflation (coins pile up with nothing to buy) kills the value of
    rewards, so every new faucet needs a sink.

  [Unity economy guide](https://unity.com/resources/game-economy-design-guide) ·
  [Machinations: F2P economy](https://machinations.io/articles/game-economy-design-free-to-play-games)
- **Meta layer**: a saga map shows the path and the progress on it. Chests
  and collections at chapter ends give a goal larger than one level.
  [Puzzle Breakers teardown](https://someselectedstories.substack.com/p/tiny-teardown-puzzle-breakers-rj)

### Curiosity: "dying to see the next level"

- **Information-gap theory**:
  - People feel curiosity as a deprivation once they notice a gap between
    what they know and what they want to know.
  - So reveal *that* something is there, not *what* it is: a silhouette, a
    "?", a blurred preview.
  - Too many open loops frustrate.

  [Learning Loop: intentional gaps](https://learningloop.io/plays/psychology/intentional-gaps) ·
  [Springer: curiosity techniques in games](https://link.springer.com/chapter/10.1007/978-3-031-55312-7_9) ·
  [White Rose: curiosity framework](https://eprints.whiterose.ac.uk/210197/1/Exploring_Curiosity_in_Games_A_Framework_and_Questionnaire_Study_of_Player_Perspectives.pdf)
- **Zeigarnik / open loops**:
  - An unfinished collection (a tablet missing 3 of 10 pieces) or a sealed
    chest "3 levels away" keeps the task in mind.
  - The strict recall effect is weaker than blogs claim. The open-loop idea
    holds up in curiosity research, but use it lightly.

  [What Design Can Do: Zeigarnik in game design](https://nowaste.whatdesigncando.com/the-power-of-the-zeigarnik-effect-in-game-design)
- **Intriguing first hour** beats "fun from the first second" alone.
  [Microsoft Research](https://www.microsoft.com/en-us/research/?p=167075)

### What our game lacked (before this change)

1. Every level was the same rule set with bigger numbers: no level types,
   bosses, constraints or new mechanics after level 1.
2. A flat 10-per-page grid, with no chapters, no sense of a journey and no
   chapter-end reward.
3. Nothing between levels pointed forward: no teaser, no open loop, no story.
4. A loss said only "game over". There was no honest "so close" feedback.
5. No win-streak reward.
6. A monotonic difficulty curve with no breathers.

### Prioritised task list

Done in this change (`feat/variety`):

1. [x] Eight mechanics, each introduced on its own easier teaching level
   with a one-time card:
   - L3 ice, L6 limited shots, L10 boss, L13 timer, L16 stone,
     L23 tide (surge/roll-back), L27 twin tracks, L36 chameleon marbles.
   - After their intro they mix into later levels: about 80% of levels
     after chapter 1 are special.
2. [x] A boss (guardian) every 10th level, each with its own extra twist.
   - Pops hurt it. It petrifies marbles and makes the chain surge.
   - When it falls, the chain shatters.
3. [x] A world map: 10 chapters of the tomb.
   - The chapter trail shows a mechanic icon on each node, stars, and a frog
     marker on the current level.
   - A tablet gains one fragment per clear, and the full tablet reveals the
     chapter's story line.
   - The chapter chest is sealed with hidden contents. Rewards are coins,
     gems and premium items in chapters 3/5/7/10, and the chests are
     server-validated.
4. [x] Win-screen teaser:
   - the next level and its chapter;
   - a silhouetted "?" for a new mechanic, or "a guardian waits...";
   - fragment progress and how many levels until the chest unseals;
   - the tablet's line when a chapter is finished.
5. [x] Honest near-miss lines on a loss ("only 6 marbles were left", "meter
   92%", "guardian 70% down").
6. [x] Win streak: from the third win in a row, a free bomb on the chain.
   A loss steps the streak back by one; it never wipes it.
7. [x] Live goals HUD: shots left, the clock and the 3-star shot goal.
8. [x] Sawtooth: teaching levels run at 90% speed and chapter openers at
   93%. The base curve stays monotonic.
9. [x] Curiosity spec (docs/research/curiosity.md, section d):
   - F1: the teaser names the next level's new mechanic.
   - F2: on the map, only the next two novelties ahead get a "?" marker.
   - F3: the next chapter shows its name as a silhouette; later chapters
     are sealed with no name.
   - F4: the papyrus story (story, tablet, question) plays on chapter clear
     and can be replayed from the map, with a whisper on level 5.
   - F5: a great tablet of 11 pieces that starts with one (endowed
     progress); chapter chests hold "?" contents.
   - F11: an end-of-session hook card in the menu.
   - F16: the guardian holds its tablet piece and drops it when it falls.
   - F9: a golden marble on about 1 in 12 levels. It is deterministic per
     player, never in the first 5 levels and never 2 levels in a row.
10. [x] Fairness, from the market research:
    - an "almost!" progress bar on a loss;
    - a free aim line after 3 failures on the same level;
    - the first mechanic lands on level 3.

Open, in priority order:

11. [ ] Server-side replay validation from the run seed. All new gameplay
   randomness already uses the seeded RNG, but the seed is still chosen on
   the client.
12. [ ] Endless or "Iron Frog" mode after level 100, with a one-life
    leaderboard.
13. [ ] An ace-time bonus per level, shown on the intro card.
14. [ ] Moving shooter (rail or lily pads) and tunnels: two more mechanics
    for late chapters.
15. [ ] A streak ladder that grows (aim line → bomb → both), shown as a
    badge on the map.
16. [ ] A blurred background preview of the next level in the teaser, once
    the 100 backgrounds land.
17. [ ] Coin sink review: now that chests add about 3,750 coins over the
    game, add a mid-price cosmetic tier.
18. [ ] A bot balance report per release with pass rates per level type
    (timed and shot-limited levels are the riskiest).
19. [ ] Secret levels behind the full great tablet (curiosity F-list P1).
20. [ ] A golden-marble reward beyond score (coins or gems), mirrored on
    the server.
