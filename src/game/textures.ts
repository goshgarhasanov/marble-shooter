import Phaser from 'phaser'
import { paintAura, type FrogStyle } from './frogStyles'
import { BALANCE, type Vec2 } from '../core'
import { shade } from './paint'
import { paintStyledMarble, type MarbleStyleId } from './marbleStyles'
import { DEFAULT_THEME, equippedMarbleStyle, marbleColorOf, marbleSymbolOf, marbleVariantKey, type Theme } from './theme'
import { createMarble3D, paintStaticMarble3D } from './marble3d'
import { paintHole3D, paintTrack3D } from './track3d'

/**
 * Every visual is generated at runtime with canvas; the project has not a
 * single image file. That is a big advantage for Poki's 8 MB initial
 * download limit.
 *
 * Canvas 2D is used instead of Graphics for quality: gradients, shadows and
 * patterns make things like glass marbles and a carved stone channel far
 * more realistic than flat-colour drawing.
 *
 * Floor, channel and frog are fed by the level theme (`theme.ts`). The theme
 * parameter is OPTIONAL everywhere: without it the opening theme is used,
 * so menu scenes keep the old look without a single line changed.
 *
 * GOTCHA (texture eviction): painters are lazy, each checks
 * `textures.exists(key)` first. `textureBudget.ts` removes textures keyed by
 * level or screen size (a level's track, theme frogs, the menu backdrop per
 * viewport) to keep memory flat over 100 levels, so never cache a texture
 * key or frame across levels/resizes: ask the painter again and it repaints.
 */

const TAU = Math.PI * 2
/** Marbles are generated at high resolution and scaled down: sharp on retina screens. */
const MARBLE_RES = 128
/** Frog texture supersampling (logical frog canvas is 220 px). */
const FROG_RES = 3

/** Texture keys (and key builders for per-colour / per-theme variants). */
export const TEX = {
  /**
   * Marble texture key. The accessibility variant (colour-blind palette +
   * symbols) is PART of the key, so Phaser's cache does not return the old
   * texture after a settings change. With default settings the suffix is
   * empty, so exactly the old keys are produced.
   */
  marble: (color: number) => `marble_${color.toString(16)}${marbleVariantKey()}`,
  glow: 'fx_glow',
  spark: 'fx_spark',
  ring: 'fx_ring',
  hole: 'hole',
  /** Default (green) frog: the HUD, name and profile screens use it. */
  frog: 'frog',
  /** The level theme's frog. Falls back to the `frog` key for the default colour. */
  frogOf: (color: number) => (color === DEFAULT_THEME.frog ? 'frog' : `frog_${color.toString(16)}`),
  cursor: 'cursor_frog',
  cursorOf: (color: number) =>
    color === DEFAULT_THEME.frog ? 'cursor_frog' : `cursor_frog_${color.toString(16)}`,
  power: (kind: string) => `power_${kind}`,
  premiumFrog: (id: string) => `frog_p_${id}`,
  coin: 'coin',
  gem: 'gem_icon',
} as const

function canvas(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
): CanvasRenderingContext2D | null {
  if (scene.textures.exists(key)) return null
  const tex = scene.textures.createCanvas(key, Math.round(w), Math.round(h))
  return tex ? tex.getContext() : null
}

function commit(scene: Phaser.Scene, key: string): void {
  const tex = scene.textures.get(key)
  if (tex instanceof Phaser.Textures.CanvasTexture) tex.refresh()
}

// ---------------------------------------------------------------- mermerler

/**
 * Glass marble. The drawing itself lives in `paint.ts`, engine-independent;
 * the same code generates the icons. Here it is only bound to a Phaser texture.
 *
 * `color` is the GAME LOGIC colour id; the colour drawn on screen is derived
 * from it (another palette in colour-blind mode). This is the single point
 * of translation: chain, shooter and effects keep working with ids.
 */
function drawMarble(scene: Phaser.Scene, color: number): void {
  const key = TEX.marble(color)
  const ctx = canvas(scene, key, MARBLE_RES, MARBLE_RES)
  if (!ctx) return

  const style = equippedMarbleStyle() as MarbleStyleId | undefined
  if (style && style !== 'classic') {
    paintStyledMarble(ctx, MARBLE_RES, marbleColorOf(color), marbleSymbolOf(color), style)
  } else {
    paintStaticMarble3D(ctx, MARBLE_RES, marbleColorOf(color), marbleSymbolOf(color))
  }
  commit(scene, key)
}

