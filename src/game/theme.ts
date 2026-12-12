import { itemById } from '../core/shop'
import { getEquippedMarbleSet } from '../profile'
import { BALANCE } from '../core'
import type { ThemeId } from '../core/levels'
import { getSettings, type ColorMode } from '../settings'
import type { MarbleSymbol } from './paint'

/**
 * Per-level visual theme (palette only).
 *
 * The level system changes the track, the colour count and the speed; if
 * the surroundings do not change, none of that is noticed. The player
 * should feel they reached level 4 because the world changed colour, not
 * because of a number. This file only holds the PALETTE; drawing is done in
 * `src/game/textures.ts` and track3d.ts, so colour decisions live in one place.
 *
 * Palette choice has two hard constraints:
 *
 * 1. Marbles must stay readable in every theme. The six marble colours
 *    (red, blue, green, yellow, purple, orange) are vivid and saturated; a
 *    saturated floor would swallow them. So backgrounds are DARK and LOW
 *    SATURATION: separation comes from tone (dark floor / bright marble),
 *    not hue.
 * 2. The frog must stand out from the floor. Each theme gives the frog the
 *    complement of the theme's dominant colour: pink in the green jungle,
 *    jade in fire, amber in the purple dusk. A complementary colour is the
 *    cheapest contrast on a dark floor.
 */
export interface Theme {
  id: ThemeId
  /** Stone channel: rim stone, inner groove, golden guide line. */
  track: { stone: number; channel: number; guide: number }
  /** Air tint the groove's inner shadow is pushed towards (track3d.ts). */
  air: number
  /** This level's frog colour. */
  frog: number
}

/**
 * The opening theme and the anchor of all backwards compatibility: every
 * call without a theme uses it, so its values are exactly the look from
 * before the theme system.
 */
const TEMPLE: Theme = {
  id: 'temple',
  air: 0x7896c8,
  track: { stone: 0x3a4256, channel: 0x0e1420, guide: 0xe2be60 },
  frog: 0x53c14f,
}

const THEMES: Record<ThemeId, Theme> = {
  temple: TEMPLE,

  // Humid jungle: mossy stone, a floor drowned in green. A green frog would
  // vanish here; the poison dart frog's pink is both right and most readable.
  jungle: {
    id: 'jungle',
    air: 0x4f9b5e,
    track: { stone: 0x33401f, channel: 0x0b1610, guide: 0xc8e07a },
    frog: 0xe0569b,
  },

  // Glacier: cold steel blue. The frog is frost-toned: it separates by TONE,
  // not hue: a light body on a dark floor.
  //
  // This theme was broken once: the floor (#3d6a78) and channel (#16303c)
  // were 4-5 times brighter than the other five themes, and blue and purple
  // marbles practically vanished on them with MEASURED contrasts of 1.14:1
  // and 2.65:1. The values were rebuilt by measurement: lowest contrast on
  // the nominal channel 3.50:1 (other themes 3.54-3.78), on the floor 2.68:1
  // (others 2.50-2.80).
  //
  // `air` was darkened too, because the channel's inner shadow (track3d.ts)
  // smears it at 50 % opacity into the middle of the groove: the glacier
  // theme was by far the worst on the channel colour ACTUALLY seen, at
  // 1.01:1; now it is 2.55:1, among the others (1.98-2.65).
  ice: {
    id: 'ice',
    air: 0x3a586e,
    track: { stone: 0x344248, channel: 0x0a161c, guide: 0xdff4ff },
    frog: 0x86e0dc,
  },

  // Volcano: basalt and embers. The floor is warm, so the frog is cool jade;
  // a warm frog would melt into a warm floor.
  volcano: {
    id: 'volcano',
    air: 0xd93b2b,
    track: { stone: 0x3a322f, channel: 0x140a08, guide: 0xff9a45 },
    frog: 0x18b8a0,
  },

  // Dusk: a dusty purple sky. The amber frog is purple's complement; kept
  // deliberately burnt/muted so it separates from the yellow marble.
  dusk: {
    id: 'dusk',
    air: 0xc86fa0,
    track: { stone: 0x4a4055, channel: 0x140f1c, guide: 0xf0c07a },
    frog: 0xd9902e,
  },

  // Abyss: almost black deep water. The only light is bioluminescence, so
  // the frog glows too.
  abyss: {
    id: 'abyss',
    air: 0x2fd0c0,
    track: { stone: 0x27404a, channel: 0x050c12, guide: 0x66e8d8 },
    frog: 0xaadb45,
  },
}

/** Turns a theme id into a palette. Unknown ids fall back to the opening theme. */
export function themeOf(id: ThemeId): Theme {
  return THEMES[id] ?? TEMPLE
}

function hueRotate(color: number, degrees: number): number {
  const r = ((color >> 16) & 0xff) / 255
  const g = ((color >> 8) & 0xff) / 255
  const b = (color & 0xff) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return color
  const s = d / (1 - Math.abs(2 * l - 1))
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + degrees + 360) % 360

  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r1, g1, b1] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
      : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  const to = (v: number) => Math.round(Math.min(1, Math.max(0, v + m)) * 255)
  return (to(r1) << 16) | (to(g1) << 8) | to(b1)
}

