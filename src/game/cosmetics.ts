/**
 * Shop cosmetics that are not textures: shot trails and aim-line styles.
 * Hooked into the Shooter through two optional callbacks, so the default
 * look is untouched when nothing is equipped. Also used by the shop's
 * try-on preview.
 */
import Phaser from 'phaser'
import { itemById } from '../core/shop'
import { getEquippedCosmetic } from '../profile'
import type { Shooter } from './Shooter'
import { TEX } from './textures'

const TAU = Math.PI * 2

export type TrailFn = (x: number, y: number, color: number) => void
export type SightFn = (g: Phaser.GameObjects.Graphics, x0: number, y0: number, x1: number, y1: number) => void

// ------------------------------------------------------------ small textures

function small(scene: Phaser.Scene, key: string, size: number, paint: (ctx: CanvasRenderingContext2D, s: number) => void): string {
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, size, size)
  const ctx = tex?.getContext()
  if (tex && ctx) {
    paint(ctx, size)
    tex.refresh()
  }
  return key
}

function heartTex(scene: Phaser.Scene): string {
  return small(scene, 'cos_heart', 64, (ctx, s) => {
    ctx.translate(s / 2, s / 2 + 4)
    ctx.beginPath()
    ctx.moveTo(0, 18)
    ctx.bezierCurveTo(-30, -2, -18, -26, 0, -12)
    ctx.bezierCurveTo(18, -26, 30, -2, 0, 18)
    const g = ctx.createRadialGradient(-8, -10, 2, 0, 0, 26)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.4, '#ffd0e4')
    g.addColorStop(1, '#ff8ab8')
    ctx.fillStyle = g
    ctx.fill()
  })
}

