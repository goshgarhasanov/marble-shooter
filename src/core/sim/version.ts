/**
 * Version of the deterministic simulation. Bump it on ANY change that can
 * alter a replay's outcome: balance numbers, level specs, track shapes,
 * scoring, RNG use, tick order. `test/sim.golden.test.ts` fails when a
 * golden hash changes while this number did not. The server refuses
 * tickets for versions it cannot replay (409 update_required).
 */
/*
 * Bump checklist (docs/DEVELOPING.md, "Changing the simulation safely"):
 *   1. SIM_VERSION += 1 here.
 *   2. npx tsx scripts/golden.ts          (rewrite test/replays/golden.json)
 *   3. npm test && npm run test:engines   (Node + Chromium + Firefox agree)
 *   4. If difficulty or scoring moved: re-check test/validate.test.ts (honest
 *      runs must stay inside server/validate.ts bounds; widen with data,
 *      never weaken the test).
 * Old tickets of the previous version are refused (409 update_required)
 * unless you keep that version's code replayable and list it in
 * SUPPORTED_SIM_VERSIONS; saved clips/moments of old versions are dropped.
 */
export const SIM_VERSION = 2

/** Versions the server can still replay (current first). */
export const SUPPORTED_SIM_VERSIONS: readonly number[] = [SIM_VERSION]
