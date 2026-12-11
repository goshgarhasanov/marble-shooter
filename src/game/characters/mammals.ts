/**
 * Furry shooters built on one quadruped rig, seen from above, facing up:
 * tail → hind paws → body → front paws → head → ears → face.
 * Each animal is a parameter set plus its own markings.
 */
import {
  aura,
  BACK,
  CX,
  contactShadow,
  ellipse,
  eye,
  furEdge,
  furTexture,
  gloss,
  mouth,
  rgba,
  saddle,
  shade,
  solid,
  sparkle,
  TAU,
  tube,
  type CharacterArt,
  type Ctx,
  type EyeOpts,
  type PaintOpts,
} from './kit'

export interface QuadSpec {
  fur: number
  /** Muzzle / belly colour. */
  cream: number
  rim: number
  ears: 'pointy' | 'round' | 'long' | 'tall' | 'none'
  earInner: number
  earColor?: number
  /** Tail knots [x, y, r]; empty = no tail. */
  tail: Array<[number, number, number]>
  tailTip?: number
  tailStripe?: [number, number]
  iris: EyeOpts['iris']
  pupil?: EyeOpts['pupil']
  eyeR?: number
  headRx?: number
  headRy?: number
  bodyRx?: number
  bodyRy?: number
  /** Fur fluffiness at the silhouette. */
  fluff?: number
  /** Body markings, clipped to the body. */
  bodyMarks?(ctx: Ctx): void
  /** Head markings, clipped to the head. */
  headMarks?(ctx: Ctx): void
  /** Painted after the ears, before the eyes (manes, horns…). */
  crown?(ctx: Ctx): void
  /** Painted last. */
  extra?(ctx: Ctx, o: PaintOpts): void
  /** Painted first, behind everything (wings, extra tails…). */
  behind?(ctx: Ctx): void
  whiskers?: boolean
  lashes?: boolean
  glowEyes?: string
  pawColor?: number
  /** Ear length override. */
  earLen?: number
}

const HEAD_Y = 68
const BODY_Y = 134

