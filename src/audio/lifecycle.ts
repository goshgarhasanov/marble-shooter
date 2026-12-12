import { gameplay } from '../ads'
import type { Audio } from './index'

/**
 * Sekme arka plana alındığında sesi ve oynanış bildirimini kesen tek yer.
 *
 * Neden gerekti: `Music` `setInterval` ile çalışıyor ve tarayıcı arka planda
 * bu zamanlayıcıyı saniyede bire kadar kısıyor. Ses BİTMİYOR, sadece kesik
 * kesik geliyor — kullanıcı için en rahatsız edici hal. `AudioContext`'i
 * askıya almak yalnızca sesi kısmaz, ses saatini de durdurur; geri
 * dönüldüğünde birikmiş nota yığını hep birlikte çalmaz.
 *
 * Portal şartı da aynı yöne bakıyor: sekme gizlendiğinde ses kesilmeli VE
 * SDK'ya `gameplayStop` gitmeli (Poki QA bunu ayrıca deniyor).
 *
 * Kurulum `Audio.get()` içinde yapılıyor, `main.ts`'te değil: ses nesnesini
 * kim ilk kullanırsa dinleyici o anda kesin olarak kuruluyor ve başka
 * dosyanın bir şey hatırlamasına gerek kalmıyor.
 */

let installed = false

type LifecycleAudio = Pick<Audio, 'stopAll'> & {
  music: { isPlaying: boolean; start(): void }
  menuMusic: { isPlaying: boolean; start(fade?: number): void }
  engine: { suspend(): void; unlock(): void }
}

/**
 * The hide/show pair. `hide` can arrive twice in a row (`visibilitychange`
 * then `pagehide` on the way into the bfcache): only the FIRST one records
 * what was playing — the second saw the music already stopped and used to
 * overwrite the flags with false, so the game came back silent.
 */
export function makeLifecycle(audio: LifecycleAudio, stopGameplay: () => void = () => gameplay().stop()): { hide(): void; show(): void } {
  /** Gizlenmeden önce müzik çalıyor muydu? Geri dönüşte aynı hale dönülür. */
  let musicWasPlaying = false
  let menuMusicWasPlaying = false
  let hidden = false
  return {
    hide(): void {
      if (!hidden) {
        hidden = true
        musicWasPlaying = audio.music.isPlaying
        menuMusicWasPlaying = audio.menuMusic.isPlaying
      }
      audio.stopAll()
      audio.engine.suspend()
      // Portal SDK'sı oyunun durduğunu bilmeli. `GameplaySession` zaten çift
      // çağrıyı yutuyor, burada durum kontrolü gerekmiyor.
      stopGameplay()
    },
    show(): void {
      // `unlock` askıdaki bağlamı sürdürür; tarayıcı politikası gereği zaten
      // bir kullanıcı etkileşimi geçmişte yaşandığı için izin veriliyor.
      audio.engine.unlock()
      if (!hidden) return
      hidden = false
      if (musicWasPlaying) audio.music.start()
      if (menuMusicWasPlaying) audio.menuMusic.start(1)
      // `gameplayStart` BİLEREK gönderilmiyor: Poki sözleşmesinde bu olay
      // oyuncunun gerçek girdisine ait. Oyuncu geri döndüğünde ilk atışında
      // GameScene zaten gönderiyor.
    },
  }
}

export function installLifecycle(audio: Audio): void {
  if (installed || typeof document === 'undefined') return
  installed = true
  const { hide, show } = makeLifecycle(audio)

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hide()
    else show()
  })

  // Mobil tarayıcılar uygulamayı öldürürken bazen yalnızca bunu gönderiyor.
  window.addEventListener('pagehide', hide)
  // bfcache'ten geri dönüş: 'visibilitychange' her tarayıcıda gelmiyor.
  window.addEventListener('pageshow', () => {
    if (!document.hidden) show()
  })
}
