import { getSettings, updateSettings } from '../settings'
import { AudioEngine } from './AudioEngine'
import { installLifecycle } from './lifecycle'
import { MenuMusic } from './menuMusic'
import { Music } from './Music'
import { Sfx } from './Sfx'
import { Voice } from './Voice'

/**
 * Ses sisteminin tek giriş noktası. Sahneler bunu kullanır, alt katmanları
 * (osilatörler, zamanlayıcı, konuşma sentezi) bilmez.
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
    // Out of a level, the title theme takes over (not the ambient piece).
    this.music.onLeaveLevel = () => {
      this.music.stop()
      if (this.musicOn) this.menuMusic.start()
    }
    this.voice = new Voice()
    this.applySettings()
    // Sekme gizlenince sesi kesen dinleyici. Burada kuruluyor ki ses
    // sistemini kim ilk uyandırırsa dinleyici de o anda kesin olarak var
    // olsun — hiçbir sahnenin bunu hatırlaması gerekmiyor.
    installLifecycle(this)
  }

  private static instance: Audio | null = null

  static get(): Audio {
    if (!Audio.instance) Audio.instance = new Audio()
    return Audio.instance
  }

  /**
   * Ayarlardaki ses seviyelerini bus'lara uygular.
   *
   * Sessizlik de ayarların bir alanı: kaydırıcıyı sonuna kadar açıp hiç ses
   * duymamanın sebebi eskiden görünmez bir sessizlik anahtarıydı. Ayarlar her
   * uygulandığında motor o alana da eşitleniyor.
   */
  applySettings(): void {
    const s = getSettings()
    this.engine.musicBus.gain.value = s.musicOff ? 0 : 0.34 * s.music
    this.engine.sfxBus.gain.value = s.sfxOff ? 0 : 0.55 * s.sfx
    if (s.sfxOff) this.voice.stop()
    this.engine.syncMuted()
  }

  /** İlk kullanıcı etkileşiminde çağrılmalı — tarayıcı kuralı. */
  unlock(): void {
    this.engine.unlock()
  }

  /** Sessizlik tercihi — HUD düğmesi ve Ayarlar ekranı aynı yeri kullanır. */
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
   * Patlama geri bildirimi: ses + (combo varsa) yükseliş ve sesli anons.
   * Tek çağrıda tüm işitsel tepkiyi verir.
   */
  matchFeedback(combo: number, ballCount: number): void {
    this.sfx.match(combo, ballCount)

    const text = this.voice.callout(combo, ballCount)
    if (!text) return

    if (combo >= 2) this.sfx.stinger(combo)
    if (getSettings().voice) {
      // Kısa gecikme: anons patlamanın üstüne binmesin.
      window.setTimeout(() => this.voice.say(text, getSettings().sfx), 90)
    }
  }

  /**
   * Reklam süresince sesi kıs, sonra ayarlardaki seviyeye dön.
   *
   * Sessize alma düğmesini (engine.setMuted) KULLANMIYOR: o, oyuncunun
   * tercihini kalıcı olarak yazar. Reklam bittiğinde oyuncu kendi ayarını
   * bulmalı, bizim geçici kısmamızı değil.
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
