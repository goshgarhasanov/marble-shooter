/**
 * Render scale: how many canvas pixels per CSS pixel.
 *
 * The canvas is sized in DEVICE pixels so the game is sharp on HiDPI, 4K and
 * phone screens instead of being upscaled from CSS pixels. Capped at 2: past
 * that the fill-rate cost on phones outgrows any visible gain.
 *
 * Every hard-coded pixel size in the game (particle speeds, blob sizes, ...)
 * must be multiplied by `RS`; sizes derived from the layout already are.
 */
export const RS: number =
  typeof window === 'undefined'
    ? 1
    : Math.min(2, Math.max(1, Math.round((window.devicePixelRatio || 1) * 100) / 100))
