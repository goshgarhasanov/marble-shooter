import type Phaser from 'phaser'

/**
 * Texture budget: painted canvases that are keyed by level or by screen
 * size pile up (a full-screen track per level and size, a frog and its rig
 * per theme colour, the menu backdrop and plaques per viewport size). Each
 * is a canvas plus its WebGL copy — 4-6 MB a level on a phone, which ended
 * in WebGL context loss / a killed tab after a long session.
 *
 * Every family here is painted lazily (each painter checks `exists`), so a
 * texture nothing shows right now can simply be dropped and repainted when
 * needed again. Textures in use by any live game object are never touched.
 */
export const EVICTABLE: readonly RegExp[] = [
  /^track_/, // one full-screen canvas per level path and screen size
  /^frog_[0-9a-f]+(_rig|_eye|_lid|_blink)?$/, // theme-coloured frogs and their rig
  /^cursor_frog_[0-9a-f]+$/,
  /^eg_/, // menu backdrop layers (sky, far, mid, near, grade, rays) and plaques
  /^btn_plq_/,
  /^papyrus_/,
  /^card_/,
  /^mech_card_/,
  /^panel_(result|pause|pauseset|confirm|stat|level)_/,
]

/** Keys to drop: evictable and not in use. Pure (tested). */
export function staleKeys(all: Iterable<string>, inUse: ReadonlySet<string>, keep: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = []
  for (const key of all) {
    if (inUse.has(key) || keep.has(key)) continue
    if (EVICTABLE.some((re) => re.test(key))) out.push(key)
  }
  return out
}

type WithTexture = Phaser.GameObjects.GameObject & { texture?: Phaser.Textures.Texture; list?: Phaser.GameObjects.GameObject[] }

/** Texture keys shown by any game object of any scene (containers included). */
export function texturesInUse(game: Phaser.Game): Set<string> {
  const used = new Set<string>()
  const walk = (objs: readonly Phaser.GameObjects.GameObject[]): void => {
    for (const o of objs as readonly WithTexture[]) {
      if (o.texture?.key) used.add(o.texture.key)
      if (Array.isArray(o.list)) walk(o.list)
    }
  }
  for (const s of game.scene.getScenes(false)) {
    if (!s.sys.displayList) continue
    walk(s.sys.displayList.list)
  }
  return used
}

/** Drops stale level/size-keyed textures. `keep`: keys about to be used again. */
export function evictStaleTextures(scene: Phaser.Scene, keep: Iterable<string> = []): number {
  const stale = staleKeys(scene.textures.getTextureKeys(), texturesInUse(scene.game), new Set(keep))
  for (const key of stale) scene.textures.remove(key)
  return stale.length
}
