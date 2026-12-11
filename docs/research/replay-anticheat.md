# Deterministic replay anti-cheat: research

Status: research, 2026-12-11. No production code changed.
Scope: move from "plausible counters" (`server/validate.ts`) to "the server replays the run and computes the result itself". The same mechanism powers the **Daily Tomb** (one seed for everyone) and **friend ghost duels**.

Throwaway experiments for this document are in `/tmp/claude-1000/s/501243216829/scratchpad/research-replay/` (`sim.ts`, `bench.ts`, `mathprobe.js`, `server.cjs`). The numbers below come from them.

---

## TL;DR: recommended design

1. **The sim is a pure function**: `simulate(levelParams, seed, inputLog) -> { result, score, shots, …, stateHash, timeline }`. It lives in `src/core/sim/`, has no Phaser and no DOM, and runs the same in the browser, in Node and in a worker thread.
2. **Fixed 60 Hz tick.** All game time is an integer tick count. Phaser's frame `delta` only feeds an accumulator that decides how many ticks to run. Render interpolation is optional.
3. **IEEE doubles, used carefully** (no fixed point). Inside the sim, only `+ - * /`, `Math.sqrt`, `Math.floor`/`round`/`abs`/`min`/`max` and 32-bit integer ops are allowed. **No `Math.sin/cos/tan/atan2/hypot/pow/exp/log`**: we measured them giving different results in Node 22, Chrome 157 and Firefox 161 (see §1.2). Track geometry is baked into a versioned data file. Aim is logged as an integer vector, not as an angle.
4. **Seeded `sfc32` PRNG**, with separate streams for chain colours, shooter colours, power-ups and coins. The server seed is already issued by `POST /api/runs` (`server/app.ts:364`), but the client **ignores it today**.
5. **Canonical sim space.** The track, scale and bounds are the same on every device. The viewport only changes the render transform.
6. **Input log** = tick-stamped `FIRE(aimX, aimY)`, `SWAP`, `PAUSE/RESUME`, `CONTINUE(adToken)` and `AD_BOMB(adToken)`, plus an optional 20 Hz aim-trace stream (anti-bot telemetry and ghost rendering). It is deflated and about 1–8 KB for a 3-minute level.
7. **Server**: `/runs/:id/finish` takes the log. A `worker_threads` pool replays it, with a deterministic tick cap plus a 2 s wall-clock kill. We measured **0.1–0.42 s of CPU per 3-minute replay** in the worst case. The server pays out from **its own** result. `validate.ts` stays as a cheap pre-filter and as a cross-check.
8. **`SIM_VERSION`** is stamped on every ticket. The server keeps the last N sim bundles. Golden-replay tests fail if behaviour changes without a version bump.
9. **Rollout**: shadow mode first (verify, log desyncs, still pay from counters), then enforce, then the Daily Tomb, then duels.

---

## 1. Determinism in JavaScript

### 1.1 What IEEE-754 and ECMAScript guarantee

