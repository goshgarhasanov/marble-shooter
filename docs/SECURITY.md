# Security

Marble Shooter has two builds:

| Build | Where it runs | State lives in | Cheating |
|---|---|---|---|
| Portal / offline (`npm run build`) | Poki, CrazyGames, static hosting | the player's browser | possible and harmless: there is nothing shared to win |
| **Online** (`npm run build:online`) | our Ubuntu server: nginx + Node API + PostgreSQL | **the server** | rewards are decided by the server, not the browser |

This document covers the online build.

## Threat model

| Attacker | Wants | Main defence |
|---|---|---|
| Player with DevTools | free coins, unlocked levels, 3 stars, a leaderboard top spot | server-authoritative economy + **server replay of every run** + plausibility validation |
| Aimbot / input script | a perfect run played by a program | automation heuristics → suspicion score for review (never an automatic ban) |
| Scripter (curl/bot) | farm coins, skip levels, double-claim rewards | single-use run tickets, server clock, row locks, daily caps, rate limits |
| Another website | act as a logged-in player (CSRF) | SameSite=Strict cookie + exact Origin + custom header |
| XSS | steal the session | HttpOnly cookie, strict CSP, no HTML rendering of user data (canvas only) |
| Internet scanners | break into the server | ufw (22/80/443 only), SSH keys only, fail2ban, unattended upgrades |
| Someone who gets the API process | take over the database | `marble_app` role has row access only; systemd sandbox; loopback-only network |
| Someone who steals a backup or the DB | sessions, history | session tokens stored as SHA-256 only; backups encrypted with an offline age key |

## Layers

### 1. Server-authoritative game economy (`server/app.ts`)
- The browser never sends coins, stars or unlocks; it sends **what happened** (shots, marbles popped, combos, coins picked up …).
- The server computes every reward from the rules in `src/core` (the same code the game uses):
  - clear coins
  - stars
  - next-level unlock
  - mission progress
  - achievement payouts
  - daily reward
  - ad double
- Each level attempt starts with `POST /api/runs`, which issues a **single-use ticket** with the **server's start time**:
  - Only the owner can close it, exactly once (`UPDATE … WHERE status = 'open' … RETURNING`).
  - A new run voids the old one. A unique partial index guarantees at most one open ticket per account.
  - Tickets expire after 2 hours.
- Locked levels cannot be started. Boosters are consumed on the server at run start, atomically.
- Every request that moves coins locks the account row first (`SELECT … FOR UPDATE`). Parallel requests from one player therefore run one after another, which rules out double spend, double claims and lost updates. The tests fire them in parallel to prove it.
- Purchases use conditional updates (`coins >= price`), so the balance can never go negative (there is also a `CHECK (coins >= 0)` constraint).

### 2. Deterministic replay (`src/core/sim/`, `server/replay/`, `server/verify.ts`)
The browser no longer reports a result at all: it sends its **inputs**, and the server plays the run again.

