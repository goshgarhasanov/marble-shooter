/** Contact sheet of every marble set (all six colours, 3 phases for living sets). */
import { createCanvas } from '@napi-rs/canvas'
import { writeFileSync } from 'node:fs'
import { BALANCE } from '../src/core/balance'
import { EXTRA_SET_IDS, isLivingSet, paintSetMarble } from '../src/game/marbles/sets'

const ids = process.argv[2] ? process.argv[2].split(',') : [...EXTRA_SET_IDS]
const S = Number(process.env.SZ || 64)
const cv = createCanvas(S * 9 + 120, ids.length * S)
const ctx: any = cv.getContext('2d')
ctx.fillStyle = '#1c2236'
ctx.fillRect(0, 0, cv.width, cv.height)
ids.forEach((id, row) => {
  ctx.fillStyle = '#fff'
  ctx.font = '14px sans-serif'
  ctx.fillText(id, 4, row * S + S / 2)
  const cells = [...BALANCE.colors.map((c) => [c, 0]), ...(isLivingSet(id) ? [0.25, 0.5, 0.75].map((t) => [BALANCE.colors[0], t]) : [])]
  cells.forEach(([c, t], i) => {
    ctx.save()
    ctx.translate(120 + i * S, row * S)
    paintSetMarble(ctx, S, c, 'none', id, t)
    ctx.restore()
  })
})
writeFileSync(process.env.OUT || '/tmp/claude-1000/s/501243216829/scratchpad/render/marbles.png', cv.toBuffer('image/png'))
