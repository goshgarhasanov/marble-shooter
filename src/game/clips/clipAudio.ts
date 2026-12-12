/**
 * The clip's own sound: a second AudioEngine (same synthesised effects and
 * level music, same mastering chain) whose master bus feeds a
 * MediaStreamDestination instead of the speakers. The recording gets the
 * game audio; the player, sitting on the win screen, hears nothing new.
 *
 * Shaped like the parts of `Audio` the renderers call (sfx, music,
 * matchFeedback, voice). The announcer uses speechSynthesis, which cannot
 * be recorded, so the clip draws the combo callout instead.
 */
import { AudioEngine } from '../../audio/AudioEngine'
import { Music } from '../../audio/Music'
import { Sfx } from '../../audio/Sfx'

export class ClipAudio {
  readonly ctx: AudioContext
  readonly dest: MediaStreamAudioDestinationNode
  readonly engine: AudioEngine
  readonly sfx: Sfx
  readonly music: Music
  readonly voice = { say: (): void => undefined, stop: (): void => undefined, callout: (): null => null, supported: false }

  constructor() {
    this.ctx = new AudioContext()
    this.dest = this.ctx.createMediaStreamDestination()
    this.engine = new AudioEngine(this.ctx, this.dest)
    this.sfx = new Sfx(this.engine)
    this.music = new Music(this.engine)
  }

  /** May fail where audio needs a gesture: the clip is then silent, not broken. */
  async start(level: number): Promise<void> {
    try {
      if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 600))])
    } catch {
      // silent clip
    }
    this.music.start()
    this.music.setLevel(level)
  }

  get track(): MediaStreamTrack | null {
    return this.dest.stream.getAudioTracks()[0] ?? null
  }

  matchFeedback(combo: number, count: number): void {
    this.sfx.match(combo, count)
    if (combo >= 2) this.sfx.stinger(combo)
  }

  duck(): void {}
  unlock(): void {}

  close(): void {
    this.music.stop()
    void this.ctx.close().catch(() => undefined)
  }
}
