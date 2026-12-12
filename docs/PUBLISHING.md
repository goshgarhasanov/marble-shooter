# Publishing

How to build and submit the game to each portal. No SDK keys live in this
repository: every portal below identifies the game by where it is hosted
(Yandex, CrazyGames, Poki) or by the bot it is attached to (Telegram).

**Naming rule:** the game is a *marble shooter*. Never use the word "Zuma"
anywhere: title, description, tags, keywords, screenshots or video. It is
a registered trademark and portals reject or delist listings that use it.

## Builds

| Target | Command | Output | Notes |
|---|---|---|---|
| Own site / itch.io | `npm run build` | `dist/` | PWA, no ads |
| Yandex Games | `npm run build:yandex` | `dist-yandex/` | SDK from `/sdk.js` (served by Yandex) |
| CrazyGames | `npm run build:crazygames` | `dist-crazygames/` | SDK v3 |
| Poki | `npm run build:poki` | `dist-poki/` | Single currency: no gems |
| Telegram Mini App | `npm run build:telegram` | `dist-telegram/` | No ads, CloudStorage save |

Zip the *contents* of the output folder (with `index.html` at the root of
the zip). Asset paths are relative, so the game runs from any sub-folder.
Each build contains only its own portal's glue; `npm test` checks that.

What the code already handles on every portal (see `src/platform/`):

