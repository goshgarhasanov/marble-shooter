import { getSettings } from '../settings'
/**
 * Anons sesi: "Double!", "Triple!", "Combo!" — tür klasiği.
 *
 * Tarayıcının kendi konuşma sentezini (speechSynthesis) kullanıyor, yani
 * ses dosyası yok ve boyut bütçesine katkısı sıfır. Perde düşürülüp hız
 * hafif artırılarak "spiker" karakterine yaklaştırılıyor.
 *
 * Anonslar bilerek İngilizce: tür konvansiyonu bu ve her dil için düzgün
 * TTS sesi bulunacağının garantisi yok. Konuşma sentezi desteklenmiyorsa
 * sessizce devre dışı kalır — oyun etkilenmez.
 *
 * METİN İngilizce kalıyor, SES SEÇİMİ akıllı: `lang` eskiden sabit 'en-US'
 * idi ve yalnızca Rusça sesi kurulu bir cihazda tarayıcı hiç konuşmuyordu
 * (eşleşen ses yok → sessizlik). Artık önce İngilizce ses, sonra oyuncunun
 * dili, sonra cihazın varsayılanı deneniyor; `lang` de seçilen sesten
 * türetiliyor. Hiçbir ses bulunamazsa dil hiç belirtilmiyor ve karar
 * tarayıcıya kalıyor — konuşamıyorsa sessizce geçer, oyun etkilenmez.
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
  /** Seçimin hangi dil için yapıldığı — dil değişince yeniden seçilir. */
  private pickedFor = ''
  private lastSpokenAt = 0

  readonly supported: boolean

  constructor() {
    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window
    if (!this.supported) return

    // Ses listesi çoğu tarayıcıda asenkron dolar; ilk denemede boş gelebilir.
    this.pick()
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      this.pickedFor = ''
      this.pick()
    })
  }

  /**
   * Ses seçimi, tercih sırasıyla:
   *   1. derin/erkek adlı İngilizce ses — spiker karakterine en yakını
   *   2. herhangi bir İngilizce ses — metin İngilizce, doğal eşleşme
   *   3. oyuncunun kendi dilindeki ses — İngilizce yoksa aksanlı ama DUYULUR
   *   4. cihazın varsayılanı / listedeki ilk ses
   *
   * Hiçbiri yoksa null döner ve `say` sessizce vazgeçer.
   */
  private pick(): SpeechSynthesisVoice | null {
    const locale = getLocale()
    if (this.pickedFor === locale) return this.preferred
    if (!this.supported) return null

    const voices = window.speechSynthesis.getVoices()
    // Liste henüz dolmadıysa seçimi ÖNBELLEKLEME: 'voiceschanged' gelince
    // ya da bir sonraki anonsta yeniden denensin.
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

  /** Combo seviyesine göre anons. combo < 2 ise sessiz kalır. */
  callout(combo: number, removed: number): string | null {
    if (combo >= 6) return BIG[Math.min(combo - 6, BIG.length - 1)]
    if (combo >= 2) return CALLOUTS[combo] ?? 'Combo'
    if (removed >= 5) return 'Great'
    return null
  }

  say(text: string, volume: number): void {
    if (!this.supported || volume <= 0 || getSettings().sfxOff || getSettings().muted) return

    // Üst üste binmeyi engelle: hızlı zincirlemede son anons kazanır.
    const now = performance.now()
    if (now - this.lastSpokenAt < 260) window.speechSynthesis.cancel()
    this.lastSpokenAt = now

    const voice = this.pick()
    const utterance = new SpeechSynthesisUtterance(text)
    if (voice) {
      utterance.voice = voice
      // `lang` seçilen sesten geliyor; ikisi çelişirse bazı tarayıcılar
      // konuşmayı tamamen iptal ediyor.
      utterance.lang = voice.lang
    }
    // Liste boşsa `lang`'a HİÇ dokunulmuyor. Bazı gömülü tarayıcılar
    // `getVoices()` için boş dizi döndürüp yine de konuşuyor; sabit 'en-US'
    // yazmak tam da o cihazlarda anonsu susturuyordu. Karar tarayıcıya
    // bırakılıyor: konuşabiliyorsa konuşur, konuşamıyorsa sessizce geçer.
    utterance.pitch = 0.45
    utterance.rate = 1.05
    utterance.volume = Math.min(volume, 1)
    window.speechSynthesis.speak(utterance)
  }

  stop(): void {
    if (this.supported) window.speechSynthesis.cancel()
  }
}
