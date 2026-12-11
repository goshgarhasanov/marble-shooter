/**
 * Patterned frogs. The five original coin skins used to be flat recolours
 * ("dandik"); each is now a real species pattern, plus four new frogs and
 * the golden Pharaoh frog. They are FrogStyles, so they ride the shared frog
 * painter (textures.ts → paintFrog) and get every improvement made there.
 */
import type { FrogStyle, FrogStyleId } from '../frogStyles'
import { jewel, rgba, rng, shade, sparkle, TAU, tube, type Ctx } from './kit'

type Pattern = Omit<FrogStyle, 'id'> & { id: string }

/** Soft dark halo: grounds coin frogs without the premium glow. */
const SHADOW_AURA = 0x05070c

function spots(
  ctx: Ctx,
  seed: number,
  n: number,
  color: string,
  rMin: number,
  rMax: number,
  ring?: string,
): void {
  const r = rng(seed)
  for (let i = 0; i < n; i++) {
    const x = 50 + r() * 120
    const y = 26 + r() * 170
    const rad = rMin + r() * (rMax - rMin)
    if (ring) {
      ctx.fillStyle = ring
      ctx.beginPath()
      ctx.ellipse(x, y, rad + 2.2, rad * 0.8 + 2.2, r() * 3, 0, TAU)
      ctx.fill()
    }
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x, y, rad, rad * 0.8, r() * 3, 0, TAU)
    ctx.fill()
  }
}

function belly(ctx: Ctx, cx: number, color: string): void {
  const g = ctx.createRadialGradient(cx, 150, 4, cx, 150, 46)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 220, 220)
}

const coral: Pattern = {
  id: 'coral',
  base: 0xff6f5e,
  aura: SHADOW_AURA,
  eyes: ['#fff6d8', '#ffb020', '#7a3a00'],
  surface(ctx, cx) {
    belly(ctx, cx, 'rgba(255,214,170,0.55)')
    spots(ctx, 11, 26, 'rgba(176,36,40,0.85)', 3, 7, 'rgba(255,236,214,0.9)')
  },
}

const azure: Pattern = {
  id: 'azure',
  base: 0x2f86ff,
  aura: SHADOW_AURA,
  eyes: ['#3a3a48', '#14141c', '#000000'],
  surface(ctx) {
    // Poison-dart: inky irregular blotches over electric blue.
    spots(ctx, 23, 30, 'rgba(8,10,24,0.92)', 3, 9)
    ctx.globalCompositeOperation = 'lighter'
    const g = ctx.createLinearGradient(0, 30, 0, 200)
    g.addColorStop(0, 'rgba(80,200,255,0.25)')
    g.addColorStop(1, 'rgba(0,40,160,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 220, 220)
    ctx.globalCompositeOperation = 'source-over'
  },
}

const violet: Pattern = {
  id: 'violet',
  base: 0x8a4fe0,
  aura: SHADOW_AURA,
  eyes: ['#fff2ff', '#ff7ae0', '#6a0a5a'],
  surface(ctx) {
    // Starlit: glowing freckles joined into tiny constellations.
    const r = rng(41)
    const pts: Array<[number, number]> = []
    for (let i = 0; i < 22; i++) pts.push([52 + r() * 116, 30 + r() * 160])
    ctx.strokeStyle = 'rgba(255,220,255,0.3)'
    ctx.lineWidth = 1.2
    for (let i = 0; i < pts.length - 1; i += 2) {
      ctx.beginPath()
      ctx.moveTo(pts[i][0], pts[i][1])
      ctx.lineTo(pts[i + 1][0], pts[i + 1][1])
      ctx.stroke()
    }
    for (const [x, y] of pts) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, 6)
      g.addColorStop(0, 'rgba(255,240,255,0.95)')
      g.addColorStop(0.4, 'rgba(255,140,240,0.5)')
      g.addColorStop(1, 'rgba(255,140,240,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, 6, 0, TAU)
      ctx.fill()
    }
  },
}

