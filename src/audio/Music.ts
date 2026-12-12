import type { AudioEngine } from './AudioEngine'
import { impulseBuffer } from './master'
import { compose, levelMusicParams, musicParams } from './levelMusic'
import type { WorldId } from '../core/events'
import { LevelSynth } from './levelSynth'

/**
 * In-game music host: a lookahead timer, a shared room reverb and the
 * level's own piece (`levelMusic.ts` composes it, `levelSynth.ts` plays it).
 * Each level / event world has its own piece; switching crossfades.
 *
 * The title screen has its own theme (`menuMusic.ts`); leaving a level
 * hands over to it through `onLeaveLevel` (wired in `audio/index.ts`).
 *
 * Danger does not speed the music up: `setIntensity` only lets the level
 * piece add weight near the hole. The sound effects carry the pressure.
 */

const LOOKAHEAD_S = 0.2
const TICK_MS = 40

export class Music {
  private timer: number | null = null
  private intensity = 0

  private readonly reverb: ConvolverNode

  /** The level's own piece while a level is being played (see levelMusic.ts). */
  private level: LevelSynth | null = null
  private levelKey: string | null = null

  /** Called by `setLevel(null)`: who plays once the level music is gone. */
  onLeaveLevel: (() => void) | null = null

  constructor(private readonly engine: AudioEngine) {
    this.reverb = this.buildReverb()
    this.reverb.connect(engine.musicBus)
  }

  /**
   * Synthetic room response (filtered, decorrelated tail with early
   * reflections, src/audio/master.ts): the highs die first, like a real room.
   */
  private buildReverb(): ConvolverNode {
    const convolver = this.engine.ctx.createConvolver()
    convolver.buffer = impulseBuffer(this.engine.ctx, { seconds: 3.2, preDelay: 0.02, brightHz: 8000, darkHz: 600, seed: 11 })
    return convolver
  }

  get isPlaying(): boolean {
    return this.timer !== null
  }

  start(): void {
    if (this.timer !== null) return
    this.timer = window.setInterval(() => this.schedule(), TICK_MS)
  }

  stop(): void {
    if (this.timer === null) return
    window.clearInterval(this.timer)
    this.timer = null
  }

  /** 0..1, rises as the chain nears the hole. Never changes the tempo. */
  setIntensity(value: number): void {
    this.intensity = Math.min(Math.max(value, 0), 1)
  }

  /**
   * Switches to level n's own piece (or an event world's), with a
   * crossfade; null leaves the level (see `onLeaveLevel`). The same level
   * again is a no-op, so restarting a level after losing a life does not
   * restart its music.
   */
  setLevel(level: number | null, world?: { id: WorldId; variant: number }): void {
    const key = level === null ? null : world ? `w:${world.id}:${world.variant}` : `l:${level}`
    if (key === this.levelKey) return
    this.levelKey = key
    this.level?.fadeOut()
    this.level = null
    if (level === null) {
      this.onLeaveLevel?.()
      return
    }
    const params = world ? musicParams(world.id, world.variant) : levelMusicParams(level)
    this.level = new LevelSynth(this.engine, compose(params), this.engine.musicBus, this.reverb)
    this.level.fadeIn()
  }

  private schedule(): void {
    const ctx = this.engine.ctx
    if (ctx.state !== 'running') return
    this.level?.tick(ctx.currentTime + LOOKAHEAD_S, this.intensity)
  }
}
