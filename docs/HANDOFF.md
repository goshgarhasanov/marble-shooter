# HANDOFF: server security work (written 2026-12-09, power cut)

If you are a new Claude or a new terminal: **read this file first, then continue from "NEXT STEPS".**
Rules: code, comments and logs in English. NO Claude Co-Authored-By lines and no session links in commits.
Bump the version on every change, add a CHANGELOG entry and a git tag. Run at most about 4 parallel processes.

## What the user asked (in order, latest last)
1. 100 levels, each harder than the last; background changes per level; colourful 4K backgrounds; strong explosions. DONE (v0.2–v0.4.1).
2. Separate music and sfx on/off buttons. DONE.
3. Keep improving by playing the game myself (playtest bot). Missions, achievements and UI added. DONE up to v0.4.1.
4. "full security review, cheat yazamasınlar" (stop cheating).
5. The game will run on an **Ubuntu server with a backend and a database** → research and apply all important server-side security measures.
6. "Try to hack it yourself, find holes, close them; keep hacking continuously."
7. Unanswered: what "/us" meant.

## State of the code (v0.4.1 committed; everything below is UNCOMMITTED, or in a WIP commit if one exists)
Backend in `server/`. Fastify 5, zod 4, pg, PGlite for tests and dev.
- `server/db.ts`
  - Pool with statement_timeout 5s; `tx()` helper; SCHEMA; `migrate()` runs one statement at a time.
  - Tables: users, sessions (sha256 of token), runs, level_results, missions, daily_rewards, achievements, ad_rewards.
  - Unique partial index `runs_one_open`: one open run per user.
- `server/validate.ts`: plausibility checks on submitted runs.
  - `maxScore`, `maxScoreForTime` (SCORE_PER_SECOND=600), `feedSeconds`, `minDurationSeconds` (= max(6, balls*0.1, feed*0.5)), `meterSeconds`, `maxCoins`.
  - Fire rate: at most 9 shots/s.
- `server/app.ts`: the API, which computes all rewards on the server.
  - Session: HttpOnly, Secure, SameSite=Strict cookie `ms_sid` with path /api; only the hash is stored in the DB.
  - CSRF: requires exact Origin plus header `x-requested-with: marble`.
  - Rate limits are keyed per account (`accountKey`); session creation is limited per IP (10/hour).
  - `lockUser()` takes SELECT ... FOR UPDATE in every money transaction, so races are closed.
  - Routes:
    - POST /api/session, /api/session/logout; GET /api/me; PUT /api/me/name.
    - POST /api/account/code (new login code, shown once); POST /api/session/login {id, code} (open the account on another device).
    - POST /api/runs {level, boosters}; POST /api/runs/:id/finish; POST /api/runs/:id/double (ad, 10/day, within 10 min).
    - POST /api/shop/buy, /api/shop/equip; POST /api/missions/:i/claim, /api/missions/bonus; POST /api/daily/claim.
    - GET /api/leaderboard/:level (hides suspicion ≥ 5 and banned); GET /api/health.
  - Rejected runs: status 'rejected' plus suspicion+1.
- `server/index.ts`: production entry.
  - Env: DATABASE_URL (app role, DML only), SITE_ORIGIN (https required), HOST=127.0.0.1, PORT=8787.
  - `--migrate-only` runs the schema with the OWNER role, as a separate root deploy step.
  - A sweep every 15 min deletes expired sessions and abandons stale runs.
- `server/dev.ts`: local API on PGlite (`npm run api:dev`, data in .data/pglite).
- `test/server.test.ts`: 53 red-team tests, all passing. Covers CSRF, forged tokens, SQL injection, mass assignment, prototype pollution, body size, BOLA, replay, double spend, parallel claims, mission lost update, ad double, booster reuse, score/time bounds, headers, rate limit. `npm test`: 124 passing.
- Client: `src/net/server.ts` (active only when `VITE_SERVER=1`). Every server reply REPLACES the local profile, missions and achievements (`replaceProfile`, `replaceMissions`, `replaceAchievements`), but only the newest reply, once the request queue is idle (an older reply would undo a newer optimistic action: the "skins revert on level 2" bug). A failed mutation triggers a GET /me resync; 429s are retried using Retry-After for up to 75 s. `onSync` lets main.ts redraw the open screen; `login()` / `newLoginCode()` back the Account screen (`AccountScene`, from Profile). Hooked into:
  - GameScene: `net.startRun` in applyBoosters, `net.finishRun` in recordRun, `net.doubleLastRun`.
  - ShopScene: buy/equip. MissionsScene: claims. NameScene: rename. main.ts: `net.boot()`.
- `public/sw.js`: /api/ is now NEVER cached (found as a hole).
- `vite.config.ts`: proxy `/api` → 127.0.0.1:8787 for dev and preview.
- package.json scripts: `api:dev`, `build:server` (esbuild → dist-server/index.mjs), `build:online`.
- .gitignore: `.data/` and `dist-server/` added.
- New deps: fastify, @fastify/cookie, @fastify/helmet, @fastify/rate-limit, zod, pg; dev: @electric-sql/pglite, @types/pg.

