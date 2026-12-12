/**
 * Version of the deterministic simulation. Bump it on ANY change that can
 * alter a replay's outcome: balance numbers, level specs, track shapes,
 * scoring, RNG use, tick order. `test/sim.golden.test.ts` fails when a
 * golden hash changes while this number did not. The server refuses
 * tickets for versions it cannot replay (409 update_required).
 */
export const SIM_VERSION = 1

/** Versions the server can still replay (current first). */
export const SUPPORTED_SIM_VERSIONS: readonly number[] = [SIM_VERSION]
