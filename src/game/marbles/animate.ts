/**
 * Living marble sets: the chain, the loaded marble and every projectile
 * share one cached canvas texture per colour, so repainting those few
 * textures a few times a second animates every marble on screen at once,
 * without touching the chain renderer. Static sets cost nothing.
 */
import Phaser from 'phaser'
import { BALANCE } from '../../core/balance'
import { reducedMotion } from '../Fx'
import { TEX } from '../textures'
import { equippedMarbleStyle, marbleColorOf, marbleSymbolOf } from '../theme'
import { isLivingSet, paintSetMarble } from './sets'

/** One loop of a living set, in ms. */
export const LIVING_LOOP_MS = 3600
const FRAME_MS = 90

/** Repaints `key` (a canvas texture) with set `style` at phase `t`. */
export function repaintMarble(scene: Phaser.Scene, key: string, color: number, style: string, t: number, symbol = marbleSymbolOf(color)): void {
  const tex = scene.textures.get(key)
  if (!(tex instanceof Phaser.Textures.CanvasTexture)) return
  const ctx = tex.getContext()
  ctx.clearRect(0, 0, tex.width, tex.height)
  paintSetMarble(ctx, tex.width, marbleColorOf(color), symbol, style, t)
  tex.refresh()
}

/** Starts animating the equipped living set's marble textures in `scene`. */
export function animateMarbles(scene: Phaser.Scene): void {
  const style = equippedMarbleStyle()
  if (!isLivingSet(style) || reducedMotion()) return
  const timer = scene.time.addEvent({
    delay: FRAME_MS,
    loop: true,
    callback: () => {
      const t = (scene.time.now % LIVING_LOOP_MS) / LIVING_LOOP_MS
      for (const color of BALANCE.colors) repaintMarble(scene, TEX.marble(color), color, style!, t)
    },
  })
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => timer.remove())
}
