/**
 * The living part of the level scenery: flames, bubbles, fish, bats, fog,
 * lightning, rain, snow, aurora, fireflies...
 *
 * Every effect is built from a handful of small cached textures plus
 * Phaser particles and tweens. Counts are kept modest (each emitter is
 * capped) and nothing here moves when the player asked for reduced motion:
 * the glows stay, the motion goes.
 *
 * Depth bands (all below the track at depth 4):
 *   0     far painted layer
 *   0.4   sky life (lightning flash, aurora, clouds, birds, fish, bats)
 *   1     near painted layer (in the parallax container, with its anchors)
 *   2     weather in front of everything (rain, snow, fog, embers)
 *   2.8   readability scrim
 */
import Phaser from 'phaser'
import { TEX } from '../textures'
import { type AnchorKind, type Life, type Mood, TAU, css, gear, mix, shade } from './kit'

export interface Anchor {
  kind: AnchorKind
  x: number
  y: number
  size: number
  color?: number
  /** On the near (parallax) layer rather than the far one. */
  front: boolean
}

export interface LifeContext {
  scene: Phaser.Scene
  w: number
  h: number
  u: number
  mood: Mood
  reduced: boolean
  anchors: Anchor[]
  /** Parallax container of the near layer; front anchors live in it. */
  front: Phaser.GameObjects.Container
}

const D_SKY = 0.4
const D_FRONT_FX = 2

const ADD = Phaser.BlendModes.ADD

// ----------------------------------------------------------------- sprites

function sprite(scene: Phaser.Scene, key: string, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): string {
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, w, h)
  if (!tex) return key
  paint(tex.getContext())
  tex.refresh()
  return key
}

