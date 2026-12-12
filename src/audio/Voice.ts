import { getSettings } from '../settings'
/**
 * Announcer: "Double!", "Triple!", "Combo!", a genre classic.
 *
 * Uses the browser's own speech synthesis (speechSynthesis), so no audio
 * file and zero size cost. Pitch lowered and rate slightly raised to get
 * closer to an "announcer" character.
 *
 * Callouts are deliberately English: it is the genre convention, and there
 * is no guarantee of a decent TTS voice for every language. Without speech
 * synthesis it silently disables itself; the game is unaffected.
 *
 * The TEXT stays English, the VOICE CHOICE is smart: `lang` used to be a
 * fixed 'en-US', and on a device with only a Russian voice installed the
 * browser did not speak at all (no matching voice -> silence). Now an
 * English voice is tried first, then the player's language, then the
 * device default; `lang` is derived from the chosen voice. If no voice is
 * found no language is set and the browser decides; if it cannot speak it
 * passes silently.
 */

import { getLocale } from '../i18n'

const CALLOUTS: Record<number, string> = {
  2: 'Double',
  3: 'Triple',
  4: 'Quadruple',
  5: 'Quintuple',
}

const BIG = ['Incredible', 'Unbelievable', 'Legendary']

export class Voice {
  private preferred: SpeechSynthesisVoice | null = null
  /** Which language the choice was made for; re-chosen when the language changes. */
  private pickedFor = ''
  private lastSpokenAt = 0

  readonly supported: boolean

  constructor() {
    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window
    if (!this.supported) return

    // The voice list fills asynchronously in most browsers; it may be empty at first.
    this.pick()
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      this.pickedFor = ''
      this.pick()
    })
  }

  /**
   * Voice choice, in order of preference:
   *   1. an English voice with a deep/male name: closest to an announcer
   *   2. any English voice: the text is English, a natural match
   *   3. a voice in the player's own language: accented but AUDIBLE
   *   4. the device default / the first in the list
   *
   * If none exists it returns null and `say` silently gives up.
   */
  private pick(): SpeechSynthesisVoice | null {
    const locale = getLocale()
    if (this.pickedFor === locale) return this.preferred
    if (!this.supported) return null

    const voices = window.speechSynthesis.getVoices()
    // If the list has not filled yet, do NOT cache the choice: try again on
    // 'voiceschanged' or at the next callout.
    if (voices.length === 0) return null

    const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'))
    const native = voices.filter((v) => v.lang.toLowerCase().startsWith(locale))

    this.preferred =
      english.find((v) => /daniel|alex|male|george|david/i.test(v.name)) ??
      english[0] ??
      native.find((v) => v.default) ??
      native[0] ??
      voices.find((v) => v.default) ??
      voices[0] ??
      null
    this.pickedFor = locale
    return this.preferred
  }

  /** Callout by combo level. Silent when combo < 2. */
  callout(combo: number, removed: number): string | null {
    if (combo >= 6) return BIG[Math.min(combo - 6, BIG.length - 1)]
    if (combo >= 2) return CALLOUTS[combo] ?? 'Combo'
    if (removed >= 5) return 'Great'
    return null
  }

  say(text: string, volume: number): void {
    if (!this.supported || volume <= 0 || getSettings().sfxOff || getSettings().muted) return

    // Prevent overlap: in fast chain reactions the last callout wins.
    const now = performance.now()
    if (now - this.lastSpokenAt < 260) window.speechSynthesis.cancel()
    this.lastSpokenAt = now

    const voice = this.pick()
    const utterance = new SpeechSynthesisUtterance(text)
    if (voice) {
      utterance.voice = voice
      // `lang` comes from the chosen voice; when the two disagree some
      // browsers cancel the utterance entirely.
      utterance.lang = voice.lang
    }
    // With an empty list `lang` is NOT touched at all. Some embedded browsers
    // return an empty array from `getVoices()` and still speak; writing a
    // fixed 'en-US' silenced the callout on exactly those devices. The
    // browser decides: if it can speak it does, otherwise it passes silently.
    utterance.pitch = 0.45
    utterance.rate = 1.05
    utterance.volume = Math.min(volume, 1)
    window.speechSynthesis.speak(utterance)
  }

  stop(): void {
    if (this.supported) window.speechSynthesis.cancel()
  }
}
