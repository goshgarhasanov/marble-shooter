/** Kalıcı oyuncu ayarları. localStorage'da saklanır. */

import * as storage from './storage'

/**
 * Renk körlüğü paleti. `default` oyunun kendi paleti; diğer üçü o CVD
 * türünde ÖLÇEREK ayrıştırılmış alternatif paletler (bkz. game/theme.ts).
 */
export type ColorMode = 'default' | 'protan' | 'deutan' | 'tritan'

export const COLOR_MODES = ['default', 'protan', 'deutan', 'tritan'] as const

/** Metin/arayüz büyütme kademeleri. WCAG 1.4.4 için %200'e kadar gerekmez;
 *  oyun arayüzü %150'nin üstünde sarmalı yaşanmaz derecede küçültüyor. */
export const TEXT_SCALES = [1, 1.25, 1.5] as const

export interface Settings {
  /** 0..1 */
  music: number
  /** 0..1 */
  sfx: number
  /** Combo anonsları ("Double!", "Triple!") */
  voice: boolean
  /**
   * Ana ses kesme. Müzik ve efekt seviyelerinden AYRI bir anahtar: oyuncu
   * seviyelerini kaybetmeden sesi tek dokunuşla kesip geri açabiliyor.
   *
   * Eskiden `ms.muted` diye ayrı bir localStorage anahtarındaydı ve Ayarlar
   * ekranı onu ne gösteriyor ne değiştiriyordu — HUD'dan sessize alan oyuncu,
   * Ayarlar'dan müziği sonuna kadar açtığında hiç ses duymuyor, sebebini de
   * göremiyordu. Artık tek kaynak burası; `AudioEngine.readMuted()` alan
   * yoksa eski anahtardan bir kez göç ettiriyor.
   */
  muted: boolean
  /** Music switched off (HUD 🎵 button). Keeps the music volume untouched. */
  musicOff: boolean
  /** Sound effects and voice switched off (HUD 🔊 button). */
  sfxOff: boolean
  /**
   * Mermerlerin üstündeki renkten bağımsız işaretler.
   *
   * Varsayılan AÇIK. Gerekçe: bu ayarı en çok ihtiyaç duyan oyuncu, 9. bölümde
   * altı renge çıkınca oyunu çözemeyip bırakan oyuncu — ayarlar ekranını
   * açmadan önce. Kapalı varsayılan, özelliği tam da onu arayacak kişiden
   * saklıyor. Bedeli sadece estetik ve küçük: işaret camın içinde, kostiğin
   * altında duruyor.
   */
  symbols: boolean
  /** Renk körlüğü paleti. */
  colorMode: ColorMode
  /** Arayüz/metin ölçeği çarpanı (bkz. TEXT_SCALES). */
  textScale: number
}

const KEY = 'ms.settings'

const DEFAULTS: Settings = {
  music: 0.7,
  sfx: 0.8,
  voice: true,
  muted: false,
  musicOff: false,
  sfxOff: false,
  symbols: true,
  colorMode: 'default',
  textScale: 1,
}

let current: Settings = { ...DEFAULTS }

export function loadSettings(): Settings {
  try {
    const raw = storage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings>
      current = {
        music: clamp01(parsed.music ?? DEFAULTS.music),
        sfx: clamp01(parsed.sfx ?? DEFAULTS.sfx),
        voice: parsed.voice ?? DEFAULTS.voice,
        muted: parsed.muted ?? legacyMuted(),
        musicOff: parsed.musicOff === true,
        sfxOff: parsed.sfxOff === true,
        symbols: parsed.symbols ?? DEFAULTS.symbols,
        colorMode: validColorMode(parsed.colorMode),
        textScale: validTextScale(parsed.textScale),
      }
    }
  } catch {
    current = { ...DEFAULTS }
  }
  return current
}

export function getSettings(): Settings {
  return current
}

export function updateSettings(patch: Partial<Settings>): Settings {
  current = { ...current, ...patch }
  if (patch.music !== undefined) current.music = clamp01(patch.music)
  if (patch.sfx !== undefined) current.sfx = clamp01(patch.sfx)
  if (patch.colorMode !== undefined) current.colorMode = validColorMode(patch.colorMode)
  if (patch.textScale !== undefined) current.textScale = validTextScale(patch.textScale)
  storage.setItem(KEY, JSON.stringify(current))
  return current
}

/**
 * Sessizlik alanı eklenmeden ÖNCE kaydedilmiş tercihi kurtarır.
 *
 * Alan `ms.settings` içine girdiği an `AudioEngine`'in kendi göç yolu bir
 * daha çalışmaz (orada `typeof s.muted === 'boolean'` kontrolü var ve artık
 * hep sağlanıyor). Göçün doğru yeri zaten burası: kalıcı biçimin sahibi bu
 * dosya. Eski anahtarı okuyan tek yer olarak kalıyor, yazan yok.
 */
function legacyMuted(): boolean {
  try {
    return storage.getItem('ms.muted') === '1'
  } catch {
    return DEFAULTS.muted
  }
}

function clamp01(v: number): number {
  return Math.min(Math.max(v, 0), 1)
}

/** Eski/bozuk kayıt bir daha asla tanınmayan bir moda kilitlemesin. */
function validColorMode(v: unknown): ColorMode {
  return COLOR_MODES.includes(v as ColorMode) ? (v as ColorMode) : DEFAULTS.colorMode
}

/** Kayıtlı değeri en yakın kademeye oturtur; sayı değilse varsayılana döner. */
function validTextScale(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULTS.textScale
  let best: number = TEXT_SCALES[0]
  for (const s of TEXT_SCALES) if (Math.abs(s - v) < Math.abs(best - v)) best = s
  return best
}

// En yüksek skor artık profilde tutuluyor (src/profile.ts). Tek kaynak
// olsun diye buradaki eski uygulama kaldırıldı.
