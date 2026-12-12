/**
 * Phaser glue for shooters: turns the equipped shop item (frog, patterned
 * frog, premium frog or character) into an idle texture plus a blink frame.
 * Textures are painted once per key at 2x and cached by Phaser.
 */
import Phaser from 'phaser'
import type { ShopItem } from '../../core/shop'
import { FROG_STYLES, type FrogStyle, type FrogStyleId } from '../frogStyles'
import { paintFrog, registerFrogSource, TEX } from '../textures'
import { CHARACTER_ART } from './index'
import { FROG_PATTERNS, paintFrogLids } from './frogSkins'
import type { CharacterArt } from './kit'

/** Logical canvas 220 px, painted at this multiple. */
const RES = 2
const S = 220 * RES

export interface ShooterLook {
  key: string
  /** Eyes-closed frame (same size), when the shooter can blink. */
  blinkKey?: string
  /** Aura pulse colour for premium/legendary shooters. */
  aura?: number
}

function paintTexture(scene: Phaser.Scene, key: string, paint: (ctx: CanvasRenderingContext2D) => void): string {
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, S, S)
  const ctx = tex?.getContext()
  if (!tex || !ctx) return key
  ctx.save()
  ctx.scale(RES, RES)
  ctx.lineJoin = 'round'
  paint(ctx)
  ctx.restore()
  tex.refresh()
  return key
}

function characterLook(scene: Phaser.Scene, art: CharacterArt): ShooterLook {
  const key = `char_${art.id}`
  paintTexture(scene, key, (ctx) => art.paint(ctx, { blink: false }))
  const blinkKey = paintTexture(scene, `${key}_blink`, (ctx) => art.paint(ctx, { blink: true }))
  return { key, blinkKey, aura: art.aura ? art.glow : undefined }
}

function frogLook(scene: Phaser.Scene, key: string, color: number, style?: FrogStyle, aura?: number): ShooterLook {
  paintTexture(scene, key, (ctx) => paintFrog(ctx, color, style))
  // Every frog gets the living rig in play (eyes follow the aim, blinks, tongue).
  registerFrogSource(key, color, style)
  if (style?.replacesEyes) return { key, aura }
  const blinkKey = paintTexture(scene, `${key}_blink`, (ctx) => {
    paintFrog(ctx, color, style)
    paintFrogLids(ctx, color)
  })
  return { key, blinkKey, aura }
}

/** Character art by shop item (undefined for frogs). */
export function characterArtOf(item: ShopItem | undefined): CharacterArt | undefined {
  return item?.character ? CHARACTER_ART[item.character] : undefined
}

/**
 * The look of `item` as the shooter. `fallbackColor` is the level theme's
 * frog colour, used when nothing (or a plain colour skin) is equipped.
 */
export function shooterLook(scene: Phaser.Scene, item: ShopItem | undefined, fallbackColor: number): ShooterLook {
  const art = characterArtOf(item)
  if (art) return characterLook(scene, art)
  const pattern = item?.frogPattern ?? (item?.character ? item.character : undefined)
  if (pattern && FROG_PATTERNS[pattern]) {
    const style = FROG_PATTERNS[pattern]
    const premium = item?.currency === 'gems'
    return frogLook(scene, `frog_pat_${pattern}`, style.base, style, premium ? style.aura : undefined)
  }
  if (item?.frogStyle && item.frogStyle in FROG_STYLES) {
    const style = FROG_STYLES[item.frogStyle as FrogStyleId]
    return frogLook(scene, TEX.premiumFrog(style.id), style.base, style, item.color)
  }
  const color = item?.color ?? fallbackColor
  return frogLook(scene, TEX.frogOf(color), color)
}