export function paintQuad(ctx: Ctx, q: QuadSpec, o: PaintOpts): void {
  const hrx = q.headRx ?? 50
  const hry = q.headRy ?? 44
  const brx = q.bodyRx ?? 50
  const bry = q.bodyRy ?? 52
  contactShadow(ctx, CX, 124, 74, 88, 0.55)
  q.behind?.(ctx)

  // Tail.
  if (q.tail.length) tube(ctx, q.tail, q.fur, { tipColor: q.tailTip, stripe: q.tailStripe })

  // Hind paws.
  const paw = q.pawColor ?? q.fur
  for (const side of [-1, 1]) {
    solid(ctx, ellipse(CX + side * 42, 170, 15, 19, side * 0.4), paw, { x: CX + side * 42, y: 170, r: 19, rim: q.rim })
  }

  // Body.
  const body = ellipse(CX, BODY_Y, brx, bry)
  solid(ctx, body, q.fur, {
    x: CX,
    y: BODY_Y,
    r: Math.max(brx, bry),
    rim: q.rim,
    texture: () => {
      furTexture(ctx, CX, BODY_Y, Math.max(brx, bry), q.fur, 11, 340)
      q.bodyMarks?.(ctx)
    },
  })
  if (q.fluff !== 0) furEdge(ctx, CX, BODY_Y, brx - 2, bry - 2, q.fur, 90, q.fluff ?? 3.5, 5)
  saddle(ctx, q.fur)

  // Front paws, toes forward.
  for (const side of [-1, 1]) {
    const px = CX + side * 44
    solid(ctx, ellipse(px, 98, 13, 17, side * -0.25), paw, { x: px, y: 98, r: 17, rim: q.rim })
    ctx.strokeStyle = 'rgba(10,6,14,0.45)'
    ctx.lineWidth = 1.6
    for (const t of [-4, 4]) {
      ctx.beginPath()
      ctx.moveTo(px + t, 84)
      ctx.lineTo(px + t * 0.8, 90)
      ctx.stroke()
    }
  }

  // Head.
  const head = ellipse(CX, HEAD_Y, hrx, hry)
  solid(ctx, head, q.fur, {
    x: CX,
    y: HEAD_Y,
    r: Math.max(hrx, hry),
    rim: q.rim,
    texture: () => {
      furTexture(ctx, CX, HEAD_Y, Math.max(hrx, hry), q.fur, 21, 240)
      // Cream muzzle and cheeks around the mouth.
      const m = ctx.createRadialGradient(CX, 40, 4, CX, 44, 36)
      m.addColorStop(0, shade(q.cream, 0.2))
      m.addColorStop(0.7, shade(q.cream, 0))
      m.addColorStop(1, rgba(q.cream, 0))
      ctx.fillStyle = m
      ctx.beginPath()
      ctx.ellipse(CX, 44, 38, 28, 0, 0, TAU)
      ctx.fill()
      q.headMarks?.(ctx)
    },
  })
  if (q.fluff !== 0) furEdge(ctx, CX, HEAD_Y + 4, hrx - 2, hry - 4, q.fur, 80, (q.fluff ?? 3.5) * 0.8, 9)

  ears(ctx, q, hrx)
  q.crown?.(ctx)

  // Mouth (mostly under the marble, but it frames it).
  mouth(ctx, 20, 13, 34, '#3b1420', q.fur)

  if (q.whiskers) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'
    ctx.lineWidth = 1.3
    for (const side of [-1, 1]) {
      for (const [dy, len, bend] of [
        [-4, 44, -6],
        [2, 48, 0],
        [8, 42, 6],
      ]) {
        ctx.beginPath()
        ctx.moveTo(CX + side * 22, 46 + dy)
        ctx.quadraticCurveTo(CX + side * (22 + len * 0.5), 44 + dy + bend * 0.3, CX + side * (22 + len), 44 + dy + bend)
        ctx.stroke()
      }
    }
  }

  const er = q.eyeR ?? 14
  for (const side of [-1, 1]) {
    eye(ctx, CX + side * 31, 70, er, {
      iris: q.iris,
      lid: q.fur,
      blink: o.blink,
      pupil: q.pupil,
      look: [side * -0.06, -0.12],
      squash: 0.92,
      glow: q.glowEyes,
      lashes: q.lashes,
    })
  }
  gloss(ctx, CX - 22, 44, 10, 5, -0.5, 0.45)
  q.extra?.(ctx, o)
}

