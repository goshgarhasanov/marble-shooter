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
| Player with DevTools | free coins, unlocked levels, 3 stars, a leaderboard top spot | server-authoritative economy + plausibility validation |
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

### 2. Plausibility validation (`server/validate.ts`)
A submitted result must fit what the game's physics allow **in the time the server measured**:
- Minimum clear time: half the chain's feed time. The chain feeds no faster than `marchSpeed × level speed`.
- Shot count: no more than the fastest fire rate allows. On a clear, no fewer than the marbles popped divided by 12 (this blocks 1-shot 3-star forgeries).
- Marbles popped: at most the level's marbles plus the shots fired. A clear without a full meter must pop the whole chain.
- Combo, streak and gap-shot counters are bounded by each other.
- Coins are bounded by the spawn schedule; power-ups are bounded by their spawn interval.
- Score has two ceilings: the scoring formula applied to the counters, and a points-per-second limit.
- The client-claimed duration cannot exceed the server's.

The bounds are calibrated on real play: a perfect-aim bot and a human-model bot (`test/validate.test.ts`). Every recorded honest run passes, with at least a **2.3×** margin. A rejected run pays nothing, is stored as `rejected` with its reasons, and raises the account's `suspicion`. Accounts with suspicion ≥ 5 disappear from leaderboards.

**Farming cap:** level results pay at most 6000 coins per account per UTC day. The ad double works once per run, within 10 minutes of finishing, and at most 10 times a day.

### 3. Sessions and CSRF
- Anonymous accounts get a 256-bit random token in an `HttpOnly; Secure; SameSite=Strict; Path=/api` cookie, valid for 180 days.
- The database stores only `sha256(token)`. Tokens longer than 128 characters are refused before hashing.
- Logout deletes the session server-side; expired sessions are swept every 15 minutes.
- Every POST/PUT must carry the exact `Origin` of the site **and** `X-Requested-With: marble`. Cross-site forms can send neither.

### 3b. Accounts on several devices (login code)
- A device starts as an anonymous guest account. To open the same account elsewhere, the player asks for a **login code** (`POST /api/account/code`, Account screen) and enters **player id + code** on the other device (`POST /api/session/login`).
- The code is 12 characters from a 32-letter alphabet (60 bits), generated on the server and shown once. Only `scrypt(salt, code)` is stored (`users.login_hash`); a new code replaces the old one.
- Login: strict schema; the same generic `401 bad_login` for an unknown id, a missing code and a wrong code, and the same scrypt cost in each case; banned accounts get 403. 10 attempts per 15 minutes per IP (plus the nginx `marble_session` zone). There is no per-account lockout on purpose: it would let anyone lock a player out by knowing their public id.
- A successful login issues a **new** session token (no session fixation) and revokes the device's previous session.
- **Guest progress at login is not merged.** The device's previous account stays on the server exactly as it was and can be reopened with its own code; the Account screen warns before leaving an account with progress and no code. Merging would let farmed throwaway accounts pour coins/gems into a main account and would bypass the per-account daily caps.
- The client never uploads state at login: the server's full profile (name, coins, gems, progress, stars and best scores, stats, owned and equipped frogs and marble sets, boosters, missions, login calendar, achievements) replaces everything local. Device settings (volume, language, colour mode, text size) are not part of the account.

### 4. Input handling
- Strict zod schemas: unknown fields are rejected (no mass assignment); integers only, within ranges; strings bounded; UUIDs checked.
- Fastify's JSON parser rejects `__proto__` / `constructor` keys (prototype pollution).
- Body limit: 16 KB at the API and in nginx.
- **All SQL is parameterised** (`$1, $2 …`); no SQL string is ever built from input.
- Player names match `^[\p{L}\p{N} _.-]{2,16}$`: no markup, no control or bidi characters. The game draws them on a canvas, never as HTML.
- Error bodies are generic codes (`{"error":"bad_request"}`); stack traces only go to the server log. Cookies are redacted from logs.

### 5. Abuse limits
- **nginx, per IP:** API 10 req/s (burst 20); account creation 6/min; 30 concurrent connections; slow-client timeouts.
- **API, per account:** 300 req/min overall, with tighter limits per route. Account creation is limited per IP (10/hour).
  - Per-account rather than per-IP, so players behind one mobile carrier address (CGNAT) do not block each other.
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
  - Schema changes run in a separate deploy step as `marble_owner`. That password is only in a root-only file, never in the running service's environment.
