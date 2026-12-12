/**
 * Engine-independent canvas painting.
 *
 * The functions here do not touch Phaser; they only take a 2D context.
 * Reason: the same drawing is used both in the game (a Phaser canvas
 * texture) and in Node when generating icons (`scripts/icons.ts` ->
 * @napi-rs/canvas). The icon being exactly the in-game marble carries the
 * "everything is generated from code" principle all the way to the icon files.
 */

const TAU = Math.PI * 2

/**
 * The marble's SECOND channel: a colour-independent symbol.
 *
 * Under colour blindness, carrying information by colour alone makes the
 * game unsolvable: in deuteranopia the measured lightness of red and green
 * is exactly the same (L*=58.5), so they do not separate even in greyscale.
 * The symbol is colour-independent, so it works for every CVD type and still
 * reads when the marble is small: hence not icons but STRONG SILHOUETTES
 * (dot, triangle, diamond, plus, ring, bar).
 */
export type MarbleSymbol = 'none' | 'dot' | 'triangle' | 'diamond' | 'plus' | 'ring' | 'bar'

/**
 * Builds the symbol's path centred on (cx, cy) with half-size `s`.
 *
 * Only builds the path, does not fill: the same path is used twice, for a
 * light and a dark pass (the carved effect); split out to avoid writing it twice.
 */
export function symbolPath(
  ctx: CanvasRenderingContext2D,
  symbol: MarbleSymbol,
  cx: number,
  cy: number,
  s: number,
): void {
  ctx.beginPath()
  switch (symbol) {
    case 'dot':
      ctx.arc(cx, cy, s * 0.66, 0, TAU)
      break
    case 'triangle': {
      // Equilateral, apex up. The circle radius itself is used so the centroid
      // sits slightly low.
      const h = s * 1.05
      ctx.moveTo(cx, cy - h)
      ctx.lineTo(cx + h * 0.92, cy + h * 0.72)
      ctx.lineTo(cx - h * 0.92, cy + h * 0.72)
      ctx.closePath()
      break
    }
    case 'diamond':
      ctx.moveTo(cx, cy - s)
      ctx.lineTo(cx + s * 0.86, cy)
      ctx.lineTo(cx, cy + s)
      ctx.lineTo(cx - s * 0.86, cy)
      ctx.closePath()
      break
    case 'plus': {
      const a = s * 0.3
      const b = s
      ctx.moveTo(cx - a, cy - b)
      ctx.lineTo(cx + a, cy - b)
      ctx.lineTo(cx + a, cy - a)
      ctx.lineTo(cx + b, cy - a)
      ctx.lineTo(cx + b, cy + a)
      ctx.lineTo(cx + a, cy + a)
      ctx.lineTo(cx + a, cy + b)
      ctx.lineTo(cx - a, cy + b)
      ctx.lineTo(cx - a, cy + a)
      ctx.lineTo(cx - b, cy + a)
      ctx.lineTo(cx - b, cy - a)
      ctx.lineTo(cx - a, cy - a)
      ctx.closePath()
      break
    }
    case 'ring':
      // Outer circle clockwise, inner circle COUNTER-clockwise: the winding
      // rule opens the hole. The hole is 48 % of the diameter, visible even on a 10 px marble.
      ctx.arc(cx, cy, s, 0, TAU, false)
      ctx.arc(cx, cy, s * 0.48, 0, TAU, true)
      break
    case 'bar':
      ctx.rect(cx - s * 1.02, cy - s * 0.34, s * 2.04, s * 0.68)
      break
    default:
      break
  }
}

