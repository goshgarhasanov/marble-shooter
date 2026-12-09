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
10. [ ] Endless mode after level 100 with a leaderboard.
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
