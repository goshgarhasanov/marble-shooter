/**
 * Tüm ses WebAudio ile çalışma anında sentezleniyor — projede tek bir ses
 * dosyası yok. Grafiklerdeki yaklaşımın aynısı: boyut bütçesine sıfır katkı,
 * telif derdi yok, her şey koddan ayarlanabilir.
 *
 * Gerçek müzik/ses varlıklarına geçmek istersen sadece bu klasör değişir.
 */

import { getSettings, updateSettings, type Settings } from '../settings'
import * as storage from '../storage'
import { buildMasterChain, impulseBuffer } from './master'

/**
 * Sessizliğin ESKİ yeri. Artık tek kaynak `Settings`: sessizlik ile ses
 * kaydırıcıları aynı ekranda görünüp aynı yerden yazılabilsin diye.
 *
 * Bu anahtar yalnızca göç için duruyor — bir kez okunup ayarlara taşınıyor.
 */
const LEGACY_MUTE_KEY = 'ms.muted'
const MASTER_LEVEL = 0.85

/**
 * `settings.ts`'e `muted` alanı eklenene kadarki geçiş dönemi tipi.
 *
 * Alan oraya eklendiği anda bu yardımcı tip kendiliğinden doğru şeyi
 * yapar (`s.muted` gerçek alanı okur) ve buradaki eski anahtar yolu bir daha
 * hiç çalışmaz. Böylece iki ajan aynı anda çalışırken hiçbir derleme hatası
 * çıkmıyor ama hedef tasarım şimdiden yürürlükte.
 */
type MuteAware = Partial<Settings> & { muted?: boolean }

/** Sessizlik tercihini ayarlardan okur; yoksa eski anahtardan göç ettirir. */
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
  // Ayarlarda alan henüz yokken `loadSettings` onu düşürüyor; sayfa
  // yenilendiğinde tercih kaybolmasın diye eski anahtar da yazılıyor.
  // `muted` alanı eklendiğinde bu satır zararsız bir artığa dönüşür.
  storage.setItem(LEGACY_MUTE_KEY, value ? '1' : '0')
}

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

  /** Beyaz gürültü: vurmalılar ve "tık" sesleri için tek sefer üretilir. */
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
   * Tarayıcılar kullanıcı etkileşimi olmadan ses çalmaya izin vermez.
   * İlk dokunma/tıklamada çağrılmalı.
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
   * Ayarlar ekranı sessizliği kendi yolundan (updateSettings) değiştirdiğinde
   * motoru ona eşitler. HUD'daki 🔇 düğmesiyle Ayarlar'daki satır böylece
   * aynı değeri gösterir — ikisi ayrı dünyalar olduğunda oyuncu sesi neden
   * duymadığını göremiyordu.
   */
  syncMuted(): void {
    this.applyMute(readMuted())
  }

  private applyMute(value: boolean): void {
    this.muted = value
    // Ani kesme yerine kısa rampa: "tık" sesini önler.
    const now = this.ctx.currentTime
    this.master.gain.cancelScheduledValues(now)
    this.master.gain.setValueAtTime(this.master.gain.value, now)
    this.master.gain.linearRampToValueAtTime(value ? 0 : MASTER_LEVEL, now + 0.08)
  }

  /**
   * Sekme arka plana alındığında çağrılır. `suspend` yalnızca sesi kısmaz,
   * ses saatini de durdurur: geri dönüldüğünde birikmiş nota yığını çalmaz.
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

/** Üstel zarf. exponentialRamp sıfıra inemez, o yüzden 0.0001 kullanılıyor. */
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