- `POST /api/runs` picks the seed (CSPRNG) and the **whole simulation input** (`SimParams`: level, lives, score carried in, boosters granted, hidden assist, win-streak bomb, golden marble, equipped hero, board squash) and stores them on the ticket. The client plays exactly that.
- The game runs on `LevelSim`: fixed 60 Hz integer ticks, seeded `sfc32` streams per subsystem, deterministic maths (`dmath`, no `Math.sin/cos/exp`), a canonical board independent of screen size, integer aim vectors. Rendering (hit-stop, slow motion, particles) is visual only and never feeds back. Hero powers are part of the sim: a cast is a tick-stamped `POWER` input with its aim, and bank bounces, lock-on steering, piercing and every strike run inside `LevelSim`.
- `finish` sends the input log (`MRPL` v1: varint ticks + inputs, a state-hash checkpoint every 300 ticks, the final hash) and optional aim telemetry (`MTRC`). Body limit 160 KB, in the API and in nginx (a long late-level run is ~20 KB; the rest of `/api/` stays at 16 KB).
- **The ticket is claimed before the replay** (`open → verifying`, one conditional `UPDATE`): of any number of parallel finishes of one ticket, one is replayed and the others get 409. Each account has at most one replay in flight (a second finish gets 503).
- The server replays the log in a `worker_threads` pool (2 s timeout per run, the API thread never runs a simulation). The pool's queue is **bounded** (4 × workers) and a job waits in it at most 4 s; beyond that the answer is `503 busy` with `Retry-After`, and the client sends the run again.
- **Our failures never cost the player:** a full queue, a replay timeout or a worker crash reopens the ticket and answers 503; the retry is replayed normally and a tomb attempt is not voided. A full queue never counts as a try. After three timeouts/crashes the run is **deferred**, not rejected: the answer is `202 {pending: true}`, the log is stored on the run (`status 'deferred'`), and a background pass replays one deferred run a minute with a 30 s timeout (honest runs replay in well under 100 ms), then pays or rejects it exactly like a finish; a tomb attempt stays alive meanwhile. Only a log that fails even that is rejected (`replay_timeout`, no suspicion), so a pathological log cannot retry forever and costs at most 2 + 2 + 2 + 30 s of one worker. A ticket left `verifying` by a restart is reopened at boot (a deferred one goes back to the queue). (Up to v0.17.0 queue-full answers counted as tries and the third timeout rejected the run outright.)
- The server then **pays from its own result**:
  - malformed log, wrong `simVersion` → rejected;
  - more ticks than the ticket has existed (+3 s, ×1.03) → rejected as `sim_faster_than_wall`, suspicion +1;
  - inputs the rules refuse (fire before reload, swap in flight, uncharged power) while the hashes still match → rejected, suspicion +1;
  - hash mismatch (desync): logged, and the **server's** result is paid. A desync can only come from a modified client or a floating-point difference, and the server's own replay is the truth either way;
  - sim time more than 3× wall time → `slow_motion` flag only (a slow device is not a crime);
  - the replayed result still goes through the plausibility bounds below (`sanity:` flags).
- Every replay is kept (`replays`: log, trace, both hashes, ticks, wall time, suspicion, signals) for review.
- Cross-engine determinism: `npm run test:engines` replays the golden logs (`test/replays/golden.json`, including every hero power) in Chromium, Firefox and Node and compares the hashes.

### 2b. Daily Tomb and ghost duels
- **Daily Tomb:** one ranked seed per UTC day: `HMAC-SHA256(TOMB_SECRET, 'tomb:' + day)`, so no one can play tomorrow's tomb in advance. `TOMB_SECRET` (≥ 32 characters) lives in `/etc/marble/api.env`. The parameters are fixed: Hero of the Day at level 3, three lives, no boosters, no continue, no rewarded bomb, no hidden assist. One ranked ticket per account per day (unique row in `tomb_entries`). A ranked run that is rejected is voided.
  - **The ranked seed is sent only in the answer that opens the ranked attempt** (`POST /api/runs {mode:'tomb'}`). `GET /api/tomb` hands out the public practice seed (`publicTombSeed(day)`, the one offline builds use): same chamber and hero, different marbles. Practice runs are never sent. (Up to v0.16.0 the lobby sent the ranked seed as the "practice" seed: unlimited rehearsal of the ranked board.)
  - **Ranked entry needs an established account:** at least 24 hours old and 3 campaign levels cleared (server-replayed runs). A brand-new throwaway account could otherwise start the ranked attempt only to read the seed for a main account. The lobby says why the button is missing; the lock spends nothing.
  - **One board for everyone, on purpose.** A per-player seed would close the leak below, but then players would race different marbles and the board would rank luck as much as skill. The remaining limit is under "Honest limits".
  - The reward row advances one step per ranked tomb and never resets.
- **Duels:** a duel stores the challenger's *verified* run (params + log + score curve). The friend gets the same parameters on a new ticket; both runs are replayed by the server. A duel pays no rewards, so there is nothing to farm; one ranked try per friend per duel, links expire after 7 days. A friend's duel run that is rejected closes their entry (`void`).

### 2c. Automation heuristics (`server/heuristics.ts`)
A replay proves the run followed the rules, not that a person played it. Each replay gets a 0–100 **suspicion score** from:
- **rhythm:** the coefficient of variation of the gaps between shots (scripts are metronomic; people are not);
- **instant fire:** the share of shots fired within 2 ticks (33 ms) of the reload ending;
- **no aim telemetry:** the real client records where the pointer moves; a script posting logs usually does not;
- **aim snaps:** the share of shots whose aim jumped more than 20° in the last 100 ms (weak: touch screens do this honestly).

Signals combine as independent evidence (`1 − Π(1 − w·s)`), so one signal alone stays moderate. Nothing is acted on automatically: the score never rejects a run, withholds a reward, or changes the account's `suspicion` counter. `admin suspects` lists accounts by average replay score for a human to review.

