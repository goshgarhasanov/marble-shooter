/**
 * Persistent player settings (audio levels, accessibility, language-free
 * preferences), stored in localStorage key `ms.settings` via ./storage.ts.
 * Scenes read with `getSettings()` and write with `updateSettings()`.
 */

import * as storage from './storage'

/**
 * Colour-blind palette. `default` is the game's own palette; the other three
 * are alternative palettes separated BY MEASUREMENT for that CVD type (see
 * game/theme.ts).
 */
export type ColorMode = 'default' | 'protan' | 'deutan' | 'tritan'

/** Colour modes in the order the settings screen cycles through them. */
export const COLOR_MODES = ['default', 'protan', 'deutan', 'tritan'] as const

/** Text/UI scale steps. WCAG 1.4.4 does not require up to 200 % here;
 *  above 150 % the game UI shrinks the spiral to an unplayable size. */
export const TEXT_SCALES = [1, 1.25, 1.5] as const

/** The saved settings object (`ms.settings`). */
export interface Settings {
  /** 0..1 */
  music: number
  /** 0..1 */
  sfx: number
  /** Combo callouts ("Double!", "Triple!") */
  voice: boolean
  /**
   * Master mute. A switch SEPARATE from the music and effects levels: the
   * player can cut and restore sound with one tap without losing the levels.
   *
   * It used to live in a separate localStorage key `ms.muted`, which the
   * Settings screen neither showed nor changed: a player who muted from the
   * HUD and then turned music all the way up in Settings heard nothing and
   * could not see why. This is now the single source; `AudioEngine.readMuted()`
   * migrates the old key once if the field is missing.
   */
  muted: boolean
  /** Music switched off (HUD 🎵 button). Keeps the music volume untouched. */
  musicOff: boolean
  /** Sound effects and voice switched off (HUD 🔊 button). */
  sfxOff: boolean
  /**
   * Colour-independent symbols on the marbles.
   *
   * Default ON. Reason: the player who needs this most is the one who gives
   * up at level 9 when six colours arrive, before ever opening the settings
   * screen. An OFF default hides the feature from exactly the person who
   * would look for it. The cost is small and only aesthetic: the symbol sits
   * inside the glass, under the caustic.
   */
  symbols: boolean
  /** Colour-blind palette. */
  colorMode: ColorMode
  /** UI/text scale factor (see TEXT_SCALES). */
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

/** Reads and sanitises the saved settings (defaults for missing or corrupt fields). */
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

/** The current settings (in memory; cheap to call every frame). */
export function getSettings(): Settings {
  return current
}

/** Merges `patch` into the settings and persists them. Returns the new settings. */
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
 * Rescues the preference saved BEFORE the mute field existed.
 *
 * Once the field is inside `ms.settings`, `AudioEngine`'s own migration
 * never runs again (it checks `typeof s.muted === 'boolean'`, which now
 * always holds). The right place for the migration is here anyway: this
 * file owns the persisted format. It stays the only reader of the old key;
 * nothing writes it.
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

/** An old/corrupt save must never lock the game into an unknown mode. */
function validColorMode(v: unknown): ColorMode {
  return COLOR_MODES.includes(v as ColorMode) ? (v as ColorMode) : DEFAULTS.colorMode
}

/** Snaps the saved value to the nearest step; falls back to the default if not a number. */
function validTextScale(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULTS.textScale
  let best: number = TEXT_SCALES[0]
  for (const s of TEXT_SCALES) if (Math.abs(s - v) < Math.abs(best - v)) best = s
  return best
}

// The high score now lives in the profile (src/profile.ts). The old
// implementation here was removed so there is a single source.