- Basic arithmetic (`+ - * /`) and `sqrt` are *correctly rounded* under IEEE-754. ECMAScript defines `Number::add`, `multiply` and the rest as IEEE-754-2019 operations with round-to-nearest-even, and it does not allow contraction into FMA. On every current 64-bit engine (SSE2 / ARM64; no x87), these give **bit-identical results**. Conversions to int32 (`|0`, `>>>`, `Math.imul`) are exact.
- **Transcendentals are not specified.** ECMA-262 only *recommends* fdlibm for `sin/cos/tan`, so precision is implementation-defined ([esdiscuss: accuracy of special functions](https://esdiscuss.org/topic/es6-accuracy-of-special-functions), [Mozilla: use fdlibm for sin/cos/tan](https://groups.google.com/a/mozilla.org/g/dev-platform/c/0dxAO-JsoXI)). V8 and SpiderMonkey ship *different* fdlibm ports, and JavaScriptCore has historically used the system libm ([Tom MacWright: "Math keeps changing"](https://macwright.com/2020/02/14/math-keeps-changing)). Results also change **between versions of the same engine**: one physics engine's sim diverged between Node 20 and Chrome 149 in `Math.sin`/`cos` while `sqrt` matched ([bounce issue #8](https://codeberg.org/perplexdotgg/bounce/issues/8)). In 2026 V8 moved `tan` to LLVM's libm ([stdlib: "Whose maths is it?"](https://dev.to/stdlib/whose-maths-is-it-knc)).
- Practitioner consensus: floating point across compilers, engines and instruction sets is hard to make deterministic, with "no silver bullet" ([Gaffer On Games: floating point determinism](https://gafferongames.com/post/floating_point_determinism), [Rune: making JS deterministic](https://developers.rune.ai/blog/making-js-deterministic-for-fun-and-glory/)). Fixed point is the most robust option ([planck.js across runtimes](https://salivity.github.io/planck.js/article/is-planck-js-deterministic-across-js-runtimes), [fixed-point TS engine](https://dev.to/shaisrc/deterministic-physics-in-ts-why-i-wrote-a-fixed-point-engine-4b0l)). It costs a full rewrite, though, and we do not need it if we stay inside the guaranteed subset above.

### 1.2 Our own measurement (this machine, 2026-12-11)

`mathprobe.js` hashes 200,000 results of each function over the same inputs, bit-exact via `Float64Array`:

| fn | Node 22.22 (V8 12.x) | Chrome 157 | Firefox 161 |
|---|---|---|---|
| `sin` | b87b8ee0 | **bf54a444** | **ddcb4efc** |
| `cos` | 25e6f044 | **b367dafc** | **c20ded94** |
| `tan` | fab70d24 | **eb4494ac** | fab70d24 |
| `atan2` | c6f5f46e | **f276c901** | c6f5f46e |
| `hypot` | 173baf5e | 173baf5e | **262d7772** |
| `pow` | 45aeaa87 | b56cb1d0 | b56cb1d0 |
| `exp` | 13a5bb0d | **4d6b961e** | 13a5bb0d |
| `log` | b292b65a | **b665e43a** | b292b65a |
| `sqrt` | f45db4f1 | f45db4f1 | f45db4f1 |
| `x*1.1 + 0.3/(x+2000)` | 9f0698cd | 9f0698cd | 9f0698cd |

Takeaways:
- `sin` and `cos` give **three different answers** from three engines. **Node (the server) disagrees with Chrome (most players)** on 6 of the 8 transcendental functions.
- `Math.hypot` differs in Firefox. Our `Polyline` builds its arc-length table with `hypot`, so the track itself would differ in Firefox.
- Only `sqrt` and plain arithmetic agree everywhere. Safari/JavaScriptCore was not tested here (no macOS); assume it differs too.
- **jsdom does not help**: it runs on Node's V8, so a jsdom run proves nothing that a Node run doesn't. Cross-engine checks need real browsers (Playwright Chromium/Firefox/WebKit).

### 1.3 Timestep: measured

`sim.ts` is our real `Chain`, plus a copy of `Shooter`'s projectile code and a scripted bot. It uses the same seed (`Math.random` patched to mulberry32) and level 40, and only the timestep changes:

| timestep | result | sim seconds | shots | popped | score |
|---|---|---|---|---|---|
| fixed 1/60 (run twice) | win | 45.15 / 45.15 | 81 / 81 | 118 / 118 | 5500 / 5500 |
| fixed 1/120 | win | 44.92 | 82 | 107 | 5470 |
| fixed 1/144 | win | 35.81 | 60 | 83 | 5230 |
| jittery 60 Hz (rAF-like) | win | 35.72 | 68 | 95 | 5220 |
| 0.05 (the current dt cap) | win | 33.90 | 71 | 108 | 4850 |

With a fixed dt, the same seed and inputs reproduce exactly. Change dt and **a different game** comes out. A 144 Hz monitor today plays a different game than a 60 Hz one. Gaffer's ["Fix your timestep"](https://gafferongames.com/post/fix_your_timestep/) accumulator is the standard cure. Phaser 3 has no fixed-step scene update (only Arcade physics uses a fixed step), so we drive our own ([Phaser forum: fixed time scene update](https://phaser.discourse.group/t/fixed-time-scene-update/9401), [Phaser TimeStep docs](https://docs.phaser.io/api-documentation/class/core-timestep), [Colyseus: Phaser fixed tickrate](https://docs.colyseus.io/tutorial/phaser/fixed-tickrate)).

### 1.4 Seeded PRNGs

| PRNG | state | quality | note |
|---|---|---|---|
| **sfc32** | 128 bit | passes PractRand | **recommended**: fast, pure 32-bit ops; discard the first ~12 outputs after seeding |
| xoshiro128** | 128 bit | good; minor LFSR weaknesses | fine alternative |
| mulberry32 | 32 bit | fails PractRand at ~1 GB; period ~2³² | already in `src/core/missions.ts`; OK for missions, too small for a sim |
| xoshiro256 / PCG64 | 64-bit ops | excellent | needs BigInt in JS: slow, avoid |

Sources: [bryc's JS PRNG survey](https://github.com/bryc/code/blob/master/jshash/PRNGs.md), [prng.di.unimi.it (xoshiro)](https://prng.di.unimi.it/), [Red Blob Games: upgrading PRNG](https://simblob.blogspot.com/2022/05/upgrading-prng.html), [healeycodes: randomness without Math.random](https://healeycodes.com/creating-randomness). TC39 has a seeded-random proposal, but it is only Stage 1 ([proposal-seeded-random](https://tc39.es/proposal-seeded-random)), so we ship our own.

Seed each stream with `splitmix32(serverSeed ^ STREAM_ID * 0x9e3779b9)`. Streams: `chainColours`, `shooterColours`, `powers`, `coins`. With separate streams, an extra shot does not shift the chain's colour sequence. That matters for ghosts and the Daily Tomb: everyone faces the same chain.

### 1.5 Recommended approach (concrete)

- **Numbers**: doubles, restricted to the deterministic subset (§1.1). Enforce it with an ESLint `no-restricted-properties` / `no-restricted-globals` rule on `src/core/sim/**`: `Math.random/sin/cos/tan/atan2/hypot/pow/exp/log/cbrt`, `Date`, `performance`, `setTimeout`, `crypto`. Back it with a grep test so the rule cannot be silently disabled.
- **Distances**: `Math.sqrt(dx*dx + dy*dy)` everywhere instead of `Math.hypot`.
- **Aim**: the log stores an **integer** vector `(ax, ay)` from the frog to the pointer, in 1/8 canonical pixels (int16). The sim computes `dir = (ax, ay) / sqrt(ax²+ay²)`, so there is no `atan2/cos/sin` in the sim. The frog's rotation sprite may still use `atan2`: that is render-only.
- **Track geometry**: a build script (`scripts/bake-paths.ts`) runs the current `levelPath.ts` once and writes the points, **rounded to 1/16 px**, into `src/core/sim/paths.generated.ts`. Hash it and stamp the hash into `SIM_VERSION`. The arc-length table is rebuilt at runtime with `sqrt`, which is deterministic. The alternative is our own polynomial `sin/cos` (pure arithmetic, so deterministic), but baking is simpler and also removes the per-device layout dependency.
- **Time**: `tick: number` (integer). Timers are "fire at tick N". `dt = 1/60` is a constant. It isn't exactly representable, but it is the same constant everywhere.
- **Projectiles**: 950 px/s means 15.8 px per tick at 60 Hz. The hit window is about 29 px, so tunnelling is impossible at a fixed tick. The current 0.05 s cap allows 47.5 px steps, where it is possible. Optionally do 2 projectile sub-steps per tick for smoother gap-shot detection.
- **Frame loop**: `acc += min(delta, 250ms)`, then `while (acc >= 1/60 && steps < 8) { sim.step(inputsForTick); acc -= 1/60 }`. If a device cannot keep up, the game goes slow-motion (sim time < wall time). That is honest, and the server measures it (§3).

### 1.6 Determinism hazards in our code (exact list)

Ordered by severity. Everything below changes the outcome of a run across devices or between client and server.

| # | Where | Hazard |
|---|---|---|
| 1 | `GameScene.ts:1304` `dt = min(delta/1000, 0.05)` → `Chain.update(dt)`, `Shooter.update(dt)` | **Variable timestep.** Movement, merges, knockback, pause, combo window (`comboWindow` 0.9 s on `Chain.time`), power TTL and projectile steps all depend on frame timing. Measured: 45 s / 81 shots vs 36 s / 60 shots for the same inputs. |
| 2 | `Shooter.ts:300-344` | **Discrete projectile collision** each frame. Hit/miss, the insert side (`front`/`back` from the dot product), coin pickup and gap-crossing detection (`distanceTo(here, 6)` sampling) all depend on where the frame boundaries fall. At the 0.05 s cap a 47.5 px step can tunnel through a ball. |
| 3 | `GameScene.ts:1381-1382` `nextSpawnColor` | `Math.random`: **the whole chain's colours.** |
| 4 | `Shooter.ts:206` `pickColor` | `Math.random`: the loaded/next marble colours. They also depend on `chain.activeColors()`, which is fine once seeded. |
| 5 | `Chain.ts:252` `attachPower` | `Math.random`: which ball gets the power-up. It is called from the power schedule, the `startBomb` booster (`GameScene.ts:757`) and the ad bomb (`:1219`). |
| 6 | `GameScene.ts:1338` | `Math.random`: power-up type. |
| 7 | `GameScene.ts:884, 1347` | `Phaser.Math.Between`: coin position and coin interval. Phaser's global RNG is unseeded. |
| 8 | `GameScene.ts:414-415, 1337-1347`; `Shooter.ts:217, 226, 274, 279` | **Logic timers on the scene clock** (`this.time.now`, in ms): power schedule, coin schedule, fire cooldown (300/110 ms) and the accuracy power. Pause correction is hand-patched (`deferTimers`, `GameScene.ts:1117`). |
| 9 | `GameScene.ts:916` `time.delayedCall(9400, removeCoin)` | Coin lifetime is a **Phaser timer**, so whether a coin can still be hit depends on the frame. |
| 10 | `GameScene.ts:309-313, 335`; `layout.ts:90-136` | **Simulation space depends on the viewport.** `scaledConfig(l.scale, …)`, the track (`cx, cy, outer, inner, squash`) and the frog position all come from the screen size. A portrait phone plays a *different track shape* (squash 0.5–1.9) from a desktop. Even with perfect floats, the server cannot replay this without the exact layout. |
| 11 | `Shooter.ts:342` + `GameScene.ts:1316` | Projectile kill bounds use `layout.w/h`, so off-screen lifetime (and gap/coin chances) depend on the screen. |
| 12 | `GameScene.ts:520-612` refit → `captureState`/`restoreChain` | **A resize or rotation mid-run rebuilds the chain** from ratios with the new spacing. `powerExpiresAt` is reset to `ttl` (`:603`) and timers restart. This is non-replayable unless resize becomes render-only. |
| 13 | `Polyline.ts:25, 75`, `Chain.ts:352` (`Math.hypot`); `levelPath.ts` (`sin/cos`); `Shooter.ts:210, 282-291` (`atan2`, `cos`, `sin`) | **Transcendentals**: measured to differ across engines (§1.2). The track table, tangents (insert side), nearest-ball distances and projectile direction are all affected. |
| 14 | `GameScene.ts:96-110, 313` `assistFactor` | Module-level rubber-band state (fail count) changes `marchSpeed` per attempt. It is invisible to the server and survives across runs in memory. It must become an explicit, server-issued run parameter. |
| 15 | `GameScene.ts:348-390, 778-797, 926-940, 955-966` | **Scoring lives in the scene**: `addScore`, meter → `stopFeeding()`, streaks, gap bonus, coin pickup, extra lives, the end-of-level distance bonus. The server can't recompute it until it moves to core. |
| 16 | `GameScene.ts:857-875` `loseLife` → `scene.restart({fresh:false})` | Losing a life **rebuilds the level with fresh random colours** after a 1.5 s Phaser timer, while the ticket (`net.startRun`, which returns early if the same level is open) spans all lives. The sim must model "attempt k of the run" explicitly. |
| 17 | `GameScene.ts:744`, `src/net/server.ts:265-271` | `startRun` is fire-and-forget **after** the level has started, and the `seed` in the response is dropped. The sim needs the seed before tick 0. |
| 18 | `GameScene.ts:1245-1300` input handlers | Aim is set on `pointermove` and fire on `pointerdown` *between* frames, so the order relative to `update` is arbitrary. Inputs must be queued and applied at the start of the next tick. |
| 19 | `GameScene.ts:1163, 1219` (continue, ad bomb) | Asynchronous ad callbacks mutate the sim. They must become logged input events with a server-verifiable entitlement. |
| 20 | `Chain.events` callbacks (`onMatch` → `addScore` → `stopFeeding()` inside `Chain.update`) | Re-entrant mutation during a step. This is deterministic once in core, but the order must be fixed and documented. |

Not hazards (render-only, can stay as they are): `Fx`, `ChainView` pulses (`ChainView.ts:59-67`, which use `time.now` for visuals only), tweens on sprites (frog breath, coin spin and fade, reload pop), `Shooter.addAura` `Math.random`, `Phaser.Math.Between` in backdrop decorations (`GameScene.ts:695`), camera shake, audio. Rule: **render code may read sim state, but never write it**, and cosmetic randomness must never draw from a sim PRNG stream.

---

## 2. Replay validation architecture

### 2.1 Run lifecycle

```
POST /api/runs {level, boosters, simVersion, mode: 'campaign'|'daily'|'duel', duelId?}
  -> {runId, seed, simVersion, params: {assist, boosters, …}, startedAt}
client: awaits this before tick 0 (the level intro animation hides the latency)
client: plays, recording inputs; every 300 ticks also records a state hash
POST /api/runs/:id/finish  (Content-Type: application/octet-stream, deflate-raw)
  -> server inflates (maxOutputLength), parses, replays in a worker, pays from the server result
```

The offline/portal build uses a local random seed and the same sim. Nothing changes for players there.

### 2.2 Input log format (v1)

Binary, little-endian, varint-encoded:

```
header: magic "MRPL", fmt u8, simVersion u16, level u16, seed u32, runId 16 B,
        params (assist u8 in %, booster bits u8), clientBuild u32
events: sequence of (tickDelta varint, type u8, payload)
  FIRE      ax i16, ay i16          aim vector in 1/8 canonical px
  SWAP      -
  PAUSE     -                       wall-clock pause start (ticks stop)
  RESUME    -
  CONTINUE  adToken u32             verified against the server's ad grants
  AD_BOMB   adToken u32
  END       finalHash u32
checkpoints: every 300 ticks: u32 FNV-1a of (tick, ball count, sum of d·1024|0, colours, score)
aimTrace (optional stream): 20 Hz delta-encoded (ax, ay) varints. Used for anti-bot
        features and ghost frog rotation; ignored by the sim.
```

The sim needs **only FIRE/SWAP/CONTINUE/AD_BOMB**, because aim matters only at the moment of firing. That keeps the authoritative log tiny. The aim trace is telemetry. It is separate so that malformed telemetry can never change a result.

Size, 3-minute level:
- ~150–250 shots × ~6 B ≈ **1.5 KB**, plus checkpoints 36 × 4 B, so about **1.7 KB** raw and under 1 KB deflated.
- The aim trace adds 3600 samples × ~2–3 B ≈ 9 KB raw, **~3–5 KB deflated**.

Compress in the browser with the native `CompressionStream('deflate-raw')`, which needs no library. Inflate on the server with `zlib.inflateRawSync(buf, { maxOutputLength: 256 KB })` to block zip bombs.

Limits (zod plus a byte parser, rejected before replay):
- body ≤ 64 KB, on the finish route only (the global limit stays 16 KB)
- ticks ≤ 20 min × 60 = 72,000
- events ≤ 4,000
- FIRE ≤ ticks / 6 (the 110 ms accuracy fire interval)
- monotonic ticks; the header matches the ticket (level, seed, runId, simVersion)

Inside the sim, a FIRE during cooldown is **ignored and counted** (`illegalInputs`). An honest client never produces one, so any count > 0 is a strong cheat signal.

### 2.3 Server CPU cost (measured)

Node 22 on this dev machine, one core:
- Realistic bot run, level 40: 2,709 ticks in 21.8 ms (**8 µs/tick**). Level 100: 3,678 ticks in 33.9 ms (9 µs/tick).
- Synthetic worst case: 230 visible marbles plus 3 projectiles in flight every tick, including `hitTest`, `distanceTo` and `nearestBallDistance`. **10,800 ticks (3 min) in 420 ms (39 µs/tick).**
- So a 3-minute replay costs **~0.1 s typical and ~0.4 s worst case**. Add ~2–5 ms for inflate/parse and cold JIT on the first replay in a worker.

At, say, 2 finishes per second at peak on a 2-vCPU box, that is under 1 core-second per second worst case. That fits, but replays must run off the main event loop: one 0.4 s replay on the main thread would stall every API request for 0.4 s.

### 2.4 Workers, queueing, timeouts

- `worker_threads` pool of `max(1, cores − 1)` workers, created at boot. Each preloads the sim bundles for every supported `SIM_VERSION`. Use [piscina](https://github.com/piscinajs/piscina) or ~60 lines of our own. Pass the log as a transferable `ArrayBuffer`.
- **Two limits**:
  - Deterministic: `ticks ≤ 72,000` is checked before starting, and the sim stops at `END`.
  - Wall clock: 2 s per replay. On expiry, `worker.terminate()` and respawn. This guards against a pathological log or a sim bug, never against honest play.
- Bounded queue (e.g. 200). When it is full, the finish request returns `202 {status:'pending'}`, the run row gets `status='verifying'`, and a background drainer pays later; the client polls `/runs/:id`. Normally the request waits on the worker (p99 < 0.5 s) and answers synchronously.
- systemd currently gives the API 512 MB (`SECURITY.md` §7). Each worker is ~30–50 MB, so 2–3 workers fit. Alternatively run verification as a separate `marble-verify` unit, which also isolates crashes.
- Idempotency: the run row moves `open → verifying → done|rejected|desync` in one transaction with a `FOR UPDATE` lock, as the economy routes already do.

### 2.5 What the server stores

`replays(run_id pk, sim_version, fmt, blob bytea, ticks, final_hash, server_hash, checkpoints_ok, verdict, features jsonb, timeline bytea, created_at)`

- `timeline` holds the server's per-second score and danger, used by ghost progress bars.
- `features` holds the anti-bot statistics from §3.
- Keep blobs for 30 days. Keep them indefinitely for Daily top-100, duels and flagged runs. 5 KB × 100k runs/day ≈ 0.5 GB/day before pruning.

### 2.6 On mismatch

The client sends its own `finalHash` and checkpoints; the server always uses its own result. Cases:
- **Hashes equal**: normal. Pay from the server result.
- **Hashes differ, client claims more than the server computed**: pay the **server** result. Store the run as `desync` with the first diverging checkpoint. Do **not** raise suspicion automatically: a desync is as likely to be our bug (an engine update, an unbaked transcendental) as a cheat.
- **Hashes differ, client claims less**: pay the server result. This is almost certainly our bug, so log it loudly.
- **The sim itself flags something** (`illegalInputs > 0`, a header/ticket mismatch, impossible event order): `rejected`, suspicion +1, as today.
- **Monitoring**: desync rate per `(simVersion, browser family, engine version)`. A spike after a browser release means a determinism leak to fix, not players to ban. A per-account desync rate far above its cohort's is a manual-review signal.
- **Debugging**: the admin CLI replays a stored blob and prints the first diverging checkpoint and the state diff at that tick.

### 2.7 Versioning the sim

- `export const SIM_VERSION = 7` in `src/core/sim/version.ts`. Bump it on *any* change that alters a golden hash (balance, levels, baked paths, scoring, PRNG use).
- The client sends `simVersion` to `POST /runs`. The server accepts it only if it has that bundle (keep the last 3 versions, or 14 days). Otherwise it returns `409 {error:'update_required'}` and the client reloads (the service worker gets a new build).
- The server build emits `dist-server/sim/v{N}.mjs` per version, so old versions are frozen copies rather than git checkouts.
- The ticket stores `sim_version`. The replay runs with exactly that bundle, even after a deploy mid-run.
- Leaderboards are keyed by version where it matters: a Daily Tomb is pinned to the version live at 00:00 UTC.
- CI: `test/sim.golden.test.ts` fails if any golden hash changes while `SIM_VERSION` did not (fixtures store `{simVersion, expectedHash}`).

---

## 3. Cheats that survive replay, and detection

Replay proves that **the inputs produce the result**. It does not prove that **a human produced the inputs**. What remains:

| Cheat | Replay stops it? | Detection |
|---|---|---|
| Forged counters, score, stars | **yes**, completely | the server computes everything |
| Modified chain speed, colours, power-ups in the client | **yes** | the server sim uses its own params and seed |
| Firing faster than the cooldown | **yes** | the sim ignores it and counts `illegalInputs` |
| **Slow motion / speedhack** (playing at 0.3× wall speed) | **no**, the log looks normal | compare sim ticks with server wall time between ticket and finish minus logged pauses; flag `simTime / wallTime < 0.85` in ranked modes. This is exactly how top Trackmania players cheated: replays "automatically play at the correct speed", so built-in validation missed it ([PC Gamer](https://www.pcgamer.com/cheating-allegations-catch-up-with-some-of-trackmanias-fastest-drivers), [Kotaku](https://kotaku.com/trackmania-cheating-scandal-is-utterly-fascinating-1846960428)) |
| **Aimbot** (reads the chain, snaps to the best target) | no | angle precision, reaction time, cursor path (below) |
| **Full auto-play bot** | no | the above plus inhuman consistency, no idle and no misses |
| **TAS / offline optimisation** of a known seed (Daily Tomb, duel) | no | seed revealed only at ticket start; only the **first** attempt counts; wall-time check; top-N human review |
| Pause abuse (plan while paused) | partly | ranked modes hide the board while paused and cap pauses (logged); count paused wall time separately |
| Multi-accounting to farm duels | no | existing per-account caps; duel rewards cosmetic only |

### 3.1 Heuristics for a marble shooter

Computed by the server sim during verification, so they come at no extra cost, and stored in `replays.features`:

1. **Angular error at the shot.** For each FIRE, take the angle between the aim vector and the centre of the ball it ends up hitting, normalised by the angular half-width of that ball. Humans show a wide, roughly normal spread. An aimbot clusters near 0 with tiny variance. Flag if the median is under ~3 % of the half-width over ≥ 30 shots.
2. **Reaction time.** Measure the ticks from "a useful target became available" (new loaded colour after reload or swap; a matching group appeared) to FIRE. Human floors are ~150–250 ms with a right-skewed (ex-Gaussian / log-normal) distribution. Flag many sub-120 ms shots or a near-zero coefficient of variation.
3. **Inter-shot intervals.** Bots fire on the cooldown (exactly every 18 ticks at 300 ms) or on a fixed clock. Flag if > 40 % of intervals equal the cooldown ±1 tick, or if the interval entropy is low.
4. **Cursor path (aim trace).** Humans move continuously, overshoot and correct (sub-movements, Fitts'-law timing). Bots teleport, show no trace or move in straight lines. Features: path length / straight-line distance before a shot, the share of shots preceded by under 2 trace samples of motion, and peak velocity / distance ratio. Trackmania's case was cracked by exactly this kind of input analysis ("spikes per second" in steering) ([donadigo TMX replay investigation](https://donadigo.com/tmx1), [Chris92de: competitive integrity in Trackmania](https://medium.com/@Chris92de/competitive-integrity-in-trackmania-c2fa641623e4)).
5. **Decision quality relative to difficulty**, chess-style. Rate each shot with a cheap greedy evaluator (the best available match or combo given the loaded colour). A human's match rate drops as the chain gets faster and denser; a bot's doesn't. Chess sites weigh engine-agreement by position difficulty and look at timing uniformity ([chess.com fair play](https://www.chess.com/fair-play); [community write-up of the system](https://www.chess.com/blog/Alexander-PC/how-chess-com-catches-cheaters-a-look-inside-the-worlds-most-advanced-fair-play-system); [lichess Kaladin](https://github.com/lichess-org/kaladin)).
6. **Gap-shot and swap behaviour.** Gap shots are hard for humans; a gap-shot rate far above the population's 99th percentile is a signal. Bots often never swap, or swap every shot.
7. **Consistency across runs.** Per-account rolling z-scores against the population at the same level. A sudden jump in skill on ranked modes only, or identical feature vectors across accounts (one bot, many accounts).

How we use them: none of these bans on its own. Sum the weighted flags into the existing `suspicion` score. Hide accounts from leaderboards at the existing threshold, and queue the top N per Daily and per week for human review with the replay viewer (the ghost renderer, §4). Chess.com reports auto-closing ~85 % of cases from 100+ statistical factors, plus human review for the rest ([chess.com fair play](https://www.chess.com/fair-play)). We are far smaller, so use statistics for triage and humans for the decision.

Calibrate the same way `test/validate.test.ts` calibrates bounds: record honest human runs and the existing perfect-aim and human-model bots, and require at least a 2× margin before a heuristic can raise suspicion.

### 3.2 How others do it

- **Trackmania**: the game validates replays server-side. TM2 did it for the top 10 only, as an overnight batch; Turbo only for the world record per platform ([Revalidate project notes](https://github.com/BigBang1112/revalidate)). Replay validation could not catch slow-motion cheating. That was found by community **input analysis** and led Nadeo to review 15 years of records ([PC Gamer](https://www.pcgamer.com/trackmania-dev-analyses-15-years-worth-of-records-to-root-out-the-cheaters)). Lesson for us: replay plus wall-clock ratio plus input statistics, with review focused on the top.
- **Speedrun leaderboards (speedrun.com)**: video proof plus moderator review, game-specific rules (e.g. Trackmania IL replay rules: [speedrun.com TMDS](https://www.speedrun.com/tmds/forums/4d6us)). There is academic work on replay forensics ([Tracer, arXiv 2509.10848](https://arxiv.org/html/2509.10848v1)). Lesson: for prize-level boards, human review of the top is normal.
- **chess.com / lichess**: statistical move-quality and timing models, mostly automated, with human Fair Play review. Lichess's Irwin and Kaladin are open source ([kaladin](https://github.com/lichess-org/kaladin)). Lesson: model decision quality against difficulty, plus timing.
- **HTML5 / portal leaderboards**: mostly obfuscation, signed submissions and server plausibility caps ([Playgama](https://playgama.com/blog/business-faqs/how-to-prevent-cheating-on-client-side-leaderboards-in-html5/), [DEV: "Don't trust the score"](https://dev.to/gowtham_r_2002/dont-trust-the-score-building-server-authoritative-validation-for-a-prize-based-mobile-game-246i)), which is where we are today. Seed plus tick-indexed inputs is the documented way to make replays verifiable, e.g. the Crimsonland reimplementation's replay format: seed, settings and tick-timed input events, with float parity required ([crimson replay docs](https://www.mintlify.com/banteg/crimson/cli/replay/overview)).

---

## 4. Ghost duels and the Daily Tomb

### 4.1 Data model (Postgres)

```sql
-- every verified replay (see §2.5)
replays(run_id uuid pk references runs, user_id, sim_version int, level int, seed int,
        mode text check (mode in ('campaign','daily','duel')),
        blob bytea, ticks int, server_hash int, score int, cleared bool, shots int,
        timeline bytea, features jsonb, verdict text, created_at timestamptz)

daily_tombs(day date pk, level int, seed int, modifiers jsonb, sim_version int)
daily_entries(day date, user_id uuid, run_id uuid, score int, ticks int, attempt int,
              primary key (day, user_id))          -- only the FIRST verified attempt ranks
create index on daily_entries(day, score desc, ticks asc);

duels(id uuid pk, challenger uuid, opponent uuid null,   -- null = open link ("beat my ghost")
      level int, seed int, sim_version int,
      challenger_run uuid, opponent_run uuid null,
      status text check (status in ('open','accepted','done','expired')),
      expires_at timestamptz, winner uuid null)
```

Rules:
- The seed comes from the server: `daily_tombs.seed` for everyone that day, and the duel's seed for both players.
- A duel becomes visible to the opponent **only after the challenger's replay is verified**.
- The opponent's ticket is created with the same `seed`, `level` and `sim_version`.
- Rewards for duels are cosmetic or trophies (no coins), to remove the farming motive.

### 4.2 Rendering a ghost from an input log

The client downloads the ghost blob (a few KB) and the server `timeline`, then runs a **second sim instance** in lockstep with the player's ticks. That costs ~10 µs/tick, so it is free. Zuma boards diverge as soon as the two players shoot differently, so a ghost cannot share the player's board. Options:

1. **Picture-in-picture mini-board** (recommended): the ghost's own board drawn at ~30 % scale in a corner, with frog rotation from the aim trace, its projectiles, and pops as simple flashes (no particles). Reuse `ChainView` with a low-detail flag.
2. **Race bar**: player score vs ghost score at the same tick, plus the ghost's danger meter. Taken from the ghost sim or simply from the server `timeline`, so it works even if the ghost sim desyncs.
3. **Post-run replay**: the full-screen ghost board at 1×/2×/4× speed, scrub by re-simulating from tick 0. At ~10 µs/tick a 3-minute run re-simulates in about 0.1 s, so scrubbing needs no snapshots. The same viewer is the admin review tool from §3.

Safeguards:
- The ghost download includes the server checkpoints. If the client's ghost sim drifts (a determinism bug on that browser), hide the mini-board and keep the race bar from `timeline`.
- Show the ghost only after the player's own ticket has started. For the Daily Tomb, show other players' ghosts only after your own counted attempt, because watching the best run first is a free "solution".

The pattern is common in indie async racers: record inputs, upload, replay as ghosts ([Messenger Mouse devlog](https://troystorygames.itch.io/messenger-mouse/devlog/945109/record-and-replay-ghost-races), [Ghost Pro Racing (HN)](https://hn.svelte.dev/item/45490844)), and seeded dailies ([Slay the Spire daily climb](https://saschb2b.github.io/game-mechanics/games/slay-the-spire/daily-climb)). The usual pitfall is frame-rate-dependent playback, which §1 removes.

### 4.3 UX

- **Duel flow**: finish a level → "Challenge a friend" creates a link with the duel id → the friend opens it, sees "Beat <name>'s 7,420 on Level 23" → plays with the ghost mini-board → result card for both, with a rematch that creates a new seed.
- **Daily Tomb**: one fixed level and modifiers per day, one ranked attempt (more attempts allowed for practice, unranked), a leaderboard by score then ticks, and "watch the top 3 ghosts" after your ranked attempt.
- **Fairness**: everyone uses the same canonical track (§1.6 #10), so a portrait phone and a desktop face the same geometry. Today they do not.

---

## 5. Migration plan

Each step ships on its own and keeps the game playable. The steps up to and including 4 are pure refactors and need no server changes.

**Step 0: guard rails (½ day)**
- Add `src/core/sim/` with `version.ts` (`SIM_VERSION = 1`).
- Add an ESLint `no-restricted-properties` rule plus a grep test (`test/sim.purity.test.ts`) that fails on `Math.random|sin|cos|tan|atan2|hypot|pow|exp|log`, `Date`, `performance`, `phaser` imports, and `setTimeout` in `src/core/sim/**`, `Chain.ts` and `Polyline.ts`.

**Step 1: seeded RNG (½ day)**
- `src/core/sim/rng.ts`: sfc32 plus splitmix32 seeding plus named streams.
- Inject the RNG into `Chain` (replaces `Math.random` in `attachPower`).
- Move `nextSpawnColor`, `pickColor`, the power type and coin rolls onto the streams.
- Test: same seed gives the same colour sequence; streams are independent (an extra shooter draw doesn't change chain colours).

**Step 2: canonical space and baked paths (1–2 days)**
- `scripts/bake-paths.ts` writes the quantised track points per `PathKind` for one canonical box, e.g. 960×640 with squash fixed per level, into `paths.generated.ts`.
- `Polyline`: `hypot` → `sqrt`. `Chain.nearestBallDistance`: same.
- `GameScene` renders the sim through a camera transform (scale, and for portrait a rotation). Viewport `layout` no longer feeds `scaledConfig` (it becomes `scaledConfig(1, speed)`).
- **Risk**: portrait players get a different-looking (rotated or letterboxed) track. Needs a design pass and playtest. The ball-count balance per track length stays valid because the canonical track equals today's reference.
- Test: baked-path hash snapshot; `pointAt`/`tangentAt` equality against the old path within 1/16 px.

**Step 3: core `LevelSim` (3–4 days, the big one)**
- Create `src/core/sim/LevelSim.ts`. It owns the `Chain`, a new Phaser-free `ShooterSim` (projectiles, cooldown in ticks, accuracy power, swap, colour queue, gap detection, coin collision), the coin and power schedules in ticks, scoring/meter/streak/extra lives/distance bonus, lives and attempts (life loss rebuilds the chain from the `chainColours` stream inside the sim, with no scene restart), and the assist factor as a **param**.
- API: `step(inputs: Input[]): SimEvent[]`, plus `hash()`, `summary()` and read-only accessors for rendering.
- `GameScene` and `Shooter` become a view: they translate `SimEvent`s (match, insert, coin, power, lose life, win) into FX, audio and HUD.
- `RunSubmission` is now derived from `summary()`, so `validate.ts` keeps working unchanged.
- **Risk**: subtle gameplay-feel changes (timers now in ticks, collision at fixed steps). Playtest and compare the bot score distributions from `test/validate.test.ts` before/after.

**Step 4: fixed-tick loop and input recorder (1 day)**
- Accumulator in `GameScene.update`, max 8 ticks per frame.
- Input handlers enqueue `{FIRE ax ay}` / `{SWAP}` for the next tick. Pause stops ticking and logs PAUSE/RESUME.
- Resize/rotation now only rebuilds the view. The sim object survives, so **delete `captureState`/`restoreChain`**, which removes hazard #12 for good.
- `ReplayRecorder` writes the binary log and checkpoints. A dev-only `?replay=<file>` mode plays a log back through the view (the seed of the ghost viewer).

**Step 5: server verification in shadow mode (2 days)**
- `POST /runs` returns `{seed, simVersion, params}` and the client **awaits** it before tick 0 (fixes hazard #17). Portal builds seed locally.
- `/finish` accepts the octet-stream log (64 KB route limit). The worker pool replays it and stores `replays`, `features` and the verdict, but **still pays from `validateRun` counters**.
- Dashboards: desync rate by browser/engine/simVersion, replay CPU p50/p99, queue depth.
- Run for 1–2 weeks. **Exit criterion**: desync rate < 0.1 % on every engine family with enough traffic, and every desync explained.

**Step 6: enforce (½ day)**
- Pay from the server sim result. `validateRun` runs on the *server* summary as a sanity check: if it fails, that is a sim bug, so alert. The `desync` and `illegalInputs` handling from §2.6 applies.
- Update `docs/SECURITY.md` ("Honest limits" shrinks to §3's list).

**Step 7: Daily Tomb (2 days), then duels (3 days), then the anti-bot features (ongoing)**
- Tables from §4.1, the ghost mini-board, `features` computation in the verifier, suspicion weights, and the admin replay viewer.

### 5.1 Tests

1. **Golden replays** (`test/replays/*.mrpl` + `golden.json` `{file, simVersion, finalHash, checkpoints[]}`).
   - Record ~20 real runs (levels 1, 5, 10, 20, 40, 60, 100; win, lose, continue, ad bomb, pause, swap-heavy, gap shots) plus bot runs.
   - `test/sim.golden.test.ts` replays each in Node and compares every checkpoint. On failure it reports the **first diverging checkpoint**.
   - Hash changed but `SIM_VERSION` didn't: fail with "bump SIM_VERSION or fix the regression".
2. **Cross-engine golden** (`npm run test:engines`): Playwright runs the same bundle and fixtures in **Chromium, Firefox and WebKit** and asserts the same hashes as Node. This is the test that matters. **jsdom is not enough**: it is Node's V8 (§1.2). Run it in CI on every change to `src/core/**`, and nightly against browser beta channels to catch an engine changing `Math` before players do.
3. **Frame-rate independence**: drive the GameScene accumulator with synthetic frame deltas (30 Hz, 60 Hz, 144 Hz, jittery, a 2 s stall) and the same input queue. The final hash must be identical in all cases. Today this would fail (see §1.3).
4. **Purity**: running the same log twice in one process gives the same hash (no hidden module state such as today's `assistFactor`). A serialise → parse → replay round trip gives the same hash. Running two sims interleaved gives no cross-talk.
5. **Fuzz**: random valid logs never throw and always terminate within the tick cap. Random *invalid* logs (fire inside cooldown, ticks going backwards, oversize, bad header) are rejected or counted, never crash a worker.
6. **Server attack tests**, added to `test/server.test.ts`:
   - a log from another run's ticket
   - a wrong seed or simVersion
   - a replayed finish (single use)
   - a zip bomb
   - 72,001 ticks
   - sim timeout (the worker is killed and respawned, the run ends `verifying`, then retried)
   - a client claiming a higher score than its log, which gets the server score
   - slow-motion detection (sim ticks vs mocked wall time)
7. **Determinism canary in production**: on 1 % of sessions, the client replays one tiny golden fixture at idle time and reports `(UA, hash)`. This gives early warning for Safari/JSC and new browser versions without waiting for desync reports.

### 5.2 Main risks

- **Unknown engines** (Safari/JSC, old Android WebViews) differing in operations we believe are safe. Mitigation: the canary, shadow mode, and paying the server result on desync instead of punishing.
- **Gameplay feel changes** from the fixed tick and canonical track (portrait especially). Mitigation: A/B against bot score distributions and a playtest before enforcing.
- **Ticket latency at level start** (the run must wait for the seed). Mitigation: the intro animation already takes ~1–2 s. Prefetch the next level's ticket on the result screen.
- **Server CPU spikes** (events, a Daily launch at 00:00). Mitigation: the bounded queue plus `202 pending`; Daily replays can verify lazily, since the ranking can wait a minute.
- **Version churn**: every balance tweak bumps `SIM_VERSION` and forces a reload. Mitigation: keep 3 versions live, and batch balance changes.
- **Replay does not stop live bots or slow motion**: §3 heuristics and human review stay necessary. Keep prizes cosmetic until those are calibrated.
