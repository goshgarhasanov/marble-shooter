/**
 * PWA ikonlarını ve favicon'u üretir.
 *
 * Depoda hiçbir görsel dosya tutulmuyor; ikonlar da oyunun içindeki mermer
 * çiziminin (`src/game/paint.ts`) aynısından, build sırasında üretiliyor.
 * Böylece ikon oyunun görüntüsüyle her zaman aynı kalır ve `public/icons/`
 * sürüm kontrolüne girmez.
 *
 *   npm run assets
 */
import { createCanvas } from '@napi-rs/canvas'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { paintMarble } from '../src/game/paint'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'icons')

/** Oyunun sarı mermeri — küçük boyutta en okunaklı çıkan renk. */
const MARBLE = 0xf5d90a
const BG_INNER = '#1b2540'
const BG_OUTER = '#070a12'

/**
 * @param inset Mermerin kenarlardan payı (0..0.5). Maskable ikonlarda OS
 *   köşeleri kırptığı için mermer güvenli alanda kalmalı.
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

  // Mermerin altındaki sıcak parıltı: ikonu düz zeminden ayırır.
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
  // Maskable: Android ikonun %20 kenarını kırpabilir, mermer içeride kalsın.
  ['icon-maskable-512.png', 512, 0.22],
  ['apple-touch-icon.png', 180, 0.1],
  ['favicon-48.png', 48, 0.06],
]

mkdirSync(OUT, { recursive: true })
for (const [name, size, inset] of FILES) {
  writeFileSync(join(OUT, name), icon(size, inset))
  console.log(`ikon üretildi: ${name} (${size}px)`)
}

// Link önizlemesi (og:image) için gerçek bir oyun görüntüsü. Depoda zaten
// docs/ altında duruyor; ikinci bir kopyayı sürüm kontrolüne sokmuyoruz.
copyFileSync(join(ROOT, 'docs', 'screenshots', 'gameplay.jpg'), join(ROOT, 'public', 'og.jpg'))
console.log('og.jpg kopyalandı')