## E2E already verified
Online snapshot (VITE_SERVER=1) through vite preview on 5175 + dev API: the real game cleared level 1 twice (perfect bot and human bot) and the server ACCEPTED both. Server-measured durations were 33.9s and 23.7s; the minimum for L1 is 13.3s.
A calibration run (scratchpad bot, levels 1 5 10 20 40 60 80 100) was in progress. Its outputs are `cal_perfect.jsonl` and `cal_human.jsonl` in /tmp/claude-1000/s/508748481613/scratchpad/bot/, with a `dur` field. They may be lost on reboot; if so, rerun:
`cd <scratch>/bot && SKILL='{delay:0,jitter:0,swapChance:1}' CAP=240 python3 run.py 1 5 10 20 40 60 80 100` against the offline snapshot on port 5174 (build: `VITE_EXPOSE_GAME=1 npx vite build --outDir <scratch>/snap`, serve: `python3 -m http.server 5174 --bind 127.0.0.1`).
Check: `dur` must stay well above `minDurationSeconds(level)` for every level (≥1.5x margin). If not, lower the 0.5 feed factor.

## NEXT STEPS (do in this order)
1. DONE: calibration (11 real runs pass, min margin 2.3x; test/validate.test.ts). Shots lower bound, full-pop rule, daily run-coin cap 6000 added.
2. Write `deploy/`:
   - `nginx.conf`:
     - 80→443 redirect, TLS 1.2/1.3, HSTS, `server_tokens off`.
     - Headers: CSP `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob: data:; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, X-Content-Type-Options, Referrer-Policy, Permissions-Policy.
     - `limit_req_zone` per IP (api ~10r/s burst 20, session stricter), `limit_conn`, `client_max_body_size 16k` on /api.
     - `proxy_pass http://127.0.0.1:8787`, setting X-Forwarded-For, X-Real-IP and Host.
     - Static dist served with long cache for /assets/; sw.js and index.html no-cache.
     - Verify the CSP against the built game in a browser (Phaser must not need eval).
   - `marble-api.service` (systemd):
     - User=marble, EnvironmentFile=/etc/marble/api.env (600).
     - Hardening: NoNewPrivileges, ProtectSystem=strict, ProtectHome, PrivateTmp, PrivateDevices, MemoryMax, RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX, CapabilityBoundingSet=, SystemCallFilter=@system-service, Restart=on-failure.
   - `postgres.sql`:
     - Roles marble_owner (owns schema) and marble_app (LOGIN, only SELECT/INSERT/UPDATE/DELETE plus sequence usage; no DDL). REVOKE ALL ON SCHEMA public FROM PUBLIC.
     - scram-sha-256; listen_addresses=localhost; pg_hba allows only local/127.0.0.1 with scram.
   - `setup-ubuntu.sh`:
     - Packages and services: apt upgrade, unattended-upgrades, ufw (deny incoming; allow 22/80/443), fail2ban (sshd + nginx-limit-req jails).
     - sshd: PermitRootLogin no, PasswordAuthentication no.
     - App setup: create user marble, certbot for TLS, node 22, postgres.
   - `backup.sh` + timer: nightly pg_dump | gzip | gpg/age encrypt, 14-day rotation, a restore test, logrotate/journald.
3. Write `docs/SECURITY.md`. Cover the threat model, each layer, the honest limits (a client-side simulation cannot stop aimbots/speed within the bounds; rewards are bounded by server rules), the runbook (ban: `UPDATE users SET banned=true`), and the research sources:
   - OWASP API Top 10 2023, OWASP Session Management cheat sheet.
   - Ubuntu hardening guides; nginx hardening; Postgres least privilege / scram.
   - "server-authoritative / replay validation" anti-cheat articles.
4. Add an npm audit step; consider `@fastify/under-pressure`.
5. Keep hacking: try new cheats and add each as a test in test/server.test.ts. Ideas:
   - Stars via low `shots` (starsFor trusts shots; bound shots ≥ balls/maxPerShot?).
   - Leaderboard name abuse.
   - Account farming via many IPs (coins aren't transferable, so low risk).
   - Midnight UTC daily-claim edge.
   - Reward for replaying a cleared level (farm clearBase: consider a reduced repeat reward or a daily coin cap).
6. Bump the version to **0.5.0** (server-authoritative backend). Update CHANGELOG, README (server mode section), commit (no AI attribution), and `git tag v0.5.0`.
7. Update the memory file `project_marble_shooter.md`.
8. Ask the user what "/us" meant.

## Background processes that were running (gone after a reboot)
- vite dev on 5173; python http.server on 5174 (offline snapshot); vite preview on 5175 (online snapshot); dev API on 8787 (PGlite memory); two calibration bots.

## Auto-resume listener
`scripts/resume-on-ac.sh` runs as the systemd user service `marble-resume.service` (enabled, starts at login). It waits for AC power, then runs `claude -p --permission-mode auto` with "read HANDOFF.md and continue". It fires once; marker file: `~/.cache/marble-resume.done`. Log: `~/.cache/marble-resume.log`.
Disable it: `systemctl --user disable --now marble-resume.service`.

## RESUME REPORT (2026-12-09, interactive session)
All NEXT STEPS done: calibration ✔, deploy/ ✔ (nginx, snippets, systemd, postgres.sql verified on PGlite, setup-ubuntu.sh, backup, deploy.sh, bash -n clean), SECURITY.md ✔, npm audit 0 ✔, v0.5.0 + CHANGELOG + README + tag ✔.
The auto-resume listener fired a duplicate session (11:04); its deploy/ writes were checked and replaced. Service is DISABLED now.
Open: nginx -t not run locally (nginx not installed) — run on the server. "/us" question still unanswered.
