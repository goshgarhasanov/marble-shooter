/**
 * Run modes beyond the campaign: the Daily Tomb and friend ghost duels.
 * `RunExtras` is the per-run add-on the GameScene hosts (ghost race bar,
 * the ranked result card, the "challenge a friend" offer).
 */
import type Phaser from 'phaser'
import type { Recorder, SimParams } from '../core/sim'
import type { RunTicket } from '../net/server'
import type { Layout } from './layout'

export type RunMode =
  | { kind: 'campaign' }
  /** Daily Tomb: one seed per UTC day; `ranked` is the one attempt that counts. */
  | { kind: 'daily'; day: string; ranked: boolean }
  /** Friend ghost duel: same seed as the challenger, their ghost alongside. */
  | { kind: 'duel'; duelId: string }

export class RunExtras {
  constructor(
    readonly scene: Phaser.Scene,
    readonly l: Layout,
    readonly mode: RunMode,
    readonly rec: Recorder,
  ) {}

  /** Parameters a mode pins (ranked: no boosters, no continue, no assist). */
  static paramsFor(_mode: RunMode, base: SimParams): SimParams {
    return base
  }

  static title(_mode: RunMode): string {
    return ''
  }

  static again(mode: RunMode): RunMode {
    return mode
  }

  update(): void {}

  onHeroPower(_id: string): void {}

  offerChallenge(_ticket: RunTicket | null): void {}

  finish(_won: boolean, _ticket: RunTicket | null, _onMenu: () => void, _onAgain: () => void, _silent = false): void {}

  destroy(): void {}
}