### 2d. Plausibility validation (`server/validate.ts`)
A submitted result must fit what the game's physics allow **in the time the server measured**:
- Minimum clear time: half the chain's feed time. The chain feeds no faster than `marchSpeed × level speed`.
- Shot count: no more than the fastest fire rate allows. On a clear, no fewer than the marbles popped divided by 12 (this blocks 1-shot 3-star forgeries).
- Marbles popped: at most the level's marbles plus the shots fired. A clear without a full meter must pop the whole chain.
- Combo, streak and gap-shot counters are bounded by each other.
- Coins are bounded by the spawn schedule; power-ups are bounded by their spawn interval.
- Score has two ceilings: the scoring formula applied to the counters, and a points-per-second limit.
- The client-claimed duration cannot exceed the server's.

The bounds are calibrated on real play: a perfect-aim bot and a human-model bot (`test/validate.test.ts`). Every recorded honest run passes, with at least a **2.3×** margin. A rejected run pays nothing, is stored as `rejected` with its reasons, and raises the account's `suspicion`. Accounts with suspicion ≥ 5 disappear from leaderboards.

**Farming cap:** level results pay at most 6000 coins per account per UTC day. The ad double works once per run, within 10 minutes of finishing, at most 10 times a day, only on the account's **latest** run (no run opened after it) and only on a run that paid coins (a 0-coin run does not spend one of the day's ads). The client sends the double only for the run it just finished and the server accepted; up to v0.17.0 a level without a ticket doubled the previous run again.
**Purchases** may carry a `requestId` (UUID, one per purchase intent). Under the account lock, a repeat of an id is answered with the first answer and charges nothing (a double-tapped mystery chest bought twice up to v0.17.0); answers are kept a day. Days for every daily rule are UTC days of the server clock; the profile carries `serverNow` and the client counts missions, the login calendar and their countdown by it, not by local midnight.

### 3. Sessions and CSRF
- Anonymous accounts get a 256-bit random token in an `HttpOnly; Secure; SameSite=Strict; Path=/api` cookie. **Sliding expiry:** a session ends after 180 days *without use*. Any authenticated request pushes `expires_at` back to a full 180 days and re-sends the cookie with a fresh `Max-Age`, at most once a day per session (one write); `POST /api/session` with a valid session renews it the same way. (Up to v0.17.0 sessions died 180 days after creation, even for daily players.)
- **A session that ends never silently becomes a new empty guest.** On a 401, a device holding an account's progress (a player id plus levels, stars, coins, gems or items) creates nothing: the account is marked lost and the Account screen asks: log in again with id + code (prefilled id), or keep this device's progress in a new account (adoption, section 3c). The client never keeps a secret it could re-authenticate with by itself: the only long-lived credential stays the login code, which is never stored. A device with no progress just gets a new guest.
- The database stores only `sha256(token)`. Tokens longer than 128 characters are refused before hashing.
- Logout deletes the session server-side; expired sessions are swept every 15 minutes. The Account screen has **"Switch to a new guest"**: it logs this device out (server-side) and opens a fresh guest account, after a second tap (and a stronger warning when the account left behind has no login code, since it could never be reopened). This is how a player leaves a shared or borrowed device.
- Every POST/PUT must carry the exact `Origin` of the site **and** `X-Requested-With: marble`. Cross-site forms can send neither.

### 3c. Offline progress adopted by a new account
Behind a carrier NAT or a school network, account creation can be refused for a while (section 5); the game then plays local runs. When an account is finally created, or when the player chooses "keep this device's progress" after a lost session, the new account may **adopt** the device's offline progress, once, in the creation request (`POST /api/session {adopt}`). The server trusts none of it, it only bounds it (`adoptionOf`, `server/app.ts`):
- **levels:** at most level 21 reached (20 cleared), and never past the first level the device has no stars for;
- **stars:** only on those levels, at most 3, best score 0 (nothing reaches a leaderboard);
- **coins:** at most 1000 and at most twice the clear rewards of the adopted levels;
- **nothing else:** no gems, items, boosters, stats, missions or scores;
- achievements and chapter chests the adopted state already satisfies are marked as had **without paying** them;
- the account stores `adopted_level`; the ranked Daily Tomb counts only levels cleared past it (server-replayed), so adoption cannot make a throwaway account tomb-eligible;
- a malformed adoption is ignored, never an error; an existing account never adopts anything (the path only runs when a new account is created).