/** Lightens (amount > 0) or darkens (amount < 0) a colour. Returns a CSS rgba string. */
export function shade(color: number, amount: number, alpha = 1): string {
  const red = (color >> 16) & 0xff
  const green = (color >> 8) & 0xff
  const blue = color & 0xff

  const target = amount < 0 ? 0 : 255
  const p = Math.abs(amount)

  const r = Math.round((target - red) * p + red)
  const g = Math.round((target - green) * p + green)
  const b = Math.round((target - blue) * p + blue)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/**
 * Mixes two colours (t=0 -> a, t=1 -> b). Returns a number because the
 * result usually feeds a new palette: when deriving an in-between tone from
 * theme colours we compute it here instead of hand-writing a gradient stop.
 */
export function mix(a: number, b: number, t: number): number {
  const p = Math.min(1, Math.max(0, t))
  const r = Math.round(((a >> 16) & 0xff) * (1 - p) + ((b >> 16) & 0xff) * p)
  const g = Math.round(((a >> 8) & 0xff) * (1 - p) + ((b >> 8) & 0xff) * p)
  const bl = Math.round((a & 0xff) * (1 - p) + (b & 0xff) * p)
  return (r << 16) | (g << 8) | bl
}

/**
 * Glass marble. Seven layers: body sphere, inner scattering, bottom-right
 * bounce light, the bright crescent light makes at the bottom edge after
 * passing through glass (caustic), dark inner rim, main highlight and a
 * sharp secondary highlight.
 *
 * Each layer is how real glass behaves: a flat colour plus one white dot
 * looked like a plastic button.
 *
 * With `symbol`, a symbol carved INTO the glass is added (see
 * `MarbleSymbol`). Its place between layers 3 and 4 is deliberate: it stays
 * UNDER the caustic and both highlights, so the glass feel survives and the
 * symbol does not look like a sticker. Default 'none': old calls
 * (notably `scripts/icons.ts`) get the same image unchanged.
 *
 * `size` is the side length; the drawing fills the (0,0)-(size,size) square.
 */
export function paintMarble(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: number,
  symbol: MarbleSymbol = 'none',
): void {
  const R = size / 2
  const r = R - size * 0.025

  // 1) Body sphere; the light source is top-left.
  const body = ctx.createRadialGradient(R * 0.62, R * 0.56, r * 0.04, R, R, r)
  body.addColorStop(0.0, shade(color, 0.68))
  body.addColorStop(0.22, shade(color, 0.3))
  body.addColorStop(0.52, shade(color, 0.0))
  body.addColorStop(0.8, shade(color, -0.3))
  body.addColorStop(1.0, shade(color, -0.62))
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(R, R, r, 0, TAU)
  ctx.fill()

  // Everything after this stays inside the marble.
  ctx.save()
  ctx.beginPath()
  ctx.arc(R, R, r, 0, TAU)
  ctx.clip()

  // 2) Inner scattering: the soft colour density in the middle of a glass sphere.
  const core = ctx.createRadialGradient(R * 0.9, R * 1.05, r * 0.05, R, R, r * 0.9)
  core.addColorStop(0.0, shade(color, 0.25, 0.55))
  core.addColorStop(1.0, shade(color, 0.25, 0))
  ctx.fillStyle = core
  ctx.fillRect(0, 0, size, size)

  // 3) Bounce light: a reflection coming in from the bottom-right edge.
  const rim = ctx.createRadialGradient(R * 1.38, R * 1.42, r * 0.06, R * 1.38, R * 1.42, r * 1.05)
  rim.addColorStop(0.0, shade(color, 0.85, 0.6))
  rim.addColorStop(0.55, shade(color, 0.6, 0.12))
  rim.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = rim
  ctx.fillRect(0, 0, size, size)

  // 3b) Colour-independent symbol, as if carved into the glass.
  //
  // Two passes: first a LIGHT copy shifted one pixel down (the carving's
  // lower bevel), then the DARK symbol itself on top. A single pass stayed
  // dark on a yellow marble / light on a navy one and vanished on one of
  // them; with two passes at least one edge stays visible on every body colour.
  if (symbol !== 'none') {
    const cx = R
    const cy = R * 1.04
    const s = r * 0.4

    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
    symbolPath(ctx, symbol, cx, cy + r * 0.075, s)
    ctx.fill()

    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)'
    symbolPath(ctx, symbol, cx, cy, s)
    ctx.fill()
  }

  // 4) Caustic: the bright crescent the light gathers at the bottom edge through the glass.
  ctx.save()
  ctx.translate(R, R)
  ctx.rotate(Math.PI * 0.72)
  const caustic = ctx.createLinearGradient(0, r * 0.4, 0, r)
  caustic.addColorStop(0, shade(color, 0.95, 0))
  caustic.addColorStop(0.75, shade(color, 0.95, 0.5))
  caustic.addColorStop(1, shade(color, 1, 0.75))
  ctx.strokeStyle = caustic
  ctx.lineWidth = r * 0.16
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.78, -0.85, 0.85)
  ctx.stroke()
  ctx.restore()

  // 5) Inner rim darkening: completes the sphere's volume.
  const inner = ctx.createRadialGradient(R, R, r * 0.72, R, R, r)
  inner.addColorStop(0, 'rgba(0,0,0,0)')
  inner.addColorStop(1, 'rgba(0,0,0,0.45)')
  ctx.fillStyle = inner
  ctx.fillRect(0, 0, size, size)

  ctx.restore()

  // 6) Outer rim line: separates the marble from the floor.
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.lineWidth = size * 0.022
  ctx.beginPath()
  ctx.arc(R, R, r - size * 0.006, 0, TAU)
  ctx.stroke()

  // 7) Main highlight: soft, slightly flattened ellipse.
  ctx.save()
  ctx.translate(R * 0.62, R * 0.48)
  ctx.rotate(-0.4)
  ctx.scale(1, 0.66)
  const spec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.46)
  spec.addColorStop(0.0, 'rgba(255,255,255,0.98)')
  spec.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  spec.addColorStop(0.72, 'rgba(255,255,255,0.14)')
  spec.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = spec
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.46, 0, TAU)
  ctx.fill()
  ctx.restore()

  // 8) Keskin ikincil parlama — cam hissini kilitler.
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  ctx.beginPath()
  ctx.ellipse(R * 0.5, R * 0.32, r * 0.12, r * 0.075, -0.5, 0, TAU)
  ctx.fill()
}