function bubbleTex(scene: Phaser.Scene): string {
  return small(scene, 'cos_bubble', 64, (ctx, s) => {
    const c = s / 2
    const g = ctx.createRadialGradient(c, c, c * 0.6, c, c, c * 0.95)
    g.addColorStop(0, 'rgba(255,255,255,0.05)')
    g.addColorStop(0.85, 'rgba(255,255,255,0.65)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(c, c, c * 0.95, 0, TAU)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.beginPath()
    ctx.ellipse(c - c * 0.35, c - c * 0.4, c * 0.18, c * 0.1, -0.6, 0, TAU)
    ctx.fill()
  })
}

function ankhTex(scene: Phaser.Scene): string {
  return small(scene, 'cos_ankh', 64, (ctx, s) => {
    ctx.translate(s / 2, s / 2)
    ctx.strokeStyle = '#ffe28a'
    ctx.shadowColor = '#ffcf40'
    ctx.shadowBlur = 8
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.ellipse(0, -12, 8, 11, 0, 0, TAU)
    ctx.moveTo(0, -1)
    ctx.lineTo(0, 24)
    ctx.moveTo(-13, 5)
    ctx.lineTo(13, 5)
    ctx.stroke()
  })
}

function boltTex(scene: Phaser.Scene): string {
  return small(scene, 'cos_bolt', 64, (ctx) => {
    ctx.strokeStyle = '#e6fbff'
    ctx.shadowColor = '#5ae0ff'
    ctx.shadowBlur = 10
    ctx.lineWidth = 3
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(6, 32)
    ctx.lineTo(20, 24)
    ctx.lineTo(28, 38)
    ctx.lineTo(42, 22)
    ctx.lineTo(50, 34)
    ctx.lineTo(60, 28)
    ctx.stroke()
  })
}

// ------------------------------------------------------------ trails

function puff(
  scene: Phaser.Scene,
  key: string,
  x: number,
  y: number,
  o: {
    tint?: number
    scale: number
    life: number
    dx?: number
    dy?: number
    add?: boolean
    rot?: number
    endScale?: number
    depth?: number
    alpha?: number
  },
): void {
  const img = scene.add
    .image(x, y, key)
    .setScale(o.scale)
    .setDepth(o.depth ?? 15)
    .setAlpha(o.alpha ?? 1)
    .setRotation(o.rot ?? 0)
  if (o.tint !== undefined) img.setTint(o.tint)
  if (o.add) img.setBlendMode(Phaser.BlendModes.ADD)
  scene.tweens.add({
    targets: img,
    x: x + (o.dx ?? 0),
    y: y + (o.dy ?? 0),
    alpha: 0,
    scale: o.scale * (o.endScale ?? 0.2),
    duration: o.life,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy(),
  })
}

const hueColor = (h: number): number => Phaser.Display.Color.HSVToRGB(((h % 1) + 1) % 1, 0.75, 1).color as number

/** A trail painter for `id`, or undefined for the default look. */
export function makeTrail(scene: Phaser.Scene, id: string | undefined, depth = 15): TrailFn | undefined {
  if (!id) return undefined
  let n = 0
  const rand = (s: number) => (Math.random() - 0.5) * s
  switch (id) {
    case 'sparkle':
      return (x, y) => {
        if (n++ % 2) return
        puff(scene, TEX.spark, x + rand(10), y + rand(10), { tint: 0xffffff, scale: 0.55, life: 380, add: true, depth })
      }
    case 'bubbles': {
      const key = bubbleTex(scene)
      return (x, y) => {
        if (n++ % 3) return
        puff(scene, key, x + rand(12), y + rand(12), { scale: 0.18 + Math.random() * 0.14, life: 650, dy: -14, endScale: 1.3, depth })
      }
    }
    case 'hearts': {
      const key = heartTex(scene)
      return (x, y) => {
        if (n++ % 4) return
        puff(scene, key, x + rand(10), y + rand(10), { scale: 0.32, life: 700, dy: -18, rot: rand(0.8), endScale: 0.6, depth })
      }
    }
    case 'flame':
      return (x, y) => {
        puff(scene, TEX.glow, x + rand(6), y + rand(6), { tint: 0xff6a1a, scale: 0.32, life: 320, dy: -10, add: true, depth })
        if (n++ % 2) puff(scene, TEX.glow, x, y, { tint: 0xffe14a, scale: 0.16, life: 200, add: true, depth })
      }
    case 'stardust':
      return (x, y) => {
        puff(scene, TEX.spark, x + rand(16), y + rand(16), {
          tint: Math.random() < 0.5 ? 0xffe28a : hueColor(Math.random()),
          scale: 0.3 + Math.random() * 0.4,
          life: 700,
          add: true,
          dx: rand(20),
          dy: rand(20),
          depth,
        })
      }
    case 'rainbow':
      return (x, y) => {
        puff(scene, TEX.glow, x, y, { tint: hueColor(scene.time.now / 700), scale: 0.3, life: 450, add: true, endScale: 0.5, depth })
      }
    case 'lightning': {
      const key = boltTex(scene)
      return (x, y, color) => {
        if (n++ % 3) return
        puff(scene, key, x + rand(8), y + rand(8), { scale: 0.55, life: 200, rot: Math.random() * TAU, add: true, endScale: 1, depth })
        puff(scene, TEX.glow, x, y, { tint: color, scale: 0.22, life: 220, add: true, depth })
      }
    }
    case 'ankh': {
      const key = ankhTex(scene)
      return (x, y) => {
        puff(scene, TEX.spark, x + rand(12), y + rand(12), { tint: 0xffd24a, scale: 0.35, life: 520, add: true, dy: 8, depth })
        if (n++ % 7 === 0) puff(scene, key, x, y, { scale: 0.45, life: 750, endScale: 0.9, rot: rand(0.6), depth })
      }
    }
  }
  return undefined
}

// ------------------------------------------------------------ aim lines

export function makeSight(scene: Phaser.Scene, id: string | undefined): SightFn | undefined {
  if (!id) return undefined
  const segs = (x0: number, y0: number, x1: number, y1: number, step: number, fn: (x: number, y: number, i: number, a: number) => void): void => {
    const len = Math.hypot(x1 - x0, y1 - y0)
    const a = Math.atan2(y1 - y0, x1 - x0)
    const off = (scene.time.now / 40) % step
    for (let d = off, i = 0; d < len; d += step, i++) fn(x0 + Math.cos(a) * d, y0 + Math.sin(a) * d, i, a)
  }
  switch (id) {
    case 'dotted':
      return (g, x0, y0, x1, y1) => {
        g.fillStyle(0xffffff, 0.8)
        segs(x0, y0, x1, y1, 16, (x, y) => g.fillCircle(x, y, 2.6))
      }
    case 'neon':
      return (g, x0, y0, x1, y1) => {
        g.lineStyle(9, 0x37e6ff, 0.18)
        g.lineBetween(x0, y0, x1, y1)
        g.lineStyle(4, 0x37e6ff, 0.45)
        g.lineBetween(x0, y0, x1, y1)
        g.lineStyle(1.5, 0xffffff, 0.9)
        g.lineBetween(x0, y0, x1, y1)
      }
    case 'golden':
      return (g, x0, y0, x1, y1) => {
        g.lineStyle(2, 0xffd24a, 0.55)
        g.lineBetween(x0, y0, x1, y1)
        g.fillStyle(0xffe9a0, 0.95)
        segs(x0, y0, x1, y1, 26, (x, y, _i, a) => {
          const c = Math.cos(a)
          const s = Math.sin(a)
          g.fillTriangle(x + c * 6, y + s * 6, x - s * 3.5, y + c * 3.5, x + s * 3.5, y - c * 3.5)
          g.fillTriangle(x - c * 6, y - s * 6, x - s * 3.5, y + c * 3.5, x + s * 3.5, y - c * 3.5)
        })
      }
    case 'rainbow':
      return (g, x0, y0, x1, y1) => {
        segs(x0, y0, x1, y1, 12, (x, y, i) => {
          g.fillStyle(hueColor(i / 14 - scene.time.now / 1500), 0.85)
          g.fillCircle(x, y, 3.4)
        })
      }
    case 'plasma':
      return (g, x0, y0, x1, y1) => {
        const len = Math.hypot(x1 - x0, y1 - y0)
        const a = Math.atan2(y1 - y0, x1 - x0)
        const nx = -Math.sin(a)
        const ny = Math.cos(a)
        const t = scene.time.now / 120
        g.lineStyle(6, 0xff3ad8, 0.15)
        g.lineBetween(x0, y0, x1, y1)
        for (const [phase, col] of [
          [0, 0xff6ae8],
          [Math.PI, 0x5ae0ff],
        ] as const) {
          g.lineStyle(2, col, 0.85)
          g.beginPath()
          for (let d = 0; d < Math.min(len, 900); d += 6) {
            const w = Math.sin(d / 18 - t + phase) * 5
            const px = x0 + Math.cos(a) * d + nx * w
            const py = y0 + Math.sin(a) * d + ny * w
            if (d === 0) g.moveTo(px, py)
            else g.lineTo(px, py)
          }
          g.strokePath()
        }
      }
  }
  return undefined
}

/** Applies the equipped trail and aim-line style to a shooter. */
export function applyCosmetics(scene: Phaser.Scene, shooter: Shooter): void {
  const trail = itemById(getEquippedCosmetic('trail') ?? '')?.trail
  const aim = itemById(getEquippedCosmetic('aimStyle') ?? '')?.aimStyle
  shooter.trailHook = makeTrail(scene, trail)
  shooter.sightHook = makeSight(scene, aim)
}
