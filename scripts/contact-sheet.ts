/**
 * Dev tool: contact sheet of the shop characters (open/blink pairs, with
 * sample marbles) for eyeballing the art in src/game/characters/.
 *
 *   OUT=/tmp/sheet.png npx tsx scripts/contact-sheet.ts [id,id,...]
 *   env: SZ (cell px, 300), COLS (4), NOMARBLE=1 (no marbles), OUT (png path)
 */
import { createCanvas } from '@napi-rs/canvas'
import { writeFileSync } from 'node:fs'
import { CHARACTER_ART } from '../src/game/characters/index.ts'
import { paintMarble } from '../src/game/paint.ts'

const ids = process.argv[2] ? process.argv[2].split(',') : Object.keys(CHARACTER_ART)
const S = Number(process.env.SZ || 300)
const cols = Number(process.env.COLS || 4)
const withMarble = process.env.NOMARBLE ? false : true
const rows = Math.ceil(ids.length / cols)
const cv = createCanvas(cols * S * 2, rows * S)
const ctx: any = cv.getContext('2d')
ctx.fillStyle = '#1c2236'
ctx.fillRect(0, 0, cv.width, cv.height)
ids.forEach((id, i) => {
  for (const blink of [false, true]) {
    const x = ((i % cols) * 2 + (blink ? 1 : 0)) * S
    const y = Math.floor(i / cols) * S
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(S / 220, S / 220)
    CHARACTER_ART[id].paint(ctx, { blink })
    if (withMarble && !blink) {
      const m = 220 / 3.4
      ctx.save(); ctx.translate(110 - m / 2, 36 - m / 2); paintMarble(ctx, m, 0xe5484d); ctx.restore()
      const n = m * 0.62
      ctx.save(); ctx.translate(110 - n / 2, 152 - n / 2); paintMarble(ctx, n, 0x3e63dd); ctx.restore()
    }
    ctx.restore()
    ctx.fillStyle = '#fff'; ctx.font = '16px sans-serif'; ctx.fillText(id, x + 6, y + 18)
  }
})
writeFileSync(process.env.OUT || '/tmp/claude-1000/s/501243216829/scratchpad/render/sheet.png', cv.toBuffer('image/png'))