function ears(ctx: Ctx, q: QuadSpec, hrx: number): void {
  if (q.ears === 'none') return
  const col = q.earColor ?? q.fur
  for (const side of [-1, 1]) {
    ctx.save()
    if (q.ears === 'round') {
      const x = CX + side * (hrx - 6)
      const y = 92
      solid(ctx, ellipse(x, y, 16, 15), col, { x, y, r: 16, rim: q.rim })
      solid(ctx, ellipse(x + side * 1, y + 1, 9, 8), q.earInner, { x, y, r: 9, ink: 0, flat: true })
    } else {
      // Seen from above an upright ear is a lit triangle swept back-out.
      const len = q.earLen ?? (q.ears === 'long' ? 70 : q.ears === 'tall' ? 42 : 34)
      const wide = q.ears === 'long' ? 14 : q.ears === 'tall' ? 17 : 17
      const bx = CX + side * (hrx - (q.ears === 'long' ? 22 : 12))
      const by = q.ears === 'long' ? 92 : 82
      const sweep = q.ears === 'long' ? 1.15 : 0.42
      const tx = bx + side * Math.cos(sweep) * len
      const ty = by + Math.sin(sweep) * len
      const ang = Math.atan2(ty - by, tx - bx)
      const nx = Math.cos(ang + Math.PI / 2) * wide
      const ny = Math.sin(ang + Math.PI / 2) * wide
      const outer = (c: Ctx) => {
        c.moveTo(bx + nx, by + ny)
        c.quadraticCurveTo(tx + nx * 0.5, ty + ny * 0.5 - 4, tx, ty)
        c.quadraticCurveTo(tx - nx * 0.5, ty - ny * 0.5 - 4, bx - nx, by - ny)
        c.quadraticCurveTo(bx, by - 6, bx + nx, by + ny)
        c.closePath()
      }
      solid(ctx, outer, col, { x: (bx + tx) / 2, y: (by + ty) / 2, r: len * 0.6, rim: q.rim })
      const inner = (c: Ctx) => {
        const s = 0.55
        const mx = bx + (tx - bx) * 0.15
        const my = by + (ty - by) * 0.15
        c.moveTo(mx + nx * s, my + ny * s)
        c.quadraticCurveTo(tx + nx * 0.2, ty + ny * 0.2, bx + (tx - bx) * 0.85, by + (ty - by) * 0.85)
        c.quadraticCurveTo(tx - nx * 0.2, ty - ny * 0.2, mx - nx * s, my - ny * s)
        c.closePath()
      }
      solid(ctx, inner, q.earInner, { x: (bx + tx) / 2, y: (by + ty) / 2, r: len * 0.45, ink: 0, flat: true })
    }
    ctx.restore()
  }
}

// ------------------------------------------------------------ animals

function stripes(ctx: Ctx, color: string, y0: number, y1: number, width = 7, curve = 10): void {
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  for (let y = y0; y < y1; y += width * 2.6) {
    ctx.lineWidth = width
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(CX + side * 60, y + curve)
      ctx.quadraticCurveTo(CX + side * 30, y - curve * 0.2, CX + side * 8, y + 2)
      ctx.stroke()
    }
  }
}

export const cat: CharacterArt = {
  id: 'cat',
  glow: 0xffa94d,
  paint(ctx, o) {
    paintQuad(
      ctx,
      {
        fur: 0xf08a35,
        cream: 0xfff0dc,
        rim: 0xffd29a,
        ears: 'pointy',
        earInner: 0xff9fb2,
        tail: [
          [128, 176, 9],
          [150, 196, 8.5],
          [176, 190, 8],
          [186, 166, 7],
          [176, 150, 6],
        ],
        tailStripe: [9, 0xb85a12],
        iris: ['#e6ff9a', '#7fc31c', '#2c5a06'],
        pupil: 'slit',
        whiskers: true,
        bodyMarks: (c) => stripes(c, 'rgba(150,62,6,0.55)', 96, 190, 6, 12),
        headMarks: (c) => {
          c.strokeStyle = 'rgba(150,62,6,0.55)'
          c.lineWidth = 5
          c.lineCap = 'round'
          for (const dx of [-12, 0, 12]) {
            c.beginPath()
            c.moveTo(CX + dx, 108)
            c.lineTo(CX + dx * 0.7, 88)
            c.stroke()
          }
        },
      },
      o,
    )
  },
}

export const fox: CharacterArt = {
  id: 'fox',
  glow: 0xff7a1f,
  paint(ctx, o) {
    paintQuad(
      ctx,
      {
        fur: 0xf2661c,
        cream: 0xfff6ea,
        rim: 0xffc27a,
        ears: 'tall',
        earInner: 0x3a1a12,
        tail: [
          [120, 178, 13],
          [146, 198, 17],
          [176, 196, 18],
          [194, 172, 15],
          [196, 148, 9],
        ],
        tailTip: 0xfff6ea,
        iris: ['#fff3a0', '#f0a400', '#7a3c00'],
        pupil: 'slit',
        whiskers: true,
        headRx: 48,
        bodyRy: 50,
        pawColor: 0x2c1a16,
        headMarks: (c) => {
          // White cheek ruff.
          for (const side of [-1, 1]) {
            c.fillStyle = 'rgba(255,246,234,0.9)'
            c.beginPath()
            c.ellipse(CX + side * 34, 56, 16, 22, side * 0.5, 0, TAU)
            c.fill()
          }
        },
        bodyMarks: (c) => {
          const g = c.createLinearGradient(CX, 90, CX, 120)
          g.addColorStop(0, 'rgba(255,246,234,0.85)')
          g.addColorStop(1, 'rgba(255,246,234,0)')
          c.fillStyle = g
          c.beginPath()
          c.ellipse(CX, 100, 26, 20, 0, 0, TAU)
          c.fill()
        },
      },
      o,
    )
  },
}