- **Secrets:** `/etc/marble/*.env` files, mode 600, owned by root. Nothing secret is in the repository.
- **Backups:** nightly `pg_dump`, gzip-compressed and encrypted with an **age public key**. The private key is kept offline, so the server cannot read its own backups. 14-day rotation. Copy them off-site too.
- **Deploys** (`deploy/deploy.sh`): `npm ci`, the tests, `npm audit --omit=dev --audit-level=high`, then build, upload, migrate and restart.

## Honest limits
The game simulation runs in the browser, so a skilled cheater can always **play better than they really can**: aim assist, a slowed-down chain, a modified client. The server cannot see the screen. What it guarantees is that such a player earns **no more than the rules allow for the time actually spent**:
- They cannot clear faster than the bounds.
- They cannot get coins the level could not drop, or exceed the daily cap.
- They cannot double-claim, buy without coins, or skip levels.

Full protection would need deterministic replay of every input on the server: the client sends its inputs and the server re-simulates the run (the seed is already issued per run). That is the next step if a competitive leaderboard with prizes is ever added.

## Runbook
```sql
-- Ban / unban
UPDATE users SET banned = true  WHERE id = '...';
-- Most suspicious accounts
SELECT id, name, suspicion FROM users ORDER BY suspicion DESC LIMIT 20;
-- Why runs were rejected
SELECT user_id, level, flags, result FROM runs WHERE status = 'rejected' ORDER BY finished_at DESC LIMIT 50;
-- Kill every session of an account
DELETE FROM sessions WHERE user_id = '...';
```
Checks: `ufw status verbose`, `fail2ban-client status`, `journalctl -u marble-api -f`, `systemctl list-timers marble-backup.timer`.
Restore drill (do it once a month on another machine): `age -d -i marble-backup.key FILE | gunzip | psql`.

## Tests
- `test/server.test.ts`: attack tests against real Postgres (PGlite) through the real HTTP stack. They cover:
  - forged tokens and CSRF
  - SQL injection, mass assignment, prototype pollution, oversized bodies
  - BOLA, replay and expired tickets
  - double spend, parallel claims, lost updates
  - score and counter forgeries, farming, the ad double
  - headers and rate limits
  - login: second-device round trip, one player cannot open another's account, hashed/rotating codes, CSRF, rate limit
- `test/sync.test.ts`: the online client against the real API: full state replacement at login (nothing of a guest leaks in), and that slow, rate-limited or failed answers never leave the screen out of step with the server.
- `test/validate.test.ts`: recorded honest runs must pass; the same runs forged must fail.

## Sources
- [OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) and the [Rapid7 summary](https://www.rapid7.com/blog/post/2023/06/08/owasp-top-10-api-security-risks-2023/)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [MDN: session management](https://developer.mozilla.org/en-US/docs/Web/Security/Authentication/Session_management)
- Server-authoritative validation for web games: [DEV: "Don't trust the score"](https://dev.to/gowtham_r_2002/dont-trust-the-score-building-server-authoritative-validation-for-a-prize-based-mobile-game-246i), [Unity cheat prevention](https://docs.unity.com/en-us/cloud-code/cheat-prevention), [Playgama on HTML5 leaderboards](https://playgama.com/blog/business-faqs/how-to-prevent-cheating-on-client-side-leaderboards-in-html5/)
- Ubuntu hardening: [tecmint UFW/Fail2ban/AppArmor](https://www.tecmint.com/hardening-ubuntu-server/), [oneuptime checklist](https://oneuptime.com/blog/post/2026-03-02-how-to-harden-ubuntu-server-a-complete-security-checklist/view), [Ubuntu 26.04 hardening](https://computingforgeeks.com/harden-ubuntu-2604-server/)
- nginx/TLS: [Akamai TLS best practices](https://www.akamai.com/cloud/guides/getting-started-with-nginx-part-4-tls-deployment-best-practices/), [nginx admin's handbook](https://github.com/nookery/nginx-admins-handbook), [Express behind nginx](https://dev.to/kmsaifullah/backend-security-for-expressjs-with-nginx-vps-4afm)
- PostgreSQL: [Percona security best practices](https://www.percona.com/blog/postgresql-database-security-best-practices/), [Bytebase Postgres security](https://www.bytebase.com/reference/postgres/how-to/postgres-security-best-practices)
