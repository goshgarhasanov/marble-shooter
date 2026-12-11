# Curiosity and "one more level": research and spec

Date: 2026-12-11. Scope: what makes players curious and want to play the next level or come back tomorrow, in casual puzzle games (Zuma-style marble shooters, Royal Match, Homescapes, Gardenscapes, Candy Crush) and in game psychology generally. The end of this file turns the research into a feature spec for our game.

Source tags: **[EN]** English, **[RU]** Russian. **(read)** = I read the full page. **(snippet)** = I only saw the search summary, so check the page before quoting it.
Note: searches on App2Top, GDC Russia and DevGAMM turned up nothing relevant, so the Russian Royal Match and Playrix material comes from Habr, vc.ru, DTF, Skillbox and Unisender. I found no public source on Royal Match chest design, so the chest spec below is my own design judgement.
Total: 36 English + 25 Russian sources.

---

## Sources

### English (25)
- E1 [EN] Loewenstein's information-gap theory, as summarised in To, Ali, Kaufman, Hammer (CMU), *Integrating Curiosity and Uncertainty in Game Design*, DiGRA/FDG 2016. https://dl.digra.org/index.php/dl/article/download/793/793 (snippet)
- E2 [EN] CMU ETC Press, Outbreak tabletop paper: the gap must feel closable, otherwise curiosity turns into irritation. https://press.etc.cmu.edu/file/download/950/b3638ff1-9a23-4566-8818-7aed63a75a40 (snippet)
- E3 [EN] *Exploring Curiosity in Games: A Framework and Questionnaire Study of Player Perspectives*, IJHCI 2024. https://eprints.whiterose.ac.uk/210197/ (snippet)
- E4 [EN] Springer, ArtsIT 2023: a review of techniques for evoking and managing curiosity in games. https://link.springer.com/chapter/10.1007/978-3-031-55312-7_9 (snippet)
- E5 [EN] Sita Vriend, *Curiosity killed the warlock*, Game Developer, 2017. https://gamedeveloper.com/design/curiosity-killed-the-warlock (read)
- E6 [EN] Yu-kai Chou, Octalysis Core Drive 7: Unpredictability & Curiosity. https://yukaichou.com/gamification-study/8-core-drives-of-gamification-7-unpredictability/ (read)
- E7 [EN] Yu-kai Chou, Zeigarnik effect article. https://yukaichou.com/behavioral-analysis/zeigarnik-effect-incomplete-tasks-memory-tension/ (snippet)
- E8 [EN] Jamie Madigan, *The Zeigarnik Effect and Quest Logs*, Psychology Today, 2013. https://www.psychologytoday.com/us/blog/mind-games/201303/the-zeigarnik-effect-and-quest-logs-8 (snippet)
- E9 [EN] Jamie Madigan, *Draw Something uncertain* (on player prediction confidence), Game Developer, 2012. https://gamedeveloper.com/design/opinion-draw-something-uncertain (snippet)
- E10 [EN] Laws of UX: Zeigarnik effect. Notes that a 2025 review found the memory advantage weak, while the urge to resume a task holds up. https://lawsofux.com/zeigarnik-effect/ (snippet)
- E11 [EN] Nunes & Drèze, *The Endowed Progress Effect*, Journal of Consumer Research 32(4), 2006: car-wash cards, 34% vs 19% completion. https://msbfile03.usc.edu/digitalmeasures/jnunes/intellcont/Endowed%20Progress%20Effect-1.pdf (snippet)
- E12 [EN] Kivetz, Urminsky, Zheng 2006, goal-gradient effect in a café rewards card (cited via Wharton Knowledge). https://knowledge.wharton.upenn.edu/podcast/knowledge-at-wharton-podcast/the-lowdown-on-customer-loyalty-programs-which-are-the-most-effective-and-why/ (snippet)
- E13 [EN] Nir Eyal, *Hooked* (trigger, action, variable reward, investment). Summaries: https://fs.blog/hooked/ and https://amplitude.com/blog/the-hook-model (snippet)
- E14 [EN] J.J. Abrams, *The mystery box*, TED 2007. https://www.ted.com/talks/j_j_abrams_the_mystery_box (snippet)
- E15 [EN] Quantic Foundry Gamer Motivation Model: Completion, Discovery and Fantasy motivations. https://quanticfoundry.com/wp-content/uploads/2019/04/Gamer-Motivation-Model-Reference.pdf (snippet)
- E16 [EN] Deconstructor of Fun, *Royal Match: The New King from Turkey?*, 2021. https://www.deconstructoroffun.com/blog/2021/3/21/royal-match-the-new-king-from-turkey (read)
- E17 [EN] Naavik, Royal Match deep dive: A/B/C tests of meta variants (area meta, episode-reward meta, no meta). https://naavik.co/deep-dives/royal-match/ (snippet)
- E18 [EN] ironSource LevelUp, *Design deep dive 02: Royal Match*. https://medium.com/ironsource-levelup/design-deep-dive-02-royal-match-948f7af96f04 (snippet)
- E19 [EN] Tommy Palm (King), *Candy Crush Saga Postmortem: Luck in the Right Places*, GDC 2013. https://gdcvault.com/play/1018053/Candy-Crush-Saga-Postmortem-Luck (snippet)
- E20 [EN] mobilegamer.biz, *How King defines a 'good' Candy Crush Saga level*. https://mobilegamer.biz/how-king-defines-a-good-candy-crush-saga-level-and-why-it-constantly-prunes-the-bad-ones/ (snippet)
- E21 [EN] PocketGamer.biz, *Crafting Candy Crush's difficulty: the complexity staircase*. https://www.pocketgamer.biz/crafting-candy-crushs-difficulty-blockers-level-design-ai-and-the-complexity-staircase (snippet)
- E22 [EN] Northeastern / NPR on Wordle: same puzzle for everyone, once a day. https://news.northeastern.edu/2022/01/21/what-makes-wordle-so-g-r-e-a-t/ and https://www.npr.org/2022/01/12/1071840091 (snippet)
- E23 [EN] Tech-Insider, *Monopoly Go's Sticker Economy*: albums, sets, trading, deadlines. https://tech-insider.org/monopoly-go-sticker-economy-mobile-monetization/ (snippet; opinion piece)
- E24 [EN] Amano & Simonov, loot-box demand study (FTC workshop paper). https://www.ftc.gov/system/files/ftc_gov/pdf/simonovamano.pdf (snippet)
- E25 [EN] StrategyWiki, Zuma Deluxe stages and temples, and Game Informer's Zuma's Revenge review (new mechanics in about 10% of stages, lily-pad hopping). https://strategywiki.org/wiki/Zuma_Deluxe/Stages and https://www.gameinformer.com/games/zumas_revenge/b/xbox360/archive/2012/07/12/revenge-made-easy.aspx (snippet)