export const kitsune: CharacterArt = {
  id: 'kitsune',
  glow: 0xff9a3c,
  aura: true,
  paint(ctx, o) {
    aura(ctx, 0xff7a2a, 0.45)
    const tails = (c: Ctx) => {
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * 0.02 + (i / 8) * Math.PI * 0.96
        const reach = i % 2 ? 84 : 98
        tube(
          c,
          [
            [CX + Math.cos(a) * 18, 158 + Math.sin(a) * 8, 7],
            [CX + Math.cos(a) * reach * 0.45, 150 + Math.sin(a) * reach * 0.42, 15],
            [CX + Math.cos(a) * reach * 0.8, 146 + Math.sin(a) * reach * 0.62, 13],
            [CX + Math.cos(a) * reach, 140 + Math.sin(a) * reach * 0.7, 3],
          ],
          0xfff4e6,
          { tipColor: 0xff7a1f, ink: 0.4 },
        )
      }
    }
    paintQuad(
      ctx,
      {
        fur: 0xfff3e6,
        cream: 0xffffff,
        rim: 0xffb060,
        ears: 'tall',
        earInner: 0xff5a3a,
        tail: [],
        behind: tails,
        iris: ['#fff3b0', '#ff7a1a', '#8a1a00'],
        pupil: 'slit',
        glowEyes: '#ff8a2a',
        whiskers: true,
        headRx: 48,
        pawColor: 0xffe2c8,
        headMarks: (c) => {
          // Red spirit markings.
          c.strokeStyle = 'rgba(230,40,30,0.85)'
          c.lineWidth = 3.5
          c.lineCap = 'round'
          for (const side of [-1, 1]) {
            c.beginPath()
            c.moveTo(CX + side * 18, 84)
            c.quadraticCurveTo(CX + side * 30, 92, CX + side * 44, 86)
            c.stroke()
          }
          c.fillStyle = 'rgba(230,40,30,0.9)'
          c.beginPath()
          c.ellipse(CX, 96, 4, 7, 0, 0, TAU)
          c.fill()
        },
      },
      o,
    )
    // Fox-fire wisps.
    for (const [x, y, r] of [
      [36, 52, 9],
      [186, 70, 8],
      [24, 140, 7],
    ] as const) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2)
      g.addColorStop(0, 'rgba(255,255,255,0.95)')
      g.addColorStop(0.3, 'rgba(120,220,255,0.75)')
      g.addColorStop(1, 'rgba(60,120,255,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, r * 2, 0, TAU)
      ctx.fill()
    }
    sparkle(ctx, 178, 28, 7)
  },
}