Why it is safe: accounts are never merged, so adopted coins can only ever be spent by that new account; the most a forger gets is a one-time skip of 20 early levels and ≤ 1000 coins per account, and every account costs a token of the creation budget below. That is less than an hour of honest play, and no gems, items or board positions.

### 3b. Accounts on several devices (login code)
- A device starts as an anonymous guest account. To open the same account elsewhere, the player asks for a **login code** (`POST /api/account/code`, Account screen) and enters **player id + code** on the other device (`POST /api/session/login`).
- The code is 12 characters from a 32-letter alphabet (60 bits), generated on the server and shown once. Only `scrypt(salt, code)` is stored (`users.login_hash`); a new code replaces the old one.
- **A new code signs out every other device** of the account (only the session that asked for it stays). A player who fears the code leaked takes a new one, and whoever logged in with the old one is out at once.
- **Player ids:** new ids are `MS-` + 8 characters without 0/1/O/I. Accounts from before v0.6 were back-filled with 8 hex digits (with 0 and 1); login accepts both forms and reads a typed O as 0 and I as 1 (they appear in neither). The back-fill is collision-safe: a clash takes `md5(id || ':' || n)` for the next n, oldest account first, and duplicates left by an older failed migration are re-issued the same way (the oldest keeps its id), so the unique index can always be built. (Up to v0.17.0 about two thirds of legacy accounts could not log in, and a collision failed every boot.)
- Login: strict schema; the same generic `401 bad_login` for an unknown id, a missing code and a wrong code, and the same scrypt cost in each case; banned accounts get 403. 10 attempts per 15 minutes per IP, IPv6 per /64 (plus the nginx `marble_session` zone). At most 2 scrypt computations run at once (16 MB each) with a short waiting line; beyond it a login gets `503 busy` instead of exhausting memory and the libuv threads. There is no per-account lockout on purpose: it would let anyone lock a player out by knowing their public id.
- A successful login issues a **new** session token (no session fixation) and revokes the device's previous session.
- **Guest progress at login is not merged.** The device's previous account stays on the server exactly as it was and can be reopened with its own code; the Account screen warns before leaving an account with progress and no code. Merging would let farmed throwaway accounts pour coins/gems into a main account and would bypass the per-account daily caps.
- The client never uploads state at login: the server's full profile (name, coins, gems, progress, stars and best scores, stats, owned and equipped frogs and marble sets, boosters, missions, login calendar, achievements) replaces everything local. Device settings (volume, language, colour mode, text size) are not part of the account.

### 4. Input handling
- Strict zod schemas: unknown fields are rejected (no mass assignment); integers only, within ranges; strings bounded; UUIDs checked.
- Fastify's JSON parser rejects `__proto__` / `constructor` keys (prototype pollution).
- Body limit: 16 KB at the API and in nginx; 160 KB on the run-finish route only (both).
- **All SQL is parameterised** (`$1, $2 …`); no SQL string is ever built from input.
- Player names are normalised before they are checked (`server/names.ts`): NFKC (full-width and styled letters become plain ones), invisible characters removed (format controls, bidi marks, zero-width joiners, Hangul/braille fillers), runs of spaces collapsed, and a name mixing Latin with Cyrillic or Greek look-alikes folded into its majority script ("Pаvel" with a Cyrillic а becomes "Pavel"; pure Cyrillic, Turkish or Azerbaijani names stay as typed). Then they must match `^[\p{L}\p{N} _.-]{2,16}$`: no markup, no control characters. The game draws them on a canvas, never as HTML.
- Names are not unique, so **boards show every name with the last four characters of the player id** (`Nefer #7K3F`, tomb board, level boards and the duel intro): two players can never look the same.
- Error bodies are generic codes (`{"error":"bad_request"}`); stack traces only go to the server log. Cookies are redacted from logs.