- loading finished / gameplay start / gameplay stop events (gameplay
  starts on the player's first input, not on load);
- interstitials only after a won level, never two levels in a row, never
  in the first two levels, at least three minutes apart, at most four per
  session, never in ranked runs (Daily Tomb, duels);
- rewarded ads only behind an explicit button (continue, double coins,
  start with a bomb), never required to progress;
- audio stops while an ad plays and when the tab is hidden;
- the player's language from the portal (falls back to the browser);
- `localStorage` failures do not break the game (sandboxed iframes).

## Per-portal checklists

### Yandex Games (games.yandex.ru, console: yandex.ru/games/console)

- [ ] `npm run build:yandex`, zip `dist-yandex/` (limit 100 MB; ours is ~2.3 MB).
- [ ] Create the draft, upload the zip. Languages: **ru** (required), **tr**, **en**, **az** is not a Yandex UI language: the game still detects it from the browser.
- [ ] SDK checks in the draft's debug panel: `LoadingAPI.ready()` fires once, `GameplayAPI.start/stop` pair correctly, ads come only from `ysdk.adv`.
- [ ] Cloud save: player data (`player.setData`) works for guests and signed-in players; nothing else stores progress server-side on this build.
- [ ] Event dates: the game uses `ysdk.serverTime()` for events, test a device with a wrong clock.
- [ ] No external links, no other portal's branding, no own login screen.
- [ ] Assets: icon 512×512 PNG, cover 800×470 PNG, at least 2 screenshots per platform (desktop 1920×1080 or 1280×720, mobile 1080×1920 portrait), optional 15–30 s video.
- [ ] Categories: Puzzle / Arcade. Age rating 0+.
- [ ] Moderation notes: the ad cadence above; the game works offline after load.

### CrazyGames (developer.crazygames.com)

- [ ] `npm run build:crazygames`, zip `dist-crazygames/`.
- [ ] Basic Launch first: ads are disabled there; the game hides rewarded buttons when the SDK says so (`adsDisabledBasicLaunch`).
- [ ] In the QA tool: `loadingStop`, `gameplayStart`/`gameplayStop` order, midgame ads only between levels, rewarded only on click.
- [ ] Data module saves progress for signed-in players; the account prompt opens only from a button (never on load).
- [ ] Invite links: duels use `game.inviteLink`.
- [ ] Assets: cover 1920×1080 (landscape), 800×1200 (portrait), 800×800 (square), all without text other than the title; 15–20 s gameplay video (MP4, no audio needed).
- [ ] Initial download under 20 MB (mobile-friendly tag); test in the portal's mobile preview, portrait and landscape.
- [ ] Tags: marble, shooter, match 3, puzzle, Egypt, ball.

### Poki (developers.poki.com)

- [ ] `npm run build:poki`, upload `dist-poki/` in Poki for Developers (Inspector).
- [ ] Single soft currency: gems are hidden; every gem price is shown in coins and every gem reward pays coins. No shop item asks for real money.
- [ ] `gameplayStart` on first input, `gameplayStop` on pause, menu, level end, tab hidden; never two identical events in a row.
- [ ] `commercialBreak` only at natural breaks (after a cleared level); `rewardedBreak` only on a button.
- [ ] No external links, no "more games" lists, no own branding splash longer than a moment.
- [ ] Shareable URL: duel links go through `PokiSDK.shareableURL`.
- [ ] Assets: Poki's team prepares the store tiles; provide key art at 1:1 and 16:9 (at least 1200 px, PNG) and a 30 s gameplay capture.
- [ ] Inspector QA: run on low-end Android, iPhone Safari, a 1366×768 laptop.

### Telegram Mini App (BotFather)

- [ ] `npm run build:telegram`, host `dist-telegram/` on HTTPS (any static host).
- [ ] BotFather: `/newbot`, then `/newapp` (short name `marble`), set the URL, upload a 640×360 PNG or GIF preview; `/setmenubutton` to open the game.
- [ ] Bot description and about text from the descriptions below (ru/tr/az/en).
- [ ] Check in the Telegram app on iOS, Android and Desktop: full-screen expand, vertical swipes disabled while aiming, CloudStorage save (values are capped at 4 KB: the save is checked against it).
- [ ] Share: duel links open the t.me share sheet.
- [ ] No ads in this build. If a network is added later, it plugs in as an `AdProvider`; the same cadence rules apply.

### Own site, itch.io

- [ ] `npm run build` (or `npm run build:online` with the server) and deploy.
- [ ] itch.io: `npm run pack`, upload as HTML, viewport 1280×720, "mobile friendly" on, fullscreen button on.

## Store assets

Capture with the headless screenshot flow (see `docs/screenshots/regional/`
for the event worlds). Never show a mouse cursor, debug text, or another
portal's logo.

| Asset | Size | Used by |
|---|---|---|
| Icon | 512×512 PNG | Yandex, Telegram bot avatar (640×640) |
| Cover landscape | 1920×1080 | CrazyGames, Yandex (800×470 crop), Poki key art |
| Cover portrait | 800×1200 | CrazyGames |
| Square | 800×800 | CrazyGames, Poki (1200×1200) |
| Screenshots desktop | 1920×1080 or 1280×720 | Yandex, itch.io |
| Screenshots mobile | 1080×1920 | Yandex |
| Video | 15–30 s MP4 | CrazyGames, Yandex, Poki |
| Mini App preview | 640×360 | Telegram |

Suggested screenshot set: the Egyptian menu; a busy level with a combo;
Istanbul at dusk (Lantern Evenings); Baku with the Flame Towers (Novruz);
the winter city with the aurora (New Year); the Daily Tomb board.

## Descriptions

The title stays **Marble Shooter** on every portal; the localized line after
it is a suggested store subtitle. Each block: title, short line (≤ 80
characters), long text, keywords. The
keywords are for the portals' search fields and tags; keep them in the
text naturally, never as a list in the visible description.

### English

**Marble Shooter** — Pharaoh's Chain

Short: Aim, match three, stop the marble chain before it reaches the pyramid.

Long: A chain of coloured marbles rolls toward the tomb. Shoot marbles from
the sacred frog to make groups of three and clear the track. 100 handmade
levels across Egypt and beyond, bosses, combos and power-ups, a Daily Tomb
with one ranked try for everyone, friend duels against a ghost, and
seasonal events in Istanbul, Baku and a snowy winter city. Plays in your
browser on phone and desktop, in English, Turkish, Azerbaijani and Russian.

Keywords: marble shooter, ball shooter, match 3, puzzle, Egypt, pharaoh,
frog, chain, arcade, combo, bubble, offline, casual

### Türkçe

**Marble Shooter** — Firavunun Zinciri

Kısa: Nişan al, üçlüyü eşleştir, bilye zincirini piramide varmadan durdur.

Uzun: Renkli bilyelerden bir zincir mezara doğru yuvarlanıyor. Kutsal
kurbağadan bilye fırlat, üç aynı rengi yan yana getir ve yolu temizle.
Mısır'dan dünyaya uzanan 100 özenle hazırlanmış bölüm, boss'lar, kombolar
ve güçlendiriciler; herkese tek dereceli hak tanıyan Günün Mezarı,
arkadaşının hayaletiyle düello ve İstanbul, Bakü ile karlı bir kış şehrinde
mevsim etkinlikleri. Telefonda ve bilgisayarda, tarayıcıda; Türkçe,
Azerbaycan Türkçesi, Rusça ve İngilizce.

Anahtar kelimeler: misket oyunu, bilye atma, top patlatma, 3'lü eşleştirme,
bulmaca, Mısır, firavun, kurbağa, zincir, kombo, ücretsiz oyun

### Azərbaycanca

**Marble Shooter** — Fironun Zənciri

Qısa: Nişan al, üçünü birləşdir, mərmər zəncirini piramidaya çatmadan dayandır.

Uzun: Rəngli mərmərlərdən ibarət zəncir məqbərəyə doğru yuvarlanır.
Müqəddəs qurbağadan mərmər at, eyni rəngli üçlük düzəlt və yolu təmizlə.
Misirdən başlayan 100 əl ilə hazırlanmış mərhələ, boss-lar, kombolar və
gücləndiricilər; hamıya bir reytinq cəhdi verən Günün Məqbərəsi, dostunun
kölgəsi ilə duel və İstanbul, Bakı və qarlı qış şəhərində mövsüm
tədbirləri. Telefonda və kompüterdə, brauzerdə; azərbaycan, türk, rus və
ingilis dillərində.

Açar sözlər: mərmər oyunu, top atma, top partlatma, 3-lü uyğunlaşdırma,
tapmaca, Misir, firon, qurbağa, zəncir, kombo, pulsuz oyun

### Русский

**Marble Shooter** — Шарики: цепь фараона

Коротко: Целься, собирай три в ряд и останови цепь шариков у пирамиды.

Описание: Цепочка цветных шариков катится к гробнице. Стреляй шариками из
священной лягушки, собирай по три одного цвета и очищай путь. 100 уровней
ручной работы в Египте и не только, боссы, комбо и бонусы, Гробница дня с
одной рейтинговой попыткой для всех, дуэли с призраком друга и сезонные
события в Стамбуле, Баку и заснеженном зимнем городе. Играй в браузере на
телефоне и компьютере; русский, турецкий, азербайджанский и английский.

Ключевые слова: шарики, стрелялка шариками, шарики три в ряд, лягушка,
Египет, фараон, головоломка, цепочка шаров, аркада, комбо, бесплатно

## Event copy and tone

Festival events are about people and places: evening lanterns and
togetherness for Ramadan, spring fires for Novruz, a holiday morning for
Kurban Bayram, the Flame Towers in the flag's colours for 8 November, snow
and lights for New Year. Copy never jokes about fasting or faith, never
pressures, and every reward is listed up front: there are no random
rewards in events. Landmarks appear only as scenery.