- E26 [EN] Om Tandon & Lisa Brunette, *Power of Storytelling in Blockbuster Casual Games*, GameRefinery, 2020: story-driven match-3 games rising in the top-100 grossing charts; conflict over word count; darker genres (mystery) under-used. https://www.gamerefinery.com/storytelling-in-casual-games/ (read)
- E27 [EN] William Grosso, *The Science & Craft of Designing Daily Rewards*, Game Developer, 2016: show the future schedule, put strong days early, cumulative beats resetting streaks. https://www.gamedeveloper.com/business/the-science-craft-of-designing-daily-rewards-and-why-ftp-games-need-them (read)
- E28 [EN] Meta for Developers, *Building Social Games*: personal, specific challenge copy ("Sarah just beat your score, can you beat 2,450?"); notify a friend you passed. https://developers.facebook.com/documentation/games/retain/building-social-games (read; claims given without data)
- E29 [EN] PocketGamer, *Real Racing 3's asynchronous multiplayer turns ghosts into AI competitors*. https://www.pocketgamer.com/real-racing-3/real-racing-3s-asynchronous-multiplayer-turns-ghosts-into-ai-competitors (snippet)
- E30 [EN] Greg Kasavin, *I Don't Want to Know: Delivering Exposition in Games*, GDC Narrative Summit (GameSpot coverage): find the question the player is asking right now and hand out a small piece of it. https://www.gdcvault.com/play/1013829/ (snippet)
- E31 [EN] *Sparking Curiosity-Driven Exploration Through Narrative in Outer Wilds*, GDC. https://gdcvault.com/play/1027008/Independent-Games-Summit-Sparking-Curiosity (snippet)
- E32 [EN] Jongwoo Kim, *Chasing the Information Horizon*, GDC 2022 Game Career Seminar. https://gdcvault.com/play/1027574/Game-Career-Seminar-Chasing-the (read: abstract)
- E33 [EN] PocketGamer.biz, *The making of Homescapes*: Elovikov (Playrix): "the key difference is the narrative part, the story itself". https://www.pocketgamer.biz/the-making-of-homescapes/ (snippet)
- E34 [EN] PocketGamer.biz, *How Saga Adventures make Candy Crush a living, breathing universe*: the map and UI change with the story; features surface on the map when relevant. https://www.pocketgamer.biz/how-saga-adventures-make-candy-crush-a-living-breathing-universe (snippet)
- E35 [EN] Game Developer, *Deconstruction: Farm Heroes Saga vs Mystery Match*: a mystery plot as a day-1 retention grabber. https://gamedeveloper.com/design/deconstruction-comparison-farm-heroes-saga-vs-mystery-match (snippet)
- E36 [EN] Juego Studio, *Storytelling in Casual Games*: keep stories short and visual, serialise them so players anticipate the next part. https://www.juegostudio.com/blog/storytelling-in-casual-games (snippet)

