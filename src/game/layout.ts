import Phaser from 'phaser'
import { getSettings } from '../settings'
import { RS } from './dpr'

/**
 * Layout derived from the screen size. It is NOT scaled from a fixed
 * 960x640 design; it is REBUILT from the real viewport.
 *
 * The difference matters: centring a fixed design with black bars
 * (Scale.FIT) left the game tiny in the middle of a phone screen. Here the
 * play area takes its shape from the screen's aspect ratio.
 *
 * Units: px in device pixels of the canvas (CSS px x RS, see dpr.ts) unless
 * a field says CSS px. The simulation's board is canonical; simView.ts fits
 * it into `Layout`'s play area.
 */
export interface Layout {
  w: number
  h: number
  isPortrait: boolean
  /**
   * Text and button scale (keeps small screens readable).
   * The player's text size preference (`settings.textScale`) enters as a
   * MULTIPLIER, so raising one number enlarges the whole UI.
   */
  ui: number
  /** Game world scale: marble size and speeds are multiplied by it. */
  scale: number
  hudTop: number
  hudBottom: number
  /**
   * Insets eaten by system bars (notch, home indicator, rounded corners):
   * the `env(safe-area-inset-*)` values, in CSS px.
   *
   * The play area already accounts for them. Code that places HUD items at
   * the ABSOLUTE screen edge (`Hud.ts`) must add these insets to its own
   * positions: on a notched phone the sound/menu buttons and the danger strip
   * end up under the system bar otherwise.
   */
  safeTop: number
  safeBottom: number
  safeLeft: number
  safeRight: number
  play: {
    cx: number
    cy: number
    outer: number
    inner: number
    squash: number
    turns: number
    /** Half the free play area (the canonical board is fitted into it). */
    halfW: number
    halfH: number
  }
  shooter: { x: number; y: number }
}

/** The design's reference spiral radius; `scale` is computed against it. */
const REFERENCE_OUTER = 244

/** Safe-area insets (CSS px). */
export interface SafeInsets {
  top: number
  bottom: number
  left: number
  right: number
}

const NO_INSETS: SafeInsets = { top: 0, bottom: 0, left: 0, right: 0 }

/**
 * Reads the `env(safe-area-inset-*)` values.
 *
 * Reading the `--safe-top` custom property directly DOES NOT WORK: a custom
 * property's computed value comes back as the `env(...)` expression itself,
 * not as a number. So index.html holds an invisible measuring box that uses
 * the variables as PADDING; padding's computed value is always resolved px.
 */
function readSafeInsets(): SafeInsets {
  if (typeof document === 'undefined') return NO_INSETS
  const probe = document.getElementById('safe-area')
  if (!probe) return NO_INSETS
  const cs = getComputedStyle(probe)
  const px = (v: string): number => {
    const n = Number.parseFloat(v)
    return Number.isFinite(n) ? n : 0
  }
  return {
    top: px(cs.paddingTop),
    bottom: px(cs.paddingBottom),
    left: px(cs.paddingLeft),
    right: px(cs.paddingRight),
  }
}

/** Builds the layout for a canvas of `w` x `h` device px (pure apart from the settings and safe-area reads). */
export function computeLayout(w: number, h: number): Layout {
  const isPortrait = h > w
  // Layout is in canvas pixels; safe-area insets are read in CSS pixels.
  const css = readSafeInsets()
  const safe = { top: css.top * RS, bottom: css.bottom * RS, left: css.left * RS, right: css.right * RS }

  // The UI scale follows the screen's SHORT side: text stays readable on a
  // portrait phone and does not grow huge on a wide desktop. The player's
  // text size preference multiplies ON TOP: the base value always hit the
  // floor (0.62) on a portrait phone and text dropped to 9-11 px, and the
  // browser's own zoom does not work on the canvas.
  const ui =
    Phaser.Math.Clamp(Math.min(w / RS / 900, h / RS / 620), 0.62, 1.3) * getSettings().textScale * RS

  // System bars are subtracted from the play area: no marble walks under the notch.
  const hudTop = 96 * ui + safe.top
  const hudBottom = 68 * ui + safe.bottom

  const availW = w - 26 * ui - safe.left - safe.right
  const availH = h - hudTop - hudBottom

  // Fit the spiral to the screen's aspect: a wide ellipse in landscape, a
  // narrow one in portrait. The bounds are kept wide; a narrower range left
  // unused space at the bottom of tall phones.
  const squash = Phaser.Math.Clamp(availW / availH, 0.5, 1.9)
  const outer = Math.min(availW / 2 / squash, availH / 2) * 0.97
  const inner = outer * 0.4

  // In landscape the notch may be on one side only (phone turned); the
  // spiral sits in the MIDDLE of the two insets, otherwise it shifts towards the notch.
  const cx = safe.left + (w - safe.left - safe.right) / 2
  const cy = hudTop + availH / 2

  return {
    w,
    h,
    isPortrait,
    ui,
    scale: outer / REFERENCE_OUTER,
    hudTop,
    hudBottom,
    safeTop: safe.top,
    safeBottom: safe.bottom,
    safeLeft: safe.left,
    safeRight: safe.right,
    play: { cx, cy, outer, inner, squash, turns: 2.45, halfW: availW / 2, halfH: availH / 2 },
    shooter: { x: cx, y: cy - outer * 0.2 },
  }
}

/** The layout for a scene's current canvas size. */
export function layoutOf(scene: Phaser.Scene): Layout {
  return computeLayout(scene.scale.width, scene.scale.height)
}

/**
 * Listens for resizes with a debounce. Dragging a window fires dozens of
 * resize events; rebuilding the scene on each one is expensive and flickers.
 */
export function onResize(scene: Phaser.Scene, handler: (l: Layout) => void, delay = 220): void {
  let timer: Phaser.Time.TimerEvent | null = null

  const listener = (): void => {
    timer?.remove()
    timer = scene.time.delayedCall(delay, () => {
      // A scene already leaving (transitionTo) must not rebuild itself: on a
      // slow device a resize during the fade restarted the menu, which
      // cancelled the pending scene change and swallowed the PLAY tap.
      if ((scene as Phaser.Scene & { __leaving?: boolean }).__leaving) return
      handler(layoutOf(scene))
    })
  }

  scene.scale.on('resize', listener)
  scene.events.once('shutdown', () => {
    scene.scale.off('resize', listener)
    timer?.remove()
  })
}