const SPR = {
  bat: (s: Phaser.Scene) =>
    sprite(s, 'scn_bat', 128, 64, (c) => {
      c.fillStyle = '#fff'
      c.beginPath()
      c.moveTo(64, 26)
      c.quadraticCurveTo(40, 4, 4, 14)
      c.quadraticCurveTo(18, 22, 14, 34)
      c.quadraticCurveTo(26, 30, 30, 42)
      c.quadraticCurveTo(42, 34, 52, 44)
      c.lineTo(64, 40)
      c.lineTo(76, 44)
      c.quadraticCurveTo(86, 34, 98, 42)
      c.quadraticCurveTo(102, 30, 114, 34)
      c.quadraticCurveTo(110, 22, 124, 14)
      c.quadraticCurveTo(88, 4, 64, 26)
      c.fill()
      c.beginPath()
      c.ellipse(64, 32, 8, 11, 0, 0, TAU)
      c.fill()
      c.beginPath()
      c.moveTo(58, 24)
      c.lineTo(59, 14)
      c.lineTo(62, 22)
      c.moveTo(70, 24)
      c.lineTo(69, 14)
      c.lineTo(66, 22)
      c.fill()
    }),
  fish: (s: Phaser.Scene) =>
    sprite(s, 'scn_fish', 96, 48, (c) => {
      const g = c.createLinearGradient(0, 6, 0, 42)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(1, '#9a9a9a')
      c.fillStyle = g
      c.beginPath()
      c.ellipse(52, 24, 32, 15, 0, 0, TAU)
      c.fill()
      c.beginPath()
      c.moveTo(24, 24)
      c.lineTo(2, 8)
      c.lineTo(8, 24)
      c.lineTo(2, 40)
      c.closePath()
      c.fill()
      c.beginPath()
      c.moveTo(44, 10)
      c.lineTo(58, 0)
      c.lineTo(62, 12)
      c.fill()
      c.fillStyle = 'rgba(0,0,0,0.18)'
      for (const x of [40, 52, 64]) c.fillRect(x, 12, 4, 24)
      c.fillStyle = '#111'
      c.beginPath()
      c.arc(72, 20, 3.5, 0, TAU)
      c.fill()
    }),
  jelly: (s: Phaser.Scene) =>
    sprite(s, 'scn_jelly', 64, 128, (c) => {
      const g = c.createRadialGradient(32, 26, 2, 32, 30, 30)
      g.addColorStop(0, 'rgba(255,255,255,0.95)')
      g.addColorStop(1, 'rgba(255,255,255,0.25)')
      c.fillStyle = g
      c.beginPath()
      c.ellipse(32, 34, 28, 26, 0, Math.PI, 0)
      c.quadraticCurveTo(32, 40, 4, 34)
      c.fill()
      c.strokeStyle = 'rgba(255,255,255,0.55)'
      c.lineWidth = 2
      for (let i = 0; i < 6; i++) {
        const x = 10 + i * 9
        c.beginPath()
        c.moveTo(x, 36)
        c.bezierCurveTo(x + 6, 60, x - 6, 90, x + 3, 124)
        c.stroke()
      }
    }),
  bird: (s: Phaser.Scene) =>
    sprite(s, 'scn_bird', 64, 32, (c) => {
      c.strokeStyle = '#fff'
      c.lineWidth = 4
      c.lineCap = 'round'
      c.beginPath()
      c.moveTo(4, 10)
      c.quadraticCurveTo(18, 4, 32, 20)
      c.quadraticCurveTo(46, 4, 60, 10)
      c.stroke()
    }),
  ghost: (s: Phaser.Scene) =>
    sprite(s, 'scn_ghost', 96, 128, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 128)
      g.addColorStop(0, 'rgba(255,255,255,0.9)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      c.fillStyle = g
      c.beginPath()
      c.moveTo(14, 60)
      c.bezierCurveTo(14, 0, 82, 0, 82, 60)
      c.lineTo(82, 120)
      for (let i = 0; i < 5; i++) c.quadraticCurveTo(76 - i * 14, 100, 68 - i * 14, 120)
      c.closePath()
      c.fill()
      c.globalCompositeOperation = 'destination-out'
      c.beginPath()
      c.ellipse(36, 44, 6, 9, 0, 0, TAU)
      c.ellipse(60, 44, 6, 9, 0, 0, TAU)
      c.ellipse(48, 66, 7, 5, 0, 0, TAU)
      c.fill()
    }),
  petal: (s: Phaser.Scene) =>
    sprite(s, 'scn_petal', 32, 24, (c) => {
      c.fillStyle = '#fff'
      c.beginPath()
      c.moveTo(2, 12)
      c.quadraticCurveTo(14, -2, 30, 8)
      c.lineTo(26, 12)
      c.lineTo(30, 16)
      c.quadraticCurveTo(14, 26, 2, 12)
      c.fill()
    }),
  leaf: (s: Phaser.Scene) =>
    sprite(s, 'scn_leaf', 40, 24, (c) => {
      c.fillStyle = '#fff'
      c.beginPath()
      c.moveTo(2, 12)
      c.quadraticCurveTo(20, -4, 38, 12)
      c.quadraticCurveTo(20, 28, 2, 12)
      c.fill()
      c.strokeStyle = 'rgba(0,0,0,0.3)'
      c.lineWidth = 1.5
      c.beginPath()
      c.moveTo(2, 12)
      c.lineTo(36, 12)
      c.stroke()
    }),
  star4: (s: Phaser.Scene) =>
    sprite(s, 'scn_star4', 64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.15, 'rgba(255,255,255,0.6)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      c.fillStyle = g
      c.beginPath()
      c.moveTo(32, 0)
      c.quadraticCurveTo(35, 29, 64, 32)
      c.quadraticCurveTo(35, 35, 32, 64)
      c.quadraticCurveTo(29, 35, 0, 32)
      c.quadraticCurveTo(29, 29, 32, 0)
      c.fill()
    }),
  drop: (s: Phaser.Scene) =>
    sprite(s, 'scn_drop', 4, 64, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 64)
      g.addColorStop(0, 'rgba(255,255,255,0)')
      g.addColorStop(1, 'rgba(255,255,255,0.9)')
      c.fillStyle = g
      c.fillRect(0, 0, 4, 64)
    }),
  fog: (s: Phaser.Scene) =>
    sprite(s, 'scn_fog', 512, 128, (c) => {
      for (let i = 0; i < 18; i++) {
        const x = 40 + (i / 17) * 432
        const y = 64 + Math.sin(i * 1.7) * 14
        const r = 36 + ((i * 37) % 24)
        const g = c.createRadialGradient(x, y, 0, x, y, r)
        g.addColorStop(0, 'rgba(255,255,255,0.32)')
        g.addColorStop(1, 'rgba(255,255,255,0)')
        c.fillStyle = g
        c.fillRect(x - r, y - r, r * 2, r * 2)
      }
    }),
  cloud: (s: Phaser.Scene) =>
    sprite(s, 'scn_cloud', 256, 96, (c) => {
      for (let i = 0; i < 11; i++) {
        const x = 40 + (i / 10) * 176
        const y = 56 - Math.sin((i / 10) * Math.PI) * 18
        const r = 26 + Math.sin((i / 10) * Math.PI) * 18
        const g = c.createRadialGradient(x, y, 0, x, y, r)
        g.addColorStop(0, 'rgba(255,255,255,0.5)')
        g.addColorStop(1, 'rgba(255,255,255,0)')
        c.fillStyle = g
        c.fillRect(x - r, y - r, r * 2, r * 2)
      }
    }),
  aurora: (s: Phaser.Scene) =>
    sprite(s, 'scn_aurora', 512, 160, (c) => {
      for (let x = 0; x < 512; x += 2) {
        const t = x / 512
        const fade = Math.sin(t * Math.PI)
        const y = 110 + Math.sin(t * 9) * 16 + Math.sin(t * 23) * 5
        const len = 70 + Math.sin(t * 13) * 25
        const g = c.createLinearGradient(0, y - len, 0, y + 8)
        g.addColorStop(0, 'rgba(255,255,255,0)')
        g.addColorStop(0.8, `rgba(255,255,255,${(0.55 * fade).toFixed(3)})`)
        g.addColorStop(1, 'rgba(255,255,255,0)')
        c.fillStyle = g
        c.fillRect(x, y - len, 2, len + 8)
      }
    }),
  shaft: (s: Phaser.Scene) =>
    sprite(s, 'scn_shaft', 128, 512, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 512)
      g.addColorStop(0, 'rgba(255,255,255,0.8)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      c.fillStyle = g
      c.beginPath()
      c.moveTo(44, 0)
      c.lineTo(84, 0)
      c.lineTo(128, 512)
      c.lineTo(0, 512)
      c.closePath()
      c.fill()
    }),
  beam: (s: Phaser.Scene) =>
    sprite(s, 'scn_beam', 512, 96, (c) => {
      const g = c.createLinearGradient(0, 0, 512, 0)
      g.addColorStop(0, 'rgba(255,255,255,0.9)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      c.fillStyle = g
      c.beginPath()
      c.moveTo(0, 46)
      c.lineTo(512, 0)
      c.lineTo(512, 96)
      c.lineTo(0, 50)
      c.closePath()
      c.fill()
    }),
  gear: (s: Phaser.Scene, color: number, light: number) =>
    sprite(s, `scn_gear_${color.toString(16)}_${light.toString(16)}`, 256, 256, (c) => gear(c, 128, 128, 124, 12, color, light)),
  kelp: (s: Phaser.Scene, color: number) =>
    sprite(s, `scn_kelp_${color.toString(16)}`, 64, 512, (c) => {
      const g = c.createLinearGradient(0, 0, 64, 0)
      g.addColorStop(0, css(mix(color, 0xffffff, 0.25)))
      g.addColorStop(1, css(shade(color, 0.6)))
      c.fillStyle = g
      c.beginPath()
      c.moveTo(30, 512)
      for (let y = 512; y >= 0; y -= 16) c.lineTo(30 + Math.sin(y / 40) * 12 - (y / 512) * 6 - 10, y)
      for (let y = 0; y <= 512; y += 16) c.lineTo(30 + Math.sin(y / 40) * 12 + 10 + (y / 512) * 4, y)
      c.closePath()
      c.fill()
      // Leaflets.
      c.fillStyle = css(mix(color, 0xffffff, 0.15))
      for (let y = 40; y < 480; y += 44) {
        const x = 30 + Math.sin(y / 40) * 12
        c.beginPath()
        c.ellipse(x + 14, y, 14, 5, 0.6, 0, TAU)
        c.ellipse(x - 14, y + 20, 14, 5, -0.6, 0, TAU)
        c.fill()
      }
    }),
  /** A Bosphorus ferry seen side-on: white hull, a dark band, a funnel, lit windows. */
  ferry: (s: Phaser.Scene) =>
    sprite(s, 'scn_ferry', 256, 96, (c) => {
      c.fillStyle = '#f2f0ea'
      c.beginPath()
      c.moveTo(8, 60)
      c.lineTo(248, 60)
      c.lineTo(236, 84)
      c.lineTo(22, 84)
      c.closePath()
      c.fill()
      c.fillStyle = '#1e2a3a'
      c.fillRect(14, 70, 228, 6)
      c.fillStyle = '#e8e6de'
      c.fillRect(40, 36, 176, 24)
      c.fillRect(70, 20, 110, 16)
      c.fillStyle = '#1a1a1a'
      c.fillRect(118, 2, 16, 20)
      c.fillStyle = '#c8282a'
      c.fillRect(118, 6, 16, 4)
      c.fillStyle = '#ffd890'
      for (let x = 48; x < 210; x += 14) c.fillRect(x, 42, 8, 10)
      for (let x = 78; x < 172; x += 14) c.fillRect(x, 24, 7, 8)
    }),
  /** A troika: three horses and a sleigh with a lantern, as one silhouette. */
  troika: (s: Phaser.Scene) =>
    sprite(s, 'scn_troika', 256, 96, (c) => {
      c.fillStyle = '#fff'
      // Sleigh.
      c.beginPath()
      c.moveTo(150, 40)
      c.lineTo(230, 40)
      c.quadraticCurveTo(246, 40, 244, 58)
      c.lineTo(160, 70)
      c.closePath()
      c.fill()
      c.lineWidth = 4
      c.strokeStyle = '#fff'
      c.beginPath()
      c.moveTo(140, 80)
      c.lineTo(240, 80)
      c.quadraticCurveTo(252, 80, 250, 68)
      c.moveTo(170, 70)
      c.lineTo(170, 80)
      c.moveTo(225, 62)
      c.lineTo(225, 80)
      c.stroke()
      // Driver.
      c.beginPath()
      c.arc(205, 24, 8, 0, Math.PI * 2)
      c.fill()
      c.fillRect(198, 30, 16, 14)
      // Three horses, staggered.
      for (const [hx, hy] of [
        [10, 44],
        [44, 38],
        [78, 44],
      ]) {
        c.beginPath()
        c.ellipse(hx + 30, hy + 14, 22, 9, 0, 0, Math.PI * 2)
        c.fill()
        c.beginPath()
        c.moveTo(hx + 10, hy + 10)
        c.lineTo(hx + 2, hy - 8)
        c.lineTo(hx - 6, hy - 6)
        c.lineTo(hx + 2, hy + 14)
        c.fill()
        c.lineWidth = 4
        for (const lx of [hx + 14, hx + 22, hx + 40, hx + 48]) {
          c.beginPath()
          c.moveTo(lx, hy + 18)
          c.lineTo(lx + (lx % 3) - 1, hy + 38)
          c.stroke()
        }
      }
      // Shaft arch (duga) over the middle horse.
      c.lineWidth = 3
      c.beginPath()
      c.arc(56, 44, 14, Math.PI, 0)
      c.stroke()
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(110, 56)
      c.lineTo(160, 58)
      c.stroke()
    }),
  /** An LED flame facade: stacked flame tongues, white, tinted live. */
  flame: (s: Phaser.Scene) =>
    sprite(s, 'scn_flamefx', 64, 160, (c) => {
      for (let i = 0; i < 3; i++) {
        const g = c.createLinearGradient(0, 160, 0, 0)
        g.addColorStop(0, 'rgba(255,255,255,0.9)')
        g.addColorStop(1, 'rgba(255,255,255,0)')
        c.fillStyle = g
        const x = 14 + i * 18
        c.beginPath()
        c.moveTo(x - 12, 160)
        c.bezierCurveTo(x - 16, 100, x + 10, 70, x + 2, 10 + i * 18)
        c.bezierCurveTo(x + 18, 60, x + 16, 110, x + 14, 160)
        c.closePath()
        c.fill()
      }
    }),
}

