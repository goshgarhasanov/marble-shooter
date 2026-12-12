/**
 * Level scenery: one hundred painted, living backgrounds.
 *
 * `levelScene` (src/core/scenes.ts) picks the archetype and variant; this
 * module paints them and brings them to life:
 *
 * 1. The far layer (sky, orb, distant silhouettes) is painted at HALF
 *    resolution. It is soft on purpose: distance blur for free, and a
 *    quarter of the memory.
 * 2. The near layer (foreground props) is painted at full device resolution
 *    on a transparent canvas a little wider than the screen, so it can drift
 *    with the pointer (parallax) without showing an edge.
 * 3. Living effects attach to anchors recorded while painting.
 * 4. A scrim darkens the play field so the track and marbles always read.
 *
 * Painted layers are cached as textures per level and screen size; the
 * previous level's textures are dropped when a new level is built.
 */
import Phaser from 'phaser'
import { type ArchetypeId, levelScene } from '../../core/scenes'
import { reducedMotion } from '../Fx'
import type { Layout } from '../layout'
import { ARCHETYPES_A } from './archetypesA'
import { ARCHETYPES_B } from './archetypesB'
import { REGIONAL } from './regional'
import type { WorldId } from '../../core/events'
import { type Archetype, type Mood, type Painter, ch, paintOrb, paintSky, paintStars, rng } from './kit'
import { type Anchor, addLife } from './life'

export const SCENERY: Record<ArchetypeId, Archetype> = { ...ARCHETYPES_A, ...ARCHETYPES_B }

const PREFIX = 'scn_L'

/** Anchors recorded while painting, by texture key (textures are cached). */
const anchorCache = new Map<string, Anchor[]>()

