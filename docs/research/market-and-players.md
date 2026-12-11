# Market and players: reviews, distribution, marketing, regions

Research date: 2026-12-11. Scope: what players say about Zuma-like games,
where a Phaser web game can be distributed, how to get players, and the
TR/AZ/RU markets. General competitor mechanics and F2P motivation theory
are covered elsewhere (see `docs/RESEARCH.md`).

Sources are linked inline. Figures from vendors, marketing pages or
secondary summaries are marked *(secondary)*. Where the sources disagree,
both values are given.

---

## 1. Player review mining (Zuma-likes)

### 1.1 Top complaints (most frequent first)

| # | Complaint | Evidence |
|---|-----------|----------|
| 1 | **Ads: too often and too long, after every level** | Marble Mission: "these are ridiculously long, some lasting more than a minute"; "Ads appear after every level" ([App Store UK](https://apps.apple.com/gb/app/marble-mission/id1380019068)). Marble Puzzle Shoot: "Way too many ads, you spend more time watching ads than actually playing the game"; ads also pause the player's own music ([GameBrain summary](https://gamebrain.co/game/marble-puzzle-shoot)). Marble Master: "so many ads every time I start a new level" ([App Store](https://apps.apple.com/us/app/id1573755134)). |
| 2 | **Paid "remove ads" that still shows ads** | Marble Master and Izumas reviewers paid for ad removal and still saw ads ([search summary of App Store listings](https://apps.apple.com/ca/app/izumas/id436310102), [Marble Master](https://apps.apple.com/us/app/id1573755134)). |
| 3 | **Difficulty walls that push you to pay ("rigged", pay-to-win)** | Marble Master: "they made it impossible to pass the hard levels without buying coins" ([App Store](https://apps.apple.com/us/app/id1573755134)). Woka Woka: "they don't follow a consistent upward slope in difficulty" and many levels unwinnable without power-ups ([App Store](https://apps.apple.com/us/app/id1081008476?l=en-us)); users call it "rigged", hard levels every ~4 levels ([JustUseApp reviews](https://justuseapp.com/en/app/1081008476/marble-woka-woka-blast-mania/reviews)). Marble Puzzle Shoot: "difficulty spikes that can become unfair" ([GameBrain](https://gamebrain.co/game/marble-puzzle-shoot)). Even the original Zuma Deluxe: top complaint on Steam is "High difficulty in later levels" (38 mentions) and "Frustration and mental strain" (17) ([Vaporlens](https://vaporlens.app/app/3330/zuma_deluxe)). |
| 4 | **Feeling that the game controls the next ball** | Marble Master: "I consider it cheating since the game controls the balls"; dev replied that shootable balls always match chain colours ([App Store](https://apps.apple.com/us/app/id1573755134)). |
| 5 | **Bugs, freezes, crashes at high levels** | "Tons of glitches starting at level 208 make the game literally unplayable" ([GameBrain](https://gamebrain.co/game/marble-puzzle-shoot)); Woka Woka "the ball is not coming out for me to shoot" ([App Store](https://apps.apple.com/us/app/id1081008476?l=en-us)); Marble Mission start-button loop ([App Store UK](https://apps.apple.com/gb/app/marble-mission/id1380019068)). Zuma Deluxe: "Technical issues and bugs" 21 mentions ([Vaporlens](https://vaporlens.app/app/3330/zuma_deluxe)). |
| 6 | **Colour readability** | Woka Woka: "they have made the red balls so close in color to the orange balls that you can't tell the difference"; tutorial text vanishes too fast ([App Store](https://apps.apple.com/us/app/id1081008476?l=en-us)). |
| 7 | **Broken rewarded ads / daily rewards** | Woka Woka: "The watching a video to get an extra prize is no longer working" ([App Store](https://apps.apple.com/us/app/id1081008476?l=en-us)). |
| 8 | **Repetitiveness, repetitive music** | Zuma Deluxe: "Repetitive gameplay and content" 23 mentions; repetitive music listed as friction ([Vaporlens](https://vaporlens.app/app/3330/zuma_deluxe)). |
| 9 | **Expensive passes / gimmicks** | Marble Master: monthly pass "too expensive"; pinball and cards called luck-based ([App Store](https://apps.apple.com/us/app/id1573755134)). Store art not matching gameplay ([GameBrain](https://gamebrain.co/game/marble-puzzle-shoot)). |
| 10 | **No choice of aiming style on big phones** | ([GameBrain](https://gamebrain.co/game/marble-puzzle-shoot)). |

### 1.2 Top praises

- **Nostalgia / "like Zuma"**: Zuma Deluxe top positives "Nostalgic and enjoyable" (32) and "Simple yet engaging gameplay" (32) ([Vaporlens](https://vaporlens.app/app/3330/zuma_deluxe)); Steam 95% positive ([SteamDB](https://steamdb.info/app/3330/charts)).
- **Lots of levels**: "HUNDREDS and I mean HUNDREDS of levels!!" (Marble Master, 4.7 from 114K ratings) ([App Store](https://apps.apple.com/us/app/id1573755134)).
- **Skill and aim**: "great fun with simple mechanics that require good aim and decision making!" ([GameBrain](https://gamebrain.co/game/marble-puzzle-shoot)).
- **Addictive even when annoyed**: "Enjoyable and addictive regardless" ([Marble Mission](https://apps.apple.com/gb/app/marble-mission/id1380019068)).
- **Graphics, sound, boss fights**: "Amazing graphics, smooth gameplay", "Great soundtrack", creative boss fights ([GameBrain](https://gamebrain.co/game/marble-puzzle-shoot)); "Great sound design" 13 ([Vaporlens](https://vaporlens.app/app/3330/zuma_deluxe)).
- **Non-intrusive ads are noticed and rewarded**: a 5-star review praised moving ads to a bottom banner instead of interrupting play ([Marble Master](https://apps.apple.com/us/app/id1573755134)).

### 1.3 What this means for us

1. Ad cadence is the #1 rating killer, not ad existence. Never after every level; never over a minute; never during play.
2. A hard level must feel beatable by skill. Show "you were close" data, and give a free fallback (a hero power or a skip after N fails) so it never reads as "rigged".
3. Make the next-ball logic visible and fair (show next ball, allow swap), since players suspect manipulation.
4. Colour-blind-safe palette with shapes or symbols on marbles, checked against red/orange confusion.
5. Test levels 60 to 100 as hard as levels 1 to 10: high-level bugs drive 1-star reviews.

---

## 2. Distribution

### 2.1 Web portals (verified)

| Portal | Key rules | Money | Fit for us |
|---|---|---|---|
| **Poki** | Hand-curated; apply via form, then SDK plus mandatory requirements. 16:9 canvas, desktop+mobile+tablet, <10 s load ("players tend to leave"), localStorage in try/catch, no external requests, no splash or outgoing links. `gameplayStart()` on first input, `gameplayStop()` on any pause or level end, `commercialBreak()` / `rewardedBreak()`; Poki controls ad frequency (no own timers). Reward button needs a 🎬 icon, is not green, and a normal "continue" button of equal or larger size sits next to it. **No IAP, no "remove ads", no secondary currency (gems + coins)**; rewarded video may not gate core play. Static + animated thumbnails ([requirements](https://developers.poki.com/guide/requirements-quality)) | Exclusive deal: revenue share on players Poki brings (direct traffic is yours), default 5 years, web-only exclusivity (app stores and Steam still allowed). Non-exclusive: one-time flat license fee ([deal types](https://developers.poki.com/guide/revenue-deal-types)). Older SDK page said 50/50 on Poki traffic ([sdk.poki.com](https://sdk.poki.com/)) | Biggest Western web reach. Needs a **Poki build flag**: single currency, no shop, no IAP. |
| **CrazyGames** | Basic Launch (no SDK, no ads, shown to a small segment to measure retention, playtime, CTR, conversion to gameplay), then Full Launch (SDK, GameplayStart, mute setting, start directly in gameplay, works with AdBlock, progress linked to CrazyGames account). Initial download ≤50 MB, total ≤250 MB, ≤1,500 files, PEGI 12 ([requirements](https://docs.crazygames.com/requirements/intro/)) | Ad revenue share (percentage not published); IAP possible for selected games via Xsolla. Payout monthly from €100. **No exclusivity**: other platforms do not affect revenue share. "Thousands of games submitted every week" ([FAQ](https://docs.crazygames.com/faq/)) | Easy first launch; Basic Launch is a free retention test. |
| **Yandex Games** | SDK required; `LoadingAPI.ready()` when playable, `GameplayAPI.start/stop`, pause/resume events; ads only via SDK at logical pauses, sound off on focus loss; ≤100 MB uncompressed; guest mode with saved progress, login only via Yandex ID; IAP only via SDK with server-side saves; language auto-detected via SDK; 3–5 working-day moderation; unpublished if rating ≤30 for 3 weeks; no external links; no screenshots as icons ([requirements](https://yandex.com/dev/games/doc/en/concepts/requirements)) | Ads (Yandex Advertising Network) + IAP; Yandex pays the 3% ad fee; payout monthly from 3,000 RUB / $150 / €100; foreign legal entities can join via the Console ([payments](https://yandex.ru/dev/games/doc/ru/payments)) | **The** RU/CIS web channel, and it also serves **yandex.com.tr** and **yandex.az**. Turkish (tr) and Azerbaijani (az) are supported languages; Yandex recommends "Turkish + English" as the minimum set for most traffic ([languages and domains](https://yandex.com.tr/dev/games/doc/tr/concepts/languages-and-domains)). Our tr/az/ru/en set fits exactly. |

Shared rule across all three: each portal requires its own SDK and bans
third-party ads. Build a thin `Platform` adapter (gameplayStart/stop,
interstitial, rewarded, save, language) with one implementation per portal.

### 2.2 Yandex Games: audience facts

- 45M players a month, average playtime over 50 min, 58% women, about 80% over 25, 40% of MAU outside Russia. Playtime split: 50% mobile browser, 40% desktop, about 10% tablet and TV. More than 20,000 games at peak, 5,000 teams, more than 2,000 games with IAP. Ads are still the main revenue, but the IAP share grows every quarter. Yandex advises: publish everywhere instead of signing exclusives, optimise loading, and A/B test icons and covers ([Yandex Games talk at KII Minsk 2025, WN Hub](https://wnhub.io/ru/news/monetization/item-47819)).
- The developer page shows a different split: Russia 60%, age 55+ 38%, and "web hits" earning 1.5M RUB/month (a marketing claim) ([yandex.ru for-developers](https://yandex.ru/project/games/for-developers)).
- An older audience skews toward classic Zuma nostalgia, which fits our game. Weak games get deleted: one developer reports that Yandex removed most of their games ([DTF](https://dtf.ru/indie/4027007-zarabotok-na-yandeks-igry)).

### 2.3 Other web portals

- **GameDistribution**: a non-exclusive syndication network with its own SDK built on Google IMA, and a manual review. The developer share is reportedly 67% of net (GD keeps 33%), with a €100 threshold and payment within 60 days *(secondary, a competitor's blog)* ([Playgama](https://playgama.com/blog/business-faqs/alternatives-to-gamedistribution-for-html5-distribution/)). SDK: [npm](https://www.npmjs.com/package/@gamedistribution.com/html5-sdk), flow described by [Defold](https://defold.com/2021/03/14/Releasing-html5-games-on-Game-Distribution/).
- **VK Play / VK mini-games (RU)**: VK Play peak MAU grew from 12.5M (2024) to 19M (2025). VK's HTML5 "Direct Games" run inside the VK apps; VK has about 92.5M monthly users ([WN Hub](https://wnhub.io/news/other/item-49649), [PocketGamer.biz](https://www.pocketgamer.biz/russian-social-network-vkontakte-launches-mobile-based-html5-platform-direct-games)).
- **Typical outcomes**: the portal model rewards a *catalogue* more than a single hit. Blumgi (solo developer, no marketing budget) reached 100M plays with 6 small games. Each new release lifted the older games ([Poki blog](https://poki.com/blog/blumgi-my-journey-on-the-web-how-i-reached-100m-players-in-2-years-as-an-indie-game-developer)). Turkish studio Emolingo has 8 games over 10M plays each and about 800k plays/day; it spends about 3 months per game plus about a month of post-"done" polish, and soft-launches to its 100k Discord first ([Poki blog](https://poki.com/blog/how-emolingo-games-built-business-html5-web-games-poki)). Revenue is very skewed: on itch.io, about 80% of paid games earn $0–50/month *(secondary)* ([Cinevva](https://app.cinevva.com/guides/web-game-monetization)).

### 2.4 Telegram Mini Apps

- Scale: Telegram passed 1B MAU in March 2025 ([The Block](https://www.theblock.co/post/348630/telegram-surpasses-1-billion-monthly-active-users)). Mini-app usage peaked in the tap-to-earn boom (Sep 2024) and then settled at about 150–190M MAU by mid-2025 *(secondary, PropellerAds)* ([TechIntelPro](https://techintelpro.com/news/marketing/advertising/propellerads-telegram-mini-apps-ad-report-2025-highlights)).
- Payments: digital goods must be sold for **Telegram Stars** ([Stars ToS](https://telegram.org/tos/stars), [Telegram blog](https://telegram.org/blog/telegram-stars)). Telegram takes about 0% commission, but the user pays about $2.40 for 100 Stars while the developer withdraws about $1.30, and only through TON ([Game World Observer](https://gameworldobserver.com/2025/04/04/telegram-mini-apps-monetization-top-games-features)). An affiliate programme pays channels in Stars for referred payers ([Telegram](https://telegram.org/tour/affiliate-programs)).
- Lesson from the hits (Hamster Kombat, Notcoin): growth came from friend referrals and F2P retention loops (daily tasks, streaks); the token/crypto hype collapsed, and up to 80% of users may have been bots ([GWO](https://gameworldobserver.com/2025/04/04/telegram-mini-apps-monetization-top-games-features)). **Referral and duel links are the part worth copying.**
- **Russia risk**: Roskomnadzor has throttled Telegram since February 2026 and is pushing the state messenger Max (about 70M MAU vs about 93.6M for Telegram in Russia). A full block was discussed ([CPJ](https://cpj.org/2026/02/cpj-russias-telegram-throttling-another-step-toward-total-information-control/), [Carnegie](https://carnegieendowment.org/russia-eurasia/politika/2026/03/russia-internet-telegram-restrictions), [Meduza](https://meduza.io/en/feature/2026/02/10/telegram-is-one-of-the-last-messaging-apps-in-russia-that-the-state-doesn-t-control-did-the-kremlin-just-block-it-for-good)). For RU, Telegram is now a secondary channel; it is still valid for AZ, TR and the rest of the CIS.

### 2.5 App stores

- **Android via TWA**: Bubblewrap wraps the PWA into an .aab. Digital Asset Links must carry the **Play App Signing** SHA-256 fingerprint, or the app falls back to a Custom Tab with a URL bar ([Google codelab](https://developers.google.com/codelabs/pwa-in-play), [TWA quick start](https://developer.android.com/develop/ui/views/layout/webapps/guide-trusted-web-activities-version2)).
- **iOS**: wrappers get rejected under Guideline 4.2 for being "not sufficiently different from a mobile browsing experience". Apple's standard reply tells developers to ship an HTML5 web app from a website instead ([Apple forums](https://developer.apple.com/forums/thread/704430), [another case](https://developer.apple.com/forums/thread/785584)). A Capacitor build needs real native value: Game Center leaderboards, haptics, offline play ([forum advice](https://developer.apple.com/forums/thread/94920)).
- **Russia**: Google Play billing has been paused for Russian users since 2022. Play earnings can no longer be paid out to Russian bank accounts after 15 Jan 2025 ([Google](https://support.google.com/googleplay/android-developer/answer/11950272)). **RuStore** (VK) accepts foreign companies and individuals, with paid apps and IAP for non-residents ([RuStore](https://rustore.ru/help/en/developers/monetization/monetization-foreign-company)). Commission is 15%; payment by card, SBP or SberPay ([RuStore blog](https://www.rustore.ru/developer/en/blog/monetization-of-mobile-apps-and-games-in-russia-in-2026-what-works-and-where-to-earn)).

---

## 3. Marketing

### 3.1 Short video (TikTok, Shorts, Reels)

- Hook in the first 3 s. Benchmarks: more than 65% of viewers should get past second 3, below 25–35% is a warning; puzzle CTR is about 0.7–1.0% *(secondary)* ([Megadigital](https://megadigital.ai/en/blog/tiktok-ads-for-puzzle-games/)). For puzzle games, "text hooks, fail gameplay, and UGC reactions still work" ([Mobidictum interview](https://mobidictum.com/?p=199460)). Over 83% of puzzle creatives are video ([FoxData, 10k+ ads](https://foxdata.com/en/blogs/winning-ad-creatives-for-mobile-games-analyzing-10000-ads-to-find-what-works/)). Real gameplay beats polished CGI because it sets honest expectations ([Admiral](https://admiral.media/mobile-game-creative-strategy/)). "Social proof" framing won 69% more in puzzle video ([AppsFlyer creative report](https://www.appsflyer.com/resources/reports/creative-optimization-report/)).
- Formats for a marble shooter, by analogy with [GameAnalytics puzzle creative ideas](https://www.gameanalytics.com/blog/ad-creative-ideas-to-take-your-puzzle-game-campaigns-to-the-next-level): (a) the chain 1 cm from the pyramid and one shot clears it (tension); (b) a deliberate "fail" with a wrong colour plus the text "only 3% pass this"; (c) a 20-combo chain reaction with tactile sound; (d) a hero power reveal; (e) a challenge to a friend.
- Organic indie TikTok works but is high-variance. Mortal Rite: 120M views, 60k wishlists, $0 ads ([Game Developer](https://www.gamedeveloper.com/game-platforms/this-game-used-tiktok-to-get-120m-views-60k-steam-wishlists-)). One video took a game from 400 to 20,000 wishlists ([Game Developer](https://www.gamedeveloper.com/game-platforms/from-400-to-20-000-wishlists-with-1-video-how-tiktok-can-make-your-game-go-viral)). Paid TikTok rarely pays back for indies; authentic devlogs do better ([presskit.gg](https://presskit.gg/field-guides/tiktok-indie-game-marketing)).

### 3.2 Store page / ASO

- The icon and first 2–3 screenshots drive tap-through; the rest of the page drives conversion. Test one element at a time with Apple Product Page Optimization or Play Store listing experiments ([Adapty](https://adapty.io/blog/app-store-screenshots-best-practices/), [AppTweak](https://www.apptweak.com/en/aso-blog/ultimate-guide-to-screenshots-a-slash-b-testing)). For games, test a landscape "banner" screenshot first ([GameAnalytics](https://gameanalytics.com/?p=6926)).
- Keyword field: competitor listings target "marble", "shooter", "shoot", "blast", "pop", "zuma" (in package names); "shooter" is high-competition (difficulty about 53, about 1,184 competitors) ([AppGoblin: Marble Puzzle Shoot](https://appgoblin.info/apps/com.marbleblast.zuma.marblegame/keywords)). No public search-volume data was found; check in a paid ASO tool.
- **Do not use "Zuma" in our title.** ZUMA / Zuma's Revenge are registered marks ([Justia](https://trademarks.justia.com/851/60/zuma-s-85160271.html)), and a Zuma-like (StoneLoops) has been pulled from the App Store after a rival's complaint ([Cult of Mac](https://www.cultofmac.com/news/copyright-row-sees-stoneloops-of-jurassica-pulled-from-app-store-in-dodgy-manner-by-rival)).
- Portals: Poki wants static **and animated** thumbnails ([Poki](https://developers.poki.com/guide/requirements-quality)). Yandex forbids screenshots used as icons or covers ([Yandex](https://yandex.com/dev/games/doc/en/concepts/requirements)).

### 3.3 Community

- Discord as a soft-launch and feedback pool (Emolingo: 100k members) ([Poki blog](https://poki.com/blog/how-emolingo-games-built-business-html5-web-games-poki)). Cross-promote your own games inside the catalogue (Blumgi) ([Poki blog](https://poki.com/blog/blumgi-my-journey-on-the-web-how-i-reached-100m-players-in-2-years-as-an-indie-game-developer)).

---

## 4. Regional: Turkey, Azerbaijan, Russia/CIS

### Turkey
- The domestic mobile game market was **$347M in 2025 (+6%)**, with downloads at 1.8B (−4%, a third year of decline). Top grossing titles in TR: PUBG Mobile, eFootball, Whiteout Survival. Turkish *developers* earn 97% of their revenue from puzzle (Dream, Peak) ([Mobidictum on AppMagic](https://mobidictum.com/appmagic-turkiye-mobile-gaming-landscape-2026/), [Gamedev.net](https://gamedev.net/news/turkiyes-domestic-mobile-revenue-grew-6-to-347m-in-2025-r3836/)).
- Engagement is high but retention is low. Casual sessions +50% YoY. Session length is 32.8 min vs 29.9 globally. Retention is D1 19% / D7 5% / D30 1% vs global 26/12/5. Puzzle D1 is 23% ([Adjust via GameDev Reports](https://gamedevreports.substack.com/p/adjust-the-mobile-market-of-turkiye)). **Implication: front-load the reward loop in the first session and day 2.**
- Monetisation leans on ads: "77% of gaming revenue in Türkiye is ad-based" *(secondary, unverified)* ([42matters](https://42matters.com/how-do-turkish-mobile-app-developers-monetize-their-apps)). The Middle East region's Android interstitial eCPM is about $1.6 and rewarded about $2.4 *(secondary, Appodeal Q4 2024 aggregate; no TR-only figure found)* ([PlayIO](https://blog.playio.co/mobile-game-ecpm-benchmarks-2026)).
- **Ramadan**: in Turkey 66% of respondents said they play more during Ramadan ([AdColony 2021](https://www.adcolony.com/blog/2021/04/01/mobile-behavior-in-turkey-during-ramadan-2021/)). Gaming sessions in TR were +6% during Ramadan 2025. Peaks fall after iftar, after taraweeh and before sahur; 48% are more open to ads late at night ([Adjust](https://www.adjust.com/blog/ramadan-trends-2025/)). **2027: Ramadan about 8 Feb, Ramazan Bayramı about 9–10 Mar, Kurban Bayramı about 16–17 May** (forecasts) ([Khaleej Times](https://www.khaleejtimes.com/uae/ramadan-eid-al-fitr-eid-al-adha-2027-likely-dates)).

### Azerbaijan
- A small market: population about 10.4M ([DataReportal](https://datareportal.com/reports/digital-2025-azerbaijan)); smartphone-first, young (18–35) and free-to-play *(secondary)* ([6Wresearch](https://www.6wresearch.com/press-release/azerbaijan-gaming-market-is-projected-to-grow-at-a-cagr-of-92-from-2025-to-2031)). Yandex Games serves **yandex.az** and supports the `az` language ([Yandex](https://yandex.com.tr/dev/games/doc/tr/concepts/languages-and-domains)), so few competitors have a proper az localisation. No AZ eCPM data was found; assume it is below TR.
- Live-ops dates: **Novruz** (holiday about 20–24 March, the most important holiday; Novruz is also celebrated in TR and Central Asia), Victory Day **8 November**, Ramazan/Qurban bayramı, New Year ([MFA AZ](https://budapest.mfa.gov.az/en/category/qeyri-is), [officeholidays](https://www.officeholidays.com/countries/azerbaijan/2027)).

### Russia / CIS
- Casual and **puzzle are the most popular mobile category (77%)** *(secondary survey)* ([42matters](https://42matters.com/russia-mobile-gaming-statistics)). The market is forecast at close to $2B in 2026 *(analyst, optimistic)* ([WN Hub](https://wnhub.io/news/analytics/item-52582)).
- **New Year is the peak**: 60M device IDs played games 28 Dec–8 Jan, and the number of **paying puzzle users rose 36%** ([AppMetrica via ComNews](https://www.comnews.ru/content/237411/2025-01-28/2025-w05/1010/novogodnie-prazdniki-mobilnye-action-igry-stali-samymi-populyarnymi-u-rossiyan)). Other dates: 23 Feb, 8 March, Maslenitsa, 9 May.
- eCPM in Russia (Q2 2024, CAS.AI): Android interstitial **$4.52**, rewarded **$4.52**, banner $0.47; iOS interstitial $10.55, rewarded $11.44 (US Android: $16.15) ([WN Hub on Tenjin](https://wnhub.io/news/analytics/item-45194)). Yandex reports its own network in RU at interstitial $7.86 and rewarded $9.95 (platform and year not given) ([Yandex Ads case](https://yandex.com/adv/solutions/cases/growing-mobile-ad-revenue-in-russia-with-yandex-advertising-network)).
- Payments: there is no Google Play billing for Russian users. Russians pay by card, SBP and SberPay through RuStore or VK, or inside Yandex Games with its portal currency (see 2.1 and 2.5). Telegram is throttled (see 2.4).

---

## What we should do (prioritised)

| # | Action | Effort | Impact |
|---|--------|--------|--------|
| 1 | Build a `Platform` adapter (gameplayStart/stop, interstitial, rewarded, cloud save, language, share link) with Yandex, CrazyGames, Poki, GameDistribution and standalone back-ends | M | High: every channel depends on it |
| 2 | **Launch on Yandex Games first** with tr/az/ru/en auto-detected, guest mode plus cloud save, sound off on blur, and fast first load. One submission covers RU, TR (yandex.com.tr) and AZ (yandex.az); its 45M MAU audience is older and female, a natural Zuma crowd | M | High |
| 3 | **CrazyGames Basic Launch in parallel**: a free retention/playtime/CTR test with no exclusivity; use the data to decide on Poki | S | High |
| 4 | **Ad cadence rule**: never after every level, never after a fail, no ads over 30 s, rewarded only by choice. Poki-style buttons: 🎬 icon, not green, a "continue" button of the same size beside it. This addresses complaint #1 | S | High |
| 5 | **Anti-"rigged" difficulty**: smooth curve (no wall every 4 levels), "almost!" progress on fail, a free hero power or level skip after 3 fails, visible next ball plus swap. This addresses complaints #3/#4 | M | High |
| 6 | **First-session hook for TR retention** (D1 19%): first hero unlocked by level 3, daily challenge open from day 1, day-2 reward teased | S | High |
| 7 | **Duel and daily-seed share links** ("beat my run" URL with seed and ghost), working on the web, in Telegram (`startapp`) and in VK | M | High: free virality, the only Telegram-hit lesson worth copying |
| 8 | **Poki-compatible economy flag**: one soft currency, heroes unlocked by play, no IAP or "remove ads" in that build, then apply to Poki | M | High |
| 9 | Colour-blind marbles (a symbol per colour, distinct red/orange) and a drag-vs-tap aim option | S | Medium |
| 10 | **Auto-record best combos/near-saves as 9:16 clips** for TikTok, Shorts and Reels. Post 3–5 hooks a week (near-fail save, "only 3% pass", 20-combo, hero reveal); no paid UA until organic data exists | M | Medium |
| 11 | **Live-ops calendar 2027**: Ramadan night challenge (about 8 Feb–9 Mar, events after iftar), Novruz (20–24 Mar, AZ/TR), Kurban Bayramı (about 16 May), 8 Nov (AZ), New Year (RU peak, paying puzzle users +36%) | S | Medium |
| 12 | Stability soak on levels 50–100 with the playtest bot (high-level bugs drive 1-star reviews) | M | Medium |
| 13 | Portal art pack: animated thumbnail, a cover that is not a screenshot, an idol/hero icon; A/B test the Yandex cover. **No "Zuma" in names** | S | Medium |
| 14 | Add GameDistribution and VK mini-games once the adapter is stable (non-exclusive reach) | S | Medium |
| 15 | Mobile apps last: Android TWA plus RuStore (RU payments) only after web D1/D7 are good; iOS only with native value (Game Center, haptics), to get past Guideline 4.2 | L | Medium |