### 5. Abuse limits
- **nginx, per client:** API 10 req/s (burst 20); account creation 6/min; 30 concurrent connections; slow-client timeouts. A client is an IPv4 address or an **IPv6 /64** (a `map` on the first 8 bytes of `$binary_remote_addr`): a home line or a VPS gets a whole /64, so keying the full IPv6 address would give one client 2^64 buckets.
- **API, per account:** 300 req/min overall, with tighter limits per route. Login is limited per client address (10/15 min), with the same IPv6 /64 rule (`ipKey`, `server/limits.ts`).
  - **Account creation** has token buckets (`TokenBuckets`): per client (IPv4 address / IPv6 /64) a burst of 30, refilled at 30/hour; per block (IPv4 /24 / IPv6 /48) a burst of 120 at 120/hour, so rotating through neighbouring addresses buys nothing. A school class or a carrier NAT can start 30 accounts at once; a refusal is `429 account_budget` with `Retry-After`, and the client keeps playing locally and adopts that progress later (3c). Renewing an existing session never spends the budget. (Up to v0.17.0: 10/hour per address, and the progress made meanwhile was wiped.)
  - Per-account rather than per-IP, so players behind one mobile carrier address (CGNAT) do not block each other.
  - The account bucket is used only for a cookie that belongs to a live session; an invented or expired cookie falls back to the address bucket, so rotating bogus cookies buys no fresh buckets.
- **Replay work:** one replay in flight per account, a bounded queue, 503 + `Retry-After` when full (section 2).
- fail2ban bans IPs that keep tripping nginx's limits, and SSH brute force.

