# Economy, hero collection and live-ops: research and proposal

Status: research and proposal only, no code. Written 2026-12-11.
Scope: hero collection design, currency economy, monetisation and loot-box law, and live-ops for a
solo developer. Competitor core mechanics and motivation theory are covered in a separate document.

Where a claim has a source, the link is next to it. Where a claim is my own design judgement, it is
marked **(proposal)**. Many public numbers are old (2016-2023) or come from vendors that sell ad or
analytics products. They are marked as such.

---

## 0. Constraints that shape everything below

1. **Distribution is web portals first.** The repo ships ad providers for Poki and CrazyGames
   (`src/ads/`). CrazyGames in-game purchases are invite-only, only for signed-in users, and run through
   Xsolla ([CrazyGames docs](https://docs.crazygames.com/sdk/in-game-purchases/),
   [Xsolla x CrazyGames](https://xsolla.com/partner-spotlight/crazygames-adds-xsolla-payments)). I found
   no public Poki IAP policy. Plan for this: **on portals, gems come from play and rewarded ads only.
   Real-money gem packs exist only where a store allows them** (CrazyGames after an invite, a future
   mobile build, or your own site with server mode).
   The economy has to work with **no IAP at all**. IAP only speeds things up.
2. **The current scale is small, so keep it.** `src/core/balance.ts`: a level clear pays
   `10 + 2 x level` coins plus 1 per path coin picked up. Boosters cost 40/60/80 coins. Gems come from
   achievements only (first 3-star clear, all missions done, login day 7, each achievement), and the
   whole campaign pays about 300. Premium skins cost 10-60 gems. The numbers below extend this scale
   rather than replacing it.
3. **It is a skill puzzle game, not an RPG.** Stars measure shot efficiency against par. Anything that
   lowers shot count, such as a hero power, makes stars easier to earn. That is fine in the campaign
   but not in competitive modes (see section 1.6).

---

## 1. Hero collection design

### 1.1 What the reference games do

| Game | Unlock | Upgrade | How the power is used | Lesson for us |
|---|---|---|---|---|
| **Brawl Stars** | Removed random boxes in Dec 2022 for the deterministic **Starr Road**: pick a target and pay credits by rarity (Rare 160, Super Rare 430, Epic 925, Mythic 1,900, Legendary 3,800) ([Game Developer](https://gamedeveloper.com/business/supercell-pulls-loot-boxes-from-brawl-stars-in-favor-of-deterministic-rewards-), [MobileMatters](https://mobilematters.gg/brawl-stars/starr-road-explained), [Lootbar guide](https://lootbar.gg/blog/en/brawl-stars-star-road-guide.html)). Random rewards came back as free **Starr Drops** (1st/4th/9th win of the day, cannot be bought) ([ClutchPoints](https://clutchpoints.com/gaming/brawl-stars-starr-drops-explained)). | Power levels plus coins; Hypercharges cost 5,000 coins, an end-game sink that dried up the coin economy ([Deconstructor of Fun](https://www.deconstructoroffun.com/blog/2024/2/11/brawl-stars-to-the-moon)). | Super meter, charged by landing hits | Pick-your-target unlocks are seen as fair. Removing randomness completely cost about 14% revenue over 5 months ([DoF](https://www.deconstructoroffun.com/blog/why-removing-loot-boxes-in-brawlstars-failed)). So keep **free** randomness and make **paid** purchases deterministic. |
| **Clash Royale** | Chests and shop | Card levels; the level cap and paid Evolutions drew strong pay-to-win anger ([Sportskeeda](https://www.sportskeeda.com/esports/why-clash-royale-s-card-evolution-update-called-pay-to-win), [PiunikaWeb](https://piunikaweb.com/2023/06/20/clash-royale-100-cost-to-unlock-evolution-cards-heavily-berated/)) | Champion abilities cost elixir and had cooldowns. In 2026 Supercell moved them to **single-use**, saying cooldowns did not add enough gameplay to justify their complexity ([Supercell](https://supercell.com/en/games/clashroyale/blog/news/august-balance-changes-26/), [jeu.video summary](https://jeu.video/en/article/clash-royale-august-balance-changes-spirits-abilities)) | **Tournament Standard** levels (fixed levels in challenges) are the strongest answer to "pay-to-win" ([fan wiki](https://clashroyale.fandom.com/wiki/Cards), [TrophyCoach](https://trophycoach.com/guides/is-clash-royale-pay-to-win)). Copy this for Daily Tomb and duels. Keep the charge rule simple. |
| **Archero** | Hero shards from soulstones (Desert Ghost event) or gem boxes; some heroes only for money ([TouchTapPlay](https://www.touchtapplay.com/how-to-get-and-use-hero-shards-in-archero/), [Android Authority](https://www.androidauthority.com/archero-guide-heroes-abilities-1086651)) | Star-ups cost 10/20/40/80/150 shards ([AllClash](https://www.allclash.com/archero-hero-evolution-guide-strategy-total-needed-to-max/)) | Passive stats plus a skill | Random shards for heroes you do not own feel bad ("months" to get 50 shards). **Avoid random shards.** |
| **Puzzle & Dragons** | Paid egg machine (gacha) | Skill-ups shorten the active skill's cooldown ([Wikipedia](https://en.wikipedia.org/wiki/Puzzle_%26_Dragons), [JojoWiki](https://jojowiki.com/Puzzle_and_Dragons)) | Active skill on an N-turn cooldown, plus leader passives | The puzzle-game model is "charge meter + upgrades shorten the charge." That is the right upgrade axis for us: it speeds things up without raising the power ceiling. |
| **Marvel Snap** | No packs; upgrading cards raises Collection Level, which unlocks cards. Late pools are random, and new cards are hard to get without paying ([PC Gamer](https://pcgamer.com/the-state-of-marvel-snap-in-2023-super-quick-card-battles-super-slow-progression), [Marvel Snap Zone](https://marvelsnapzone.com/marvel-snap-progression-guide/)) | Upgrades are **cosmetic** but feed progression | n/a | Ties cosmetic spending to progress. Revenue comes mainly from cosmetics and the season pass ([Axios](https://www.axios.com/2022/11/10/marvel-snap-ben-brode-interview)). DoF's criticism: limited spending depth ([DoF](https://www.deconstructoroffun.com/blog/2023/5/23/marvel-snap-the-definitive-deconstruction)). |
| **Royal Match** | Boosters unlock with level progress; all revenue goes through coins, mainly the out-of-moves continue ([Naavik](https://naavik.co/deep-dives/royal-match/), [Naavik digest](https://naavik.co/digest/puzzle-games-go-super/)) | none | Pre-level boosters plus in-level power-ups | In a puzzle game, the monetisation moment is **failure** (continue / extra moves), not the collection. |
| **Hearthstone** | Packs with duplicate protection based on everything ever received ([wiki](https://hearthstone.wiki.gg/wiki/Duplicate_protection)) | Crafting with dust | n/a | If anything random is added later, it needs duplicate protection. |

Power creep: making each new hero stronger than the last makes old heroes obsolete. Write-ups on
hero-collector design recommend new heroes that bring **new tools / different strategies** rather than
bigger numbers ([Fateless podcast notes](https://hellhades.com/godforge/news/power-creep-in-godforge/),
[same](https://hellhades.com/godforge/news/balancing-champions-in-godforge-and-beyond/)).

### 1.2 Design principles (proposal)

1. **Rarity means how unusual or flashy a power is, not how strong.** Every hero should be able to
   clear every level. Balance comes from charge cost: stronger powers need more charge.
2. **Heroes are bought deterministically, never randomly.** You pick the hero you want and see its
   price. Random rewards are allowed only in free, earned chests that never contain a hero outright
   (at most hero tokens), and never in anything bought with money or gems. This also covers the legal
   section (2.7).
3. **Money speeds things up but does not raise the ceiling.** The power ceiling between hero level 1
   and level 5 is small: about 20% faster charge plus one perk. Upgrades need **hero XP that only comes
   from playing that hero**, so they cannot be bought outright.
4. **Competitive modes are normalised** (section 1.6). Pay-to-win anger comes from leaderboards and
   PvP, not from the single-player campaign.
5. **One charge rule for everyone.** The meter fills from marbles **the player pops**: +1 per marble,
   +50% for chain or combo pops. When it is full, tap the hero. Clash Royale's 2026 change shows that
   extra cooldown layers are not worth the complexity. The meter is per level and resets when a level
   starts. There is no stored charge between levels, so nothing gets hoarded for leaderboards.
   Charging through skill rewards good play, which fits a skill game.

### 1.3 The 20 heroes (proposal)

Charge = marbles popped to fill the meter at hero level 1. A typical mid-campaign level pops about
150-250 marbles, so a 40-charge hero fires about 4-5 times per level and an 80-charge hero about twice.
These are first guesses; tune them with the playtest bot (`docs/RESEARCH.md`).

| # | Hero | Rarity | Power | Charge (L1) | L3 perk | Unlocked by |
|---|---|---|---|---|---|---|
| 1 | Frog | Common | **Colour pick**: the next marble becomes the colour you tap | 40 | Also recolours the following marble | Free (starter) |
| 2 | Owl | Common | **Foresight**: shows the next 3 marbles for 20 s | 30 | Shows 4, lasts 30 s | Finish chapter 1 |
| 3 | Turtle | Common | **Slowdown**: chain moves at 50% for 6 s | 45 | 8 s | Finish chapter 2 |
| 4 | Hummingbird | Common | **Rapid fire**: 2x projectile speed and reload for 6 s | 35 | 8 s | 1,500 coins |
| 5 | Bat | Common | **Echo**: bank-shot aim line for 15 s | 30 | 25 s | 1,500 coins |
| 6 | Squirrel | Rare | **Stash**: opens a hold slot; keep one marble and swap it in later in the level | 35 | Slot holds 2 | Finish chapter 3 |
| 7 | Chameleon | Rare | **Wildcard**: the next shot matches any colour | 50 | Wildcard also bridges a gap | Starter pack or 400 tokens or 4,000 coins |
| 8 | Beaver | Rare | **Dam**: chain stops completely for 4 s | 55 | 5 s | 400 tokens or 4,000 coins |
| 9 | Mole | Rare | **Tunnel**: the shot passes through the first marble and lands behind it | 40 | Passes through 2 | 400 tokens or 4,000 coins |
| 10 | Fox | Rare | **Pickpocket**: grabs every coin on the path, +25% level coin reward (economy power, no score effect) | 40 | +40% | Achievement "Collect 1,000 path coins" |
| 11 | Scarab | Rare | **Bomb marble**: radius-2 explosion | 55 | Radius 3 | 400 tokens or 4,000 coins |
| 12 | Octopus | Epic | **Double shot**: the next 3 shots fire current + next marble in a V | 60 | 4 shots | Finish chapter 5 |
| 13 | Crocodile | Epic | **Chomp**: eats the 6 marbles nearest the skull | 65 | 8 marbles | 1,000 tokens or 140 gems |
| 14 | Elephant | Epic | **Trumpet**: pushes the chain back 6 marble lengths | 60 | 9 lengths | 1,000 tokens or 140 gems |
| 15 | Eagle | Epic | **Dive**: lightning down the aim line pops everything it crosses | 70 | Also pops same-colour neighbours | 1,000 tokens or 140 gems |
| 16 | Peacock | Epic | **Colour purge**: pops every marble of the tapped colour within 15 marbles of the front | 75 | Within 20 | 1,000 tokens or 140 gems |
| 17 | Cat (Bastet) | Epic | **Nine lives**: passive; once per level, when the chain reaches the skull it is pushed back instead of failing. Never charges. | n/a | Also slows the chain 3 s after triggering | Achievement "Daily Tomb 30 days" |
| 18 | Phoenix | Legendary | **Fire shot**: burns 3 marbles on impact, and the fire spreads to touching marbles of the same colour | 70 | Burns 4 | 2,000 tokens or 300 gems |
| 19 | Anubis | Legendary | **Judgement**: pulls the whole chain back 25% of the track | 80 | 30% | Finish chapter 10 (campaign finale) |
| 20 | Sphinx | Legendary | **Riddle**: the next 5 marbles are coloured to match whatever the aim line touches | 80 | 6 marbles | 2,000 tokens or 300 gems |

Split: 5 Common, 6 Rare, 6 Epic, 3 Legendary. **9 of 20 come free from campaign and achievements**,
including one Legendary (Anubis). A player who never pays still owns a full working set.

Notes:
- **Cat (Bastet)** is a revive, which is the most pay-to-win-looking effect. It is earned only by
  play (Tomb streak) and is **disabled in every competitive mode**.
- **Fox** changes coins, not score. Gate the coin bonus at +25/40% so it cannot become a farming
  must-have (or apply it only to the level reward, not the rewarded-ad double).
- Abilities that overlap the shop boosters (`aimLine`, `startBomb`, `extraLife`) are intentional:
  boosters are one-off consumables (coin sink), heroes are permanent (collection goal).
- **Hero trial**: any locked hero can be played for one level after a rewarded ad. This is the main
  showcase and the conversion funnel (proposal).

### 1.4 Upgrades (proposal)

| Level | Hero XP needed (total) | Coins | Effect |
|---|---|---|---|
| 1 | - | - | Base |
| 2 | 50 | 300 | -10% charge |
| 3 | 200 | 800 | Perk (table above) |
| 4 | 600 | 2,000 | -10% charge more (-20% total) |
| 5 | 1,600 | 5,000 | Cosmetic aura + title; no power gain |

- Hero XP: +10 per level played with that hero, +5 per power use, x2 on the first clear of a level.
  L5 takes roughly 80-120 levels played with that hero. It is a mastery goal, not a paywall.
- **Gems cannot buy hero XP.** Coins can be bought indirectly through gem packs, but XP is the gate.
- Total coin cost per hero is 8,100, about 160,000 for all 20. That is the long-term coin sink that
  the current economy lacks (section 2.2).

### 1.5 Duplicates

There are no duplicates, because nothing random gives a hero. If a free chest drops tokens after the
player owns every hero, the tokens convert to coins at 1 token = 5 coins.

### 1.6 Powers, stars and leaderboards (proposal)

| Mode | Heroes | Boosters / continue | Leaderboard |
|---|---|---|---|
| Campaign | Any owned hero, real level | Allowed | Stars only. Optional per-level friend scores show a hero badge. |
| **Daily Tomb** | **Hero of the Day**: everyone uses the same hero at **Standard Level 3**, owned or not | **No** boosters, **no** continue or revive, Cat disabled | One global board plus friends board |
| **Ghost duels** | Each player picks a hero; both are normalised to **Standard Level 3** | No boosters, no continue | Duel rating (Elo-lite) |
| Weekly challenge | Fixed by the challenge (e.g. "no hero", "Turtle week") | No | Weekly board |

Why not one leaderboard per hero: 20 heroes split a small player base into 20 mostly empty boards. A
single board with a hero badge per entry, plus a rotating **Hero spotlight** week, gives the same
"best Phoenix player" status without the split.

Hero of the Day doubles as a free **try before you buy**, much as Royal Match rotates boosters through
events. The Standard Level idea is the Clash Royale Tournament Standard rule.

---

## 2. Economy

### 2.1 Faucets and sinks: the theory in one paragraph

An economy is currencies, faucets (sources), sinks and converters. Soft currency comes from play and
pays for routine spending; hard currency is scarce, tied to money, and gates premium items. Its main
job is to buy more soft currency than faucets give. The key design number is the hard-to-soft
exchange rate ([Unity economy guide](https://unity.com/resources/game-economy-design-guide)). Inflation
happens when faucets outgrow sinks, and events that inject currency without matching sinks cause
spikes that outlast the event ([Unity part 2](https://unity.com/how-to/building-in-game-economy-guide-part-2),
[Game Developer: currency types](https://www.gamedeveloper.com/business/types-of-game-currencies-in-mobile-free-to-play)).

### 2.2 Diagnosis of the current economy

- **Coin faucet grows with level** (`10 + 2L`): about 12 coins at level 1, about 210 at level 100.
- **Coin sinks are flat**: boosters 40-80 and skins up to 3,000. After level ~50 a player earns
  ~1,000+/day and has nothing to spend it on. That is the classic late-game inflation.
- **Fix:** hero unlocks (1,500-4,000 coins), hero upgrades (8,100 per hero), and booster prices that
  are a modest share of income. Do not raise booster prices by chapter; players see that as a trick.
- **Gems**: about 300 over the whole campaign is a sensible scarcity level. Keep it, and add a
  steady post-campaign trickle (Tomb, pass).

### 2.3 Currencies (proposal)

| Currency | Bought with money? | Earned from | Spent on |
|---|---|---|---|
| Coins | Indirectly (gems to coins, packs) | Levels, path coins, missions, login, ads | Boosters, common/rare heroes, upgrades, coin skins |
| Gems | Yes (where IAP exists) | Achievements, first 3-stars, day-7 login, Tomb, pass, ads (capped) | Premium skins/marble sets, epic/legendary shortcut, pass premium, gem to coin |
| Hero tokens | **No, never** | Missions, login, Tomb, pass, chapter chests | Rare/epic/legendary heroes |

Hero tokens are earned only, so the EU CPC principles (which cover currencies bought with real money)
do not apply to them ([Linklaters](https://techinsights.linklaters.com/post/102k6t4/game-changer-eu-introduces-consumer-protection-guidance-for-in-game-virtual-curr)).
The CPC principles also discourage multiple layered purchasable currencies, so there is **only one
purchasable currency (gems)**
([CPC key principles PDF](https://esportslegal.news/wp-content/uploads/2025/03/Key-principles-on-in-game-virtual-currencies.pdf)).

### 2.4 Earn rates (proposal, a typical engaged player of ~15-20 min/day)

Assumptions: 2-3 min per level, about 5-6 levels per day, 3 missions/day (current pool pays 25-70
each plus a 50 bonus), current login calendar (15-100, average about 40), rewarded "double coins" on
about 3 levels/day.

| Phase | Levels/day | Level coins | Missions + bonus | Login | Ads (2x) | **Coins/day** | Tokens/day | Gems/day |
|---|---|---|---|---|---|---|---|---|
| Days 1-3 (levels 1-20) | 6 | ~240 | ~170 | ~40 | ~120 | **~570** | ~30 | ~4 (many first 3-stars and achievements) |
| Days 4-14 (levels 20-60) | 5 | ~500 | ~170 | ~40 | ~250 | **~960** | ~40 | ~3 |
| Days 15-30 (levels 60-100) | 4 | ~750 | ~170 | ~40 | ~300 | **~1,260** | ~40 | ~2.5 |
| Post-campaign (replays at 50%, Tomb, duels) | - | ~400 | ~170 | ~40 | ~200 | **~810** | ~55 (Tomb +15) | ~2 (Tomb 1 + pass) |

Token sources: each mission +10, all missions +10, login day 7 +50, Daily Tomb +15 (plus 10 for top
25%), chapter chest +100, free pass track about 300/season.

### 2.5 Prices and time-to-earn (proposal)

| Item | Price | F2P time at the rates above |
|---|---|---|
| Booster (aim line / bomb / extra life) | 40 / 60 / 80 coins (unchanged) | minutes |
| Common hero | 1,500 coins | ~2 days |
| Rare hero | 4,000 coins **or** 400 tokens | ~4 days (coins) / ~10 days (tokens) |
| Epic hero | 1,000 tokens **or** 140 gems | ~3-4 weeks |
| Legendary hero | 2,000 tokens **or** 300 gems | **~6-7 weeks, about 12-15 play-hours** |
| Full upgrade of one hero | 8,100 coins + hero XP | ~2 weeks of coins, but XP takes longer |
| Premium skin / marble set | 10-60 gems (unchanged) | 1-3 weeks |
| Season pass premium | 180 gems **or** $3.99 | a season's free gems almost cover it (see 2.8) |
| Gem to coin | 10 gems = 600 coins; 50 = 3,500; 140 = 11,000 | - |

"Hours to legendary" benchmark: Brawl Stars Legendary at 3,800 credits. Community guides describe
weeks to months of play, so 6-7 weeks for a legendary here is in the same range and less grindy than
Archero's "months for 50 random shards." The campaign legendary (Anubis, at chapter 10) means nobody
has to wait for the first one.

### 2.6 Gem packs and offers (only where IAP is available)

Top-grossing games use 6-8 price tiers from $0.99 to $99.99
([Unity IAP guide](https://unity.com/resources/in-app-purchases-guide)). An old but widely quoted W3i
study found about 47% of revenue from $9.99-$19.99 purchases and only about 6% from $0.99-$1.99
([PocketGamer.biz](https://www.pocketgamer.biz/news/47089/hey-big-spender-47-of-mobile-game-iap-revenue-comes-from-10-20-transactions/)).
For a casual web puzzle game, stop at $19.99 at launch.

| Pack | Price | Gems | Bonus | Note |
|---|---|---|---|---|
| Handful | $0.99 | 25 | - | |
| Pouch | $4.99 | **140** | +12% | = one Epic exactly |
| Chest | $9.99 | **300** | +20% | = one Legendary exactly |
| Vault | $19.99 | 650 | +30% | |

The pack sizes match the hero prices on purpose. The CPC principles ask sellers not to force players
to buy more currency than they need, and to **show the real-money price** of items priced in
purchasable currency ([Reed Smith Q&A](https://www.reedsmith.com/articles/qas-on-the-eu-consumer-protection-authorities-joint-guidance-paper/),
[Bird & Bird](https://www.twobirds.com/en/insights/2025/european-move-towards-protecting-users-from-harmful-practices-in-video-games-eu-consumer-protection)).
**Proposal:** each gem price shows an approximate euro value beside it (e.g. "300 gems ~ EUR 9.99")
in IAP builds.

**Starter pack** (one-time): Chameleon + 100 gems + 1,000 coins + 3 of each booster, $1.99, roughly
8x value. Google's guidance: show it after 3-5 sessions and keep it up for 3-5 days; churn drops
sharply after the first purchase whatever the amount
([Android Developers](https://android-developers.googleblog.com/2016/08/5-tips-to-help-you-improve-game-as-a-service-monetization.html)).
Deconstructor of Fun argues most designers **underprice** starter packs, so A/B test a $4.99 variant
with more content ([DoF](https://www.deconstructoroffun.com/blog/2024/4/8/free-to-play-starter-pack-pricing-when-conversion-is-king-we-may-price-too-low)).
Starter packs typically give 5-10x standard value ([Unity](https://unity.com/resources/in-app-purchases-guide)).
Use a **plain** countdown with no fake urgency.

### 2.7 Rewarded ads (portals: the main revenue)

Placements that work in puzzle games are reward multipliers (most popular), revive/continue, extra
lives, and free currency in the shop
([Unity: top 5 puzzle placements](https://unity.com/blog/top-5-rewarded-video-placements-to-boost-puzzle-game-revenue),
[Unity: 10 lessons from meta match-3](https://unity.com/blog/rewarded-video-monetization-lessons-from-meta-match-3-games)).
Under 1.8% of DAU make in-app purchases, so ads monetise everyone else
([PocketGamer.biz](https://www.pocketgamer.biz/ironsources-anna-popereko-rewarded-video-tips-for-meta-match-3-games)).
Raising the daily cap on one placement gave +37% ARPDAU in a Unity case study
([LBC Studios](https://unity.com/resources/lbc-studios)), but that is vendor data.

On retention, an independent Soomla match-3 study found that **doubling ad exposure had negligible
retention impact**. "Ad watchers retain better" is mostly selection bias
([GameAnalytics](https://gameanalytics.com/?p=5278)). Vendor claims of 3x retention
([AdMob/Netmarble](https://admob.google.co.in/home/resources/hardcore-gaming-publisher-netmarble-triples-user-retention-with-admob-rewarded-video-ads/))
are correlation, not cause.

Placements (proposal):

| Placement | Reward | Cap/day | Allowed in competitive modes? |
|---|---|---|---|
| Double level coins (exists) | 2x | 6 | n/a |
| Continue after failing (exists) | pull back 9 marbles | 1 per level | **No** |
| Free daily shop chest | 100-300 coins or 10-30 tokens | 1 | n/a |
| Hero trial | one level with a locked hero | 3 | No |
| Gems | 2 gems | 2 (max ~60 gems/month) | n/a |
| Refill lives (if lives are added) | +1 life | 5 | n/a |

Total cap about 15 rewarded ads/day. Keep the rule already in `balance.ts`: no interstitial after a
loss.

### 2.8 Season pass for a small game (proposal)

Battle passes are in about 60-66% of top-grossing mobile games and are known to convert
**low-spending players** especially well
([GameRefinery via PocketGamer.biz](https://www.pocketgamer.biz/gamerefinery-battle-pass-implementation-in-top-grossing-mobile-games/),
[GameRefinery](https://www.gamerefinery.com/whats-the-big-deal-with-battle-pass/)).
Marvel Snap built its monetisation on the pass plus cosmetics.

- 28-day season, 30 tiers. XP from missions (each about 1 tier), Daily Tomb, duels. A daily player
  finishes in about 22-25 days, so missing a few days is fine.
- **Free track:** coins, tokens (~300), 30 gems, 1 marble set.
- **Premium (180 gems or $3.99):** exclusive themed marble set and a hero skin, +400 tokens, +100
  gems (so a pass buys part of the next one, the "pass pays for itself" pattern), animated frame.
- **Never** a hero power that only the pass gives. Pass-exclusive **cosmetics** are fine; heroes
  added via the pass become token-buyable in the next season.
- Buyable with earned gems, so it also works on portals without IAP: about 2.5 gems/day x 28 + 30
  free + ads covers 180 gems, so an active F2P player can afford every other season.
- One person can build one season a month: content = 1 marble set + 1 skin + a theme tag for
  weekly challenges.

### 2.9 Loot boxes and the law (EU, Turkey, Russia, platforms)

**Recommendation: no paid random items.** Free chests (chapter rewards, free daily chest) may be
random, but they contain only coins, tokens and boosters, never heroes, and their odds are shown
anyway (cheap, and builds trust).

| Jurisdiction | Status (as of late 2026 search results; check primary texts before launch) |
|---|---|
| **Platforms** | Apple guideline 3.1.1 (since Dec 2017) and Google Play require **disclosing odds before purchase** for randomised paid items ([PC Gamer](https://www.pcgamer.com/apple-now-requires-app-store-games-to-disclose-loot-box-odds/), [Fenwick on Google Play](https://fenwick.com/insights/publications/google-play-now-requires-disclosure-of-loot-box-odds)). |
| **Belgium** | 2018 Gaming Commission: paid loot boxes = games of chance; publishers removed or changed them ([CMS](https://cms.law/en/gbr/legal-updates/direction-of-travel-for-loot-boxes-in-the-eu)). |
| **Netherlands** | Sources conflict (ban vs. not yet illegal). The Dutch minister is pushing an EU-wide ban ([PC Gamer](https://pcgamer.com/the-netherlands-moves-toward-an-outright-loot-box-ban), [GamblingNews](https://www.gamblingnews.com/news/dutch-minister-pushes-for-eu-wide-loot-box-ban-to-shield-consumers/)). |
| **EU** | CPC **Key Principles on in-game virtual currencies** (21 March 2025, non-binding but enforced against Star Stable): show real-money prices, do not obscure costs, do not force surplus currency ([Linklaters](https://techinsights.linklaters.com/post/102k6t4/game-changer-eu-introduces-consumer-protection-guidance-for-in-game-virtual-curr)). The proposed **Digital Fairness Act** targets paid loot boxes and pay-to-win for minors ([FocusGN](https://focusgn.com/eu-digital-fairness-act-loot-boxes-gambling), [Fieldfisher](https://www.fieldfisher.com/en/services/technology-and-data/technology-law-blog/consumer-protection-approach-to-tackle-loot-boxes)). |
| **Brazil** | Law 15.211/2025 bans paid loot boxes in games accessible to minors, effective March 2026 ([PC Gamer](https://www.pcgamer.com/gaming-industry/brazils-president-has-signed-a-ban-on-selling-loot-boxes-to-minors-as-part-of-a-larger-online-child-safety-law)). Relevant because portals are global. |
| **Turkey** | No loot-box-specific law; gambling = "games for gain where profit and loss depend on luck" (TCK art. 228), and cash-out is the key test ([Norton Rose Fulbright](https://nortonrosefulbright.com/en/inside-turkey/blog/2022/10/the-turkish-technology-ecosystem-loot-box-mechanics)). New **digital game platform rules** amending Law 5651 were published in 2026 and take effect 1 Nov 2026, with stricter follow-ups being discussed ([CMS](https://cms.law/en/tur/legal-updates/tuerkiye-s-amends-internet-law-with-new-framework-for-digital-game-platforms-and-enhanced-obligations-for-social-network-providers), [Chambers 2026](https://chambers.com/practice-guides/guides/gaming-law-2026/turkey/law-and-practice), [Gürkaynak PDF](https://www.gurkaynak.av.tr/Content/dosya/3969/a-new-era-for-children-and-gaming-in-turkey-understanding-law-no-5651-s-2026-am.pdf)). Sources differ on the law's number, so verify. Children's protection is the focus. |
| **Russia** | No enacted ban found. Proposals: limits on loot box sales to children (April 2026), warning labels, payment self-exclusion, game distribution certificates ([WN Hub](https://wnhub.io/news/legal/item-52524), [Meduza](https://meduza.io/en/news/2026/11/23/russia-again-proposes-requiring-distribution-certificates-for-video-games-kommersant-reports), [CasinoBeats](https://casinobeats.com/?p=251219)). |

If a paid random item is ever added: show odds before purchase, use Hearthstone-style duplicate
protection, add a hard pity (guaranteed result within N opens, typically 50-100 in gacha; for us
<= 10) ([pity overview](https://plarium.com/en/glossary/pity-system/)), and geo-disable in Belgium and
for minors in Brazil. Simpler and safer: **don't add one.**

---

## 3. Live-ops

### 3.1 What the evidence says (and doesn't)

- **Leaderboards / leagues:** Duolingo says leaderboards alone raised time spent by about 20%
  ([TechCrunch](https://techcrunch.com/?p=2145036)). Format: weekly league of ~30 random users, top
  ones promoted ([DoF Duolingo](https://duolingo.deconstructoroffun.com/mechanics/leagues)).
- **Shared daily seed:** Spelunky's Daily Challenge (one seed for everyone, one attempt, a board per
  day) is the reference design ([Game Developer](https://gamedeveloper.com/design/the-understated-genius-of-the-i-spelunky-i-daily-challenge),
  [Game Developer: daily runs](https://gamedeveloper.com/design/the-24-hour-ticket-examining-daily-runs-)).
  Dead Cells adds unlimited practice before the one scored run. Wordle shows why it spreads: same
  puzzle for everyone, **spoiler-free shareable result**, one per day
  ([NPR](https://www.npr.org/2022/01/12/1071840091), [Dan Meyer](https://danmeyer.substack.com/p/why-wordle-works-according-to-desmos)).
- **Puzzle tournaments:** Royal Match runs **King's Cup** (2-day, 50-player) and **Lightning Rush**
  (1-hour, use the most power-ups; lose everything if you fail)
  ([This Week in LiveOps](https://thisweekinliveops.substack.com/p/this-week-in-liveops-royal-matchs),
  [Sensor Tower](https://sensortower.com/blog/what-royal-matchs-calendar-teaches-about-live-ops-in-2026)).
- **Async PvP / ghosts:** Trackmania is built on asynchronous human-vs-human competition
  ([GIGA](https://www.giga.de/artikel/mario-kart-8-deluxe-wir-zeigen-euch-einen-genialen-versteckten-spielmodus/),
  [Soren Johnson on asynchronicity](https://www.gamedeveloper.com/game-platforms/analysis-asynchronicity-in-game-design)).
  Leaderboards and PvP are named as mid-term retention levers
  ([ironSource framework](https://medium.com/ironsource-levelup/retention-framework-keep-your-players-forever-43fa60298abf)).
  **I found no published number for retention lift from ghost races or async duels.** Measure it
  yourself with a holdout group.
- **Cadence:** 48-72 h tournaments and weekly quests are common recommendations
  ([Game Growth Advisor](https://gamegrowthadvisor.com/blog/2026-03-17-mobile-game-retention-strategies-2026/)).
  For small teams, promising weekly hand-made events is a known way to kill live-ops; plan a
  3-month calendar with buffer weeks
  ([gamineai](https://gamineai.com/courses/monetize-your-indie-game/lessons/lesson-7-design-your-live-ops-roadmap-and-content-calendar)).
  Don't invest in live-ops before the game shows it can hold players
  ([Game Developer](https://gamedeveloper.com/business/updating-your-games-after-production-general-tips-for-games-as-a-service-for-indie-games)).

### 3.2 Minimal viable live-ops for one developer (proposal)

Rule: **everything is generated from the date by code.** Nothing needs to be hand-made weekly. The
existing seeded mission generator (`src/core/missions.ts`) already works this way.

| Layer | Cadence | Content needed | Build order |
|---|---|---|---|
| **Daily Tomb** | daily, seed = date (UTC) | none: seeded path/colours from the level generator, Hero of the Day from a rotation | **1** |
| Shareable result | daily | none: emoji line like "Tomb #212, 3 stars, 1.2M, Phoenix" | 1 |
| Weekly challenge | weekly, seed = ISO week | a pool of ~12 modifiers (fast chain, +1 colour, mirrored track, no swap, one-hero-only, no heroes, etc.) | 2 |
| Tomb League | weekly | none: 30-player buckets by summed Tomb scores, top 5 promote / bottom 5 relegate, 5 tiers | 3 |
| **Ghost duels** | always on | none: friend link; both players play the same seed, opponent shown as a translucent frog replaying their shot log | 4 |
| Weekend rush | Sat-Sun | none: 2x tokens, or "most combos" 1-hour Lightning-style race | 2 |
| Season | 28 days | 1 marble set + 1 skin + theme name | 5 |

Daily Tomb rules:
- Unlimited practice runs (no reward), **one ranked run** per day. This combines Spelunky and Dead
  Cells and suits casual web players better than a single attempt with no practice.
- Hero of the Day at Standard Level 3; no boosters, no continue.
- Rewards: 15 tokens + 1 gem for finishing, +10 tokens for the top 25%, a streak counter (Cat at 30
  days).
- The server validates: clients send seed + shot log, and the server replays it deterministically
  (server mode in `src/net/server.ts` already makes the server authoritative for the profile). This
  same replay log is the ghost for duels, so **build the deterministic replay once and get both
  features.**

Duels:
- Asynchronous: A plays a seed and sends a link; B plays the same seed with A's ghost visible. Best
  score wins. Both heroes are normalised to Standard Level.
- Rewards are small (10 tokens per win, 5/day cap) so the mode is not farmed against alt accounts.
- Elo-lite rating only among friends at launch; global matchmaking later if there are enough players.

Measure: D1/D7/D30 retention and daily sessions for players who touched Tomb/duels vs. a 10% holdout
that never sees them in the menu for the first 2 weeks. Ad and analytics vendors' correlational claims
are not good enough (see the Soomla study above).

---

## 4. Starter economy table (proposal, one place)

### Faucets

| Source | Coins | Tokens | Gems |
|---|---|---|---|
| Level clear (exists) | 10 + 2 x level | - | - |
| Path coin pickup (exists) | 1 each | - | - |
| First 3-star clear (exists) | - | - | 1 |
| Replay of a cleared level | 50% of clear | - | - |
| Daily mission (exists) | 25-70 | 10 | - |
| All 3 missions (exists) | 50 | 10 | 1 |
| Login day 1-6 / day 7 (exists) | 15-50 / 100 | - / 50 | - / 5 |
| Achievement (exists) | - | - | 1 (big ones 5) |
| Chapter complete (10 chapters) | 500 | 100 | 5 (+ hero on ch 1/2/3/5/10) |
| Daily Tomb finish / top 25% | 100 | 15 / +10 | 1 |
| Tomb League promote | 300 | 50 | 5 |
| Duel win (cap 5/day) | 30 | 10 | - |
| Season pass free / premium (per season) | ~3,000 / +3,000 | 300 / +400 | 30 / +100 |
| Rewarded: double coins / chest / gems | 2x / 100-300 | 10-30 | 2 (cap 2/day) |

### Sinks

| Sink | Price |
|---|---|
| Boosters (exists) | 40 / 60 / 80 coins |
| Coin frog skins (exists) | 200-3,000 coins |
| Premium frogs / marble sets (exists) | 10-60 gems |
| Common hero | 1,500 coins |
| Rare hero | 4,000 coins or 400 tokens |
| Epic hero | 1,000 tokens or 140 gems |
| Legendary hero | 2,000 tokens or 300 gems |
| Hero upgrade L2/L3/L4/L5 | 300 / 800 / 2,000 / 5,000 coins (+ hero XP from play) |
| Season pass premium | 180 gems or $3.99 |
| Gem to coins | 10 to 600; 50 to 3,500; 140 to 11,000 |

### Targets to check with the playtest bot and analytics

| Metric | Target |
|---|---|
| First hero bought with coins | day 2-3 |
| Heroes owned by a daily F2P player at day 30 | 8-10 |
| F2P days to the first purchased Legendary | 40-50 |
| Coins on hand, median, day 30 | < 3 days of income (if higher, sinks are too weak) |
| Gems on hand, median | 50-200 (enough to feel rich, less than a Legendary) |
| Share of Daily Tomb top 100 using a gem-bought hero | irrelevant by design (Hero of the Day) |

---

## 5. Key recommendations (short)

1. Heroes are **sidegrades with skill-based charge**. Rarity = novelty, not strength. 9/20 free
   through campaign and achievements, including Anubis as the campaign finale.
2. **Pick-your-hero, deterministic unlocks**: coins for common/rare, earned-only tokens for all, gems
   as a shortcut. No paid randomness anywhere, which keeps the game clear of loot-box law in the EU,
   Brazil, Turkey and Russia.
3. Upgrades need **hero XP from play**, cap at about +20% charge + one perk, and act as the late-game
   coin sink the current economy lacks.
4. **Daily Tomb and duels use Hero of the Day / Standard Level 3, no boosters, no continue.** One
   leaderboard with hero badges, not 20 split boards.
5. Portals first: the economy must work on **rewarded ads + earned gems**. Gem packs (25/140/300/650
   at $0.99/4.99/9.99/19.99) sized to match hero prices, with real-money price shown, only where IAP
   exists.
6. Build **deterministic replay** once: it gives server-validated Tomb scores and duel ghosts. Then
   add the weekly modifier, the league, and a monthly cosmetic season pass. Everything else is
   generated from the date, so live-ops cost stays near zero.