function createCanvas(scene: Phaser.Scene, key: string, w: number, h: number): CanvasRenderingContext2D | null {
  const tex = scene.textures.createCanvas(key, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
  return tex ? tex.getContext() : null
}

function painter(ctx: CanvasRenderingContext2D, w: number, h: number, mood: Mood, seed: number, out: Anchor[], toScreen: (x: number, y: number, s: number) => [number, number, number], front: boolean): Painter {
  return {
    ctx,
    w,
    h,
    u: Math.min(w, h),
    r: rng(seed),
    mood,
    anchor(kind, x, y, size, color) {
      const [sx, sy, ss] = toScreen(x, y, size)
      out.push({ kind, x: sx, y: sy, size: ss, color, front })
    },
  }
}

/**
 * Paints level `level`'s whole scene (sky, orb, far and near layers) into a
 * w×h canvas, without living effects. Used by the world map vignettes.
 */
export function paintLevelScene(ctx: CanvasRenderingContext2D, w: number, h: number, level: number): void {
  const { archetype, variant } = levelScene(level)
  const def = SCENERY[archetype]
  const mood = def.moods[variant % def.moods.length]
  const sink: Anchor[] = []
  const id = (x: number, y: number, s: number): [number, number, number] => [x, y, s]
  const back = painter(ctx, w, h, mood, mood.seed * 7919 + 1, sink, id, false)
  paintSky(back)
  if (mood.stars) paintStars(back, mood.stars)
  paintOrb(back)
  def.back(back)
  def.front(painter(ctx, w, h, mood, mood.seed * 104729 + 3, sink, id, true))
}

/** Relative luminance 0..1 of the sky, used to scale the scrim. */
function skyLuminance(m: Mood): number {
  const lum = (c: number) => {
    const [r, g, b] = ch(c)
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  }
  return (lum(m.sky[0]) + lum(m.sky[1]) * 2 + lum(m.sky[2])) / 4
}

/** Drops painted layers of other levels/sizes so memory stays flat. */
function evict(scene: Phaser.Scene, keep: string[]): void {
  for (const key of scene.textures.getTextureKeys()) {
    if (key.startsWith(PREFIX) && !keep.includes(key)) {
      scene.textures.remove(key)
      anchorCache.delete(key)
    }
  }
}

/** A regional bonus world (events) instead of the level's own scene. */
export interface WorldRef {
  id: WorldId
  variant: number
}

/** Track/frog palette that suits the level's scene (or the event world). */
export function sceneryTrack(level: number, world?: WorldRef): Archetype['track'] {
  return world ? REGIONAL[world.id].track : SCENERY[levelScene(level).archetype].track
}

/** Paints (or reuses) the level's scenery and adds its living effects. */
export function buildScenery(scene: Phaser.Scene, l: Layout, level: number, world?: WorldRef): void {
  const { archetype, variant } = world ? { archetype: world.id, variant: world.variant } : levelScene(level)
  const def = world ? REGIONAL[world.id] : SCENERY[archetype as ArchetypeId]
  const mood = def.moods[variant % def.moods.length]
  const w = Math.round(l.w)
  const h = Math.round(l.h)
  const pad = Math.round(w * 0.025)
  const base = `${PREFIX}_${archetype}_${variant}_${w}x${h}`
  const backKey = `${base}_back`
  const frontKey = `${base}_front`
  const scrimKey = `${base}_scrim`
  evict(scene, [backKey, frontKey, scrimKey])

  // --- far layer, half resolution
  if (!scene.textures.exists(backKey)) {
    const bw = Math.ceil(w / 2)
    const bh = Math.ceil(h / 2)
    const ctx = createCanvas(scene, backKey, bw, bh)
    const anchors: Anchor[] = []
    if (ctx) {
      const k = w / bw
      const p = painter(ctx, bw, bh, mood, mood.seed * 7919 + 1, anchors, (x, y, s) => [x * k, y * k, s * k], false)
      paintSky(p)
      if (mood.stars) paintStars(p, mood.stars)
      paintOrb(p)
      def.back(p)
      ;(scene.textures.get(backKey) as Phaser.Textures.CanvasTexture).refresh()
    }
    anchorCache.set(backKey, anchors)
  }

  // --- near layer, full resolution, a little wider for parallax
  if (!scene.textures.exists(frontKey)) {
    const fw = w + pad * 2
    const ctx = createCanvas(scene, frontKey, fw, h)
    const anchors: Anchor[] = []
    if (ctx) {
      const p = painter(ctx, fw, h, mood, mood.seed * 104729 + 3, anchors, (x, y, s) => [x - pad, y, s], true)
      def.front(p)
      ;(scene.textures.get(frontKey) as Phaser.Textures.CanvasTexture).refresh()
    }
    anchorCache.set(frontKey, anchors)
  }

  // --- scrim: darker over the play field, scaled by how bright the sky is
  if (!scene.textures.exists(scrimKey)) {
    const sw = 256
    const sh = Math.max(64, Math.round((256 * h) / w))
    const ctx = createCanvas(scene, scrimKey, sw, sh)
    if (ctx) {
      const lum = skyLuminance(mood)
      const cx = (l.play.cx / w) * sw
      const cy = (l.play.cy / h) * sh
      const rad = Math.max(sw, sh) * 0.75
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad)
      const inner = 0.3 + lum * 0.45
      const outer = 0.08 + lum * 0.25
      g.addColorStop(0, `rgba(4,4,10,${inner.toFixed(3)})`)
      g.addColorStop(0.55, `rgba(4,4,10,${((inner + outer) / 2).toFixed(3)})`)
      g.addColorStop(1, `rgba(0,0,0,${outer.toFixed(3)})`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, sw, sh)
      ;(scene.textures.get(scrimKey) as Phaser.Textures.CanvasTexture).refresh()
    }
  }

  scene.add.image(0, 0, backKey).setOrigin(0).setDisplaySize(w, h).setDepth(0)
  const front = scene.add.container(0, 0).setDepth(1)
  front.add(scene.add.image(-pad, 0, frontKey).setOrigin(0))
  scene.add.image(0, 0, scrimKey).setOrigin(0).setDisplaySize(w, h).setDepth(2.8)

  const reduced = reducedMotion()
  addLife(
    {
      scene,
      w,
      h,
      u: Math.min(w, h),
      mood,
      reduced,
      anchors: [...(anchorCache.get(backKey) ?? []), ...(anchorCache.get(frontKey) ?? [])],
      front,
    },
    [...def.life, ...(mood.weather ?? []), ...(mood.stars && mood.stars > 0.4 ? (['stars'] as const) : [])],
  )

  // --- parallax: the near layer leans away from the pointer
  if (!reduced) {
    const onUpdate = (): void => {
      const ptr = scene.input.activePointer
      const tx = -((ptr.x / w) - 0.5) * pad * 1.6
      front.x += (tx - front.x) * 0.04
    }
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate)
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate))
  }
}
