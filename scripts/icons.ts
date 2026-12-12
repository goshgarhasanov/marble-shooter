/**
 * Generates the PWA icons and the favicon.
 *
 * No image file is kept in the repo; icons are generated at build time
 * from the same marble drawing as the game (`src/game/paint.ts`), so the
 * icon always matches the game's look and `public/icons/` stays out of
 * version control. Runs in Node with @napi-rs/canvas.
 *
 *   npm run assets   (also part of npm run build)
 */
import { createCanvas } from '@napi-rs/canvas'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { paintMarble } from '../src/game/paint'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'icons')

/** The game's yellow marble: the colour that reads best at small sizes. */
const MARBLE = 0xf5d90a
const BG_INNER = '#1b2540'
const BG_OUTER = '#070a12'

/**
 * @param inset Marble margin from the edges (0..0.5). On maskable icons the
 *   OS crops the corners, so the marble must stay in the safe zone.
 */
function icon(size: number, inset: number): Buffer {
  const cv = createCanvas(size, size)
  const ctx = cv.getContext('2d') as unknown as CanvasRenderingContext2D

  const bg = ctx.createRadialGradient(
    size * 0.5,
    size * 0.42,
    size * 0.05,
    size * 0.5,
    size * 0.5,
    size * 0.72,
  )
  bg.addColorStop(0, BG_INNER)
  bg.addColorStop(1, BG_OUTER)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, size, size)

  // Warm glow under the marble: sets the icon apart from a flat background.
  const glow = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.1,
    size * 0.5,
    size * 0.5,
    size * 0.5,
  )
  glow.addColorStop(0, 'rgba(245, 217, 10, 0.32)')
  glow.addColorStop(1, 'rgba(245, 217, 10, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, size, size)

  const marble = size * (1 - inset * 2)
  ctx.save()
  ctx.translate(size * inset, size * inset)
  paintMarble(ctx, marble, MARBLE)
  ctx.restore()

  return cv.toBuffer('image/png')
}

const FILES: Array<[name: string, size: number, inset: number]> = [
  ['icon-192.png', 192, 0.12],
  ['icon-512.png', 512, 0.12],
  // Maskable: Android may crop 20 % of the icon's edge; keep the marble inside.
  ['icon-maskable-512.png', 512, 0.22],
  ['apple-touch-icon.png', 180, 0.1],
  ['favicon-48.png', 48, 0.06],
]

mkdirSync(OUT, { recursive: true })
for (const [name, size, inset] of FILES) {
  writeFileSync(join(OUT, name), icon(size, inset))
  console.log(`ikon üretildi: ${name} (${size}px)`)
}

// A real game screenshot for link previews (og:image). It already lives
// under docs/; we do not put a second copy under version control.
copyFileSync(join(ROOT, 'docs', 'screenshots', 'gameplay.jpg'), join(ROOT, 'public', 'og.jpg'))
console.log('og.jpg kopyalandı')