/**
 * The level's theme.
 *
 * The scenery decides the base theme; a level-specific hue shift of the air
 * tint (kept within ±40° so jungle still reads as jungle) keeps neighbouring
 * levels' grooves apart. Track stone, frog and guide are left alone: their
 * contrast against the marbles was measured and must not drift.
 */
export function levelTheme(id: ThemeId, level: number): Theme {
  const base = themeOf(id)
  const n = Math.max(1, Math.floor(level))
  // Golden-ratio steps spread the shifts evenly without neighbours matching.
  const phase = (n * 0.618034) % 1
  const shift = Math.round((phase - 0.5) * 80)
  return { ...base, air: hueRotate(base.air, shift) }
}

/** Default palette for calls without a theme (the old look). */
export const DEFAULT_THEME = TEMPLE

// --------------------------------------------------- colour-blind palettes

/**
 * Alternative palettes that replace `BALANCE.colors`.
 *
 * The game's own palette collapses under some CVD type: in deuteranopia the
 * measured L* of red and green is EXACTLY the same (58.5), they do not
 * separate even in greyscale; in protanopia blue <-> purple dE=8.3; in
 * tritanopia red <-> orange dE=11.2. When level 9 reaches six colours, at
 * least one pair merges for every type and the game becomes unsolvable.
 *
 * The three palettes below were generated by search and chosen BY
 * MEASUREMENT. In its own CVD type each one guarantees:
 *   - nearest pair dE >= 32   (before: 8.3 / 21.9 / 11.2)
 *   - nearest pair |dL*| >= 8 (before: 0.0, deuteran red/green)
 *   - with normal vision too, nearest pair dE >= 35 (a shared screen stays fine)
 *   - every colour's relative luminance >= 0.15 -> 2.48:1 on the lightest
 *     theme floor, above 3.5:1 on the nominal channel (they do not vanish on
 *     dark floors)
 *
 * Index order matches `BALANCE.colors`: the colour at an index changes but
 * its id does not, so the matching logic is untouched. The order was also
 * assigned by nearest match to the original colours: a reddish tone sits
 * where red was, a bluish one where blue was.
 */
const CVD_PALETTES: Record<ColorMode, readonly number[]> = {
  default: BALANCE.colors,
  protan: [0xf5426f, 0x3481f4, 0x58fddc, 0xf7d302, 0xafa3e0, 0xd0290b],
  deutan: [0xe8023c, 0x026ae8, 0x0cedc0, 0xe2ea99, 0xbe7aeb, 0xd9a302],
  tritan: [0xf39e82, 0x166ff3, 0x37e19d, 0xcdf066, 0xae86df, 0xc2410a],
}

/**
 * The symbol for a marble index.
 *
 * Six colours = six distinct silhouettes. No complex icons: on a phone the
 * marble radius drops to ~10 px, and at that size only a silhouette reads.
 */
const SYMBOLS: readonly MarbleSymbol[] = ['dot', 'triangle', 'diamond', 'plus', 'ring', 'bar']

/** The colour's index within the palette; -1 if it is outside the palette. */
export function marbleIndexOf(color: number): number {
  // `BALANCE.colors` is typed as a literal union; the incoming colour is a
  // runtime number, so the comparison goes through the widened array.
  return (BALANCE.colors as readonly number[]).indexOf(color)
}

/** The palette of the active colour-blind mode. */
export function marblePalette(): readonly number[] {
  return CVD_PALETTES[getSettings().colorMode]
}

/**
 * Turns the game-logic colour id into the colour to draw ON SCREEN.
 *
 * The id (the `BALANCE.colors` value) never changes: matching, saved levels
 * and tests keep working with the same numbers. Only the colour the texture
 * is painted with changes, and in one place.
 */
export function marbleColorOf(color: number): number {
  const i = marbleIndexOf(color)
  return i < 0 ? color : (marblePalette()[i] ?? color)
}

/** The colour's symbol. 'none' if the setting is off or the colour is outside the palette. */
export function marbleSymbolOf(color: number): MarbleSymbol {
  if (!getSettings().symbols) return 'none'
  const i = marbleIndexOf(color)
  return i < 0 ? 'none' : (SYMBOLS[i] ?? 'none')
}

/**
 * Variant suffix that goes into texture keys. It is part of the key so the
 * OLD texture does not come back after a settings change: with default
 * settings it is empty, so a player who never touched the settings has
 * exactly the same texture keys as before.
 */
export function marbleVariantKey(): string {
  const { colorMode, symbols } = getSettings()
  const mode = colorMode === 'default' ? '' : `_${colorMode}`
  const set = equippedMarbleStyle()
  return (symbols ? `${mode}_s` : mode) + (set ? `_m${set}` : '')
}

/** Material of the equipped premium marble set; undefined = classic glass. */
export function equippedMarbleStyle(): string | undefined {
  const id = getEquippedMarbleSet()
  return id ? itemById(id)?.marbleStyle : undefined
}