export const lion: CharacterArt = {
  id: 'lion',
  glow: 0xffb02e,
  paint(ctx, o) {
    paintQuad(
      ctx,
      {
        fur: 0xe7a64a,
        cream: 0xfff0d0,
        rim: 0xffe0a0,
        ears: 'round',
        earInner: 0x8a4a1a,
        tail: [
          [122, 180, 7],
          [140, 200, 6],
          [168, 202, 5],
          [182, 186, 5],
        ],
        iris: ['#ffe9a0', '#d98a10', '#5a2a00'],
        whiskers: true,
        headRx: 44,
        headRy: 40,
        fluff: 4,
        behind: (c) => {
          // Tail tuft.
          tube(c, [[186, 182, 11], [190, 172, 8]], 0x7a3a10)
        },
        crown: (c) => {
          // Mane: layered locks around the head, darkest at the back.
          const locks = 26
          for (let layer = 0; layer < 2; layer++) {
            for (let i = 0; i < locks; i++) {
              const a = -Math.PI * 0.22 + (i / (locks - 1)) * Math.PI * 1.44
              const r0 = layer ? 40 : 46
              const x = CX + Math.cos(a) * r0 * 1.15
              const y = 70 + Math.sin(a) * r0
              const col = layer ? 0xc0601a : 0x8a3a10
              c.save()
              c.translate(x, y)
              c.rotate(a - Math.PI / 2)
              solid(c, ellipse(0, 6, 9, 17), col, { x: 0, y: 6, r: 17, rim: 0xffc070, ink: 0.35, inkWidth: 1.5 })
              c.restore()
            }
          }
          // Re-draw the face over the mane.
          solid(c, ellipse(CX, 66, 42, 38), 0xe7a64a, {
            x: CX,
            y: 66,
            r: 42,
            rim: 0xffe0a0,
            texture: () => {
              furTexture(c, CX, 66, 42, 0xe7a64a, 33, 200)
              const m = c.createRadialGradient(CX, 40, 4, CX, 44, 34)
              m.addColorStop(0, '#fff6e0')
              m.addColorStop(1, 'rgba(255,240,208,0)')
              c.fillStyle = m
              c.fillRect(CX - 40, 10, 80, 70)
            },
          })
        },
        extra: (c) => {
          gloss(c, CX - 18, 50, 8, 4, -0.5, 0.4)
        },
      },
      o,
    )
  },
}

export const panda: CharacterArt = {
  id: 'panda',
  glow: 0xbfe8ff,
  paint(ctx, o) {
    const black = 0x23232b
    paintQuad(
      ctx,
      {
        fur: 0xf1f3f6,
        cream: 0xffffff,
        rim: 0xbfe8ff,
        ears: 'round',
        earColor: black,
        earInner: 0x3a3a46,
        tail: [],
        iris: ['#8a6a4a', '#3a2614', '#120a04'],
        pawColor: black,
        eyeR: 11,
        bodyMarks: (c) => {
          // Black shoulder band.
          c.fillStyle = shade(black, 0)
          c.beginPath()
          c.ellipse(CX, 100, 60, 20, 0, 0, TAU)
          c.fill()
        },
        headMarks: (c) => {
          for (const side of [-1, 1]) {
            c.fillStyle = shade(black, 0.05)
            c.beginPath()
            c.ellipse(CX + side * 30, 72, 17, 21, side * -0.6, 0, TAU)
            c.fill()
          }
        },
        extra: (c, po) => {
          // Bamboo sprig on the back.
          if (po.blink) return
          c.save()
          c.strokeStyle = '#5fbf3a'
          c.lineWidth = 3
          c.beginPath()
          c.moveTo(150, 170)
          c.quadraticCurveTo(170, 150, 178, 128)
          c.stroke()
          c.fillStyle = '#7ad84a'
          for (const [x, y, a] of [
            [176, 134, -0.6],
            [168, 148, 0.5],
          ]) {
            c.beginPath()
            c.ellipse(x, y, 10, 4, a, 0, TAU)
            c.fill()
          }
          c.restore()
        },
      },
      o,
    )
  },
}

export const bunny: CharacterArt = {
  id: 'bunny',
  glow: 0xffb3d1,
  paint(ctx, o) {
    paintQuad(
      ctx,
      {
        fur: 0xf6eef2,
        cream: 0xffffff,
        rim: 0xffb3d1,
        ears: 'long',
        earInner: 0xffa6c4,
        tail: [[CX, 186, 13]],
        iris: ['#c9a2ff', '#7a3fd8', '#2a0a5a'],
        whiskers: true,
        lashes: true,
        bodyRx: 46,
        headRx: 44,
        headRy: 42,
      },
      o,
    )
  },
}

