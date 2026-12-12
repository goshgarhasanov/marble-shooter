import { gameplay } from '../ads'
import type { Audio } from './index'

/**
 * The one place that cuts audio and the gameplay notification when the tab
 * goes to the background.
 *
 * Why it was needed: the music schedulers run on `setInterval`, and in the
 * background the browser throttles that timer down to once a second. The
 * sound does NOT stop, it just stutters, the most annoying state for the
 * user. Suspending the `AudioContext` does not only silence it, it stops
 * the audio clock too, so on return the backlog of notes does not play all
 * at once.
 *
 * The portal requirement points the same way: when the tab is hidden the
 * sound must stop AND `gameplayStop` must go to the SDK (Poki QA tests this
 * separately).
 *
 * Installed inside `Audio.get()`, not in `main.ts`: whoever first uses the
 * audio object installs the listener, and no other file has to remember it.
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
  /** Was music playing before hiding? It is restored on return. */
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
      // The portal SDK must know the game stopped. `GameplaySession` already
      // swallows duplicate calls, so no state check is needed here.
      stopGameplay()
    },
    show(): void {
      // `unlock` resumes the suspended context; the browser allows it because
      // a user gesture has already happened in the past.
      audio.engine.unlock()
      if (!hidden) return
      hidden = false
      if (musicWasPlaying) audio.music.start()
      if (menuMusicWasPlaying) audio.menuMusic.start(1)
      // `gameplayStart` is deliberately NOT sent: in Poki's contract this
      // event belongs to a real player input. When the player comes back,
      // GameScene sends it on their first shot.
    },
  }
}

/** Installs the visibility/pagehide listeners once (idempotent). */
export function installLifecycle(audio: Audio): void {
  if (installed || typeof document === 'undefined') return
  installed = true
  const { hide, show } = makeLifecycle(audio)

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hide()
    else show()
  })

  // Mobile browsers sometimes send only this when killing the app.
  window.addEventListener('pagehide', hide)
  // Back from the bfcache: 'visibilitychange' does not fire in every browser.
  window.addEventListener('pageshow', () => {
    if (!document.hidden) show()
  })
}
