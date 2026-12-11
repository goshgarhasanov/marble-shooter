/**
 * Shop artwork: rarity card frames, chests, marble previews. Painted once
 * per key at the render scale and cached by Phaser.
 */
import Phaser from 'phaser'
import { BALANCE } from '../../core/balance'
import { RARITY_COLOR, type Rarity } from '../../core/catalog'
import { paintStyledMarble, type MarbleStyleId } from '../marbleStyles'
import { isExtraSet, isLivingSet, paintSetMarble, symbolForColor } from '../marbles/sets'
import { paintMarble, shade } from '../paint'

const TAU = Math.PI * 2

function rgba(c: number, a: number): string {
  return `rgba(${(c >> 16) & 0xff},${(c >> 8) & 0xff},${c & 0xff},${a})`
}

function canvasTex(scene: Phaser.Scene, key: string, w: number, h: number): CanvasRenderingContext2D | null {
  if (scene.textures.exists(key)) return null
  const tex = scene.textures.createCanvas(key, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
  return tex?.getContext() ?? null
}

function refresh(scene: Phaser.Scene, key: string): void {
  const tex = scene.textures.get(key)
  if (tex instanceof Phaser.Textures.CanvasTexture) tex.refresh()
}

/**
 * A game-store card: deep body, a rarity-coloured spotlight behind the
 * preview, a two-tone rarity frame and a bevel. `state` tints the frame for
 * owned / equipped cards.
 */
export function cardTexture(
  scene: Phaser.Scene,
  w: number,
  h: number,
  rarity: Rarity,
  state: 'shop' | 'owned' | 'equipped' = 'shop',
): string {
  const key = `card_${rarity}_${state}_${Math.round(w)}x${Math.round(h)}`
  const ctx = canvasTex(scene, key, w, h)
  if (!ctx) return key
  const c = RARITY_COLOR[rarity]
  const r = Math.min(w, h) * 0.08
  const inset = 3
  // Body.
  const body = ctx.createLinearGradient(0, 0, 0, h)
  body.addColorStop(0, '#1d2740')
  body.addColorStop(0.55, '#141b2e')
  body.addColorStop(1, '#0c111e')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, r)
  ctx.fill()
  ctx.save()
  ctx.clip()
  // Spotlight behind the preview.
  const spot = ctx.createRadialGradient(w / 2, h * 0.3, 2, w / 2, h * 0.3, w * 0.62)
  spot.addColorStop(0, rgba(c, rarity === 'common' ? 0.28 : 0.45))
  spot.addColorStop(0.6, rgba(c, 0.1))
  spot.addColorStop(1, rgba(c, 0))
  ctx.fillStyle = spot
  ctx.fillRect(0, 0, w, h)
  // Light rays for epic / legendary.
  if (rarity === 'epic' || rarity === 'legendary') {
    ctx.save()
    ctx.translate(w / 2, h * 0.3)
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 12; i++) {
      ctx.rotate(TAU / 12)
      const g = ctx.createLinearGradient(0, 0, w * 0.7, 0)
      g.addColorStop(0, rgba(c, 0.14))
      g.addColorStop(1, rgba(c, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(w * 0.7, -w * 0.06)
      ctx.lineTo(w * 0.7, w * 0.06)
      ctx.fill()
    }
    ctx.restore()
  }
  // Floor band under the preview (a pedestal line).
  const floor = ctx.createLinearGradient(0, h * 0.5, 0, h * 0.62)
  floor.addColorStop(0, 'rgba(0,0,0,0)')
  floor.addColorStop(1, 'rgba(0,0,0,0.35)')
  ctx.fillStyle = floor
  ctx.fillRect(0, h * 0.5, w, h * 0.5)
  ctx.restore()
  // Frame.
  const edgeColor = state === 'equipped' ? 0x5cff9a : c
  const edge = ctx.createLinearGradient(0, 0, w, h)
  edge.addColorStop(0, shade(edgeColor, 0.55))
  edge.addColorStop(0.5, shade(edgeColor, 0))
  edge.addColorStop(1, shade(edgeColor, -0.3))
  ctx.strokeStyle = edge
  ctx.lineWidth = state === 'equipped' ? 5 : rarity === 'legendary' ? 4.5 : 3.5
  ctx.beginPath()
  ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, r)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(inset + 5, inset + 5, w - (inset + 5) * 2, h - (inset + 5) * 2, Math.max(2, r - 4))
  ctx.stroke()
  refresh(scene, key)
  return key
}