// ------------------------------------------------------------------ efektler

function drawGlow(scene: Phaser.Scene): void {
  const size = 160
  const ctx = canvas(scene, TEX.glow, size, size)
  if (!ctx) return

  const R = size / 2
  const g = ctx.createRadialGradient(R, R, 0, R, R, R)
  g.addColorStop(0.0, 'rgba(255,255,255,0.85)')
  g.addColorStop(0.28, 'rgba(255,255,255,0.3)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.07)')
  g.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  commit(scene, TEX.glow)
}

function drawSpark(scene: Phaser.Scene): void {
  const size = 32
  const ctx = canvas(scene, TEX.spark, size, size)
  if (!ctx) return

  const R = size / 2
  const g = ctx.createRadialGradient(R, R, 0, R, R, R)
  g.addColorStop(0.0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)')
  g.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  commit(scene, TEX.spark)
}

function drawRing(scene: Phaser.Scene): void {
  const size = 128
  const ctx = canvas(scene, TEX.ring, size, size)
  if (!ctx) return

  const R = size / 2
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(R, R, R - 8, 0, TAU)
  ctx.stroke()

  commit(scene, TEX.ring)
}

/** The well at the end of the track: a stone mouth + collapsing darkness + a warm glow. */
function drawHole(scene: Phaser.Scene): void {
  const size = 256
  const ctx = canvas(scene, TEX.hole, size, size)
  if (!ctx) return
  paintHole3D(ctx, size, 0x6b6257, 'rgba(255,110,50,ALPHA)')
  commit(scene, TEX.hole)
}

// ------------------------------------------------------------------ frog

/**
 * When the body colour leans yellow, the golden iris blends into the body
 * and the frog looks eyeless. So iris colours are not listed by hand but
 * DERIVED FROM THE SKIN: cool silver eyes on a warm body, classic gold
 * everywhere else.
 */
function irisTone(color: number): [string, string, string] {
  const r = (color >> 16) & 0xff
  const g = (color >> 8) & 0xff
  const b = color & 0xff
  const warm = r > b + 40 && g > b + 20
  return warm ? ['#e8f6ff', '#8fb6d6', '#2c4a63'] : ['#ffe680', '#f0b429', '#a86b12']
}

/**
 * The frog seen from above: the genre's classic shooter. Drawn facing up
 * (-Y); while aiming it is rotated with `rotation = angle + PI/2`.
 *
 * The only thing that changes per theme is `color`: shadows, spots and the
 * mouth are all derived from it (`shade`), so volume and the dark outline
 * hold whatever colour is given.
 */
function drawFrog(
  scene: Phaser.Scene,
  color: number = DEFAULT_THEME.frog,
  style?: FrogStyle,
): void {
  // Painted at 3x (660 px): the frog is the most looked-at sprite in the game.
  const S = 220 * FROG_RES
  const key = style ? TEX.premiumFrog(style.id) : TEX.frogOf(color)
  FROG_SOURCES.set(key, { color: style ? style.base : color, style })
  const ctx = canvas(scene, key, S, S)
  if (!ctx) return
  ctx.scale(FROG_RES, FROG_RES)
  paintFrog(ctx, style ? style.base : color, style)
  commit(scene, key)
}

/** What each frog texture was painted from, so its animated rig can be built. */
const FROG_SOURCES = new Map<string, { color: number; style?: FrogStyle }>()

/**
 * Registers a frog texture painted elsewhere (shop pattern frogs, gem
 * premium frogs: characters/shooterTextures.ts) so `frogRig` can build its
 * living rig too — the paid frogs used to be the only ones with dead eyes.
 */
export function registerFrogSource(key: string, color: number, style?: FrogStyle): void {
  FROG_SOURCES.set(key, { color, style })
}

/** Textures of the live frog: body without pupils, plus moving eye parts. */
export interface FrogRig {
  body: string
  eye: string
  pupil: string
  glint: string
  lid: string
  tongue: string
}

/**
 * Builds the animated rig for a frog texture made by `drawFrog` (null for
 * styles that replace the eyes, e.g. a visor). Geometry: 220 canvas units,
 * eyes at (110 ± 30, 42), iris r13, bulge r21, mouth (110, 36).
 */