export const sphinx: CharacterArt = {
  id: 'sphinx',
  glow: 0xf2d28a,
  aura: true,
  paint(ctx, o) {
    aura(ctx, 0x3fa0ff, 0.3)
    const skin = 0xd9b89a
    paintQuad(
      ctx,
      {
        fur: skin,
        cream: 0xf0d8c4,
        rim: 0x7fc8ff,
        ears: 'tall',
        earInner: 0xf29a9a,
        fluff: 0,
        tail: [
          [126, 178, 6],
          [150, 198, 5],
          [178, 196, 4.5],
          [192, 176, 4],
        ],
        iris: ['#c9fbff', '#1fb7d6', '#05405a'],
        pupil: 'slit',
        glowEyes: '#5fe0ff',
        headRx: 46,
        headRy: 42,
        bodyRx: 46,
        bodyMarks: (c) => {
          // Skin folds.
          c.strokeStyle = 'rgba(120,70,50,0.35)'
          c.lineWidth = 2
          for (const y of [104, 112]) {
            c.beginPath()
            c.moveTo(CX - 26, y)
            c.quadraticCurveTo(CX, y + 6, CX + 26, y)
            c.stroke()
          }
        },
        crown: (c) => {
          // Golden usekh collar with lapis beads.
          c.save()
          for (let ring = 0; ring < 3; ring++) {
            c.strokeStyle = ring === 1 ? '#1f4fb8' : '#f2b52a'
            c.lineWidth = 5
            c.beginPath()
            c.ellipse(CX, 104, 40 + ring * 5, 14 + ring * 4, 0, Math.PI * 0.05, Math.PI * 0.95)
            c.stroke()
          }
          c.restore()
          // Gold forehead band (scarab).
          solid(c, ellipse(CX, 86, 9, 7), 0xf2b52a, { x: CX, y: 86, r: 9, rim: 0xfff0a0, ink: 0.6, inkWidth: 1.5 })
        },
        extra: (c) => {
          // Gold hoop earrings.
          for (const side of [-1, 1]) {
            c.strokeStyle = '#f2c94a'
            c.lineWidth = 2.5
            c.beginPath()
            c.arc(CX + side * 56, 112, 5, 0, TAU)
            c.stroke()
          }
          sparkle(c, CX + 58, 112, 5, '#fff3b0')
        },
      },
      o,
    )
  },
}

export const anubis: CharacterArt = {
  id: 'anubis',
  glow: 0xffd24a,
  aura: true,
  paint(ctx, o) {
    aura(ctx, 0xffc040, 0.35)
    const black = 0x1d1b26
    paintQuad(
      ctx,
      {
        fur: black,
        cream: 0x3a3646,
        rim: 0xffd24a,
        ears: 'tall',
        earLen: 58,
        earInner: 0xf2b52a,
        fluff: 0,
        tail: [
          [120, 180, 7],
          [134, 200, 7],
          [160, 206, 6],
        ],
        iris: ['#fff6c0', '#ffc21a', '#a85a00'],
        glowEyes: '#ffcf40',
        headRx: 40,
        headRy: 44,
        bodyRx: 46,
        bodyMarks: (c) => {
          // Gold and lapis striped collar.
          for (let i = 0; i < 4; i++) {
            c.strokeStyle = i % 2 ? '#2456c8' : '#f2b52a'
            c.lineWidth = 6
            c.beginPath()
            c.ellipse(CX, 92, 46 - i * 2, 18 + i * 6, 0, Math.PI * 0.08, Math.PI * 0.92)
            c.stroke()
          }
        },
        headMarks: (c) => {
          c.strokeStyle = 'rgba(242,181,42,0.9)'
          c.lineWidth = 2.5
          for (const side of [-1, 1]) {
            c.beginPath()
            c.moveTo(CX + side * 20, 76)
            c.lineTo(CX + side * 40, 72)
            c.lineTo(CX + side * 36, 80)
            c.stroke()
          }
        },
        extra: (c) => {
          // Ankh on the back.
          c.save()
          c.translate(CX, 178)
          c.strokeStyle = '#f2b52a'
          c.shadowColor = '#ffd24a'
          c.shadowBlur = 8
          c.lineWidth = 4
          c.beginPath()
          c.ellipse(0, -10, 6, 8, 0, 0, TAU)
          c.moveTo(0, -2)
          c.lineTo(0, 14)
          c.moveTo(-9, 2)
          c.lineTo(9, 2)
          c.stroke()
          c.restore()
        },
      },
      o,
    )
  },
}