### Russian (25)
- R1 [RU] Юрий Сироткин (adapting Udonis), *Homescapes! Остин, в чём секрет? Часть 1*, Habr, 2022. https://habr.com/en/articles/704706 (read)
- R2 [RU] Анатолий Шестов (Pixonic), *Мета игры: как сделать так, чтобы игроки возвращались*, vc.ru, 2018. https://vc.ru/43648-meta-game (read)
- R3 [RU] Дмитрий Подгайский, *Как геймификация и сюрпризы помогают удерживать пользователей*, Habr, 2025. https://habr.com/en/articles/880744 (read)
- R4 [RU] Luca Oropallo, translated by OTUS, *26 техник, которыми геймдизайнеры манипулируют игроком*, Habr, 2024. https://habr.com/ru/articles/820301 (read)
- R5 [RU] RuStore DevBlog, *Психология игроков: как удерживать внимание и вовлекать в игру*, 2026. https://www.rustore.ru/developer/blog/psihologiya-igrokov-kak-uderzhivat-vnimanie-i-vovlekat-v-igru (read)
- R6 [RU] Андрей Панфилов, *Игра как лутбокс*, DTF, 2019. https://dtf.ru/gamedev/86179-igra-kak-lutboks (read)
- R7 [RU] Андрей Ланнистер, *Роль дофаминовых нейронов в восприятии игр*, DTF, 2018. https://dtf.ru/gameindustry/31761-rol-dofaminovyh-neironov-v-vospriyatii-igr (read)
- R8 [RU] vc.ru editorial, *Смена одной механики ради успеха* (Gardenscapes: hidden object to match-3, story and garden meta kept), 2017. https://vc.ru/flood/23919-playrix-gardenscapes (read)
- R9 [RU] *Механики удержания в играх*, vc.ru. https://vc.ru/id2079201/1049957-mehaniki-uderzhaniya-v-igrah (snippet)
- R10 [RU] *Эффект Зейгарник: почему мы не можем забыть незаконченные истории*, vc.ru. https://vc.ru/id4723305/1987655-effekt-zeygarnik-nezakonchennye-istorii (read; cites no studies, warns that a teaser that is too vague irritates and an unkept promise disappoints)
- R11 [RU] *Дизайн доверия, или как геймдизайнеру манипулировать…*, DTF: argues that over-guiding players strips out the mystery. https://dtf.ru/gamedev/3737741-dizajn-doveriya-v-igrah (snippet)
- R12 [RU] Habr, an article on the psychology of collecting in games (control and order, classes and abilities). https://habr.com/en/articles/825466 (snippet)
- R13 [RU] Skillbox Media, *Кот в мешке: что такое лутбокс и что с ним делать* and *Дешёвый геймдизайн и ящик Скиннера*. https://skillbox.ru/media/gamedev/kot-v-meshke-chto-takoe-lutboks-i-chto-s-nim-delat/ and https://skillbox.ru/media/code/deshyevyy_geymdizayn_i_yashchik_skinnera (snippet)
- R14 [RU] Pushwoosh RU blog, game push campaigns and *3 сценария удержания для мобильной игры*. https://www.pushwoosh.com/ru/blog/game-app-push-notifications/ and https://www.pushwoosh.com/ru/blog/mobile-game-retention-journeys/ (snippet; vendor content)
- R15 [RU] Sostav, *GTA VI … механики удержания*: collection cards from chests, 15 sets of 9 cards. https://www.sostav.ru/blogs/133843/122268 (snippet)
- R16 [RU] White Nights Moscow 2017, Александр Шиляев (Playrix) on Gardenscapes level design and the bonus system (wnhub). https://wnhub.io/news/engines/item-13420 (snippet)
- R17 [RU] DTF blog on intrinsic vs extrinsic motivation (also on Habr). https://dtf.ru/games/1235085 (snippet)
- R18 [RU] ArchitectOmni, *Игроку не надо входить в роль*, Habr: "designed ambiguity". Semantic uncertainty is good, operational uncertainty is a bug. Curiosity follows an inverted U (van Lieshout 2021: uncertainty raises curiosity but lowers happiness). https://habr.com/en/articles/1007484 (read)
- R19 [RU] NickKeepKind, *Дизайн доверия*, Habr, 2025 (also on DTF; R11 is the same article). Argues against "design from fear": fewer markers, one new rule at a time, a "safe base" so mistakes are reversible. https://habr.com/ru/articles/904964/ (read)
- R20 [RU] Владимир Семыкин (after Raph Koster), *Методы удержания игрока*, DTF, 2019: 10 retention methods, including gradual content unlock, investment in profile, story/lore drip, PvP. https://dtf.ru/gamedev/38612-metody-uderzhaniya-igroka (read)
- R21 [RU] Артём Слободчиков (Polygon translation), *Роковые яйца: зачем разработчикам пасхалки*, DTF, 2017: Easter eggs reward attention, make the world feel bigger, spark theories and free YouTube coverage. https://dtf.ru/flood/5081-rokovye-yayca-zachem-razrabotchikam-pashalki (read)
- R22 [RU] Марья Уросова, *Как создавали и продвигали Homescapes*, Unisender, 2026: misleading ads exploited curiosity, the UK ASA banned them in 2020, and Playrix then added those scenes as in-game mini-games. https://www.unisender.com/ru/blog/istoriya-uspeha-playrix-i-homescapes/ (read)
- R23 [RU] Евгений Кучерявый, *Мотивация в играх: как создать увлекательную игру*, Skillbox Media, 2020: the OCR loop, short/mid/long goals nested inside each other, avoid the Skinner box. https://skillbox.ru/media/gamedev/motivatsiya_v_igrakh_kak_sozdat_uvlekatelnuyu_igru/ (read)
- R24 [RU] Оксана Фомина, methods of retaining slot players, Habr: when the core is uniform, extra mechanics carry retention; Bartle types. https://habr.com/post/417931 (snippet)
- R25 [RU] Sostav, *Почему в России «три в ряд» популярнее dice-roll*: dice that regenerate over time bring players back several times a day. https://www.sostav.ru/blogs/133843/121225 (snippet)

---

## (a) Psychological mechanisms

### 1. Information gap: curiosity is an itch to close a known gap
Loewenstein: curiosity appears when a person notices a gap between what they know and what they want to know [E1]. Three conditions matter for design:
- The player must **know the gap exists**. A hidden thing they don't know about creates no pull. A silhouette, a locked door or "???" does.
- The gap must feel **closable soon**. If it looks impossible, curiosity turns into irritation [E2]. Curiosity peaks when the player is already partly sure and the question matters to them [E1; the RU Habr summary says the same].
- **Partial information beats none and beats all.** Show the outline, not the content.
Chou says CD7 kicks in when there is a gap between what you know and what you want to know [E6]. Abrams' sealed magic box ("infinite potential") is the narrative version: withholding can engage more than revealing [E14].
- **Dose it: an inverted U.** Uncertainty raises curiosity but can lower happiness. Curiosity peaks at partial confidence and high stakes [R18, citing van Lieshout 2021]. Alternate closing a question with opening a new one so the player neither tires nor loses interest [R18].
- **Only semantic uncertainty.** "What is behind the seal?" is good. "What does this button do?" is a usability bug [R18].
- **Answer the question the player is asking now**, a small piece at a time [E30]. Players enjoy predicting what comes next: the "information horizon" [E32].