export function frogRig(scene: Phaser.Scene, frogKey: string): FrogRig | null {
  const src = FROG_SOURCES.get(frogKey)
  if (!src || src.style?.replacesEyes) return null
  const rig: FrogRig = {
    body: `${frogKey}_rig`,
    eye: `${frogKey}_eye`,
    pupil: 'frog_pupil',
    glint: 'frog_glint',
    lid: `${frogKey}_lid`,
    tongue: 'frog_tongue',
  }
  const S = 220 * FROG_RES
  const body = canvas(scene, rig.body, S, S)
  if (body) {
    body.scale(FROG_RES, FROG_RES)
    paintFrog(body, src.color, src.style, { eyes: false })
    commit(scene, rig.body)
  }
  const L = 46 * FROG_RES
  const eye = canvas(scene, rig.eye, L, L)
  if (eye) {
    eye.scale(FROG_RES, FROG_RES)
    paintEye(eye, 23, 23, src.color, src.style, false)
    commit(scene, rig.eye)
  }
  const E = 32 * FROG_RES
  const pupil = canvas(scene, rig.pupil, E, E)
  if (pupil) {
    pupil.scale(FROG_RES, FROG_RES)
    const g = pupil.createRadialGradient(16, 14, 1, 16, 16, 12)
    g.addColorStop(0, '#202020')
    g.addColorStop(1, '#000000')
    pupil.fillStyle = g
    pupil.beginPath()
    pupil.ellipse(16, 16, 4.6, 11, 0, 0, TAU)
    pupil.fill()
    commit(scene, rig.pupil)
  }
  const glint = canvas(scene, rig.glint, E, E)
  if (glint) {
    glint.scale(FROG_RES, FROG_RES)
    glint.fillStyle = 'rgba(255,255,255,0.95)'
    glint.beginPath()
    glint.ellipse(16, 16, 4.6, 3.2, -0.5, 0, TAU)
    glint.fill()
    glint.fillStyle = 'rgba(255,255,255,0.6)'
    glint.beginPath()
    glint.arc(22, 23, 1.6, 0, TAU)
    glint.fill()
    commit(scene, rig.glint)
  }
  const lid = canvas(scene, rig.lid, L, L)
  if (lid) {
    lid.scale(FROG_RES, FROG_RES)
    const skin = (a: number) => shade(src.color, a)
    const g = lid.createRadialGradient(17, 16, 3, 23, 23, 22)
    g.addColorStop(0, skin(0.55))
    g.addColorStop(0.6, skin(0.05))
    g.addColorStop(1, skin(-0.4))
    lid.fillStyle = g
    lid.beginPath()
    lid.arc(23, 23, 21, 0, TAU)
    lid.fill()
    lid.strokeStyle = 'rgba(0,0,0,0.5)'
    lid.lineWidth = 3
    lid.stroke()
    // Lid crease near the lower edge.
    lid.strokeStyle = shade(src.color, -0.55, 0.8)
    lid.lineWidth = 2.5
    lid.beginPath()
    lid.arc(23, 23, 15, Math.PI * 0.15, Math.PI * 0.85)
    lid.stroke()
    commit(scene, rig.lid)
  }
  const tongue = canvas(scene, rig.tongue, 40 * FROG_RES, 120 * FROG_RES)
  if (tongue) {
    tongue.scale(FROG_RES, FROG_RES)
    const g = tongue.createLinearGradient(8, 0, 32, 0)
    g.addColorStop(0, '#a8264a')
    g.addColorStop(0.45, '#ff7aa0')
    g.addColorStop(1, '#b8305a')
    tongue.fillStyle = g
    tongue.strokeStyle = 'rgba(60,0,20,0.7)'
    tongue.lineWidth = 2.5
    tongue.beginPath()
    tongue.moveTo(13, 120)
    tongue.lineTo(12, 22)
    tongue.quadraticCurveTo(20, 2, 28, 22)
    tongue.lineTo(27, 120)
    tongue.closePath()
    tongue.fill()
    tongue.stroke()
    tongue.fillStyle = 'rgba(255,255,255,0.5)'
    tongue.beginPath()
    tongue.ellipse(17, 26, 2.5, 7, 0, 0, TAU)
    tongue.fill()
    commit(scene, rig.tongue)
  }
  return rig
}