### 6. Browser hardening (`deploy/marble-headers.conf`)
- **CSP:**
  - `default-src 'self'` with no third-party origins at all.
  - `object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
  - Tested against the built game: it runs with zero violations.
- **Other headers:** HSTS (1 year), `nosniff`, a strict `Referrer-Policy`, a `Permissions-Policy` that denies camera, microphone and geolocation, and COOP.
- The service worker never caches `/api/` (no personal data in CacheStorage, no stale profiles).

### 7. Server (`deploy/`)
- **TLS:** 1.2/1.3 with AEAD ciphers only; port 80 only redirects or answers ACME; certbot auto-renews.
- **Firewall:** ufw denies all inbound except SSH (rate-limited), 80 and 443. The API binds to 127.0.0.1 and Postgres to localhost.
- **SSH:** key-only, no root login, `MaxAuthTries 3`.
- **Updates:** unattended security upgrades, with automatic reboot at 04:30.
- **Kernel:** sysctl hardening (syncookies, rp_filter, no redirects, kptr/dmesg restrict).
- **API process:**
  - Runs as the `marble` system user (no shell).
  - systemd sandbox: `ProtectSystem=strict`, no capabilities, `NoNewPrivileges`, the `@system-service` syscall filter, loopback-only IP access, and 512 MB memory.
- **PostgreSQL:**
  - scram-sha-256, and `pg_hba` allows only the two marble roles, from localhost.
  - `marble_app` can only SELECT/INSERT/UPDATE/DELETE. It has no DDL, no TRUNCATE and no role creation, with statement and lock timeouts (verified).
  - The operators' audit trail `admin_log` is **append-only** for `marble_app` (INSERT and SELECT only): a compromised API cannot rewrite or erase it. The schema migration revokes the rest on every deploy.
  - Schema changes run in a separate deploy step as `marble_owner`. That password is only in a root-only file, never in the running service's environment.
- **Secrets:** `/etc/marble/*.env` files, mode 600, owned by root. Nothing secret is in the repository.
- **Backups:** nightly `pg_dump` as `marble_owner`, gzip-compressed and encrypted with an **age public key**. The private key is kept offline, so the server cannot read its own backups. 14-day rotation.
  - Best practice: make the key pair on your own machine and give setup only the public half (`BACKUP_AGE_RECIPIENT=age1… ./setup-ubuntu.sh`). Without it, setup generates the pair on the server and you must copy the private key off and `shred` it.
  - `marble-backup.service` is sandboxed like the API: `NoNewPrivileges`, `ProtectSystem=strict` with only `/var/backups/marble` writable, no capabilities, loopback-only network, a syscall filter. It needs no `sudo`.
  - **Off-site copy:** a second machine *pulls* the encrypted files every night. Pulling means a compromised server can neither reach nor delete the off-site copies, and the files are encrypted, so the off-site host learns nothing. A backup on the same disk does not survive the disk. One-time setup on the server: a `marble-pull` user whose only SSH key is forced to read-only rsync of the backup directory, and group read on the (encrypted) files:
    ```bash
    sudo adduser --disabled-password --gecos '' marble-pull
    sudo chgrp marble-pull /var/backups/marble && sudo chmod 750 /var/backups/marble
    # backups group-readable: UMask=0027 in marble-backup.service, umask 027 in backup.sh
    echo 'command="rrsync -ro /var/backups/marble",restrict ssh-ed25519 AAAA... offsite' | sudo tee /home/marble-pull/.ssh/authorized_keys
    ```
    and on the off-site machine, from cron: `rsync -a marble-pull@server: ./marble-backups/` (keep more than 14 days there).
- **Deploys** (`deploy/deploy.sh`): `npm ci`, the tests, `npm audit --omit=dev --audit-level=high`, then build, upload to a fresh `mktemp -d` staging directory (never a predictable `/tmp` path: whatever is in it is installed as root), migrate and restart.
- **Development:** the Vite dev server binds `localhost` only; `VITE_LAN=1 npm run dev` (or `npm run dev -- --host`) opens it to the LAN for testing on a phone.

## Honest limits
Since every run is replayed, a result can no longer be forged: score, coins, combos and clears are what the server's own simulation produced from the inputs. What is left:
- **Playing better than you can:** an aimbot or a slowed-down client produces *legal* inputs. The replay accepts them; the heuristics (2c) score them for review, the time checks stop runs faster than real time, and a slowed run is only flagged.
- **Seed knowledge:** the seed is sent to the client before play (it must simulate). A modified client could look ahead at upcoming colours. Campaign seeds are fresh per ticket; the tomb's ranked seed is secret until a ranked attempt starts.
- **The Daily Tomb board is shared, so its seed can be shared.** Everyone races the same marbles (that is the point of the board), so once any player starts today's ranked attempt they know the ranked seed, and could pass it to someone who has not played yet. That person could rehearse the board offline (or have a bot search it) and then play it for real. What it costs: the leaking account spends its own ranked attempt for the day and must be at least a day old with three cleared campaign levels, so leaking needs one prepared account per day; account creation is limited per address (IPv6 per /64). What still holds: the rehearsed run must still be *played* in real time (`sim_faster_than_wall`), every input is replayed, and the heuristics score it. A collusion ring with prepared accounts can still do it; per-player seeds would stop it but would make the board rank luck, so we keep one board and watch the top of it (`admin suspects`).
- **Floating point:** the sim avoids transcendental functions; `+ − × ÷ sqrt` are exact in IEEE 754 on every engine. A desync is still paid from the server's result, so it cannot be exploited.

## Runbook
```sql
-- Ban / unban
UPDATE users SET banned = true  WHERE id = '...';
-- Most suspicious accounts
SELECT id, name, suspicion FROM users ORDER BY suspicion DESC LIMIT 20;
-- Why runs were rejected
SELECT user_id, level, flags, result FROM runs WHERE status = 'rejected' ORDER BY finished_at DESC LIMIT 50;
-- Runs the automation heuristics scored highest (review only)
SELECT r.user_id, r.level, p.suspicion, p.signals FROM replays p JOIN runs r ON r.id = p.run_id ORDER BY p.suspicion DESC LIMIT 50;
-- Desyncs (modified client or an engine difference)
SELECT run_id, sim_version, created_at FROM replays WHERE desync ORDER BY created_at DESC LIMIT 50;
-- Kill every session of an account
DELETE FROM sessions WHERE user_id = '...';
```
Checks: `ufw status verbose`, `fail2ban-client status`, `journalctl -u marble-api -f`, `systemctl list-timers marble-backup.timer`.
### Restore
Do it once a month on another machine as a drill. The dump carries no owners and no grants (`--no-owner --no-privileges`), so it must be loaded **as `marble_owner` into a database prepared by `postgres.sql`**: then every table is owned by `marble_owner` and the app role gets its rights from the owner's default privileges. (Piping it into `psql` as `postgres`, as this runbook said before, gives tables the app cannot use.)
```bash
# 1. Roles and an empty database, if this machine has none (setup-ubuntu.sh does this):
sudo -u postgres psql -v ON_ERROR_STOP=1 -v owner_pw="'...'" -v app_pw="'...'" -f deploy/postgres.sql
# 2. Load the dump as the owner, all or nothing:
age -d -i marble-backup.key marble-YYYYMMDD-HHMM.sql.gz.age | gunzip \
  | psql "postgres://marble_owner:...@127.0.0.1:5432/marble" -v ON_ERROR_STOP=1 --single-transaction
# 3. Re-apply the schema rules (admin_log append-only, new columns) as the owner:
sudo sh -c 'set -a; . /etc/marble/owner.env; set +a; node /srv/marble/api/index.mjs --migrate-only'
# 4. Check the app role can work:
psql "postgres://marble_app:...@127.0.0.1:5432/marble" -c 'SELECT count(*) FROM users'
```

## Tests
- `test/server.test.ts`: attack tests against real Postgres (PGlite) through the real HTTP stack. They cover:
  - forged tokens and CSRF
  - SQL injection, mass assignment, prototype pollution, oversized bodies
  - BOLA, replay and expired tickets
  - double spend, parallel claims, lost updates
  - score and counter forgeries, farming, the ad double
  - headers and rate limits
  - login: second-device round trip, one player cannot open another's account, hashed/rotating codes, CSRF, rate limit
- `test/accounts.test.ts` and `test/session.test.ts` (v0.17.0 bug review, fake clock): sliding sessions over two years of play, renewal writes and cookie re-sends, lost sessions never replaced by an empty guest (log in again / keep progress), creation buckets per address and /24, adoption bounds (caps, star gaps, no gems/chest/achievement payouts, tomb still locked), 10 000 legacy ids and colliding back-fills, the latest-run ad double, purchase de-duplication, the server UTC day on the client, deferred replays (busy not counted, background pay, tomb attempt kept), the CSPRNG chest dice.
- `test/sync.test.ts`: the online client against the real API: full state replacement at login (nothing of a guest leaks in), that slow, rate-limited or failed answers never leave the screen out of step with the server, 503 retries, and "switch to a new guest".
- `test/security.test.ts`: regressions of the v0.16.0 review: the tomb's practice seed is not the ranked one and fresh accounts cannot start ranked; one replay per ticket and per account, the bounded queue and 503 retry, timeouts and crashes keeping the ticket (and the tomb attempt) alive; a new login code signing out other devices; IPv6 /64 keys in the API and nginx; bogus cookies not resetting the limiter; the nginx finish body limit; `mktemp` staging; `admin_log` append-only; the backup sandbox and restore runbook; the dev server bind; rejected duel entries closed; name normalisation and board tags.
- `test/validate.test.ts`: recorded honest runs must pass; the same runs forged must fail.
- `test/server.test.ts` (replay red team): edited scores/hashes, logs with a swapped seed, inputs before reload, uncharged power casts, a run sent faster than wall time, slowed runs, oversize and malformed logs, version mismatch, parallel finishes, the tomb's single ranked try and voiding, duel validation of both runs.
- `test/sim*.ts`, `test/replay.test.ts`: determinism (fuzzed inputs, every hero), golden replays, the worker pool (timeout, crash), the verdict table.
- `test/heuristics.test.ts`: a perfect script scores high, a human-like run low, a touch player stays moderate.

## Sources
- [OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) and the [Rapid7 summary](https://www.rapid7.com/blog/post/2023/06/08/owasp-top-10-api-security-risks-2023/)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [MDN: session management](https://developer.mozilla.org/en-US/docs/Web/Security/Authentication/Session_management)
- Server-authoritative validation for web games: [DEV: "Don't trust the score"](https://dev.to/gowtham_r_2002/dont-trust-the-score-building-server-authoritative-validation-for-a-prize-based-mobile-game-246i), [Unity cheat prevention](https://docs.unity.com/en-us/cloud-code/cheat-prevention), [Playgama on HTML5 leaderboards](https://playgama.com/blog/business-faqs/how-to-prevent-cheating-on-client-side-leaderboards-in-html5/)
- Ubuntu hardening: [tecmint UFW/Fail2ban/AppArmor](https://www.tecmint.com/hardening-ubuntu-server/), [oneuptime checklist](https://oneuptime.com/blog/post/2026-03-02-how-to-harden-ubuntu-server-a-complete-security-checklist/view), [Ubuntu 26.04 hardening](https://computingforgeeks.com/harden-ubuntu-2604-server/)
- nginx/TLS: [Akamai TLS best practices](https://www.akamai.com/cloud/guides/getting-started-with-nginx-part-4-tls-deployment-best-practices/), [nginx admin's handbook](https://github.com/nookery/nginx-admins-handbook), [Express behind nginx](https://dev.to/kmsaifullah/backend-security-for-expressjs-with-nginx-vps-4afm)
- PostgreSQL: [Percona security best practices](https://www.percona.com/blog/postgresql-database-security-best-practices/), [Bytebase Postgres security](https://www.bytebase.com/reference/postgres/how-to/postgres-security-best-practices)