/** Rarity ribbon (a small filled tag). */
export function ribbonTexture(scene: Phaser.Scene, w: number, h: number, rarity: Rarity): string {
  const key = `ribbon_${rarity}_${Math.round(w)}x${Math.round(h)}`
  const ctx = canvasTex(scene, key, w, h)
  if (!ctx) return key
  const c = RARITY_COLOR[rarity]
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, shade(c, 0.25))
  g.addColorStop(1, shade(c, -0.35))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.roundRect(1, 1, w - 2, h - 2, h / 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  refresh(scene, key)
  return key
}

/** Treasure chest seen at three-quarters: wood, gold bands, an emblem. */
export function chestTexture(scene: Phaser.Scene, kind: 'scarab' | 'pharaoh', open = false): string {
  const key = `chest_${kind}${open ? '_open' : ''}`
  const S = 256
  const ctx = canvasTex(scene, key, S, S)
  if (!ctx) return key
  const wood = kind === 'pharaoh' ? 0x2a3f9a : 0x8a4a1e
  const band = kind === 'pharaoh' ? 0xffcf3a : 0xd8a03a
  const cx = S / 2
  // Shadow.
  const sh = ctx.createRadialGradient(cx, S * 0.86, 4, cx, S * 0.86, S * 0.42)
  sh.addColorStop(0, 'rgba(0,0,0,0.55)')
  sh.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sh
  ctx.fillRect(0, 0, S, S)
  const box = (x: number, y: number, w: number, h: number, c: number, r: number) => {
    const g = ctx.createLinearGradient(x, y, x, y + h)
    g.addColorStop(0, shade(c, 0.35))
    g.addColorStop(0.5, shade(c, 0))
    g.addColorStop(1, shade(c, -0.45))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
    ctx.strokeStyle = 'rgba(10,6,14,0.7)'
    ctx.lineWidth = 4
    ctx.stroke()
  }
  // Base.
  box(cx - 92, S * 0.46, 184, S * 0.36, wood, 10)
  // Planks.
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'
  ctx.lineWidth = 2
  for (const y of [S * 0.58, S * 0.7]) {
    ctx.beginPath()
    ctx.moveTo(cx - 88, y)
    ctx.lineTo(cx + 88, y)
    ctx.stroke()
  }
  // Glow from inside when open.
  if (open) {
    const g = ctx.createRadialGradient(cx, S * 0.44, 4, cx, S * 0.4, S * 0.5)
    g.addColorStop(0, 'rgba(255,250,210,0.95)')
    g.addColorStop(0.4, 'rgba(255,210,90,0.5)')
    g.addColorStop(1, 'rgba(255,200,60,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, S, S)
  }
  // Lid (arched).
  ctx.save()
  if (open) {
    ctx.translate(cx, S * 0.3)
    ctx.rotate(-0.5)
    ctx.translate(-cx, -S * 0.3)
    ctx.translate(0, -S * 0.12)
  }
  const lid = ctx.createLinearGradient(0, S * 0.22, 0, S * 0.48)
  lid.addColorStop(0, shade(wood, 0.45))
  lid.addColorStop(1, shade(wood, -0.25))
  ctx.fillStyle = lid
  ctx.beginPath()
  ctx.moveTo(cx - 96, S * 0.48)
  ctx.lineTo(cx - 96, S * 0.36)
  ctx.quadraticCurveTo(cx, S * 0.12, cx + 96, S * 0.36)
  ctx.lineTo(cx + 96, S * 0.48)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(10,6,14,0.7)'
  ctx.lineWidth = 4
  ctx.stroke()
  // Gold bands on the lid.
  for (const dx of [-62, 62]) {
    ctx.fillStyle = shade(band, 0.1)
    ctx.fillRect(cx + dx - 9, S * 0.2, 18, S * 0.28)
  }
  ctx.restore()
  // Gold bands on the base.
  for (const dx of [-62, 62]) box(cx + dx - 10, S * 0.46, 20, S * 0.36, band, 3)
  box(cx - 96, S * 0.45, 192, 14, band, 6)
  // Emblem lock.
  ctx.save()
  ctx.translate(cx, S * 0.56)
  ctx.shadowColor = 'rgba(255,220,120,0.9)'
  ctx.shadowBlur = 14
  const emblem = ctx.createRadialGradient(-6, -8, 2, 0, 0, 30)
  emblem.addColorStop(0, '#fff6c8')
  emblem.addColorStop(0.5, shade(band, 0))
  emblem.addColorStop(1, shade(band, -0.5))
  ctx.fillStyle = emblem
  ctx.beginPath()
  if (kind === 'pharaoh') {
    // Ankh.
    ctx.ellipse(0, -12, 12, 15, 0, 0, TAU)
    ctx.moveTo(-4, 0)
    ctx.rect(-5, 0, 10, 30)
    ctx.rect(-20, 2, 40, 9)
  } else {
    // Scarab.
    ctx.ellipse(0, 4, 18, 22, 0, 0, TAU)
    ctx.moveTo(10, -18)
    ctx.ellipse(0, -18, 10, 8, 0, 0, TAU)
  }
  ctx.fill('nonzero')
  ctx.restore()
  ctx.strokeStyle = 'rgba(60,30,0,0.7)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cx, S * 0.5)
  ctx.lineTo(cx, S * 0.66)
  ctx.stroke()
  // Jewels.
  const jewel = kind === 'pharaoh' ? 0xff3a4a : 0x2ad0c0
  for (const dx of [-62, 62]) {
    const g = ctx.createRadialGradient(cx + dx - 3, S * 0.63 - 3, 1, cx + dx, S * 0.63, 9)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.4, shade(jewel, 0.2))
    g.addColorStop(1, shade(jewel, -0.5))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx + dx, S * 0.63, 9, 0, TAU)
    ctx.fill()
  }
  refresh(scene, key)
  return key
}