### 2. Reward-prediction error: surprise beats size
Dopamine neurons respond most to rewards that were **not predicted**. A predicted reward gets a small response, and a predicted reward that fails to come produces a dip [R7, citing Schultz]. Both Russian sources give a figure of roughly 3–4x more response to an unexpected reward than an expected one [R7, R3]. Treat that number as popular-science shorthand. R3 also reports a field experiment: small surprise cash prizes for 1,000 retail customers, with 60% vs 15% retention after a year (single-author anecdote). Madigan, reviewing research: uncertain reward produces more dopamine overall than either a certain reward or a completely unexpected one [E9].
Design meaning: **small, rare, unannounced gifts** do more per coin than a bigger, scheduled payout. Negative surprises hit about as hard in the other direction [R3].

### 3. Variable reward and the Skinner box: powerful, Black Hat
Variable-ratio reinforcement gives the most persistent behaviour. In Skinner's experiments, animals on random rewards kept pressing longest after rewards stopped [R6]. Eyal's Hook puts "variable reward" at the centre of the habit loop [E13]. Chou calls CD7 the **only intrinsic Black Hat drive**: it pulls people in without making them feel good about it, and **chance without skill drifts into gambling** [E6]. Lootbox regulation and the Genshin FTC case show where this ends [R13, E24].
Daily rewards: a visible future schedule pulls players back, but streaks that reset after one missed day feel punitive. Cumulative counts are softer [E27].
Design meaning: randomise the **flavour** of a reward (which cosmetic, which story line), never the **fairness** of progress. Never sell randomness for real money.

### 4. Zeigarnik / Ovsiankina: unfinished things nag
Interrupted tasks stay in mind, and people want to resume them. RPG quest logs are the classic case [E8, E7, R10]. The **memory** effect is weak in modern replications. The **urge to resume** (Ovsiankina) holds up [E10]. The Habr list calls this the "cliffhanger" technique: end a session on an open question (Life is Strange) [R4].
Design meaning: end chapters on a question, show an incomplete progress bar, and leave one fragment missing. Caveat: a tease that is too vague irritates, and a broken promise disappoints [R10].

### 5. Endowed progress and the goal gradient
Cards pre-stamped with 2 of 10 stamps were completed at 34% vs 19% for blank 8-stamp cards needing the same number of purchases [E11]. People speed up as they near a goal [E12]. The Habr list calls this the "эффект начатого дела" (started-task effect) and gives daily rewards as an example [R4].
Design meaning: every collection starts with 1 piece filled in. Show "2 more stars" rather than "18/20".

### 6. Completion and collection drive
Quantic Foundry's "Completion" motivation means finishing everything, every collectible and every hidden spot. It is the most age-stable motivation and scores higher for women [E15], which matters for a casual puzzle audience. Collecting gives a sense of control and order [R12]. Albums with sets, where finishing a set pays a bonus, are the Monopoly Go engine [E23]. The same 15×9 card structure appears in Russian promo games [R15].