/** One bulging frog eye at (ex, ey) in frog canvas units. */
function paintEye(
  ctx: CanvasRenderingContext2D,
  ex: number,
  ey: number,
  color: number,
  style: FrogStyle | undefined,
  pupils: boolean,
): void {
  const skin = (a: number, alpha = 1) => shade(color, a, alpha)
  const [irisLight, irisMid, irisDark] = style ? style.eyes : irisTone(color)

  // Eye bulge.
  const bulge = ctx.createRadialGradient(ex - 6, ey - 7, 3, ex, ey, 22)
  bulge.addColorStop(0, skin(0.62))
  bulge.addColorStop(0.6, skin(0.08))
  bulge.addColorStop(1, skin(-0.4))
  ctx.fillStyle = bulge
  ctx.beginPath()
  ctx.arc(ex, ey, 21, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'
  ctx.lineWidth = 4
  ctx.stroke()

  // Iris. The thin dark ring around it keeps the eye's edge in themes where
  // iris and skin are close (amber, lemon).
  const iris = ctx.createRadialGradient(ex - 3, ey - 4, 1, ex, ey, 13)
  iris.addColorStop(0, irisLight)
  iris.addColorStop(0.65, irisMid)
  iris.addColorStop(1, irisDark)
  ctx.fillStyle = iris
  if (style?.eyeGlow) {
    ctx.shadowColor = style.eyeGlow
    ctx.shadowBlur = 14
  }
  ctx.beginPath()
  ctx.arc(ex, ey, 13, 0, TAU)
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineWidth = 2.5
  ctx.stroke()

  // Iris fibres and a dark limbal ring: an eye, not a dot.
  ctx.save()
  ctx.beginPath()
  ctx.arc(ex, ey, 12.5, 0, TAU)
  ctx.clip()
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'
  ctx.lineWidth = 0.8
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * TAU
    ctx.beginPath()
    ctx.moveTo(ex + Math.cos(a) * 5, ey + Math.sin(a) * 5)
    ctx.lineTo(ex + Math.cos(a) * 12.5, ey + Math.sin(a) * 12.5)
    ctx.stroke()
  }
  const limbal = ctx.createRadialGradient(ex, ey, 8, ex, ey, 13)
  limbal.addColorStop(0, 'rgba(0,0,0,0)')
  limbal.addColorStop(1, 'rgba(0,0,0,0.45)')
  ctx.fillStyle = limbal
  ctx.fillRect(ex - 13, ey - 13, 26, 26)
  ctx.restore()

  if (!pupils) return
  // Vertical pupil.
  ctx.fillStyle = '#0a0a0a'
  ctx.beginPath()
  ctx.ellipse(ex, ey, 4.5, 11, 0, 0, TAU)
  ctx.fill()

  // Parlama.
  ctx.fillStyle = 'rgba(255,255,255,0.92)'
  ctx.beginPath()
  ctx.ellipse(ex - 5, ey - 7, 4.5, 3.2, -0.5, 0, TAU)
  ctx.fill()
}