const gold: Pattern = {
  id: 'gold',
  base: 0xf5b81e,
  aura: 0xffd75e,
  eyes: ['#3a3a48', '#14141c', '#000000'],
  surface(ctx, cx) {
    // Golden mantella: black flank bands + a polished sheen.
    ctx.fillStyle = 'rgba(20,12,4,0.85)'
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(cx + side * 58, 112, 16, 70, side * 0.08, 0, TAU)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'lighter'
    const g = ctx.createLinearGradient(cx - 60, 30, cx + 60, 190)
    g.addColorStop(0.16, 'rgba(255,255,255,0)')
    g.addColorStop(0.22, 'rgba(255,255,220,0.5)')
    g.addColorStop(0.3, 'rgba(255,255,255,0)')
    g.addColorStop(0.55, 'rgba(255,255,220,0.22)')
    g.addColorStop(0.62, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 220, 220)
    ctx.globalCompositeOperation = 'source-over'
  },
  accessory(_ctx, cx) {
    sparkle(_ctx, cx + 34, 120, 6, '#fff6c0')
  },
}

const frost: Pattern = {
  id: 'frost',
  base: 0xbfe6ff,
  aura: 0x9ad8ff,
  eyes: ['#ffffff', '#5ac8ff', '#0a3a6a'],
  eyeGlow: '#9ae0ff',
  surface(ctx) {
    // Frost ferns: branching ice crystals.
    const r = rng(5)
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'
    ctx.lineCap = 'round'
    for (let i = 0; i < 9; i++) {
      const x = 56 + r() * 108
      const y = 34 + r() * 150
      const a0 = r() * TAU
      for (let k = 0; k < 6; k++) {
        const a = a0 + (k / 6) * TAU
        const len = 10 + r() * 8
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
        for (const t of [0.45, 0.75]) {
          const bx = x + Math.cos(a) * len * t
          const by = y + Math.sin(a) * len * t
          for (const s of [-1, 1]) {
            ctx.moveTo(bx, by)
            ctx.lineTo(bx + Math.cos(a + s * 0.7) * len * 0.3, by + Math.sin(a + s * 0.7) * len * 0.3)
          }
        }
        ctx.stroke()
      }
    }
    ctx.globalCompositeOperation = 'lighter'
    const g = ctx.createRadialGradient(80, 60, 4, 110, 110, 120)
    g.addColorStop(0, 'rgba(200,240,255,0.35)')
    g.addColorStop(1, 'rgba(0,80,160,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 220, 220)
    ctx.globalCompositeOperation = 'source-over'
  },
}

const moss: Pattern = {
  id: 'moss',
  base: 0x6f9a3a,
  aura: SHADOW_AURA,
  eyes: ['#fff2b0', '#c8a020', '#4a3000'],
  surface(ctx) {
    // Camouflage blotches and warty bumps.
    spots(ctx, 61, 16, 'rgba(60,80,20,0.6)', 7, 14)
    spots(ctx, 62, 12, 'rgba(160,140,60,0.45)', 5, 10)
    const r = rng(63)
    for (let i = 0; i < 50; i++) {
      const x = 52 + r() * 116
      const y = 30 + r() * 160
      const g = ctx.createRadialGradient(x - 0.8, y - 0.8, 0, x, y, 2.6)
      g.addColorStop(0, 'rgba(230,255,170,0.8)')
      g.addColorStop(1, 'rgba(30,50,10,0.4)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, 2.4, 0, TAU)
      ctx.fill()
    }
  },
}

const tree: Pattern = {
  id: 'tree',
  base: 0x6fd83a,
  aura: SHADOW_AURA,
  eyes: ['#ffb0a0', '#e81a1a', '#5a0000'],
  surface(ctx, cx) {
    // Red-eyed tree frog: blue flanks with cream bars, orange toes.
    for (const side of [-1, 1]) {
      const g = ctx.createLinearGradient(cx + side * 30, 0, cx + side * 62, 0)
      g.addColorStop(0, 'rgba(40,90,220,0)')
      g.addColorStop(1, 'rgba(40,90,220,0.9)')
      ctx.fillStyle = g
      ctx.fillRect(side < 0 ? 0 : cx, 80, 110, 120)
      ctx.strokeStyle = 'rgba(255,240,200,0.85)'
      ctx.lineWidth = 3
      for (let y = 100; y < 176; y += 16) {
        ctx.beginPath()
        ctx.moveTo(cx + side * 44, y)
        ctx.lineTo(cx + side * 62, y + 6)
        ctx.stroke()
      }
    }
    ctx.fillStyle = 'rgba(255,140,30,0.9)'
    for (const [x, y] of [
      [40, 172],
      [180, 172],
      [58, 76],
      [162, 76],
    ]) {
      ctx.beginPath()
      ctx.arc(x, y, 6, 0, TAU)
      ctx.fill()
    }
  },
}

const tiger: Pattern = {
  id: 'tiger',
  base: 0xff9a1f,
  aura: SHADOW_AURA,
  eyes: ['#e8ffd0', '#5ac81a', '#1a4000'],
  surface(ctx, cx) {
    ctx.strokeStyle = 'rgba(30,14,4,0.85)'
    ctx.lineCap = 'round'
    for (let y = 30; y < 200; y += 15) {
      for (const side of [-1, 1]) {
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.moveTo(cx + side * 70, y + 8)
        ctx.quadraticCurveTo(cx + side * 36, y - 4, cx + side * 14, y + 4)
        ctx.lineTo(cx + side * 22, y + 8)
        ctx.stroke()
      }
    }
    belly(ctx, cx, 'rgba(255,240,200,0.35)')
  },
}

const candy: Pattern = {
  id: 'candy',
  base: 0xff7fc6,
  aura: 0xffb3e0,
  eyes: ['#e6fbff', '#4ad0ff', '#0a3a6a'],
  surface(ctx) {
    // Sugar-glazed: pastel swirl bands and white polka dots.
    const bands = ['rgba(255,240,140,0.45)', 'rgba(140,230,255,0.45)', 'rgba(180,255,190,0.45)']
    for (let i = 0; i < 9; i++) {
      ctx.strokeStyle = bands[i % 3]
      ctx.lineWidth = 8
      ctx.beginPath()
      ctx.moveTo(20, 30 + i * 22)
      ctx.quadraticCurveTo(110, 10 + i * 22, 200, 30 + i * 22)
      ctx.stroke()
    }
    spots(ctx, 77, 30, 'rgba(255,255,255,0.92)', 2.5, 4.5)
    ctx.globalCompositeOperation = 'lighter'
    const g = ctx.createLinearGradient(40, 30, 180, 190)
    g.addColorStop(0.2, 'rgba(255,255,255,0)')
    g.addColorStop(0.26, 'rgba(255,255,255,0.45)')
    g.addColorStop(0.32, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 220, 220)
    ctx.globalCompositeOperation = 'source-over'
  },
}

const LAPIS = 0x1f4fb8

const pharaoh: Pattern = {
  id: 'pharaoh',
  base: 0xe7ad22,
  aura: 0xffd24a,
  eyes: ['#e6fbff', '#2a7aff', '#06205a'],
  eyeGlow: '#5aa0ff',
  surface(ctx, cx) {
    // Polished gold with lapis inlay bands across the back.
    ctx.globalCompositeOperation = 'lighter'
    const g = ctx.createLinearGradient(cx - 60, 30, cx + 60, 190)
    g.addColorStop(0.14, 'rgba(255,255,255,0)')
    g.addColorStop(0.2, 'rgba(255,250,210,0.6)')
    g.addColorStop(0.27, 'rgba(255,255,255,0)')
    g.addColorStop(0.5, 'rgba(255,255,255,0)')
    g.addColorStop(0.56, 'rgba(255,250,210,0.3)')
    g.addColorStop(0.64, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 220, 220)
    ctx.globalCompositeOperation = 'source-over'
    for (let i = 0; i < 4; i++) {
      const y = 128 + i * 14
      ctx.strokeStyle = shade(LAPIS, 0.05, 0.9)
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.ellipse(cx, y - 40, 50, 46, 0, Math.PI * 0.2, Math.PI * 0.8)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(255,240,170,0.7)'
      ctx.lineWidth = 1.2
      ctx.stroke()
    }
  },
  accessory(ctx, cx) {
    // Nemes headdress: striped gold/lapis cloth over the head, lappets
    // falling down both sides of the body.
    ctx.save()
    const stripe = (x0: number, y0: number, x1: number, y1: number, w: number): void => {
      const ang = Math.atan2(y1 - y0, x1 - x0)
      const len = Math.hypot(x1 - x0, y1 - y0)
      ctx.save()
      ctx.translate(x0, y0)
      ctx.rotate(ang)
      const n = 7
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = i % 2 ? shade(LAPIS, 0) : '#f2c23a'
        ctx.fillRect((len / n) * i, -w / 2, len / n + 0.5, w)
      }
      ctx.strokeStyle = 'rgba(30,18,0,0.7)'
      ctx.lineWidth = 2
      ctx.strokeRect(0, -w / 2, len, w)
      const g = ctx.createLinearGradient(0, -w / 2, 0, w / 2)
      g.addColorStop(0, 'rgba(255,255,255,0.4)')
      g.addColorStop(0.5, 'rgba(255,255,255,0)')
      g.addColorStop(1, 'rgba(0,0,0,0.35)')
      ctx.fillStyle = g
      ctx.fillRect(0, -w / 2, len, w)
      ctx.restore()
    }
    for (const side of [-1, 1]) stripe(cx + side * 40, 70, cx + side * 56, 150, 20)
    // Head cloth: a striped cap over the skull.
    ctx.beginPath()
    ctx.ellipse(cx, 80, 44, 30, 0, Math.PI, TAU)
    ctx.lineTo(cx + 44, 96)
    ctx.quadraticCurveTo(cx, 110, cx - 44, 96)
    ctx.closePath()
    ctx.save()
    ctx.clip()
    for (let i = -6; i <= 6; i++) {
      ctx.fillStyle = i % 2 ? shade(LAPIS, 0) : '#f2c23a'
      ctx.beginPath()
      ctx.moveTo(cx + i * 7, 52)
      ctx.lineTo(cx + i * 10 + 5, 110)
      ctx.lineTo(cx + i * 10 - 5, 110)
      ctx.lineTo(cx + i * 7 - 3.5, 52)
      ctx.fill()
    }
    const g = ctx.createRadialGradient(cx - 14, 64, 4, cx, 80, 50)
    g.addColorStop(0, 'rgba(255,255,255,0.35)')
    g.addColorStop(1, 'rgba(0,0,0,0.35)')
    ctx.fillStyle = g
    ctx.fillRect(cx - 50, 40, 100, 80)
    ctx.restore()
    ctx.strokeStyle = 'rgba(30,18,0,0.75)'
    ctx.lineWidth = 2.5
    ctx.stroke()
    // Gold brow band with the uraeus cobra.
    ctx.strokeStyle = '#ffd24a'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.ellipse(cx, 80, 44, 30, 0, Math.PI * 1.05, Math.PI * 1.95)
    ctx.stroke()
    tube(ctx, [[cx, 62, 4.5], [cx, 54, 5.5], [cx, 48, 4]], 0xffc21a, { ink: 0.6 })
    jewel(ctx, cx, 56, 3, 0xff2a2a)
    // Royal braid tail.
    tube(ctx, [[cx, 104, 6], [cx, 124, 5], [cx, 136, 3]], 0x1f4fb8, { stripe: [6, 0xf2c23a] })
    ctx.restore()
    sparkle(ctx, cx + 46, 46, 8, '#fff6c0')
    sparkle(ctx, cx - 50, 160, 6, '#fff6c0')
    void rgba
  },
}

export const FROG_PATTERNS: Record<string, FrogStyle> = Object.fromEntries(
  [coral, azure, violet, gold, frost, moss, tree, tiger, candy, pharaoh].map((p) => [
    p.id,
    { ...p, id: `pat_${p.id}` as FrogStyleId } as FrogStyle,
  ]),
)

/** Eye bulge positions of the shared frog (textures.ts → paintFrog). */
const FROG_EYES: ReadonlyArray<[number, number, number]> = [
  [80, 42, 21],
  [140, 42, 21],
]

/** Blink frame for any frog: closed lids painted over the eye bulges. */
export function paintFrogLids(ctx: Ctx, color: number): void {
  for (const [x, y, r] of FROG_EYES) {
    const g = ctx.createRadialGradient(x - 6, y - 7, 3, x, y, r)
    g.addColorStop(0, shade(color, 0.55))
    g.addColorStop(0.6, shade(color, 0.05))
    g.addColorStop(1, shade(color, -0.4))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(10,6,14,0.55)'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.strokeStyle = 'rgba(10,6,14,0.8)'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x - r * 0.72, y + 1)
    ctx.quadraticCurveTo(x, y + r * 0.5, x + r * 0.72, y + 1)
    ctx.stroke()
  }
}