### 7. Narrative pull: the story as a reason to continue
Playrix kept the **story and renovation meta** when Gardenscapes switched from hidden object to match-3. The story is the thread that moves players between puzzles [R8]. Homescapes: the story (Austin saving his parents' house) is the hook, stars from levels buy story steps, and the characters' social-media posts make the world feel alive [R1]. Open-ended narrative where every answer raises a new question (Subnautica) [E5].
Playrix's creative director says the only real difference between Homescapes and Gardenscapes is the story [E33]. GameRefinery data shows story-driven match-3 games rising in the top-100 grossing charts. What matters is conflict, not word count, and mystery/thriller tones are under-used in this cheery genre [E26]. A mystery plot worked as a day-1 retention grabber in Mystery Match [E35]. Keep stories short and visual, and serialise them [E36]. Story and lore drip is one of Koster's ten retention methods [R20].
Counter-evidence: Dream Games A/B/C-tested lighter metas, including "no meta, castle as a background" [E17], and shipped a **light** decorate meta with no story choices [E16]. A light meta is enough when the core loop is excellent.

### 8. Social sameness: shared puzzles, comparison
Wordle's single daily puzzle is the same for everyone, so people compare results without spoilers. Limiting it to once a day was deliberate [E22]. Clones without the shared element did not catch on [E22].

### 9. Exploration safety: fear kills curiosity
Scary surprises and heavy punishment make players play it safe and stop exploring [E5]. Hiding things behind over-guiding removes the mystery [R11]. Players explore when failure is cheap. Give a "safe base" where mistakes are reversible, and introduce one new rule at a time, then combine them [R19].

### 10. Nested goals and secrets
Short goals (seconds), mid goals (a level) and long goals (the game) should be nested, each feeding the next (the OCR loop: objective, challenge, reward) [R23]. Easter eggs reward attention, make the world feel bigger than it is, and spark theories and free YouTube videos [R21]. Players with friends in the same game return more often. Specific, personal challenges beat generic invites [E28].

### 11. Motivation mix
Intrinsic (the fun itself) and extrinsic (rewards) are intertwined [R17]. Emotions bring people back, not mechanics as such [R5]. Every return hook depends on a good core loop [R5, E16].

---

## (b) Techniques used by top casual games

| # | Technique | Example | Source |
|---|---|---|---|
| T1 | **Stars buy story steps** (puzzle currency gates narrative) | Homescapes/Gardenscapes: 1 star per level, spent on tasks that advance Austin's story | R1, R8 |
| T2 | **Light area meta: finish area → next area unlocks** | Royal Match castle areas, decorated with keys/stars, fixed item slots | E16, E17 |
| T3 | **Players personalise the world** | Homescapes: name the player and the cat after level 1, 3 design options per item | R1 |
| T4 | **Living world posts** | Homescapes in-game news feed with character posts ("I was very slim when I was young") | R1 |
| T5 | **Win streaks that pay** | Royal Match Win Streak, Homescapes Flint's Adventures / Paper Plane Generator | R1, E16 |
| T6 | **Bonus levels as easy gifts** | Royal Match coin bonus levels (300–700 coins) | E16 |
| T7 | **Teams and tournaments** | Royal Match weekly team/solo tournaments; Homescapes teams unlock at level 38 | E16, R1 |
| T8 | **Feature unlocks spaced along the level path** ("something new at level N") | Homescapes team at 38, season pass at 29; Royal Pass at 37 | R1, E16 search |
| T9 | **New mechanic every few levels** (complexity staircase) | Candy Crush blockers introduced step by step; Zuma's Revenge: new concepts in ~10% of stages | E21, E25 |
| T10 | **"Luck in the right places"**: randomness inside the level, not in progress | Candy Crush postmortem | E19 |
| T11 | **Near-misses and fast retries** | Royal Match: almost-wins needing 1–2 moves, no load between retries | E16 |
| T12 | **Season / battle pass whose free track shows missed rewards** | Homescapes 16-day Farm Season | R1 (flagged as pressure in section c) |
| T13 | **Collection albums with set bonuses and a deadline** | Monopoly Go sticker albums | E23, R15 |
| T14 | **Same daily puzzle for everyone** | Wordle | E22 |
| T15 | **Hidden temples / named stages** | Zuma Deluxe: discover all 4 temples; named stages ("Spiral of Doom") | E25 |
| T16 | **Glowing choice** for onboarding | Candy Crush move hint after idle | E6 |
| T17 | **Surprise gift** (sudden reward) | Chou "Easter Eggs / Sudden Rewards" | E6, R3 |
| T18 | **Push tied to concrete events** (lives full, event starting) | Homescapes pushes for events and lives; Pushwoosh case studies | R1, R14 |
| T19 | **The map changes with the story**; features surface on the map only when relevant | Candy Crush Saga Adventures; 2022 Saga map redesign | E34, E20 |
| T20 | **Friend ghosts / async races** | Real Racing 3 races against friends' recorded ghosts | E29 |
| T21 | **Personal challenge copy** | "Sarah just beat your score, can you beat 2,450?"; "Only 12% beat this level. Think Sarah can?" | E28 |
| T22 | **Visible daily-reward calendar**, strong days early, cumulative | Many F2P games | E27 |
| T23 | **A resource that regenerates over time** brings players back several times a day | dice-roll games (Monopoly Go); lives in Candy Crush | R25, R4 |
| T24 | **Serialised story + seasonal arcs** | Homescapes later arcs (searching for William, a horror Hobby Room story) | E33, E36 |
| T25 | **Real puzzle-meta crossover after a misleading ad** | Playrix added pin-pull mini-games after the ASA ban | R22 |

Patterns behind these:
- **Two loops**: a core puzzle loop plus a meta loop that gives each win a purpose. The meta can be light [E16, E17] but should exist.
- **Content in portions**: introduce enemies/mechanics in batches, each clearly different [R2].
- **Reward the loss too**: give something at the end of every session, win or lose [R2].
- **Alternate challenges** (no-power run, limited shots) for replay at low cost [R2].

---

## (c) Anti-patterns that kill curiosity or feel manipulative

1. **A gap that can't be closed.** "Unlock at level 80" shown to a level-3 player is noise. Tease only what is 1–3 sessions away [E2].
2. **Revealing everything.** A full preview of every world removes the reason to go there [E14, R11]. Show a silhouette and a name, not the scene.
3. **Over-guiding.** Tutorials for everything, arrows everywhere [R11, E5]. Teach the core and let the rest be discovered.
4. **Randomness in progress or fairness.** Random rewards are fine as flavour. A random chance to *advance* feels rigged [E6]. Royal Match players complain about levels feeling rigged and rewards shrinking, which shows how fast trust erodes (sikayetvar threads, anecdotal).
5. **Paid randomness.** Selling the unknown chest for money is a loot box: a legal and ethical risk on Poki/CrazyGames and in several countries [R13, E24]. Our chest is earned only.
6. **FOMO stacking.** Timers on everything plus a pass whose free track shouts what you missed [R1, R4]. It turns play into an obligation [R5]. At most one soft timer visible at a time.
7. **Losses that wipe progress.** Homescapes events take away streak rewards when you restart [R1]. That works on loss aversion but feels punishing. Losing must never take away fragments, collection pieces or story.
8. **Push spam.** More than 1 push a day, or vague "We miss you!" copy. Only send pushes about a concrete thing that is ready now [R5, R14].
9. **Fake scarcity / dark-pattern endowment.** Pre-filled progress is fine. Lying about it ("you're 90% there!" when you're not) is not.
10. **Content dead end.** Royal Match at ~600 levels: when lives run out, there is nothing else to do [E16]. With 100 levels we will hit the end; the Daily Tomb and ghost duels must carry players after level 100.
11. **Scary surprises.** Penalising curiosity (a "secret" that costs lives) teaches players to stop exploring [E5].
12. **Mismatched expectations.** Hidden odds that conflict with what the player sees cause frustration [R7]. If a rare event has a chance, it must actually happen at that rate.
13. **Curiosity bait that the game doesn't pay off.** Homescapes "pin-pull" ads won cheap installs on curiosity, angered players and were banned by the UK ASA in 2020 [R22]. Our store screenshots and teasers must show only things that exist.
14. **Operational uncertainty.** Unclear controls or unexplained power-ups are not mystery, just friction [R18].
15. **Resetting streaks.** Missing one day and losing a 6-day streak drives players away. Use cumulative counts [E27].

---

## (d) Implementation spec for our marble shooter

Context: Egyptian menu, 100 levels in chapters, 20 background archetypes × 5 variants, per-level music, collectable animal heroes with powers, premium marble sets, planned pharaoh-tomb story with tablet fragments, a sealed chest, next-level teasers, a Daily Tomb with a shared seed, friend ghost duels. Languages tr/az/ru/en. Web first (Poki/CrazyGames), mobile later.

Assumption: **chapter = 10 levels = 2 background archetypes** (20 archetypes / 100 levels = 1 archetype per 5 levels). Story: 10 chapters → 10 tablet fragments → the pharaoh's tomb opens after level 100.

Priority key: **P0** = ship first, cheap and highest effect. **P1** = next. **P2** = later or after the data supports it.

### Shared data (new file `src/core/meta.ts`)

```ts
type WorldId = 'graveyard' | 'ruins' | 'underwater' | /* …20 */ string
interface ChapterDef {
  id: number                 // 1..10
  levels: [number, number]   // [1,10]
  worlds: [WorldId, WorldId] // archetypes used in this chapter
  fragmentId: string         // tablet fragment earned on chapter clear
  storyKey: string           // i18n key prefix: story.ch3.*
  cliffhangerKey: string     // last line, shown on chapter clear
}
interface LevelMeta {
  level: number
  world: WorldId; variant: 0|1|2|3|4
  novelty?: { kind: 'mechanic'|'world'|'hero'|'marbleSet'|'secret'; id: string } // "new here" teaser
  hiddenImageTile?: number   // which tile of the chapter mural this level's stars reveal
}
interface MetaProgress {          // saved in profile + server
  fragments: string[]             // tablet pieces owned
  seenStory: string[]             // story beats already shown
  muralTiles: Record<number, number> // chapter -> bitmask of revealed tiles
  collection: Record<string, number> // itemId -> count (heroes, scarabs, relics)
  chestProgress: number           // 0..CHEST_GOAL
  lastSurpriseAt: number          // timestamp, rate-limit surprises
  seenTeasers: string[]
}
```

Server: add a `meta_progress` JSON column on `users` (or a table), with fragment/collection grants validated against `level_results`, like the existing gems rules.

---

### F1. Next-level teaser on the win screen — **P0**
- **UX**: The win panel shows the 3 stars, then a bottom strip after 600 ms: a small card with the next level's **background thumbnail blurred 70%** plus its name ("Level 14: The Drowned Courtyard"). If `novelty` is set for the next level, a pulsing tag appears: "NEW: stone marbles" / "Yeni: taş bilyeler". The NEXT button carries the card's colour. No text longer than one line.
- When the next level opens a new world: show the **silhouette** of the new world's skyline, not the blurred image, with the line "A new land awaits…".
- **Data**: `LevelMeta.world/variant/novelty`, a localised level name (`level.name.N`), and a pre-rendered thumbnail via the backdrop painter at 160×90.
- **Why**: information gap with a closable gap of 1 tap [E1, E2]. Zeigarnik pull [E8].
- **Metric**: next-level start rate from the win screen.

### F2. "Something new on level N" path markers — **P0**
- **UX**: On the level-select / world map, levels with `novelty` get a small coloured glyph above the node (a gear for a mechanic, a paw for a hero, a gem for a marble set, a "?" for a secret). Hover/tap shows "Something new is waiting here", **not what it is**. Only the **next 2 novelties** ahead of the player are marked, so the gap is always close.
- **Data**: `LevelMeta.novelty`; planned spacing of a new mechanic every 4–6 levels (backlog item 4 in TODO).
- **Why**: complexity staircase and feature-unlock spacing [E21, R1, E25]; tease only what is near [E2].

### F3. Locked-world silhouettes on the chapter map — **P0**
- **UX**: The chapter map (Egyptian papyrus scroll) shows all 10 chapters. Done = full colour. Current = full colour with a torch flicker. **Next chapter = silhouette** of its two worlds (black skyline on sand, animated life only as faint motion: a bubble rising, a flame flicker) plus its name. Chapters beyond that: sealed stone tablets with hieroglyphs and **no name**. Tapping a locked chapter shows "Clear Chapter 3 to break the seal" and the star count needed.
- **Data**: `ChapterDef`, a silhouette rendering mode for the backdrop painter (fill layers with a single dark colour, keep 1 animated element).
- **Why**: a visible, partly filled gap [E1]; fog of war works in casual games too [E5]; don't reveal everything [E14].

### F4. Tomb story drip: one beat per chapter, ending on a cliffhanger — **P0**
- **UX**: On chapter clear: a 3–4-panel comic on papyrus (static art + typewriter text, tap to skip), narrated by a guide character (a scarab or a young archaeologist). The **last panel always ends on a question**: "The fragment glows… and the second seal cracks. But who carved a FROG on a pharaoh's tomb?" A mid-chapter whisper at level 5 of each chapter: one line in a toast ("You hear scratching behind the wall…"). Replayable from a "Story" tab.
- Story outline (10 beats, each a question): 1. A broken tablet with a frog on it. 2. The tablet is a map. 3. Someone else is digging. 4. The pharaoh wasn't human. … 9. The last seal needs all heroes. 10. Open the tomb: the reward and a new question for the next season.
- **Data**: `story.chN.panel1..4` in 4 languages; `seenStory`.
- **Why**: Ovsiankina cliffhanger [R4, E8]; the story is the thread between puzzles [R8, R1, E33]; mystery as a day-1 hook and conflict over word count [E35, E26]; serialised short beats [E36]; alternate closing and opening questions [R18]. Keep it short: Royal Match proves a light meta is enough [E16, E17].

### F5. Tablet fragments + the sealed chest (earned, never paid) — **P0**
- **UX**: Each chapter clear drops a tablet fragment (it flies into a tablet frame on the chapter map). The frame is **pre-filled with 1 fragment at the start** ("the archaeologist's piece") so the player starts at 1/11 and never 0 [E11]. The sealed chest sits in the menu corner, chained, with a light that grows with each fragment. After 3, 6 and 10 fragments a seal breaks with a small reward (gems, a marble set, a hero). The contents of the final chest are **shown as a silhouette** with a "?" glow until opened.
- **Data**: `fragments[]`, `CHEST_MILESTONES = [3,6,10]`, a reward table (fixed, not random).
- **Why**: endowed progress + goal gradient [E11, E12]; Zeigarnik [E8]; a mystery box with a guaranteed payoff [E14, E6].

### F6. Hidden mural completed by stars — **P1**
- **UX**: Each chapter has a 3×3 mural (an Egyptian wall painting tied to the story beat). Each level's first clear reveals its tile; **3 stars on that level** adds the tile's colour (1–2 stars = sepia). 9 tiles + 1 bonus tile for "all 3 stars" in the chapter. The mural sits behind the chapter node on the map, partly visible. A full mural unlocks a short lore line and 1 gem.
- **Data**: `muralTiles` bitmask, one 512×512 art asset per chapter (or generated from the chapter's world painter).
- **Why**: partial reveal creates the gap [E1]; a visible reason to replay for 3 stars, instead of only a number [R2 "show progress"]; completion motivation [E15].

### F7. Mystery silhouettes of heroes + hero collection book — **P1**
- **UX**: A "Heroes" page with every animal hero slot. Owned = full art + power. The next 1–2 obtainable = **silhouette + power icon + where to get it** ("Chapter 4 chest"). The rest = silhouette only with "???". Each hero has a short bio on discovery ("Ibis, keeper of the Nile records").
- **Data**: `HeroDef { id, power, unlock: {kind:'chapter'|'chest'|'secret'|'daily', ref} }`, `collection`.
- **Why**: collection drive [E15, R12]; silhouettes = a known gap [E1].

### F8. Collection book of relics (scarabs, amulets) with set bonuses — **P1**
- **UX**: Small relics drop on level clears (about 1 in 3 clears, **guaranteed at least 1 per chapter**; duplicates become dust that buys the missing one, so there is a pity rule). 8 sets of 6 relics, each set tied to a world archetype (Underwater set: pearl scarab, coral ankh…). A set completed = a cosmetic (a marble set or frog trim) + a line of lore. Book page: empty slots show silhouettes; 1 slot per set pre-filled.
- **Data**: `RelicDef { id, set, world }`, drop rule, `collection`.
- **Why**: sets + bonuses [E23, R15]; random flavour, not random progress [E6]; endowed progress [E11]. **No deadline** and no paid packs (anti-patterns 5, 6).

### F9. Rare surprise events: Golden Marble and secret levels — **P1**
- **UX (Golden Marble)**: In about 1 of 12 levels (never 2 in a row, never in the first 5 levels), one marble in the chain is gold with a shimmer and its own sound. Popping it gives a bonus + a short fanfare + 1 relic. **No announcement in advance**.
- **UX (Secret level)**: 1 secret level per 2 chapters (5 total). It is triggered by a hidden condition on a specific level (e.g. "pop the golden scarab that appears behind the track on level 27" or "finish level 40 with a 20+ combo"). A cracked wall appears on the map next to that level afterwards. The secret level uses a world the player hasn't seen yet (a sneak preview).
- **Data**: `goldenMarbleChance`, `lastSurpriseAt`, `SecretDef { triggerLevel, condition, levelId }`.
- **Why**: reward-prediction error: surprise beats size [R7, R3]; Easter eggs [E6, E5]; Zuma's hidden temples [E25]. Use a **deterministic per-player seed** so a reload doesn't reroll (avoids frustration from mismatched expectations [R7]).

### F10. Daily Tomb (same seed for everyone) with a visible "tomorrow" — **P0** (after the core is ready) / P1
- **UX**: The menu shows a "Daily Tomb" door with a countdown. One attempt that counts (retries allowed for practice, score doesn't count). After finishing: a shareable result card (time, score, a 5-square glyph row like Wordle, no spoilers) + a ranking among friends/global. **Tomorrow's tomb is previewed as a silhouette with one hint**: "Tomorrow: a tomb flooded with water. Reward: Ibis relic". The 7-day row shows the reward of each day (day 7 = a hero shard).
- **Data**: `dailySeed = hash(UTC date)`, server endpoint `/api/daily-tomb/:date` returning the seed + modifier list; `daily_tomb_results` table; reward schedule.
- **Rule**: the 7-day row is **cumulative** (day 5 is day 5 whether or not you missed one) [E27].
- **Why**: shared puzzle + comparison + once a day [E22]; the end-of-session hook [E13 trigger]; also solves the "content runs out at level 100" problem [E16].

### F11. End-of-session hook — **P0**
- **UX**: When the player opens the menu after ≥3 levels, or after 20 minutes, or when lives run out: one card, not a modal that blocks play, chosen from the most concrete open thread in this order: (1) "2 stars to the next mural tile", (2) "Next level: NEW stone marbles", (3) "Tomorrow's Daily Tomb: flooded tomb, Ibis relic", (4) "Chapter 4 seal: 3 levels left". One line + an icon. Never a guilt message.
- **Data**: a picker over `MetaProgress` + `LevelMeta` + daily schedule.
- **Why**: Zeigarnik / unfinished business [E8, R2]; investment step of the Hook [E13]; one concrete reason beats many generic ones [R5].

### F12. Friend ghost duels — **P2**
- **UX**: In a level's pre-game panel: "Beat Ayşe's ghost: 48,200". During play a translucent ghost frog ghosts the friend's shots (recorded input, replayed on the same seed) with a small score bar at the top. Win = "You beat Ayşe!" + a share link to challenge back. The return trigger is the *friend's* reply.
- **Data**: deterministic level seed + recorded shot log `{t, angle, colorSwap}`, `/api/ghosts/:level/:userId`, friend list or share link with a code.
- **Why**: social comparison on a level playing field [E22]; an external trigger that becomes social [E13]; Real Racing 3 ghosts [E29]; personal, specific challenge copy, and notify the friend you passed [E28]. Design judgement: needs deterministic physics first.

### F13. Living-world "postcards" — **P2**
- **UX**: On first entry into a new world, a postcard flips in (2 s): the world name, a one-line lore hook ("The drowned courtyard: the pharaoh's fish still guard the gate"), and one thing to spot ("Find the hidden scarab in the background"). The scarab is a clickable background object; tapping it during play gives 1 relic, once per world.
- **Data**: `world.postcard.*` strings, a `scarabPos` per world variant.
- **Why**: living-world posts [R1 T4]; perceptual curiosity; pleasant surprises reward exploration [E5].

### F14. Music teaser — **P2**
- **UX**: On the win screen, the first 2 seconds of the next level's track fade in under the teaser card (F1) when the next level is in a new world. The music changes before the visuals do.
- **Data**: per-level music map (exists), a `previewStart` offset.
- **Why**: a cheap perceptual gap; uses an existing asset.

### F15. Push and notification copy — **P1 (mobile/PWA), off on portals**
Rules: at most 1 a day, only for something that is **ready now**, never at night (local 10:00–21:00), stop after 3 ignored in a row. Poki/CrazyGames don't allow web push, so on portals use the in-game end-of-session card (F11) only.

| Trigger | EN | RU | TR |
|---|---|---|---|
| Daily Tomb opened | The Daily Tomb is open: today it's flooded. Can you beat yesterday's score? | Гробница дня открыта: сегодня она затоплена. Побьёшь вчерашний счёт? | Günün Mezarı açıldı: bugün su basmış. Dünkü skorunu geçebilir misin? |
| 1 fragment from a seal | One more tablet piece and the second seal breaks. | Ещё один фрагмент скрижали, и вторая печать треснет. | Bir tablet parçası daha ve ikinci mühür kırılacak. |
| Story cliffhanger (next day) | Who carved a frog on the pharaoh's tomb? Chapter 4 has the answer. | Кто вырезал лягушку на гробнице фараона? Ответ в главе 4. | Firavunun mezarına kurbağayı kim kazıdı? Cevap 4. bölümde. |
| Friend beat your ghost | Ayşe beat your ghost on level 27 by 1,200 points. Rematch? | Айше обогнала твоего призрака на уровне 27 на 1 200 очков. Реванш? | Ayşe 27. bölümde hayaletini 1.200 puanla geçti. Rövanş? |
| New world next | Your next level opens a new land: the Sunken Courtyard. | Следующий уровень открывает новую землю: Затонувший двор. | Sonraki bölüm yeni bir diyar açıyor: Batık Avlu. |
| Lives full | Your lives are full. The scarab is waiting at level 31. | Жизни восстановлены. Скарабей ждёт на уровне 31. | Canların doldu. Skarabe 31. bölümde seni bekliyor. |

(AZ copy follows TR wording via the i18n file; ask a native speaker to check it.)
- **Data**: i18n keys `push.*`, a scheduler with the rules above, opt-in asked **after** the first chapter clear, not at launch (Pushwoosh: you may not get a second chance to ask [R14]).

### F16. Chapter-end "boss" level with a fragment guardian — **P1**
- **UX**: Level 10 of each chapter is a boss: a world-specific guardian (a sarcophagus, a giant crab, a lava idol) whose HP bar goes down as chain segments pop. The guardian holds the fragment visibly. The win screen shows the guardian dropping the fragment, then the story panel (F4).
- **Data**: `LevelMeta.boss`, boss art per chapter.
- **Why**: a climax that makes the cliffhanger land; backlog item 4 (boss levels); a visible prize = a closable gap [E1].

### F17. Win-streak scarab — **P2**
- **UX**: A small scarab beside the HUD grows on 1st-try clears (3 stages). Stage 3 gives a free power-up at the start of the next level. A loss resets it **without taking anything already earned** (anti-pattern 7).
- **Data**: `streak` in profile.
- **Why**: Royal Match/Homescapes win streaks [E16, R1], minus the punitive part.

### What NOT to build
- Paid mystery chests, gacha heroes, or paid relic packs (anti-pattern 5; portal policies).
- Album deadlines or expiring collections (anti-pattern 6).
- A season pass whose free track displays locked paid rewards (anti-pattern 6) until after launch metrics justify it.
- Announcing every novelty from the start (anti-pattern 1).

### Suggested build order
1. F1 next-level teaser, F11 end-of-session hook, F2 novelty markers (only data + UI on existing screens).
2. F3 chapter map with silhouettes, F4 story drip, F5 fragments + sealed chest, F16 bosses (the chapter backbone).
3. F10 Daily Tomb, F9 golden marble + secrets, F6 mural.
4. F7 heroes book, F8 relics, F15 push (mobile), F13 postcards, F14 music teaser.
5. F12 ghost duels, F17 streak scarab.

### Metrics to watch
- Win-screen → next-level start rate (F1, F2).
- Session length in levels; % sessions ending right after a chapter clear vs mid-chapter (F4 should *raise* returns the next day, not lengthen this session).
- D1/D7 retention. Benchmarks quoted for top match-3: about 53% / 30% / 20% (D1/D7/D30); Homescapes ~44/23/14 [R1].
- Daily Tomb participation and share rate (F10).
- Push opt-in and the ratio of opens to "disable" (F15).