/** The frog painter itself; engine-free so previews and icons share it. */
export function paintFrog(
  ctx: CanvasRenderingContext2D,
  color: number,
  style?: FrogStyle,
  opts: { pupils?: boolean; eyes?: boolean } = {},
): void {
  const pupils = opts.pupils !== false
  const S = 220
  const cx = S / 2
  const skin = (a: number, alpha = 1) => shade(color, a, alpha)

  ctx.lineJoin = 'round'
  if (style) paintAura(ctx, cx, style.aura)

  // Premium material: painted into each part right after the part itself,
  // clipped just inside its outline — later parts then cover earlier ones
  // exactly like the plain frog, and every outline survives.
  const base = ctx.getTransform()
  /**
   * Inside one part: the premium material (if any), then a VOLUME pass —
   * key light from the top-left, soft falloff, dark rim and a bounce light
   * from below — so every part reads as a rounded 3D form, not a flat shape.
   */
  const material = (clip: () => void, x: number, y: number, r: number): void => {
    ctx.save()
    ctx.beginPath()
    clip()
    ctx.clip()
    ctx.setTransform(base)
    style?.surface(ctx, cx)
    const vol = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.04, x, y, r * 1.08)
    vol.addColorStop(0, 'rgba(255,255,255,0.38)')
    vol.addColorStop(0.35, 'rgba(255,255,255,0.06)')
    vol.addColorStop(0.62, 'rgba(0,0,0,0)')
    vol.addColorStop(0.86, 'rgba(0,0,0,0.18)')
    vol.addColorStop(1, 'rgba(0,0,0,0.5)')
    ctx.fillStyle = vol
    ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4)
    const bx = x + r * 0.3
    const by = y + r * 0.85
    const bounce = ctx.createRadialGradient(bx, by, 0, bx, by, r * 0.6)
    bounce.addColorStop(0, style ? shade(style.aura, 0.3, 0.35) : 'rgba(255,255,255,0.14)')
    bounce.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = bounce
    ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4)
    ctx.restore()
  }
  /** Wet-skin specular: a sharp highlight inside a soft halo. */
  const gloss = (x: number, y: number, rx: number, ry: number): void => {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-0.55)
    ctx.scale(1, ry / rx)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * 1.6)
    g.addColorStop(0, 'rgba(255,255,255,0.8)')
    g.addColorStop(0.3, 'rgba(255,255,255,0.4)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, rx * 1.6, 0, TAU)
    ctx.fill()
    ctx.restore()
  }

  /** Webbed toes with round pads at a foot tip (local, leg frame). */
  const toes = (tipY: number, spread: number, pad: number): void => {
    const dir = Math.sign(tipY)
    for (const k of [-1, 0, 1]) {
      const bx = k * spread * 0.35
      const by = tipY - dir * pad * 1.6
      const tx = k * spread
      const ty = tipY + dir * (k === 0 ? pad * 1.4 : pad * 0.8)
      ctx.strokeStyle = 'rgba(0,0,0,0.42)'
      ctx.lineCap = 'round'
      ctx.lineWidth = pad * 1.25 + 2.4
      ctx.beginPath()
      ctx.moveTo(bx, by)
      ctx.lineTo(tx, ty)
      ctx.stroke()
      ctx.strokeStyle = skin(0.12)
      ctx.lineWidth = pad * 1.25
      ctx.stroke()
      const g = ctx.createRadialGradient(tx - pad * 0.3, ty - pad * 0.4, 0, tx, ty, pad)
      g.addColorStop(0, skin(0.6))
      g.addColorStop(1, skin(-0.1))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(tx, ty, pad, 0, TAU)
      ctx.fill()
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'
      ctx.lineWidth = 1.4
      ctx.stroke()
    }
  }

  // Contact shadow on the ground: anchors the frog in 3D space.
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.55)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetX = 5
  ctx.shadowOffsetY = 9
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(cx, 118, 66, 72, 0, 0, TAU)
  ctx.fill()
  ctx.restore()

  // Toes first, so the legs cover their roots.
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(cx + side * 52, 148)
    ctx.rotate(side * 0.62)
    toes(37, 12, 5.5)
    ctx.restore()
    ctx.save()
    ctx.translate(cx + side * 44, 92)
    ctx.rotate(side * -0.35)
    toes(-25, 8, 4)
    ctx.restore()
  }

  // --- Hind legs (first, so they stay under the body) ---
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(cx + side * 52, 148)
    ctx.rotate(side * 0.62)
    const g = ctx.createLinearGradient(-24, -30, 24, 30)
    g.addColorStop(0, skin(0.28))
    g.addColorStop(1, skin(-0.42))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(0, 0, 26, 38, 0, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.42)'
    ctx.lineWidth = 4
    ctx.stroke()
    material(() => ctx.ellipse(0, 0, 24, 36, 0, 0, TAU), cx + side * 52, 148, 38)
    ctx.restore()
  }

  // --- Front feet ---
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(cx + side * 44, 92)
    ctx.rotate(side * -0.35)
    const g = ctx.createLinearGradient(0, -20, 0, 20)
    g.addColorStop(0, skin(0.2))
    g.addColorStop(1, skin(-0.38))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(0, 0, 16, 26, 0, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'
    ctx.lineWidth = 3.5
    ctx.stroke()
    material(() => ctx.ellipse(0, 0, 14.2, 24.2, 0, 0, TAU), cx + side * 44, 92, 26)
    ctx.restore()
  }

  // --- Body ---
  const body = ctx.createRadialGradient(cx - 22, 88, 8, cx, 112, 76)
  body.addColorStop(0.0, skin(0.5))
  body.addColorStop(0.45, skin(0.05))
  body.addColorStop(0.8, skin(-0.3))
  body.addColorStop(1.0, skin(-0.58))
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.ellipse(cx, 112, 58, 66, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'
  ctx.lineWidth = 4.5
  ctx.stroke()
  material(() => ctx.ellipse(cx, 112, 55.8, 63.8, 0, 0, TAU), cx, 112, 66)
  gloss(cx - 26, 90, 14, 7)
  gloss(cx + 18, 132, 7, 3.5)
  // Subsurface: light passing through the thin skin at the lower-right edge.
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(cx, 112, 56, 64, 0, 0, TAU)
  ctx.clip()
  const sss = ctx.createRadialGradient(cx - 10, 100, 40, cx - 10, 100, 72)
  sss.addColorStop(0, 'rgba(0,0,0,0)')
  sss.addColorStop(0.8, shade(color, 0.5, 0))
  sss.addColorStop(1, shade(color, 0.6, 0.35))
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = sss
  ctx.fillRect(cx - 70, 40, 140, 150)
  ctx.restore()

  // Sırt benekleri (premium materials bring their own pattern).
  if (!style) {
    ctx.save()
    ctx.beginPath()
    ctx.ellipse(cx, 112, 56, 64, 0, 0, TAU)
    ctx.clip()
    ctx.fillStyle = skin(-0.45, 0.55)
    for (const [px, py, rx, ry] of [
      [cx - 26, 128, 13, 9],
      [cx + 22, 140, 11, 8],
      [cx - 6, 156, 14, 9],
      [cx + 32, 106, 9, 7],
    ]) {
      ctx.beginPath()
      ctx.ellipse(px, py, rx, ry, 0.3, 0, TAU)
      ctx.fill()
    }
    // Skin texture: small raised bumps, each catching the key light.
    let seed = 11
    const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU
      const rr = Math.sqrt(rnd())
      const bx = cx + Math.cos(a) * 52 * rr
      const by = 116 + Math.sin(a) * 58 * rr
      const br = 1.4 + rnd() * 2.4
      ctx.fillStyle = skin(-0.3, 0.3)
      ctx.beginPath()
      ctx.arc(bx + 0.6, by + 0.8, br, 0, TAU)
      ctx.fill()
      ctx.fillStyle = skin(0.45, 0.35)
      ctx.beginPath()
      ctx.arc(bx - br * 0.3, by - br * 0.35, br * 0.55, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  // --- Head (fused with the body, reaching forward) ---
  const head = ctx.createRadialGradient(cx - 16, 52, 6, cx, 66, 54)
  head.addColorStop(0.0, skin(0.58))
  head.addColorStop(0.5, skin(0.12))
  head.addColorStop(1.0, skin(-0.42))
  ctx.fillStyle = head
  ctx.beginPath()
  ctx.ellipse(cx, 68, 48, 46, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'
  ctx.lineWidth = 4.5
  ctx.stroke()
  material(() => ctx.ellipse(cx, 68, 45.8, 43.8, 0, 0, TAU), cx, 68, 48)
  gloss(cx - 18, 54, 12, 6)

  // --- Mouth: the dark opening the marble comes out of ---
  const mouth = ctx.createRadialGradient(cx, 34, 2, cx, 36, 24)
  mouth.addColorStop(0, '#1a0d16')
  mouth.addColorStop(0.7, '#2d1524')
  mouth.addColorStop(1, skin(-0.62))
  ctx.fillStyle = mouth
  ctx.beginPath()
  ctx.ellipse(cx, 36, 25, 20, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineWidth = 4
  ctx.stroke()

  // --- Eyes: raised on top of the head ---
  if (opts.eyes !== false) {
    for (const side of style?.replacesEyes ? [] : [-1, 1]) paintEye(ctx, cx + side * 30, 42, color, style, pupils)
  }

  style?.accessory?.(ctx, cx)
}

/** Mouse cursor shaped like the frog's head (32x32, a data URI for CSS). */
function drawCursor(scene: Phaser.Scene, color: number = DEFAULT_THEME.frog): void {
  const S = 40
  const ctx = canvas(scene, TEX.cursorOf(color), S, S)
  if (!ctx) return

  const cx = S / 2
  const skin = (a: number) => shade(color, a)
  const [, irisMid] = irisTone(color)

  // Kafa.
  const head = ctx.createRadialGradient(cx - 4, 20, 2, cx, 24, 15)
  head.addColorStop(0, skin(0.55))
  head.addColorStop(1, skin(-0.4))
  ctx.fillStyle = head
  ctx.beginPath()
  ctx.ellipse(cx, 24, 13, 12, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.65)'
  ctx.lineWidth = 2
  ctx.stroke()

  // Eyes.
  for (const side of [-1, 1]) {
    const ex = cx + side * 7
    ctx.fillStyle = skin(0.35)
    ctx.beginPath()
    ctx.arc(ex, 14, 6.5, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.65)'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = irisMid
    ctx.beginPath()
    ctx.arc(ex, 14, 4, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#0a0a0a'
    ctx.beginPath()
    ctx.ellipse(ex, 14, 1.6, 3.4, 0, 0, TAU)
    ctx.fill()
  }

  commit(scene, TEX.cursorOf(color))
}

/**
 * Returns the cursor as a CSS value. The scene applies it with
 * `input.setDefaultCursor()`; over buttons Phaser switches to "pointer" itself.
 *
 * The texture is generated here if needed: the cursor may change with the
 * level theme, so we do not rely on the caller having run `createAllTextures`.
 */
export function frogCursorCss(scene: Phaser.Scene, color: number = DEFAULT_THEME.frog): string {
  drawCursor(scene, color)
  const tex = scene.textures.get(TEX.cursorOf(color))
  if (!(tex instanceof Phaser.Textures.CanvasTexture)) return 'crosshair'
  return `url(${tex.getCanvas().toDataURL()}) 20 20, crosshair`
}

/** Track fingerprint: enough to tell two tracks apart in the texture cache. */
function pathHash(points: Vec2[]): string {
  let acc = points.length
  for (let i = 0; i < points.length; i += 7) {
    acc = (acc * 31 + Math.round(points[i].x * 3 + points[i].y * 7)) % 0x7fffffff
  }
  return acc.toString(36)
}

/**
 * Carved stone channel. Drawn on canvas 2D instead of stacking Graphics
 * lines: real shadows (shadowBlur), a stone pattern and inner shadow are
 * available. The quality difference is large.
 */
export function drawTrackTexture(
  scene: Phaser.Scene,
  points: Vec2[],
  channelWidth: number,
  w: number,
  h: number,
  theme: Theme = DEFAULT_THEME,
): string {
  // The key must carry the theme and the track's identity: two levels of the
  // same size have different tracks, and the same track may have a different
  // theme. A cheap fingerprint is enough for the track: a sum of a few sample points.
  const size = `${Math.round(w)}x${Math.round(h)}_${Math.round(channelWidth)}`
  const key = `track_${theme.id}_${size}_${pathHash(points)}`
  const ctx = canvas(scene, key, w, h)
  if (!ctx) return key

  // Height-map lit stone groove (see track3d.ts).
  paintTrack3D(ctx, points, channelWidth, w, h, { ...theme.track, air: theme.air })
  commit(scene, key)
  return key
}

/**
 * Power-up icons. Small white symbols riding on the marble, as in the
 * genre original: bomb (round blot), slow (pause), backwards (triangle),
 * accuracy (crosshair).
 */
function drawPowerIcons(scene: Phaser.Scene): void {
  const S = 64
  const draw = (kind: string, paint: (ctx: CanvasRenderingContext2D) => void): void => {
    const ctx = canvas(scene, TEX.power(kind), S, S)
    if (!ctx) return
    // Dark disc: the icon stays readable on every marble colour.
    ctx.fillStyle = 'rgba(8, 10, 16, 0.62)'
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S * 0.42, 0, TAU)
    ctx.fill()

    ctx.strokeStyle = '#ffffff'
    ctx.fillStyle = '#ffffff'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    paint(ctx)
    commit(scene, TEX.power(kind))
  }

  const c = S / 2

  draw('bomb', (ctx) => {
    ctx.beginPath()
    ctx.arc(c, c + 3, 13, 0, TAU)
    ctx.fill()
    // Fitil.
    ctx.beginPath()
    ctx.moveTo(c + 9, c - 8)
    ctx.quadraticCurveTo(c + 17, c - 18, c + 8, c - 22)
    ctx.stroke()
  })

  draw('slow', (ctx) => {
    ctx.fillRect(c - 12, c - 13, 8, 26)
    ctx.fillRect(c + 4, c - 13, 8, 26)
  })

  draw('backwards', (ctx) => {
    ctx.beginPath()
    ctx.moveTo(c - 13, c)
    ctx.lineTo(c + 9, c - 14)
    ctx.lineTo(c + 9, c + 14)
    ctx.closePath()
    ctx.fill()
  })

  draw('lightning', (ctx) => {
    ctx.beginPath()
    ctx.moveTo(c + 5, c - 22)
    ctx.lineTo(c - 10, c + 3)
    ctx.lineTo(c - 1, c + 3)
    ctx.lineTo(c - 6, c + 22)
    ctx.lineTo(c + 11, c - 5)
    ctx.lineTo(c + 2, c - 5)
    ctx.closePath()
    ctx.fill()
  })

  draw('accuracy', (ctx) => {
    ctx.beginPath()
    ctx.arc(c, c, 12, 0, TAU)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(c, c - 20)
    ctx.lineTo(c, c - 6)
    ctx.moveTo(c, c + 6)
    ctx.lineTo(c, c + 20)
    ctx.moveTo(c - 20, c)
    ctx.lineTo(c - 6, c)
    ctx.moveTo(c + 6, c)
    ctx.lineTo(c + 20, c)
    ctx.stroke()
  })
}

/** Coin: appears beyond the chain; shooting it gives bonus score. */
function drawCoin(scene: Phaser.Scene): void {
  const S = 96
  const ctx = canvas(scene, TEX.coin, S, S)
  if (!ctx) return
  const c = S / 2

  const disc = ctx.createRadialGradient(c - 10, c - 12, 4, c, c, c - 6)
  disc.addColorStop(0, '#fff4b8')
  disc.addColorStop(0.45, '#f5c531')
  disc.addColorStop(0.82, '#c98a12')
  disc.addColorStop(1, '#7d5209')
  ctx.fillStyle = disc
  ctx.beginPath()
  ctx.arc(c, c, c - 6, 0, TAU)
  ctx.fill()

  ctx.strokeStyle = 'rgba(90, 60, 8, 0.85)'
  ctx.lineWidth = 4
  ctx.stroke()

  // Inner ring and emboss.
  ctx.strokeStyle = 'rgba(255, 240, 180, 0.7)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(c, c, c * 0.6, 0, TAU)
  ctx.stroke()

  ctx.fillStyle = 'rgba(120, 78, 10, 0.8)'
  ctx.font = 'bold 34px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('$', c, c + 2)

  commit(scene, TEX.coin)
}

/** 💎 Gem icon: a brilliant-cut diamond, top view tilted, cyan→violet. */
function drawGemIcon(scene: Phaser.Scene): void {
  const S = 128
  const ctx = canvas(scene, TEX.gem, S, S)
  if (!ctx) return
  const c = S / 2
  const top = S * 0.22
  const girdle = S * 0.42
  const bottom = S * 0.9
  const w = S * 0.42
  ctx.save()
  ctx.shadowColor = 'rgba(120,220,255,0.9)'
  ctx.shadowBlur = 14
  // Crown (upper part).
  const crown: Array<[number, number, number, number, number, number, string]> = [
    [c - w, girdle, c - w * 0.55, top, c - w * 0.15, girdle, '#7ae6ff'],
    [c - w * 0.55, top, c + w * 0.55, top, c, girdle, '#c9f6ff'],
    [c - w * 0.55, top, c - w * 0.15, girdle, c, girdle, '#a5eeff'],
    [c + w * 0.55, top, c, girdle, c + w * 0.15, girdle, '#8fd8ff'],
    [c + w, girdle, c + w * 0.55, top, c + w * 0.15, girdle, '#5fb6ff'],
  ]
  // Pavilion (lower part).
  const pav: Array<[number, number, number, number, number, number, string]> = [
    [c - w, girdle, c - w * 0.15, girdle, c, bottom, '#4f9dff'],
    [c - w * 0.15, girdle, c + w * 0.15, girdle, c, bottom, '#7f7cff'],
    [c + w * 0.15, girdle, c + w, girdle, c, bottom, '#5a3fd6'],
  ]
  for (const [x1, y1, x2, y2, x3, y3, col] of [...crown, ...pav]) {
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.lineTo(x3, y3)
    ctx.closePath()
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(20,30,80,0.8)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(c - w, girdle)
  ctx.lineTo(c - w * 0.55, top)
  ctx.lineTo(c + w * 0.55, top)
  ctx.lineTo(c + w, girdle)
  ctx.lineTo(c, bottom)
  ctx.closePath()
  ctx.stroke()
  // Sparkle.
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  const sx = c - w * 0.3
  const sy = top + 8
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    const r = i % 2 ? 3 : 13
    ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  commit(scene, TEX.gem)
}

/**
 * The default frog (`TEX.frog`) is generated whatever the theme: the HUD's
 * life icons and the name/profile screens expect it. The theme's frog is
 * drawn in addition if there is one; with the same colour `canvas()` does
 * not generate it twice.
 */
export function createAllTextures(scene: Phaser.Scene, theme?: Theme): void {
  createMarble3D(scene)
  for (const color of BALANCE.colors) drawMarble(scene, color)
  drawGlow(scene)
  drawSpark(scene)
  drawRing(scene)
  drawHole(scene)
  drawFrog(scene)
  drawCursor(scene)
  if (theme) {
    drawFrog(scene, theme.frog)
    drawCursor(scene, theme.frog)
  }
  drawPowerIcons(scene)
  drawCoin(scene)
  drawGemIcon(scene)
}
