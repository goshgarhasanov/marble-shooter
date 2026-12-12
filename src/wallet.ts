/**
 * Wallet: the single public API for coins.
 *
 * Whatever awards coins (level end, rewarded ad) or spends them (shop) goes
 * through here. Persistence lives in `src/profile.ts`: the balance is part
 * of the profile because portal cloud saves accept a single JSON, and
 * putting the wallet under a separate key would cause "I moved my profile
 * but lost my money" bugs.
 *
 * Online (VITE_SERVER=1) the server is authoritative: its replies replace
 * the local balance (src/net/server.ts), local changes are only optimistic.
 * Does not touch Phaser; the HUD and the shop listen with `onCoinsChanged`.
 */

import { creditCoins, debitCoins, getCoins, subscribeCoins } from './profile'

/** Current coin balance. */
export function coins(): number {
  return getCoins()
}

/** Adds to the balance and returns the new balance. Negative/NaN input is ignored. */
export function addCoins(n: number): number {
  return creditCoins(n)
}

/**
 * Spend. If the balance is short NOTHING changes and false is returned. It
 * is one step so callers never write "check, then spend"; a two-step version
 * would break when a reward write lands in between.
 */
export function spendCoins(n: number): boolean {
  return debitCoins(n)
}

/** Listens for balance changes. The returned function unsubscribes. */
export function onCoinsChanged(fn: (balance: number) => void): () => void {
  return subscribeCoins(fn)
}
