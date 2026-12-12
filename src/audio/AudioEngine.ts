/**
 * All sound is synthesised at runtime with WebAudio; the project has not a
 * single audio file. Same approach as the graphics: zero cost to the size
 * budget, no licensing worries, everything tunable from code.
 *
 * `AudioEngine` owns the AudioContext, the music/sfx/voice buses and the
 * master chain (master.ts). An optional `destination` lets the clip
 * recorder route a second engine into a MediaStream (src/game/clips/).
 * If you ever switch to real music/sound assets, only this folder changes.
 */

import { getSettings, updateSettings, type Settings } from '../settings'
import * as storage from '../storage'
import { buildMasterChain, impulseBuffer } from './master'

/**
 * The OLD home of the mute flag. The single source is now `Settings`, so
 * mute and the volume sliders show on the same screen and are written from
 * the same place.
 *
 * This key is kept only for migration: read once and moved into settings.
 */
const LEGACY_MUTE_KEY = 'ms.muted'
const MASTER_LEVEL = 0.85

/**
 * Transition-period type until `settings.ts` gained the `muted` field.
 *
 * Now that the field exists this helper does the right thing by itself
 * (`s.muted` reads the real field) and the old-key path below never runs
 * again. It let two parallel changes compile while the target design was
 * already in force.
 */
type MuteAware = Partial<Settings> & { muted?: boolean }

/** Reads the mute preference from settings; migrates it from the old key if missing. */
export function readMuted(): boolean {
  const s = getSettings() as MuteAware
  if (typeof s.muted === 'boolean') return s.muted

  const legacy = storage.getItem(LEGACY_MUTE_KEY) === '1'
  writeMuted(legacy)
  return legacy
}

/** Sessizlik tercihini ayarlara yazar. */
export function writeMuted(value: boolean): void {
  updateSettings({ muted: value } as Partial<Settings>)
  // While settings lacked the field `loadSettings` dropped it; the old key
  // is written too so the preference survives a reload. With the `muted`
  // field in place this line is a harmless leftover.
  storage.setItem(LEGACY_MUTE_KEY, value ? '1' : '0')
}

/** The WebAudio graph: context, buses (music, sfx, voice), master chain and shared noise. */
export class AudioEngine {
  readonly ctx: AudioContext
  readonly musicBus: GainNode
  readonly sfxBus: GainNode

  private readonly master: GainNode
  private readonly noiseBuffer: AudioBuffer
  private muted: boolean

  /** Between the music bus and the master: dipped under big SFX. */
  private readonly musicDuck: GainNode

  /**
   * `ctx` is injectable so the whole mix can be rendered offline in tests.
   * `destination`: where the mastered mix goes instead of the speakers (a
   * clip recording's MediaStreamDestination); such an engine ignores the
   * player's mute, nobody hears it live.
   */
  constructor(ctx?: BaseAudioContext, destination?: AudioNode) {
    this.ctx = (ctx ?? new AudioContext()) as AudioContext

    this.master = this.ctx.createGain()
    // Mastering: rumble filter, air, glue compression and a limiter, so
    // stacked combo voices never clip (src/audio/master.ts).
    this.master.connect(buildMasterChain(this.ctx, destination ?? this.ctx.destination))

    this.musicDuck = this.ctx.createGain()
    this.musicDuck.connect(this.master)
    this.musicBus = this.ctx.createGain()
    this.musicBus.gain.value = 0.34
    this.musicBus.connect(this.musicDuck)

    this.sfxBus = this.ctx.createGain()
    this.sfxBus.gain.value = 0.55
    this.sfxBus.connect(this.master)

    // A short room for the effects, so pops sit in a space instead of
    // in front of the speaker. High-passed send: no boomy low end.
    const send = this.ctx.createBiquadFilter()
    send.type = 'highpass'
    send.frequency.value = 350
    const room = this.ctx.createConvolver()
    room.buffer = impulseBuffer(this.ctx, { seconds: 0.55, preDelay: 0.008, brightHz: 7000, darkHz: 1200, early: 6, seed: 3 })
    const wet = this.ctx.createGain()
    wet.gain.value = 0.22
    this.sfxBus.connect(send).connect(room).connect(wet).connect(this.master)

    this.noiseBuffer = this.buildNoise()

    this.muted = destination ? false : readMuted()
    this.master.gain.value = this.muted ? 0 : MASTER_LEVEL
  }

  /** White noise: generated once, for percussion and "click" sounds. */
  private buildNoise(): AudioBuffer {
    const length = Math.floor(this.ctx.sampleRate * 0.5)
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }

  noiseSource(): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    return src
  }

  /**
   * Browsers do not allow sound without a user gesture.
   * Must be called on the first touch/click.
   */
  unlock(): void {
    if (this.ctx.state !== 'running') void this.ctx.resume()
  }

  get isMuted(): boolean {
    return this.muted
  }

  setMuted(value: boolean): void {
    writeMuted(value)
    this.applyMute(value)
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted)
    return this.muted
  }

  /**
   * Syncs the engine when the Settings screen changes mute its own way
   * (updateSettings). The HUD's mute button and the Settings row thus show
   * the same value; when they were separate worlds, the player could not see
   * why they heard nothing.
   */
  syncMuted(): void {
    this.applyMute(readMuted())
  }

  private applyMute(value: boolean): void {
    this.muted = value
    // A short ramp instead of a hard cut: avoids a click.
    const now = this.ctx.currentTime
    this.master.gain.cancelScheduledValues(now)
    this.master.gain.setValueAtTime(this.master.gain.value, now)
    this.master.gain.linearRampToValueAtTime(value ? 0 : MASTER_LEVEL, now + 0.08)
  }

  /**
   * Called when the tab goes to the background. `suspend` does not only
   * silence the sound, it stops the audio clock too: on return no backlog of
   * notes plays at once.
   */
  suspend(): void {
    if (this.ctx.state === 'running') void this.ctx.suspend()
  }

  /**
   * Sidechain-style duck: the music dips to `depth` under a big effect and
   * swells back over `release` seconds.
   */
  duck(depth = 0.5, attack = 0.015, release = 0.4): void {
    const g = this.musicDuck.gain
    const t = this.ctx.currentTime
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.setTargetAtTime(depth, t, attack / 3)
    g.setTargetAtTime(1, t + attack + 0.06, release / 3)
  }

  get now(): number {
    return this.ctx.currentTime
  }
}

/** Exponential envelope. exponentialRamp cannot reach zero, hence 0.0001. */
export function envelope(
  gain: GainNode,
  t: number,
  peak: number,
  attack: number,
  decay: number,
): void {
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
}