// ---------------------------------------------------------------- helpers

const rand = Phaser.Math.FloatBetween
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]

function tints(m: Mood, fallback: number[]): number[] {
  return m.accents && m.accents.length ? m.accents : fallback
}

function place(c: LifeContext, a: Anchor, obj: Phaser.GameObjects.GameObject): void {
  if (a.front) c.front.add(obj)
}

/** Repeats `spawn` at a random interval while the scene is alive. */
function every(c: LifeContext, min: number, max: number, spawn: () => void, first = min * 0.4): void {
  const tick = (): void => {
    if (!c.scene.sys.isActive()) return
    spawn()
    c.scene.time.delayedCall(rand(min, max), tick)
  }
  c.scene.time.delayedCall(first, tick)
}

// ---------------------------------------------------------------- anchors

function anchorFx(c: LifeContext, a: Anchor, index: number): void {
  const { scene, reduced } = c
  const s = a.size
  switch (a.kind) {
    case 'fire': {
      const light = scene.add.image(a.x, a.y, TEX.glow).setDisplaySize(s * 9, s * 9).setTint(0xff8a2a).setBlendMode(ADD).setAlpha(0.5)
      place(c, a, light)
      if (reduced) return
      scene.tweens.add({ targets: light, alpha: { from: 0.32, to: 0.6 }, duration: rand(80, 140), yoyo: true, repeat: -1, ease: 'Stepped' })
      const flame = scene.add.particles(a.x, a.y, TEX.glow, {
        x: { min: -s * 0.25, max: s * 0.25 },
        speedY: { min: -s * 5, max: -s * 3 },
        speedX: { min: -s * 0.4, max: s * 0.4 },
        scale: { start: (s * 1.5) / 160, end: 0 },
        alpha: { start: 0.95, end: 0 },
        tint: [0xfff1a8, 0xffb43a, 0xff6a1a, 0xff3a0a],
        lifespan: 520,
        frequency: s > 20 ? 26 : 50,
        maxAliveParticles: 24,
        blendMode: ADD,
      })
      place(c, a, flame)
      const embers = scene.add.particles(a.x, a.y, TEX.spark, {
        speedY: { min: -s * 9, max: -s * 5 },
        speedX: { min: -s * 2, max: s * 2 },
        scale: { start: Math.max(0.15, s / 90), end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [0xffe27a, 0xff8a2e],
        lifespan: 1300,
        frequency: 260,
        maxAliveParticles: 6,
        blendMode: ADD,
      })
      place(c, a, embers)
      return
    }
    case 'glow': {
      const g = scene.add.image(a.x, a.y, TEX.glow).setDisplaySize(s * 2, s * 2).setTint(a.color ?? c.mood.light).setBlendMode(ADD).setAlpha(0.35)
      place(c, a, g)
      if (!reduced) scene.tweens.add({ targets: g, alpha: { from: 0.18, to: 0.5 }, duration: rand(1600, 3200), yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: index * 300 })
      return
    }
    case 'blink': {
      const g = scene.add.image(a.x, a.y, TEX.glow).setDisplaySize(s * 3, s * 3).setTint(a.color ?? 0xff3a3a).setBlendMode(ADD).setAlpha(0.6)
      place(c, a, g)
      if (!reduced) {
        scene.tweens.add({ targets: g, alpha: { from: 0.05, to: 0.85 }, duration: 260, hold: rand(300, 900), yoyo: true, repeat: -1, repeatDelay: rand(500, 2600), delay: rand(0, 2000) })
      }
      return
    }
    case 'smoke': {
      if (reduced) return
      const smoke = scene.add.particles(a.x, a.y, TEX.glow, {
        speedY: { min: -s * 1.1, max: -s * 0.6 },
        speedX: { min: s * 0.15, max: s * 0.5 },
        scale: { start: (s * 0.4) / 160, end: (s * 2.6) / 160 },
        alpha: { start: 0.3, end: 0 },
        tint: [mix(c.mood.sky[1], 0x5a5a5a, 0.5), mix(c.mood.sky[2], 0x3a3a3a, 0.6)],
        lifespan: 5200,
        frequency: 260,
        maxAliveParticles: 22,
      })
      place(c, a, smoke)
      return
    }
    case 'gear': {
      const key = SPR.gear(scene, a.color ?? 0x8a6a2a, c.mood.light)
      const g = scene.add.image(a.x, a.y, key).setDisplaySize(s * 2, s * 2).setAngle(index * 17)
      place(c, a, g)
      if (!reduced) scene.tweens.add({ targets: g, angle: g.angle + (index % 2 ? -360 : 360), duration: 8000 + s * 40, repeat: -1 })
      return
    }
    case 'kelp': {
      const key = SPR.kelp(scene, a.color ?? 0x2a6a4a)
      const k = scene.add.image(a.x, a.y, key).setOrigin(0.5, 1).setDisplaySize(s * 0.16, s)
      place(c, a, k)
      if (!reduced) scene.tweens.add({ targets: k, angle: { from: -7, to: 7 }, duration: rand(2600, 4200), yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: index * 400 })
      return
    }
    case 'beam': {
      const b = scene.add.image(a.x, a.y, SPR.beam(scene)).setOrigin(0, 0.5).setDisplaySize(s, s * 0.22).setTint(a.color ?? 0xffffff).setBlendMode(ADD).setAlpha(0.16)
      place(c, a, b)
      b.setAngle(index % 2 ? -60 : -120)
      if (!reduced) scene.tweens.add({ targets: b, angle: index % 2 ? -150 : -30, duration: rand(5000, 8000), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
      return
    }
    case 'fall': {
      if (reduced) return
      const mist = scene.add.particles(a.x, a.y, TEX.glow, {
        x: { min: -s, max: s },
        speedY: { min: s * 2, max: s * 5 },
        speedX: { min: -s, max: s },
        scale: { start: (s * 0.5) / 160, end: (s * 2.5) / 160 },
        alpha: { start: 0.35, end: 0 },
        tint: 0xffffff,
        lifespan: 1600,
        frequency: 110,
        maxAliveParticles: 16,
      })
      place(c, a, mist)
      return
    }
    case 'ferry': {
      // A lane: ferries cross now and then, in either direction.
      if (reduced) return
      const key = SPR.ferry(scene)
      const fw = s * 3
      const cross = (): void => {
        const dir = Math.random() < 0.5 ? 1 : -1
        const f = scene.add.image(dir > 0 ? -fw : c.w + fw, a.y, key).setDisplaySize(fw, fw * 0.375).setOrigin(0.5, 0.85).setFlipX(dir < 0).setTint(mix(0xffffff, c.mood.light, 0.25)).setDepth(0.5)
        place(c, a, f)
        const wake = scene.add.image(f.x, a.y, TEX.glow).setDisplaySize(fw * 1.2, s * 0.25).setTint(0xffffff).setAlpha(0.18).setDepth(0.45)
        scene.tweens.add({ targets: [f, wake], x: dir > 0 ? c.w + fw : -fw, duration: rand(38000, 60000), onComplete: () => (f.destroy(), wake.destroy()) })
        scene.tweens.add({ targets: f, y: a.y + s * 0.04, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
      }
      cross()
      every(c, 16000, 30000, cross, rand(4000, 12000))
      return
    }
    case 'troika': {
      if (reduced) return
      const key = SPR.troika(scene)
      const tw = s * 3
      const ride = (): void => {
        const dir = Math.random() < 0.5 ? 1 : -1
        const t = scene.add.image(dir > 0 ? -tw : c.w + tw, a.y, key).setDisplaySize(tw, tw * 0.375).setOrigin(0.5, 1).setFlipX(dir < 0).setTint(shade(c.mood.ground, 0.8)).setDepth(0.5)
        // The lantern on the sleigh, and a little snow kicked up.
        const lamp = scene.add.image(t.x, a.y - tw * 0.2, TEX.glow).setDisplaySize(s * 1.4, s * 1.4).setTint(0xffc870).setBlendMode(ADD).setAlpha(0.8).setDepth(0.55)
        const off = dir > 0 ? tw * 0.38 : -tw * 0.38
        scene.tweens.add({
          targets: t,
          x: dir > 0 ? c.w + tw : -tw,
          duration: rand(18000, 26000),
          onUpdate: () => lamp.setPosition(t.x + off, a.y - tw * 0.22),
          onComplete: () => (t.destroy(), lamp.destroy()),
        })
        scene.tweens.add({ targets: t, y: a.y - s * 0.05, duration: 220, yoyo: true, repeat: -1 })
      }
      ride()
      every(c, 14000, 24000, ride, rand(6000, 10000))
      return
    }
    case 'flame': {
      // LED facade: flame tongues rise through the tower, colours cycle.
      const key = SPR.flame(scene)
      const tints = c.mood.accents && c.mood.accents.length ? c.mood.accents : [a.color ?? 0xff8a2a]
      for (let i = 0; i < 2; i++) {
        const f = scene.add.image(a.x, a.y + s * 0.4, key).setOrigin(0.5, 1).setDisplaySize(s * 0.28, s * 0.8).setTint(tints[i % tints.length]).setBlendMode(ADD).setAlpha(0.35).setDepth(0.5)
        place(c, a, f)
        if (reduced) continue
        scene.tweens.add({ targets: f, scaleY: { from: f.scaleY * 0.6, to: f.scaleY * 1.05 }, alpha: { from: 0.45, to: 0.05 }, duration: rand(1400, 2000), repeat: -1, delay: i * 800, ease: 'Sine.easeOut' })
        let k = i
        scene.time.addEvent({ delay: 2200, loop: true, callback: () => f.setTint(tints[++k % tints.length]) })
      }
      return
    }
    case 'lava': {
      const g = scene.add.image(a.x, a.y, TEX.glow).setDisplaySize(s * 3, s * 1.6).setTint(a.color ?? 0xff6a1a).setBlendMode(ADD).setAlpha(0.45)
      place(c, a, g)
      if (reduced) return
      scene.tweens.add({ targets: g, alpha: { from: 0.3, to: 0.7 }, duration: rand(900, 1600), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
      const pop = scene.add.particles(a.x, a.y, TEX.spark, {
        x: { min: -s * 0.6, max: s * 0.6 },
        speedY: { min: -s * 2.6, max: -s * 1.2 },
        speedX: { min: -s * 0.5, max: s * 0.5 },
        gravityY: s * 4,
        scale: { start: Math.max(0.2, s / 120), end: 0 },
        tint: [0xffe27a, 0xff8a2e, 0xff4a1a],
        lifespan: 1100,
        frequency: 220,
        maxAliveParticles: 10,
        blendMode: ADD,
      })
      place(c, a, pop)
      return
    }
  }
}

// ------------------------------------------------------------ ambient life

function flock(c: LifeContext, key: string, tint: number, size: number, count: number, band: [number, number], flap: number, alpha = 0.9): void {
  const { scene, w, h } = c
  const dir = Math.random() < 0.5 ? 1 : -1
  const y0 = h * rand(band[0], band[1])
  const dur = rand(9000, 15000)
  for (let i = 0; i < count; i++) {
    const s = size * rand(0.7, 1.15)
    const ox = -i * size * rand(0.8, 1.6)
    const oy = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * size * 0.5
    const b = scene.add.image(dir > 0 ? -s * 2 + ox : w + s * 2 - ox, y0 + oy, key).setDisplaySize(s, s * 0.5).setTint(tint).setAlpha(alpha).setDepth(D_SKY).setFlipX(dir < 0)
    scene.tweens.add({ targets: b, x: dir > 0 ? w + s * 4 + ox : -s * 4 - ox, y: y0 + oy + rand(-0.1, 0.1) * h, duration: dur, ease: 'Linear', onComplete: () => b.destroy() })
    scene.tweens.add({ targets: b, scaleY: b.scaleY * 0.35, duration: flap * rand(0.85, 1.15), yoyo: true, repeat: -1 })
  }
}

function ambient(c: LifeContext, life: Life): void {
  const { scene, w, h, u, mood: m } = c
  const sky = m.sky
  switch (life) {
    case 'embers':
      scene.add
        .particles(0, 0, TEX.spark, {
          x: { min: 0, max: w },
          y: h + 10,
          speedY: { min: -u * 0.2, max: -u * 0.08 },
          speedX: { min: -u * 0.04, max: u * 0.04 },
          scale: { start: u / 2400, end: 0 },
          alpha: { values: [0, 1, 0.6, 0] },
          tint: [0xff7a2b, 0xffb648, 0xd93b2b],
          lifespan: { min: 3500, max: 7000 },
          frequency: 110,
          maxAliveParticles: 45,
          blendMode: ADD,
          advance: 5000,
        })
        .setDepth(D_FRONT_FX)
      return
    case 'bubbles':
      scene.add
        .particles(0, 0, TEX.ring, {
          x: { min: 0, max: w },
          y: h + 20,
          speedY: { min: -u * 0.14, max: -u * 0.05 },
          speedX: { min: -u * 0.01, max: u * 0.01 },
          scale: { min: (u * 0.008) / 128, max: (u * 0.026) / 128 },
          alpha: { values: [0, 0.55, 0.45, 0] },
          tint: [mix(m.light, 0xffffff, 0.5), m.light],
          lifespan: { min: 7000, max: 13000 },
          frequency: 170,
          maxAliveParticles: 45,
          blendMode: ADD,
          advance: 8000,
        })
        .setDepth(D_FRONT_FX)
      return
    case 'fish': {
      const key = SPR.fish(scene)
      const colors = tints(m, [0xffa040, 0xffe060, 0x60d0ff, 0xff6a8a])
      const school = (): void => {
        const tint = mix(pick(colors), sky[1], 0.25)
        const n = Phaser.Math.Between(4, 9)
        const size = u * rand(0.03, 0.05)
        flock(c, key, tint, size * 2, n, [0.15, 0.8], 380, 0.85)
      }
      school()
      every(c, 3500, 7000, school)
      return
    }
    case 'jellyfish': {
      const key = SPR.jelly(scene)
      for (let i = 0; i < 4; i++) {
        const s = u * rand(0.05, 0.09)
        const x = w * rand(0.08, 0.92)
        const j = scene.add.image(x, h * rand(0.2, 1.1), key).setDisplaySize(s, s * 2).setTint(pick(tints(m, [m.light, 0xff8ad0]))).setBlendMode(ADD).setAlpha(0.45).setDepth(D_SKY)
        scene.tweens.add({ targets: j, y: -s * 2, duration: rand(30000, 50000), repeat: -1, onRepeat: () => j.setX(w * rand(0.08, 0.92)), onRepeatParams: [], ease: 'Linear' })
        j.y = h * rand(0.2, 1.1)
        scene.tweens.add({ targets: j, scaleY: j.scaleY * 0.82, scaleX: j.scaleX * 1.12, duration: rand(700, 1100), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
      }
      return
    }
    case 'godrays': {
      const key = SPR.shaft(scene)
      for (let i = 0; i < 5; i++) {
        const r = scene.add.image(w * (0.1 + i * 0.2), 0, key).setOrigin(0.5, 0).setDisplaySize(u * rand(0.15, 0.35), h * rand(0.6, 0.95)).setTint(m.light).setBlendMode(ADD).setAlpha(0.08).setDepth(D_SKY).setAngle(rand(-14, 6))
        scene.tweens.add({ targets: r, alpha: { from: 0.03, to: 0.13 }, angle: r.angle + rand(-6, 6), duration: rand(4000, 8000), yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: i * 700 })
      }
      return
    }
    case 'bats': {
      const key = SPR.bat(scene)
      const tint = shade(m.ground, 0.6)
      every(c, 3500, 7000, () => flock(c, key, tint, u * rand(0.035, 0.06), Phaser.Math.Between(2, 6), [0.06, 0.45], 110, 1), 600)
      return
    }
    case 'birds': {
      const key = SPR.bird(scene)
      const tint = mix(m.ground, sky[0], 0.3)
      every(c, 5000, 10000, () => flock(c, key, tint, u * rand(0.025, 0.04), Phaser.Math.Between(3, 7), [0.06, 0.35], 260, 0.85), 1500)
      return
    }
    case 'ghosts': {
      const key = SPR.ghost(scene)
      for (let i = 0; i < 3; i++) {
        const s = u * rand(0.05, 0.09)
        const g = scene.add.image(w * rand(0.05, 0.95), h * rand(0.2, 0.8), key).setDisplaySize(s, s * 1.33).setTint(mix(m.light, 0xffffff, 0.3)).setBlendMode(ADD).setAlpha(0).setDepth(D_SKY)
        scene.tweens.add({ targets: g, alpha: { from: 0, to: 0.28 }, duration: rand(2500, 4000), yoyo: true, repeat: -1, hold: 1500, repeatDelay: rand(1000, 5000), delay: i * 2200 })
        scene.tweens.add({ targets: g, x: g.x + rand(-0.25, 0.25) * w, y: g.y + rand(-0.12, 0.12) * h, duration: rand(9000, 14000), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
      }
      return
    }
    case 'petals':
    case 'leaves': {
      const petal = life === 'petals'
      scene.add
        .particles(0, 0, petal ? SPR.petal(scene) : SPR.leaf(scene), {
          x: { min: -w * 0.2, max: w },
          y: -20,
          speedX: { min: u * 0.03, max: u * 0.09 },
          speedY: { min: u * 0.04, max: u * 0.09 },
          rotate: { start: 0, end: Phaser.Math.Between(-540, 540) },
          scale: { min: (u * 0.012) / 32, max: (u * 0.022) / 32 },
          alpha: { values: [0, 0.9, 0.9, 0] },
          tint: petal ? [0xffc0d8, 0xffa0c0, 0xffe0ec] : [0x8aa040, 0xc0a040, 0xd07a30, 0x6a8a30],
          lifespan: { min: 9000, max: 15000 },
          frequency: petal ? 160 : 420,
          maxAliveParticles: petal ? 50 : 20,
          advance: 9000,
        })
        .setDepth(D_FRONT_FX)
      return
    }
    case 'spores':
    case 'fireflies': {
      const spores = life === 'spores'
      scene.add
        .particles(0, 0, TEX.glow, {
          x: { min: 0, max: w },
          y: spores ? { min: h * 0.3, max: h } : { min: h * 0.35, max: h },
          speedY: spores ? { min: -u * 0.03, max: -u * 0.008 } : { min: -u * 0.02, max: u * 0.02 },
          speedX: { min: -u * 0.02, max: u * 0.02 },
          scale: { values: [0.01, (u * 0.02) / 160, (u * 0.008) / 160, (u * 0.018) / 160, 0.01] },
          alpha: { values: [0, 1, 0.3, 1, 0] },
          tint: spores ? tints(m, [m.light]) : [0xe8ff7a, 0xc8f05a, mix(m.light, 0xfff2a8, 0.5)],
          lifespan: { min: 4000, max: 8000 },
          frequency: spores ? 200 : 260,
          maxAliveParticles: spores ? 35 : 28,
          blendMode: ADD,
          advance: 6000,
        })
        .setDepth(D_FRONT_FX)
      return
    }
    case 'sparkles':
      scene.add
        .particles(0, 0, SPR.star4(scene), {
          x: { min: 0, max: w },
          y: { min: 0, max: h },
          scale: { values: [0, (u * 0.03) / 64, 0] },
          rotate: { min: 0, max: 45 },
          alpha: 0.9,
          tint: tints(m, [m.light, 0xffffff]),
          lifespan: { min: 900, max: 1600 },
          frequency: 140,
          maxAliveParticles: 16,
          blendMode: ADD,
        })
        .setDepth(D_SKY)
      return
    case 'stars':
      scene.add
        .particles(0, 0, SPR.star4(scene), {
          x: { min: 0, max: w },
          y: { min: 0, max: h * 0.5 },
          scale: { values: [0, (u * 0.016) / 64, 0] },
          alpha: 0.9,
          tint: [0xffffff, 0xfff0d0, 0xd0e0ff],
          lifespan: { min: 1200, max: 2200 },
          frequency: 220,
          maxAliveParticles: 10,
          blendMode: ADD,
        })
        .setDepth(D_SKY)
      return
    case 'aurora': {
      const colors = tints(m, [m.light])
      const key = SPR.aurora(scene)
      colors.slice(0, 3).forEach((col, i) => {
        const a = scene.add.image(w * 0.5, h * (0.18 + i * 0.08), key).setDisplaySize(w * 1.3, h * 0.3).setTint(col).setBlendMode(ADD).setAlpha(0.3).setDepth(D_SKY)
        scene.tweens.add({ targets: a, x: w * rand(0.4, 0.6), scaleY: a.scaleY * rand(1.1, 1.4), alpha: { from: 0.15, to: 0.42 }, duration: rand(5000, 9000), yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: i * 1300 })
      })
      return
    }
    case 'clouds': {
      const key = SPR.cloud(scene)
      for (let i = 0; i < 4; i++) {
        const cw = w * rand(0.25, 0.45)
        const cl = scene.add.image(rand(0, w), h * rand(0.06, 0.4), key).setDisplaySize(cw, cw * 0.36).setTint(mix(sky[2], 0xffffff, 0.45)).setAlpha(0.35).setDepth(D_SKY)
        scene.tweens.add({ targets: cl, x: { from: -cw, to: w + cw }, duration: rand(70000, 120000), repeat: -1, delay: -i * 15000 })
      }
      return
    }
    case 'shooting':
      every(c, 2500, 6500, () => {
        const sx = rand(0, w * 0.7)
        const sy = rand(0, h * 0.35)
        const ang = rand(0.3, 0.7)
        const st = scene.add.image(sx, sy, TEX.spark).setDisplaySize(u * 0.1, u * 0.005).setRotation(ang).setBlendMode(ADD).setDepth(D_SKY)
        scene.tweens.add({ targets: st, x: sx + Math.cos(ang) * u * 0.5, y: sy + Math.sin(ang) * u * 0.5, alpha: { from: 1, to: 0 }, duration: 900, ease: 'Quad.easeIn', onComplete: () => st.destroy() })
      })
      return
    case 'glints':
      scene.add
        .particles(0, 0, SPR.star4(scene), {
          x: { min: 0, max: w },
          y: { min: h * 0.63, max: h * 0.9 },
          scale: { values: [0, (u * 0.015) / 64, 0] },
          alpha: 0.8,
          tint: [m.light, 0xffffff],
          lifespan: 700,
          frequency: 70,
          maxAliveParticles: 14,
          blendMode: ADD,
        })
        .setDepth(D_SKY)
      return
    case 'steam':
      scene.add
        .particles(0, 0, TEX.glow, {
          x: { min: 0, max: w },
          y: h * 0.93,
          speedY: { min: -u * 0.12, max: -u * 0.05 },
          speedX: { min: -u * 0.02, max: u * 0.04 },
          scale: { start: (u * 0.02) / 160, end: (u * 0.12) / 160 },
          alpha: { start: 0.22, end: 0 },
          tint: 0xe8e8e8,
          lifespan: 3500,
          frequency: 300,
          maxAliveParticles: 16,
        })
        .setDepth(D_FRONT_FX)
      return
    case 'seagulls': {
      // Slow gliders over the water: white, a lazy flap now and then.
      const key = SPR.bird(scene)
      const glide = (): void => {
        const n = Phaser.Math.Between(1, 3)
        for (let i = 0; i < n; i++) {
          const size = u * rand(0.03, 0.05)
          const dir = Math.random() < 0.5 ? 1 : -1
          const y0 = h * rand(0.12, 0.5)
          const b = scene.add.image(dir > 0 ? -size * 2 : w + size * 2, y0, key).setDisplaySize(size, size * 0.45).setTint(mix(0xffffff, m.light, 0.2)).setAlpha(0.9).setDepth(D_SKY).setFlipX(dir < 0)
          scene.tweens.add({ targets: b, x: dir > 0 ? w + size * 3 : -size * 3, duration: rand(16000, 26000), delay: i * 700, onComplete: () => b.destroy() })
          scene.tweens.add({ targets: b, y: y0 + rand(-0.06, 0.06) * h, duration: rand(2500, 4000), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
          scene.tweens.add({ targets: b, scaleY: b.scaleY * 0.5, duration: 300, yoyo: true, repeat: -1, repeatDelay: rand(900, 2200) })
        }
      }
      glide()
      every(c, 4000, 9000, glide, 1200)
      return
    }
    case 'fireworks': {
      const colors = tints(m, [0xffd24a, 0xff5a7a, 0x5ad0ff])
      const burst = (): void => {
        const x = w * rand(0.12, 0.88)
        const y = h * rand(0.1, 0.32)
        const col = pick(colors)
        const e = scene.add
          .particles(x, y, TEX.spark, {
            speed: { min: u * 0.06, max: u * 0.18 },
            angle: { min: 0, max: 360 },
            gravityY: u * 0.06,
            scale: { start: u / 1500, end: 0 },
            alpha: { start: 1, end: 0 },
            tint: [col, mix(col, 0xffffff, 0.5)],
            lifespan: { min: 900, max: 1500 },
            quantity: 40,
            frequency: -1,
            blendMode: ADD,
          })
          .setDepth(D_SKY)
        e.explode(40)
        const flash = scene.add.image(x, y, TEX.glow).setDisplaySize(u * 0.2, u * 0.2).setTint(col).setBlendMode(ADD).setAlpha(0.5).setDepth(D_SKY)
        scene.tweens.add({ targets: flash, alpha: 0, duration: 600, onComplete: () => flash.destroy() })
        scene.time.delayedCall(1800, () => e.destroy())
      }
      every(c, 1400, 3600, burst, 800)
      return
    }
    // ------------------------------------------------------- weather
    case 'rain':
      scene.add
        .particles(0, 0, SPR.drop(scene), {
          x: { min: -w * 0.2, max: w },
          y: -40,
          speedY: { min: u * 1.3, max: u * 1.8 },
          speedX: u * 0.3,
          rotate: -12,
          scaleX: Math.max(0.5, u / 1400),
          scaleY: (u * 0.05) / 64,
          alpha: { min: 0.2, max: 0.45 },
          tint: mix(m.light, 0xffffff, 0.5),
          lifespan: ((h + 80) / (u * 1.3)) * 1000,
          frequency: 14,
          quantity: 2,
          maxAliveParticles: 150,
          advance: 2000,
        })
        .setDepth(D_FRONT_FX)
      return
    case 'snow':
      scene.add
        .particles(0, 0, TEX.glow, {
          x: { min: -w * 0.1, max: w * 1.1 },
          y: -20,
          speedY: { min: u * 0.04, max: u * 0.1 },
          speedX: { min: -u * 0.03, max: u * 0.02 },
          scale: { min: (u * 0.006) / 160 * 4, max: (u * 0.014) / 160 * 4 },
          alpha: { start: 0.85, end: 0.3 },
          tint: [0xffffff, 0xe0f0ff],
          lifespan: { min: (h / (u * 0.1)) * 1000, max: (h / (u * 0.04)) * 1000 },
          frequency: 70,
          maxAliveParticles: 110,
          advance: 10000,
        })
        .setDepth(D_FRONT_FX)
      return
    case 'ash':
      scene.add
        .particles(0, 0, TEX.spark, {
          x: { min: -w * 0.1, max: w },
          y: -20,
          speedY: { min: u * 0.03, max: u * 0.07 },
          speedX: { min: u * 0.005, max: u * 0.03 },
          scale: { min: u / 4000, max: u / 2000 },
          alpha: { start: 0.6, end: 0.1 },
          tint: [0x8a8480, 0x5a5450, 0xff8a4a],
          lifespan: { min: 10000, max: 18000 },
          frequency: 140,
          maxAliveParticles: 60,
          advance: 10000,
        })
        .setDepth(D_FRONT_FX)
      return
    case 'dust':
      scene.add
        .particles(0, 0, TEX.spark, {
          x: { min: -40, max: 0 },
          y: { min: h * 0.3, max: h },
          speedX: { min: u * 0.08, max: u * 0.2 },
          speedY: { min: -u * 0.01, max: u * 0.01 },
          scale: { min: u / 6000, max: u / 2500 },
          alpha: { start: 0.55, end: 0 },
          tint: [mix(m.light, 0xffd9a0, 0.5), mix(sky[2], 0xe0a868, 0.5)],
          lifespan: { min: 5000, max: 9000 },
          frequency: 90,
          maxAliveParticles: 50,
          advance: 6000,
        })
        .setDepth(D_FRONT_FX)
      return
    case 'fog': {
      const key = SPR.fog(scene)
      for (let i = 0; i < 4; i++) {
        const fw = w * rand(0.6, 1)
        const f = scene.add.image(rand(0, w), h * rand(0.55, 0.95), key).setDisplaySize(fw, fw * 0.25).setTint(mix(m.haze ?? sky[2], m.light, 0.3)).setAlpha(0.4).setDepth(D_FRONT_FX)
        scene.tweens.add({ targets: f, x: { from: -fw * 0.5, to: w + fw * 0.5 }, duration: rand(50000, 90000), repeat: -1, delay: -i * 14000 })
      }
      return
    }
    case 'lightning': {
      const flash = scene.add.rectangle(0, 0, w, h, 0xdfe8ff).setOrigin(0).setBlendMode(ADD).setAlpha(0).setDepth(D_SKY)
      const bolt = scene.add.graphics().setDepth(D_SKY).setBlendMode(ADD)
      every(c, 4000, 9000, () => {
        bolt.clear()
        let x = w * rand(0.1, 0.9)
        let y = 0
        const end = h * rand(0.4, 0.6)
        const pts: Array<[number, number]> = [[x, y]]
        while (y < end) {
          y += u * rand(0.03, 0.07)
          x += u * rand(-0.05, 0.05)
          pts.push([x, y])
        }
        for (const [width, alpha] of [
          [u * 0.012, 0.25],
          [u * 0.004, 1],
        ] as const) {
          bolt.lineStyle(width, 0xe8f0ff, alpha)
          bolt.beginPath()
          bolt.moveTo(pts[0][0], pts[0][1])
          for (const [px, py] of pts) bolt.lineTo(px, py)
          bolt.strokePath()
        }
        bolt.setAlpha(1)
        scene.tweens.add({ targets: bolt, alpha: 0, duration: 380, ease: 'Quad.easeIn' })
        scene.tweens.add({ targets: flash, alpha: { from: 0.3, to: 0 }, duration: 520, ease: 'Quad.easeOut' })
      }, 2000)
      return
    }
  }
}

/** Builds every animated part of the scene. */
export function addLife(c: LifeContext, life: Life[]): void {
  c.anchors.forEach((a, i) => anchorFx(c, a, i))
  if (c.reduced) {
    // Still pictures of the slow things only.
    if (life.includes('aurora')) {
      const key = SPR.aurora(c.scene)
      tints(c.mood, [c.mood.light]).slice(0, 3).forEach((col, i) => {
        c.scene.add.image(c.w * 0.5, c.h * (0.18 + i * 0.08), key).setDisplaySize(c.w * 1.3, c.h * 0.3).setTint(col).setBlendMode(ADD).setAlpha(0.3).setDepth(D_SKY)
      })
    }
    return
  }
  for (const l of new Set(life)) ambient(c, l)
}
