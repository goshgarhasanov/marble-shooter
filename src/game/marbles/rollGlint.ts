/**
 * Rolling cue for the premium marble sets.
 *
 * Premium sets paint their whole material (pattern, symbol, lighting) into
 * one still texture per colour, so they cannot use the classic set's
 * albedo-frame roll without rebaking every set × colour × frame. Instead a
 * shared, faint overlay rolls on top: two light meridian seams (great
 * circles through the roll axis) on the same sphere maths as `marble3d.ts`,
 * so the marble visibly turns while its own look stays untouched.
 */
import type Phaser from 'phaser'
import { ROLL_FRAMES, ROLL_RES } from '../marble3d'

export const ROLL_GLINT = 'm3_roll_glint'
const COLS = 8
const TAU = Math.PI * 2

/** Alpha (0..1) of the seam overlay at disc point (x, y) for roll angle θ. */
export function glintAlpha(x: number, y: number, theta: number): number {
  const z2 = 1 - x * x - y * y
  if (z2 <= 0) return 0
  const z = Math.sqrt(z2)
  const c = Math.cos(theta)
  const s = Math.sin(theta)
  // World → body: undo the roll about the Y axis (marble3d.paintRollFrame).
  const bx = x * c - z * s
  const bz = x * s + z * c
  const seam = (d: number, w: number): number => Math.exp(-((d / w) ** 2))
  const band = Math.max(seam(bx, 0.07), 0.6 * seam(bz, 0.05))
  // Fade towards the rim so the seam wraps around instead of cutting off.
  return band * (0.25 + 0.75 * z) * 0.34
}

/** Bakes the shared overlay atlas (idempotent). */
export function createRollGlint(scene: Phaser.Scene): string {
  if (scene.textures.exists(ROLL_GLINT)) return ROLL_GLINT
  const W = ROLL_RES * COLS
  const H = ROLL_RES * (ROLL_FRAMES / COLS)
  const tex = scene.textures.createCanvas(ROLL_GLINT, W, H)
  if (!tex) return ROLL_GLINT
  const ctx = tex.getContext()
  const img = ctx.createImageData(W, H)
  const R = ROLL_RES / 2
  const r = R - ROLL_RES * 0.03
  for (let f = 0; f < ROLL_FRAMES; f++) {
    const ox = (f % COLS) * ROLL_RES
    const oy = Math.floor(f / COLS) * ROLL_RES
    const theta = (f / ROLL_FRAMES) * TAU
    for (let py = 0; py < ROLL_RES; py++) {
      for (let px = 0; px < ROLL_RES; px++) {
        const a = glintAlpha((px + 0.5 - R) / r, (py + 0.5 - R) / r, theta)
        if (a <= 0.002) continue
        const i = ((oy + py) * W + ox + px) * 4
        img.data[i] = 255
        img.data[i + 1] = 250
        img.data[i + 2] = 235
        img.data[i + 3] = Math.round(255 * Math.min(1, a))
      }
    }
    tex.add(f, 0, ox, oy, ROLL_RES, ROLL_RES)
  }
  ctx.putImageData(img, 0, 0)
  tex.refresh()
  return ROLL_GLINT
}
