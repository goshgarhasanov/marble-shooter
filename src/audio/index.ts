import { getSettings, updateSettings } from '../settings'
import { AudioEngine } from './AudioEngine'
import { installLifecycle } from './lifecycle'
import { MenuMusic } from './menuMusic'
import { Music } from './Music'
import { Sfx } from './Sfx'
import { Voice } from './Voice'

/**
 * The single entry point of the audio system. Scenes use this and know
 * nothing about the layers below (oscillators, scheduler, speech synthesis).
 */
export class Audio {
  readonly engine: AudioEngine
  readonly sfx: Sfx
  readonly music: Music
  /** Title-screen theme; crossfades out when a level starts. */
  readonly menuMusic: MenuMusic
  readonly voice: Voice

  private constructor() {
    this.engine = new AudioEngine()
    this.sfx = new Sfx(this.engine)
    this.music = new Music(this.engine)
    this.menuMusic = new MenuMusic(this.engine.ctx, this.engine.musicBus)
    // Out of a level, the title theme takes over.
    this.music.onLeaveLevel = () => {
      this.music.stop()
      if (this.musicOn) this.menuMusic.start()
    }
    this.voice = new Voice()
    this.applySettings()
    // The listener that silences audio when the tab is hidden. Installed here
    // so it is guaranteed to exist the moment anyone first wakes the audio
    // system; no scene has to remember it.
    installLifecycle(this)
  }

  private static instance: Audio | null = null

  static get(): Audio {
    if (!Audio.instance) Audio.instance = new Audio()
    return Audio.instance
  }

  /**
   * Applies the settings' volume levels to the buses.
   *
   * Mute is a settings field too: hearing nothing with the slider all the
   * way up used to be caused by an invisible mute key. Every time settings
   * are applied, the engine is synced to that field as well.
   */
  applySettings(): void {
    const s = getSettings()
    this.engine.musicBus.gain.value = s.musicOff ? 0 : 0.34 * s.music
    this.engine.sfxBus.gain.value = s.sfxOff ? 0 : 0.55 * s.sfx
    if (s.sfxOff) this.voice.stop()
    this.engine.syncMuted()
  }

  /** Must be called on the first user gesture (browser rule). */
  unlock(): void {
    this.engine.unlock()
  }

  /** Mute preference; the HUD button and the Settings screen use the same place. */
  get muted(): boolean {
    return this.engine.isMuted
  }

  setMuted(value: boolean): void {
    this.engine.setMuted(value)
  }

  toggleMute(): boolean {
    return this.engine.toggleMute()
  }

  /** Music on/off, independent of sound effects. Returns true when on. */
  toggleMusic(): boolean {
    const off = !getSettings().musicOff
    updateSettings({ musicOff: off })
    this.applySettings()
    return !off
  }

  /** Sound effects (and voice) on/off, independent of music. Returns true when on. */
  toggleSfx(): boolean {
    const off = !getSettings().sfxOff
    updateSettings({ sfxOff: off })
    this.applySettings()
    return !off
  }

  get musicOn(): boolean {
    return !getSettings().musicOff
  }

  get sfxOn(): boolean {
    return !getSettings().sfxOff
  }

  /**
   * Pop feedback: the sound plus (with a combo) a riser and a voice callout.
   * All the audio response in one call.
   */
  matchFeedback(combo: number, ballCount: number): void {
    this.sfx.match(combo, ballCount)

    const text = this.voice.callout(combo, ballCount)
    if (!text) return

    if (combo >= 2) this.sfx.stinger(combo)
    if (getSettings().voice) {
      // Short delay: the callout must not land on top of the explosion.
      window.setTimeout(() => this.voice.say(text, getSettings().sfx), 90)
    }
  }

  /**
   * Ducks audio during an ad, then returns to the settings' level.
   *
   * Does NOT use the mute switch (engine.setMuted): that persists the
   * player's preference. After the ad the player must find their own
   * setting, not our temporary duck.
   */
  duck(on: boolean): void {
    if (on) {
      this.voice.stop()
      this.engine.musicBus.gain.value = 0
      this.engine.sfxBus.gain.value = 0
    } else {
      this.applySettings()
    }
  }

  stopAll(): void {
    this.music.stop()
    this.menuMusic.stop(0.05)
    this.voice.stop()
  }
}