// ------------------------------------------------------------ marbles

const MARBLE_PX = 128

/** Paints any set (classic, v0.6 or v0.7) into `ctx`. */
export function paintAnyMarble(ctx: CanvasRenderingContext2D, size: number, color: number, style: string, t = 0): void {
  const sym = symbolForColor(color)
  if (style === 'classic') paintMarble(ctx, size, color, 'none')
  else if (isExtraSet(style)) paintSetMarble(ctx, size, color, sym, style, t)
  else paintStyledMarble(ctx, size, color, sym, style as Exclude<MarbleStyleId, 'classic'>)
}

/** Shop marble texture for set `style`, colour index `i`. */
export function previewMarble(scene: Phaser.Scene, style: string, i: number): string {
  const key = `shopm_${style}_${i}`
  const ctx = canvasTex(scene, key, MARBLE_PX, MARBLE_PX)
  if (ctx) {
    paintAnyMarble(ctx, MARBLE_PX, BALANCE.colors[i], style)
    refresh(scene, key)
  }
  return key
}

/** Repaints a living preview marble at phase t. */
export function repaintPreview(scene: Phaser.Scene, style: string, i: number, t: number): void {
  if (!isLivingSet(style)) return
  const tex = scene.textures.get(`shopm_${style}_${i}`)
  if (!(tex instanceof Phaser.Textures.CanvasTexture)) return
  const ctx = tex.getContext()
  ctx.clearRect(0, 0, tex.width, tex.height)
  paintSetMarble(ctx, tex.width, BALANCE.colors[i], symbolForColor(BALANCE.colors[i]), style, t)
  tex.refresh()
}

/** Tab icon: a soft star for the effects tab. */
export function starIcon(scene: Phaser.Scene): string {
  const key = 'shop_star_icon'
  const S = 96
  const ctx = canvasTex(scene, key, S, S)
  if (!ctx) return key
  ctx.translate(S / 2, S / 2)
  ctx.shadowColor = '#ffe28a'
  ctx.shadowBlur = 12
  const g = ctx.createRadialGradient(-6, -8, 2, 0, 0, 40)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.5, '#ffd24a')
  g.addColorStop(1, '#c87a0a')
  ctx.fillStyle = g
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU - Math.PI / 2
    const r = i % 2 ? 16 : 40
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
  refresh(scene, key)
  return key
}