export const unicorn: CharacterArt = {
  id: 'unicorn',
  glow: 0xf3b8ff,
  aura: true,
  paint(ctx, o) {
    aura(ctx, 0xf3b8ff, 0.35)
    const mane = [0xff6fae, 0xffb84d, 0xfff36b, 0x6be0a0, 0x6bb8ff, 0xb48cff]
    paintQuad(
      ctx,
      {
        fur: 0xfbf7ff,
        cream: 0xffffff,
        rim: 0xd8a8ff,
        ears: 'pointy',
        earInner: 0xffc6e0,
        fluff: 0,
        tail: [],
        behind: (c) => {
          mane.forEach((col, i) => {
            const dx = (i - 2.5) * 6
            tube(
              c,
              [
                [CX + dx * 0.5, 176, 6],
                [CX + dx + 10, 196, 6],
                [CX + dx * 1.6 + 30, 206, 4],
              ],
              col,
              { ink: 0.3 },
            )
          })
        },
        iris: ['#ffd6f5', '#d84ad8', '#4a0a5a'],
        lashes: true,
        headRx: 42,
        headRy: 46,
        bodyRx: 46,
        pawColor: 0xe8d8ff,
        crown: (c) => {
          // Rainbow mane flowing from the forelock down the neck.
          mane.forEach((col, i) => {
            const dx = (i - 2.5) * 5
            tube(
              c,
              [
                [CX + dx * 0.4, 84, 5],
                [CX + dx + (i % 2 ? 8 : -8), 102, 8],
                [CX + dx * 1.4 + (i % 2 ? -6 : 6), 122, 7],
                [CX + dx * 2, 138, 3],
              ],
              col,
              { ink: 0.25 },
            )
          })
          // Golden spiral horn, seen from above pointing forward.
          c.save()
          const hx = CX
          const hy = 58
          c.shadowColor = '#fff0a0'
          c.shadowBlur = 10
          const g = c.createLinearGradient(hx - 8, hy, hx + 8, hy)
          g.addColorStop(0, '#fff6c8')
          g.addColorStop(0.5, '#f2c94a')
          g.addColorStop(1, '#a8740a')
          c.fillStyle = g
          c.beginPath()
          c.moveTo(hx - 9, hy + 18)
          c.lineTo(hx, hy - 36)
          c.lineTo(hx + 9, hy + 18)
          c.closePath()
          c.fill()
          c.shadowBlur = 0
          c.strokeStyle = 'rgba(120,70,0,0.7)'
          c.lineWidth = 1.6
          for (let i = 0; i < 5; i++) {
            const y = hy + 12 - i * 9
            const w = 8 - i * 1.4
            c.beginPath()
            c.moveTo(hx - w, y + 3)
            c.lineTo(hx + w, y - 2)
            c.stroke()
          }
          c.restore()
        },
        extra: (c) => {
          sparkle(c, 40, 40, 7, '#ffe0ff')
          sparkle(c, 184, 120, 6, '#e0f0ff')
        },
      },
      o,
    )
  },
}

export { BACK }
