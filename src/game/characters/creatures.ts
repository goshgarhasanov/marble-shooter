/**
 * Non-furry shooters: birds, reptiles, sea life, an insect and a machine.
 * Same contract as mammals.ts (see kit.ts): faces up, mouth at (110, 36),
 * the next marble rides at (110, 152).
 */
import {
  aura,
  blobPath,
  CX,
  contactShadow,
  ellipse,
  eye,
  gloss,
  GOLD,
  jewel,
  metal,
  mouth,
  rgba,
  rng,
  saddle,
  sampleCurve,
  scales,
  shade,
  solid,
  sparkle,
  symBlob,
  TAU,
  tube,
  withClip,
  type CharacterArt,
  type Ctx,
} from './kit'

// ------------------------------------------------------------ feathers

/** Rows of scalloped feathers inside the current clip. */
function feathers(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, s: number, color: number, alpha = 0.6): void {
  let row = 0
  for (let y = y0; y < y1; y += s * 0.55, row++) {
    for (let x = x0 + (row % 2 ? s * 0.5 : 0); x < x1; x += s) {
      const g = ctx.createLinearGradient(x, y - s * 0.4, x, y + s * 0.5)
      g.addColorStop(0, shade(color, 0.35, alpha))
      g.addColorStop(1, shade(color, -0.45, alpha))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(x - s * 0.5, y - s * 0.2)
      ctx.quadraticCurveTo(x - s * 0.5, y + s * 0.5, x, y + s * 0.55)
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.5, x + s * 0.5, y - s * 0.2)
      ctx.fill()
      ctx.strokeStyle = shade(color, -0.6, alpha * 0.7)
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
}

/** One long feather (wings, tails) from base to tip. */
function plume(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, w: number, from: number, to: number): void {
  const ang = Math.atan2(y1 - y0, x1 - x0)
  const len = Math.hypot(x1 - x0, y1 - y0)
  ctx.save()
  ctx.translate(x0, y0)
  ctx.rotate(ang)
  const g = ctx.createLinearGradient(0, 0, len, 0)
  g.addColorStop(0, shade(from, 0.1))
  g.addColorStop(1, shade(to, 0.2))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(0, -w * 0.4)
  ctx.quadraticCurveTo(len * 0.6, -w, len, 0)
  ctx.quadraticCurveTo(len * 0.6, w, 0, w * 0.4)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(10,6,14,0.5)'
  ctx.lineWidth = 1.6
  ctx.stroke()
  // Shaft and light.
  ctx.strokeStyle = shade(to, 0.6, 0.7)
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(2, 0)
  ctx.lineTo(len * 0.92, 0)
  ctx.stroke()
  const hl = ctx.createLinearGradient(0, -w, 0, w)
  hl.addColorStop(0, 'rgba(255,255,255,0.35)')
  hl.addColorStop(0.5, 'rgba(255,255,255,0)')
  ctx.fillStyle = hl
  ctx.beginPath()
  ctx.moveTo(0, -w * 0.4)
  ctx.quadraticCurveTo(len * 0.6, -w, len, 0)
  ctx.lineTo(0, 0)
  ctx.fill()
  ctx.restore()
}

function beakEyes(ctx: Ctx, blink: boolean, lid: number, iris: [string, string, string], r = 16, y = 66, dx = 32, glow?: string): void {
  for (const side of [-1, 1]) {
    eye(ctx, CX + side * dx, y, r, { iris, lid, blink, look: [side * -0.05, -0.1], glow, irisR: 0.78 })
  }
}

// ------------------------------------------------------------ birds

export const owl: CharacterArt = {
  id: 'owl',
  glow: 0xc9935a,
  paint(ctx, o) {
    const brown = 0x9a6a3e
    const cream = 0xf3dfbf
    contactShadow(ctx, CX, 124, 74, 86)
    // Tail feathers.
    for (const dx of [-14, 0, 14]) plume(ctx, CX + dx * 0.4, 170, CX + dx, 206, 12, brown, 0x5a3a1e)
    // Folded wings along the sides.
    for (const side of [-1, 1]) {
      const wing = blobPath([
        [CX + side * 34, 92],
        [CX + side * 62, 120],
        [CX + side * 58, 172],
        [CX + side * 34, 192],
        [CX + side * 26, 150],
      ])
      solid(ctx, wing, 0x7a4e2a, {
        x: CX + side * 46,
        y: 140,
        r: 50,
        rim: 0xffcf8a,
        texture: () => {
          for (let i = 0; i < 6; i++) {
            ctx.strokeStyle = 'rgba(40,20,6,0.45)'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.moveTo(CX + side * 40, 120 + i * 12)
            ctx.quadraticCurveTo(CX + side * 56, 128 + i * 12, CX + side * 50, 140 + i * 12)
            ctx.stroke()
          }
          ctx.fillStyle = 'rgba(255,240,210,0.5)'
          for (let i = 0; i < 5; i++) {
            ctx.beginPath()
            ctx.ellipse(CX + side * 48, 112 + i * 14, 3, 2, 0, 0, TAU)
            ctx.fill()
          }
        },
      })
    }
    // Body.
    const body = ellipse(CX, 130, 46, 56)
    solid(ctx, body, brown, {
      x: CX,
      y: 130,
      r: 56,
      rim: 0xffcf8a,
      texture: () => feathers(ctx, CX - 50, 84, CX + 50, 190, 14, 0x8a5c34, 0.7),
    })
    saddle(ctx, brown)
    // Round head with the facial disc.
    const head = ellipse(CX, 66, 52, 46)
    solid(ctx, head, brown, {
      x: CX,
      y: 66,
      r: 52,
      rim: 0xffcf8a,
      texture: () => {
        feathers(ctx, CX - 54, 22, CX + 54, 112, 10, 0x8a5c34, 0.5)
        for (const side of [-1, 1]) {
          const g = ctx.createRadialGradient(CX + side * 30, 64, 4, CX + side * 30, 64, 28)
          g.addColorStop(0, shade(cream, 0.2))
          g.addColorStop(0.75, shade(cream, -0.05))
          g.addColorStop(1, rgba(cream, 0))
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(CX + side * 30, 64, 28, 0, TAU)
          ctx.fill()
        }
      },
    })
    // Ear tufts.
    for (const side of [-1, 1]) {
      plume(ctx, CX + side * 30, 96, CX + side * 66, 104, 10, 0x6a4424, 0x3a2410)
    }
    // Brows framing the eyes.
    ctx.strokeStyle = 'rgba(60,32,10,0.8)'
    ctx.lineWidth = 3
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(CX + side * 30, 66, 23, side > 0 ? Math.PI * 1.05 : -0.05, side > 0 ? Math.PI * 1.95 : Math.PI * -0.95, side < 0)
      ctx.stroke()
    }
    mouth(ctx, 12, 10, 36, '#2a1a10')
    // Hooked beak tip below the marble.
    solid(ctx, symBlob([[0, 46], [7, 52], [0, 64]]), 0xf2b24a, { x: CX, y: 54, r: 9, ink: 0.6, inkWidth: 1.6 })
    beakEyes(ctx, o.blink, brown, ['#fff3a0', '#ff9a00', '#8a3a00'], 18, 66, 30)
  },
}

export const penguin: CharacterArt = {
  id: 'penguin',
  glow: 0x5ab8ff,
  paint(ctx, o) {
    const ink = 0x1f2a3c
    contactShadow(ctx, CX, 124, 70, 86)
    // Feet.
    for (const side of [-1, 1]) {
      solid(ctx, symBlob([[0, 180], [12, 186], [10, 200], [0, 196]], CX + side * 22), 0xff9a1f, {
        x: CX + side * 22,
        y: 190,
        r: 14,
        rim: 0xffe0a0,
      })
    }
    // Flippers.
    for (const side of [-1, 1]) {
      const flip = blobPath([
        [CX + side * 40, 96],
        [CX + side * 68, 132],
        [CX + side * 66, 168],
        [CX + side * 50, 150],
        [CX + side * 38, 120],
      ])
      solid(ctx, flip, ink, { x: CX + side * 52, y: 132, r: 40, rim: 0x8ad0ff })
    }
    // Body: black back with a white front bib wrapping round the head.
    solid(ctx, ellipse(CX, 128, 50, 62), ink, {
      x: CX,
      y: 128,
      r: 62,
      rim: 0x8ad0ff,
      texture: () => {
        ctx.fillStyle = 'rgba(255,255,255,0.08)'
        for (let i = 0; i < 40; i++) {
          const r = rng(i + 4)
          ctx.beginPath()
          ctx.arc(CX - 40 + r() * 80, 90 + r() * 90, 1.4, 0, TAU)
          ctx.fill()
        }
      },
    })
    saddle(ctx, ink)
    // Little scarf.
    solid(ctx, ellipse(CX, 104, 44, 11), 0xe23b4e, { x: CX, y: 104, r: 40, rim: 0xffb0b8, ink: 0.5, inkWidth: 2 })
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'
    ctx.lineWidth = 2
    for (const dx of [-24, -8, 8, 24]) {
      ctx.beginPath()
      ctx.moveTo(CX + dx, 95)
      ctx.lineTo(CX + dx + 4, 113)
      ctx.stroke()
    }
    solid(ctx, ellipse(CX, 66, 48, 44), ink, {
      x: CX,
      y: 66,
      r: 48,
      rim: 0x8ad0ff,
      texture: () => {
        // White face mask.
        const g = ctx.createRadialGradient(CX - 8, 44, 4, CX, 50, 42)
        g.addColorStop(0, '#ffffff')
        g.addColorStop(0.8, '#e6eef8')
        g.addColorStop(1, 'rgba(230,238,248,0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.ellipse(CX, 52, 40, 34, 0, 0, TAU)
        ctx.fill()
        // Yellow cheek patches.
        for (const side of [-1, 1]) {
          ctx.fillStyle = 'rgba(255,200,60,0.85)'
          ctx.beginPath()
          ctx.ellipse(CX + side * 40, 76, 8, 14, side * 0.4, 0, TAU)
          ctx.fill()
        }
      },
    })
    mouth(ctx, 16, 11, 34, '#2a1a10')
    beakEyes(ctx, o.blink, ink, ['#a8d8ff', '#2a6ab8', '#0a1a3a'], 13, 66, 28)
    // Rosy cheeks.
    for (const side of [-1, 1]) {
      ctx.fillStyle = 'rgba(255,120,150,0.35)'
      ctx.beginPath()
      ctx.ellipse(CX + side * 30, 86, 9, 5, 0, 0, TAU)
      ctx.fill()
    }
  },
}

export const phoenix: CharacterArt = {
  id: 'phoenix',
  glow: 0xff5a1f,
  aura: true,
  paint(ctx, o) {
    aura(ctx, 0xff6a1a, 0.55)
    // Tail plumes streaming back.
    const tails: Array<[number, number]> = [
      [-40, 214],
      [-20, 218],
      [0, 220],
      [20, 218],
      [40, 214],
    ]
    for (const [dx, y] of tails) plume(ctx, CX + dx * 0.2, 160, CX + dx, y, 14, 0xff3a1a, 0xffe14a)
    for (const [dx, y] of tails) {
      const g = ctx.createRadialGradient(CX + dx, y - 10, 0, CX + dx, y - 10, 9)
      g.addColorStop(0, '#fff8c0')
      g.addColorStop(0.5, '#ff9a1a')
      g.addColorStop(1, 'rgba(255,60,0,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(CX + dx, y - 10, 9, 0, TAU)
      ctx.fill()
    }
    // Wings spread wide: layered flame feathers.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const a = -0.55 + i * 0.22
        const len = 74 - Math.abs(i - 2) * 5
        const x0 = CX + side * 34
        const y0 = 112 + i * 4
        plume(ctx, x0, y0, x0 + side * Math.cos(a) * len, y0 + Math.sin(a) * len, 16, 0xc41a0a, i < 3 ? 0xffd24a : 0xff7a1a)
      }
      for (let i = 0; i < 5; i++) {
        const a = -0.35 + i * 0.22
        const x0 = CX + side * 30
        const y0 = 112 + i * 4
        plume(ctx, x0, y0, x0 + side * Math.cos(a) * 44, y0 + Math.sin(a) * 44, 13, 0xff3a1a, 0xffb02e)
      }
    }
    // Body.
    solid(ctx, ellipse(CX, 128, 38, 52), 0xff4a1a, {
      x: CX,
      y: 128,
      r: 52,
      rim: 0xffe14a,
      rimAlpha: 0.8,
      texture: () => feathers(ctx, CX - 40, 86, CX + 40, 186, 12, 0xffa02a, 0.65),
    })
    saddle(ctx, 0xff4a1a)
    // Head.
    solid(ctx, ellipse(CX, 66, 40, 38), 0xff5a1a, {
      x: CX,
      y: 66,
      r: 40,
      rim: 0xffe14a,
      rimAlpha: 0.8,
      texture: () => feathers(ctx, CX - 40, 30, CX + 40, 104, 9, 0xffc040, 0.55),
    })
    // Crest of flame feathers.
    for (const dx of [-14, 0, 14]) plume(ctx, CX + dx * 0.4, 88, CX + dx * 2, 116, 7, 0xff7a1a, 0xffd24a)
    mouth(ctx, 13, 10, 36, '#3a1004')
    solid(ctx, symBlob([[0, 44], [7, 50], [0, 60]]), 0xffd24a, { x: CX, y: 52, r: 8, ink: 0.6, inkWidth: 1.4 })
    beakEyes(ctx, o.blink, 0xff5a1a, ['#ffffff', '#ffe14a', '#ff5a00'], 13, 68, 28, '#ffd24a')
    // Embers.
    const r = rng(9)
    for (let i = 0; i < 14; i++) {
      const x = 20 + r() * 180
      const y = 10 + r() * 200
      const g = ctx.createRadialGradient(x, y, 0, x, y, 4)
      g.addColorStop(0, '#fff6c0')
      g.addColorStop(1, 'rgba(255,90,0,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, 4, 0, TAU)
      ctx.fill()
    }
    sparkle(ctx, 40, 30, 7, '#fff3b0')
  },
}

// ------------------------------------------------------------ reptiles

export const turtle: CharacterArt = {
  id: 'turtle',
  glow: 0x46b37a,
  paint(ctx, o) {
    const skin = 0x7cc46a
    const shell = 0x3f8a4a
    contactShadow(ctx, CX, 126, 76, 82)
    // Flippers and tail.
    for (const side of [-1, 1]) {
      solid(ctx, ellipse(CX + side * 58, 96, 22, 12, side * -0.6), skin, { x: CX + side * 58, y: 96, r: 22, rim: 0xd8ffb0 })
      solid(ctx, ellipse(CX + side * 52, 172, 18, 11, side * 0.6), skin, { x: CX + side * 52, y: 172, r: 18, rim: 0xd8ffb0 })
    }
    solid(ctx, symBlob([[0, 186], [8, 192], [0, 210]]), skin, { x: CX, y: 196, r: 12, rim: 0xd8ffb0 })
    // Head and neck.
    solid(ctx, ellipse(CX, 62, 38, 34), skin, {
      x: CX,
      y: 62,
      r: 38,
      rim: 0xd8ffb0,
      texture: () => {
        ctx.fillStyle = 'rgba(40,90,30,0.35)'
        for (const [x, y, r] of [
          [CX - 20, 80, 5],
          [CX + 18, 84, 4],
          [CX - 4, 88, 3],
        ]) {
          ctx.beginPath()
          ctx.arc(x, y, r, 0, TAU)
          ctx.fill()
        }
      },
    })
    mouth(ctx, 18, 10, 36, '#2a1a10')
    for (const side of [-1, 1]) {
      eye(ctx, CX + side * 26, 62, 11, { iris: ['#fff2a0', '#b8862a', '#3a2a06'], lid: skin, blink: o.blink, look: [0, -0.1] })
    }
    // Shell: domed carapace with hexagonal scutes.
    const carapace = ellipse(CX, 132, 60, 62)
    solid(ctx, carapace, shell, {
      x: CX,
      y: 132,
      r: 62,
      rim: 0xbfff9a,
      inkWidth: 4,
      texture: () => {
        const scute = (x: number, y: number, r: number, c: number): void => {
          ctx.beginPath()
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU + Math.PI / 6
            ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.95)
          }
          ctx.closePath()
          const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, 2, x, y, r)
          g.addColorStop(0, shade(c, 0.45))
          g.addColorStop(0.7, shade(c, 0))
          g.addColorStop(1, shade(c, -0.4))
          ctx.fillStyle = g
          ctx.fill()
          ctx.strokeStyle = shade(0xe8d48a, -0.1, 0.9)
          ctx.lineWidth = 3
          ctx.stroke()
          ctx.strokeStyle = 'rgba(0,0,0,0.2)'
          ctx.lineWidth = 1
          for (let k = 1; k < 3; k++) {
            ctx.beginPath()
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * TAU + Math.PI / 6
              ctx.lineTo(x + Math.cos(a) * r * (1 - k * 0.25), y + Math.sin(a) * r * 0.95 * (1 - k * 0.25))
            }
            ctx.closePath()
            ctx.stroke()
          }
        }
        // Marginal ring.
        ctx.fillStyle = shade(0xb89a4a, -0.1)
        ctx.fillRect(0, 0, 220, 220)
        ctx.fillStyle = shade(shell, -0.1)
        ctx.beginPath()
        ctx.ellipse(CX, 132, 52, 54, 0, 0, TAU)
        ctx.fill()
        scute(CX, 104, 18, 0x5aa85a)
        scute(CX, 152, 18, 0x5aa85a)
        for (const side of [-1, 1]) {
          scute(CX + side * 32, 116, 17, 0x4a9a52)
          scute(CX + side * 32, 152, 17, 0x4a9a52)
        }
        scute(CX, 128, 14, 0x6ab85e)
      },
    })
    gloss(ctx, CX - 30, 100, 18, 9, -0.6, 0.6)
    saddle(ctx, shell, 15)
  },
}

export const chameleon: CharacterArt = {
  id: 'chameleon',
  glow: 0x5fe06a,
  paint(ctx, o) {
    const skin = 0x3fcf6a
    contactShadow(ctx, CX, 124, 70, 84)
    // Curled tail (spiral).
    const spiral: Array<[number, number, number]> = []
    for (let t = 0; t <= 1; t += 0.08) {
      const a = Math.PI * 0.5 + t * Math.PI * 3
      const rad = 30 * (1 - t) + 4
      spiral.push([CX + 26 + Math.cos(a) * rad - 26 * (1 - t) * 0, 182 + Math.sin(a) * rad * 0.8, 9 * (1 - t) + 2.5])
    }
    tube(ctx, [[CX, 168, 10], ...spiral], skin, { stripe: [10, 0xffd24a] })
    // Legs gripping.
    for (const side of [-1, 1]) {
      for (const y of [98, 160]) {
        tube(ctx, [[CX + side * 34, y, 7], [CX + side * 56, y + 6, 6], [CX + side * 62, y - 6, 5]], skin)
        ctx.fillStyle = shade(skin, -0.2)
        ctx.beginPath()
        ctx.arc(CX + side * 64, y - 8, 5, 0, TAU)
        ctx.fill()
      }
    }
    // Body with banded crest.
    const body = symBlob([
      [0, 88],
      [36, 100],
      [44, 132],
      [36, 166],
      [0, 178],
    ])
    solid(ctx, body, skin, {
      x: CX,
      y: 132,
      r: 52,
      rim: 0xfff36b,
      texture: () => {
        scales(ctx, CX - 50, 90, CX + 50, 180, 7, skin, 0.4)
        for (const y of [110, 134, 158]) {
          const g = ctx.createLinearGradient(CX - 44, y, CX + 44, y)
          g.addColorStop(0, 'rgba(255,210,60,0)')
          g.addColorStop(0.5, 'rgba(255,210,60,0.65)')
          g.addColorStop(1, 'rgba(255,210,60,0)')
          ctx.fillStyle = g
          ctx.fillRect(CX - 50, y - 5, 100, 10)
        }
        ctx.fillStyle = 'rgba(60,200,255,0.25)'
        ctx.fillRect(CX - 50, 90, 100, 90)
      },
    })
    // Dorsal ridge.
    for (let y = 92; y < 172; y += 8) {
      ctx.fillStyle = shade(skin, 0.3)
      ctx.beginPath()
      ctx.moveTo(CX - 4, y)
      ctx.lineTo(CX, y - 6)
      ctx.lineTo(CX + 4, y)
      ctx.fill()
    }
    saddle(ctx, skin)
    // Head with the casque.
    const head = symBlob([
      [0, 20],
      [24, 30],
      [40, 64],
      [26, 92],
      [0, 100],
    ])
    solid(ctx, head, skin, {
      x: CX,
      y: 62,
      r: 44,
      rim: 0xfff36b,
      texture: () => {
        scales(ctx, CX - 44, 24, CX + 44, 100, 6, skin, 0.35)
        const g = ctx.createLinearGradient(CX, 70, CX, 100)
        g.addColorStop(0, 'rgba(255,120,60,0)')
        g.addColorStop(1, 'rgba(255,120,60,0.5)')
        ctx.fillStyle = g
        ctx.fillRect(CX - 44, 70, 88, 30)
      },
    })
    mouth(ctx, 18, 10, 34, '#3a1020')
    // Turret eyes: scaly cones with a tiny pupil.
    for (const side of [-1, 1]) {
      const ex = CX + side * 34
      const ey = 64
      solid(ctx, ellipse(ex, ey, 17, 17), skin, {
        x: ex,
        y: ey,
        r: 17,
        rim: 0xfff36b,
        texture: () => {
          ctx.strokeStyle = 'rgba(20,80,30,0.45)'
          ctx.lineWidth = 1.5
          for (let k = 1; k < 4; k++) {
            ctx.beginPath()
            ctx.arc(ex, ey, 17 - k * 4, 0, TAU)
            ctx.stroke()
          }
        },
      })
      eye(ctx, ex + side * 2, ey - 2, 7, {
        iris: ['#ffffff', '#ffd24a', '#7a4a00'],
        lid: skin,
        blink: o.blink,
        look: [side * 0.2, -0.2],
        irisR: 0.85,
      })
    }
  },
}

export const cobra: CharacterArt = {
  id: 'cobra',
  glow: 0x2fd08a,
  paint(ctx, o) {
    const skin = 0x2fb878
    const belly = 0xf0e08a
    contactShadow(ctx, CX, 136, 72, 72)
    // Coils: two loops around the centre, back to front.
    const coil: Array<[number, number, number]> = []
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const a = Math.PI * 0.5 + t * Math.PI * 3.6
      const rad = 62 - t * 26
      coil.push([CX + Math.cos(a) * rad, 142 + Math.sin(a) * rad * 0.72, 12 + t * 3])
    }
    coil.push([CX, 116, 15])
    tube(ctx, coil, skin, { stripe: [14, 0x1f8a5a], rim: 0xbfffd0 })
    // Diamond pattern on the coils.
    const pts = sampleCurve(coil, 14)
    for (const [x, y] of pts) {
      ctx.fillStyle = 'rgba(255,240,140,0.55)'
      ctx.beginPath()
      ctx.moveTo(x, y - 4)
      ctx.lineTo(x + 3, y)
      ctx.lineTo(x, y + 4)
      ctx.lineTo(x - 3, y)
      ctx.fill()
    }
    saddle(ctx, skin, 14)
    // Hood flared around the head.
    const hood = symBlob([
      [0, 26],
      [34, 34],
      [56, 66],
      [48, 100],
      [20, 116],
      [0, 112],
    ])
    solid(ctx, hood, skin, {
      x: CX,
      y: 70,
      r: 58,
      rim: 0xbfffd0,
      texture: () => {
        scales(ctx, CX - 60, 30, CX + 60, 118, 8, skin, 0.45)
        // Banded chevrons down the hood.
        ctx.strokeStyle = 'rgba(255,236,140,0.55)'
        ctx.lineWidth = 3
        for (let y = 70; y < 118; y += 10) {
          ctx.beginPath()
          ctx.moveTo(CX - 46, y - 8)
          ctx.quadraticCurveTo(CX, y + 8, CX + 46, y - 8)
          ctx.stroke()
        }
      },
    })
    // Head.
    const head = symBlob([
      [0, 22],
      [22, 30],
      [30, 54],
      [20, 76],
      [0, 80],
    ])
    solid(ctx, head, 0x37c888, {
      x: CX,
      y: 52,
      r: 34,
      rim: 0xbfffd0,
      texture: () => scales(ctx, CX - 34, 24, CX + 34, 80, 7, 0x37c888, 0.4),
    })
    // Forked tongue peeking out on the blink frame (a lively tell).
    if (o.blink) {
      ctx.strokeStyle = '#e0244a'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(CX, 30)
      ctx.lineTo(CX, 12)
      ctx.lineTo(CX - 5, 4)
      ctx.moveTo(CX, 12)
      ctx.lineTo(CX + 5, 4)
      ctx.stroke()
    }
    mouth(ctx, 15, 9, 34, '#3a0a1a')
    for (const side of [-1, 1]) {
      eye(ctx, CX + side * 24, 60, 10, {
        iris: ['#fff8b0', '#ffc21a', '#6a3a00'],
        lid: skin,
        blink: o.blink,
        pupil: 'slit',
        full: true,
        squash: 0.8,
        rot: side * 0.3,
        glow: '#ffd24a',
      })
    }
    void belly
  },
}

export const sobek: CharacterArt = {
  id: 'sobek',
  glow: 0x44c08a,
  aura: true,
  paint(ctx, o) {
    aura(ctx, 0xffc040, 0.3)
    const skin = 0x3f8a5a
    contactShadow(ctx, CX, 126, 70, 90)
    // Tail, armoured with ridges.
    tube(ctx, [[CX, 170, 18], [CX + 14, 194, 13], [CX + 40, 206, 8], [CX + 66, 200, 3]], skin, { stripe: [8, 0x2f7048] })
    // Legs.
    for (const side of [-1, 1]) {
      for (const y of [96, 160]) {
        tube(ctx, [[CX + side * 36, y, 9], [CX + side * 58, y + 4, 8], [CX + side * 64, y - 8, 6]], skin)
      }
    }
    // Armoured body with osteoderm rows.
    solid(ctx, ellipse(CX, 130, 44, 52), skin, {
      x: CX,
      y: 130,
      r: 52,
      rim: 0xbfffa0,
      texture: () => {
        for (let y = 92; y < 178; y += 11) {
          for (const dx of [-26, -9, 9, 26]) {
            const g = ctx.createLinearGradient(CX + dx, y - 5, CX + dx, y + 5)
            g.addColorStop(0, shade(skin, 0.35))
            g.addColorStop(1, shade(skin, -0.4))
            ctx.fillStyle = g
            ctx.beginPath()
            ctx.ellipse(CX + dx, y, 7, 4.5, 0, 0, TAU)
            ctx.fill()
          }
        }
      },
    })
    saddle(ctx, skin)
    // Gold usekh collar.
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i === 1 ? '#2456c8' : '#f2b52a'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.ellipse(CX, 94, 40 - i * 2, 12 + i * 5, 0, Math.PI * 0.06, Math.PI * 0.94)
      ctx.stroke()
    }
    // Long snout, wide head.
    const head = symBlob([
      [0, 8],
      [16, 12],
      [22, 40],
      [36, 66],
      [36, 86],
      [0, 94],
    ])
    solid(ctx, head, skin, {
      x: CX,
      y: 56,
      r: 50,
      rim: 0xbfffa0,
      texture: () => scales(ctx, CX - 40, 10, CX + 40, 94, 7, skin, 0.4),
    })
    // Teeth along the jaw line.
    ctx.fillStyle = '#fffbe8'
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const y = 16 + i * 8
        const x = CX + side * (16 + i * 1.4)
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + side * 4, y + 3)
        ctx.lineTo(x, y + 6)
        ctx.fill()
      }
    }
    mouth(ctx, 14, 16, 36, '#3a0a1a')
    // Eye bumps with a gold sun disc between them.
    for (const side of [-1, 1]) {
      solid(ctx, ellipse(CX + side * 24, 72, 13, 12), skin, { x: CX + side * 24, y: 72, r: 13, rim: 0xbfffa0 })
      eye(ctx, CX + side * 24, 71, 9, {
        iris: ['#fffbc0', '#9ad82a', '#2a4a06'],
        lid: skin,
        blink: o.blink,
        pupil: 'slit',
        full: true,
        squash: 0.85,
      })
    }
    jewel(ctx, CX, 84, 8, 0xff4a1a)
    ctx.strokeStyle = '#f2b52a'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(CX, 84, 10, 0, TAU)
    ctx.stroke()
  },
}

export const dragon: CharacterArt = {
  id: 'dragon',
  glow: 0x35e08a,
  aura: true,
  paint(ctx, o) {
    aura(ctx, 0x35e08a, 0.45)
    const skin = 0x1fa86a
    const belly = 0xffd27a
    // Wings: membrane between finger bones.
    for (const side of [-1, 1]) {
      const sx = CX + side * 30
      const sy = 104
      const tips: Array<[number, number]> = [
        [CX + side * 104, 76],
        [CX + side * 108, 126],
        [CX + side * 92, 168],
        [CX + side * 62, 186],
      ]
      ctx.save()
      const mem = ctx.createLinearGradient(sx, sy, CX + side * 104, 150)
      mem.addColorStop(0, shade(0x1a7a5a, -0.1, 0.95))
      mem.addColorStop(1, shade(0x37d8a0, 0.1, 0.85))
      ctx.fillStyle = mem
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.lineTo(CX + side * 86, 66)
      ctx.lineTo(tips[0][0], tips[0][1])
      for (let i = 1; i < tips.length; i++) {
        const [px, py] = tips[i - 1]
        const [tx, ty] = tips[i]
        ctx.quadraticCurveTo((px + tx) / 2 - side * 14, (py + ty) / 2 - 6, tx, ty)
      }
      ctx.quadraticCurveTo(CX + side * 44, 172, sx, 150)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = 'rgba(10,6,14,0.6)'
      ctx.lineWidth = 2.5
      ctx.stroke()
      // Veins / glow from behind.
      ctx.globalCompositeOperation = 'lighter'
      const glow = ctx.createRadialGradient(CX + side * 70, 120, 4, CX + side * 70, 120, 60)
      glow.addColorStop(0, 'rgba(120,255,190,0.35)')
      glow.addColorStop(1, 'rgba(120,255,190,0)')
      ctx.fillStyle = glow
      ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
      ctx.restore()
      tube(ctx, [[sx, sy, 6], [CX + side * 86, 66, 4.5], tips[0].concat(2) as [number, number, number]], skin)
      for (const tip of tips.slice(1)) {
        tube(ctx, [[CX + side * 86, 68, 3.5], [tip[0], tip[1], 1.5]], skin, { ink: 0.45 })
      }
      // Wing claw.
      ctx.fillStyle = '#f6f0dc'
      ctx.beginPath()
      ctx.moveTo(CX + side * 86, 62)
      ctx.lineTo(CX + side * 90, 50)
      ctx.lineTo(CX + side * 92, 64)
      ctx.fill()
    }
    // Tail with a spade.
    tube(ctx, [[CX, 160, 14], [CX - 12, 186, 11], [CX + 10, 206, 7], [CX + 36, 208, 4]], skin, { rim: 0x9affd0 })
    solid(ctx, symBlob([[0, 196], [12, 206], [0, 222]], CX + 40), skin, { x: CX + 40, y: 208, r: 12, rim: 0x9affd0 })
    // Body.
    solid(ctx, ellipse(CX, 130, 40, 50), skin, {
      x: CX,
      y: 130,
      r: 50,
      rim: 0x9affd0,
      texture: () => scales(ctx, CX - 44, 82, CX + 44, 182, 9, skin, 0.55),
    })
    // Spine plates.
    for (let y = 92; y < 176; y += 11) {
      solid(ctx, symBlob([[0, y - 8], [5, y + 2], [0, y + 5]]), 0xffb02e, { x: CX, y, r: 8, ink: 0.5, inkWidth: 1.4 })
    }
    saddle(ctx, skin, 15)
    // Head.
    const head = symBlob([
      [0, 16],
      [20, 20],
      [34, 48],
      [38, 74],
      [24, 94],
      [0, 98],
    ])
    solid(ctx, head, skin, {
      x: CX,
      y: 58,
      r: 46,
      rim: 0x9affd0,
      texture: () => {
        scales(ctx, CX - 40, 18, CX + 40, 100, 7, skin, 0.5)
        const g = ctx.createRadialGradient(CX, 30, 2, CX, 34, 26)
        g.addColorStop(0, rgba(belly, 0.7))
        g.addColorStop(1, rgba(belly, 0))
        ctx.fillStyle = g
        ctx.fillRect(CX - 30, 10, 60, 50)
      },
    })
    // Horns swept back.
    for (const side of [-1, 1]) {
      tube(ctx, [[CX + side * 24, 86, 6], [CX + side * 42, 98, 4.5], [CX + side * 62, 104, 1.5]], 0x6a5a48, { ink: 0.6, tipColor: 0xd8c8a0 })
      tube(ctx, [[CX + side * 34, 70, 3.5], [CX + side * 54, 72, 1.2]], 0x6a5a48, { ink: 0.5, tipColor: 0xd8c8a0 })
    }
    // Smoke curling from the nostrils on the blink frame.
    mouth(ctx, 16, 12, 34, '#3a0a04')
    // Inner fire.
    const fire = ctx.createRadialGradient(CX, 36, 0, CX, 36, 16)
    fire.addColorStop(0, 'rgba(255,240,160,0.9)')
    fire.addColorStop(1, 'rgba(255,90,0,0)')
    ctx.fillStyle = fire
    ctx.beginPath()
    ctx.arc(CX, 36, 16, 0, TAU)
    ctx.fill()
    for (const side of [-1, 1]) {
      eye(ctx, CX + side * 26, 66, 11, {
        iris: ['#fffbd0', '#ffb01a', '#a83a00'],
        lid: skin,
        blink: o.blink,
        pupil: 'slit',
        full: true,
        squash: 0.75,
        rot: side * 0.35,
        glow: '#ffcf40',
      })
    }
    sparkle(ctx, 180, 30, 7, '#c8ffe0')
    sparkle(ctx, 34, 196, 6, '#c8ffe0')
  },
}

export const axolotl: CharacterArt = {
  id: 'axolotl',
  glow: 0xff8fc0,
  paint(ctx, o) {
    const skin = 0xffa6c9
    contactShadow(ctx, CX, 126, 70, 84)
    // Tail fin.
    const fin = symBlob([
      [0, 150],
      [14, 172],
      [10, 200],
      [0, 214],
    ])
    solid(ctx, fin, 0xffc4dc, { x: CX, y: 184, r: 30, rim: 0xffffff, light: 0.6 })
    tube(ctx, [[CX, 150, 13], [CX, 180, 9], [CX, 204, 3]], skin)
    // Stubby legs.
    for (const side of [-1, 1]) {
      for (const y of [102, 156]) {
        solid(ctx, ellipse(CX + side * 44, y, 11, 8, side * -0.5), skin, { x: CX + side * 44, y, r: 11, rim: 0xffffff })
      }
    }
    solid(ctx, ellipse(CX, 128, 38, 46), skin, {
      x: CX,
      y: 128,
      r: 46,
      rim: 0xffffff,
      texture: () => {
        ctx.fillStyle = 'rgba(200,60,120,0.25)'
        const r = rng(31)
        for (let i = 0; i < 22; i++) {
          ctx.beginPath()
          ctx.arc(CX - 34 + r() * 68, 90 + r() * 80, 1.5 + r() * 2, 0, TAU)
          ctx.fill()
        }
      },
    })
    saddle(ctx, skin)
    // Feathery gills: three fronds each side.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const a = -0.5 + i * 0.45
        const x0 = CX + side * 44
        const y0 = 74 + i * 6
        const x1 = x0 + side * Math.cos(a) * 34
        const y1 = y0 + Math.sin(a) * 34
        tube(ctx, [[x0, y0, 5], [x1, y1, 3]], 0xe23b7a, { ink: 0.45 })
        for (let k = 1; k < 6; k++) {
          const t = k / 6
          const px = x0 + (x1 - x0) * t
          const py = y0 + (y1 - y0) * t
          for (const s of [-1, 1]) {
            ctx.strokeStyle = 'rgba(255,90,150,0.9)'
            ctx.lineWidth = 2.4
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(px, py)
            ctx.lineTo(px + side * 3 + s * Math.sin(a) * 7, py - s * Math.cos(a) * 7 + 2)
            ctx.stroke()
          }
        }
      }
    }
    // Wide smiley head.
    solid(ctx, ellipse(CX, 62, 50, 40), skin, { x: CX, y: 62, r: 50, rim: 0xffffff })
    mouth(ctx, 22, 9, 36, '#7a1a40')
    for (const side of [-1, 1]) {
      eye(ctx, CX + side * 34, 64, 8.5, {
        iris: ['#5a5a6a', '#1a1a24', '#000000'],
        lid: skin,
        blink: o.blink,
        full: true,
        pupil: 'none',
      })
      ctx.fillStyle = 'rgba(255,90,140,0.45)'
      ctx.beginPath()
      ctx.ellipse(CX + side * 30, 80, 8, 4.5, 0, 0, TAU)
      ctx.fill()
    }
    gloss(ctx, CX - 24, 44, 12, 6, -0.4, 0.7)
    gloss(ctx, CX - 16, 104, 10, 5, -0.6, 0.6)
  },
}

// ------------------------------------------------------------ sea / insect / machine

export const octopus: CharacterArt = {
  id: 'octopus',
  glow: 0xb35cff,
  paint(ctx, o) {
    const skin = 0xb050e8
    contactShadow(ctx, CX, 120, 80, 80)
    // Eight curling arms.
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI * 0.05 + (i / 7) * Math.PI * 1.1
      const side = Math.cos(a) >= 0 ? 1 : -1
      const knots: Array<[number, number, number]> = [
        [CX + Math.cos(a) * 30, 110 + Math.sin(a) * 26, 12],
        [CX + Math.cos(a) * 58, 116 + Math.sin(a) * 50, 9],
        [CX + Math.cos(a) * 80, 120 + Math.sin(a) * 66, 6],
        [CX + Math.cos(a + side * 0.35) * 92, 116 + Math.sin(a + side * 0.35) * 70, 3.5],
        [CX + Math.cos(a + side * 0.6) * 84, 112 + Math.sin(a + side * 0.6) * 62, 1.5],
      ]
      tube(ctx, knots, skin, { rim: 0xffb0ff })
      for (const [x, y, r] of sampleCurve(knots, 9).slice(1, -2)) {
        ctx.fillStyle = 'rgba(255,220,240,0.85)'
        ctx.beginPath()
        ctx.arc(x + r * 0.25, y + r * 0.25, r * 0.35, 0, TAU)
        ctx.fill()
        ctx.strokeStyle = 'rgba(120,20,90,0.5)'
        ctx.lineWidth = 1
        ctx.stroke()
      }
    }
    // Mantle (big head) behind.
    const mantle = symBlob([
      [0, 70],
      [42, 86],
      [54, 130],
      [40, 176],
      [0, 192],
    ])
    solid(ctx, mantle, skin, {
      x: CX,
      y: 132,
      r: 60,
      rim: 0xffb0ff,
      texture: () => {
        const r = rng(77)
        for (let i = 0; i < 26; i++) {
          const x = CX - 44 + r() * 88
          const y = 90 + r() * 96
          const g = ctx.createRadialGradient(x, y, 0, x, y, 6)
          g.addColorStop(0, 'rgba(255,170,240,0.7)')
          g.addColorStop(1, 'rgba(255,170,240,0)')
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(x, y, 6, 0, TAU)
          ctx.fill()
        }
      },
    })
    gloss(ctx, CX - 22, 116, 16, 8, -0.7, 0.7)
    saddle(ctx, skin)
    // Face: wide head band with the siphon in front.
    solid(ctx, ellipse(CX, 64, 50, 34), skin, { x: CX, y: 64, r: 50, rim: 0xffb0ff })
    mouth(ctx, 16, 12, 36, '#3a0a30')
    solid(ctx, ellipse(CX, 36, 20, 15), skin, { x: CX, y: 36, r: 20, ink: 0.5, light: 0.7 })
    mouth(ctx, 10, 8, 34, '#2a0420')
    for (const side of [-1, 1]) {
      eye(ctx, CX + side * 34, 62, 13, {
        iris: ['#fff6a0', '#f0b000', '#7a4a00'],
        lid: skin,
        blink: o.blink,
        pupil: 'bar',
        look: [0, -0.05],
      })
    }
  },
}

export const scarab: CharacterArt = {
  id: 'scarab',
  glow: 0x1fc8c8,
  paint(ctx, o) {
    const shell = 0x0f8a8a
    contactShadow(ctx, CX, 124, 70, 86)
    // Six jointed legs.
    for (const side of [-1, 1]) {
      for (const [y, a1, a2] of [
        [78, -0.5, -0.9],
        [108, 0.15, -0.2],
        [140, 0.6, 1.0],
      ] as const) {
        const x0 = CX + side * 30
        const x1 = x0 + side * Math.cos(a1) * 30
        const y1 = y + Math.sin(a1) * 30
        const x2 = x1 + side * Math.cos(a2) * 28
        const y2 = y1 + Math.sin(a2) * 28
        tube(ctx, [[x0, y, 4.5], [x1, y1, 4], [x2, y2, 2]], 0x1a1a24, { rim: 0x5affff })
        for (let k = 0; k < 3; k++) {
          ctx.strokeStyle = '#2a2a34'
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.moveTo(x1 + (x2 - x1) * (0.3 + k * 0.2), y1 + (y2 - y1) * (0.3 + k * 0.2))
          ctx.lineTo(x1 + (x2 - x1) * (0.3 + k * 0.2) + side * 4, y1 + (y2 - y1) * (0.3 + k * 0.2) - 4)
          ctx.stroke()
        }
      }
    }
    // Iridescent elytra (two wing cases).
    const irid = (x: number, y: number, r: number): void => {
      const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r)
      g.addColorStop(0, 'rgba(120,255,200,0.55)')
      g.addColorStop(0.35, 'rgba(60,120,255,0.35)')
      g.addColorStop(0.65, 'rgba(255,200,60,0.35)')
      g.addColorStop(1, 'rgba(255,60,200,0.35)')
      ctx.globalCompositeOperation = 'overlay'
      ctx.fillStyle = g
      ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4)
      ctx.globalCompositeOperation = 'source-over'
    }
    for (const side of [-1, 1]) {
      const wing = blobPath([
        [CX + side * 1.5, 96],
        [CX + side * 44, 100],
        [CX + side * 50, 146],
        [CX + side * 30, 186],
        [CX + side * 1.5, 190],
      ], 0.9)
      solid(ctx, wing, shell, {
        x: CX + side * 22,
        y: 140,
        r: 52,
        rim: 0x7affd8,
        rimAlpha: 0.7,
        texture: () => {
          irid(CX + side * 22, 140, 52)
          ctx.strokeStyle = 'rgba(0,30,30,0.35)'
          ctx.lineWidth = 1.6
          for (let k = 1; k < 4; k++) {
            ctx.beginPath()
            ctx.moveTo(CX + side * k * 11, 100)
            ctx.quadraticCurveTo(CX + side * (k * 12 + 4), 150, CX + side * k * 8, 186)
            ctx.stroke()
          }
        },
      })
    }
    gloss(ctx, CX - 24, 116, 12, 22, -0.25, 0.65)
    gloss(ctx, CX + 22, 112, 6, 12, -0.2, 0.4)
    saddle(ctx, shell, 14)
    // Pronotum with a gold sun disc.
    solid(ctx, ellipse(CX, 82, 44, 24), shell, {
      x: CX,
      y: 82,
      r: 44,
      rim: 0x7affd8,
      texture: () => irid(CX, 82, 44),
    })
    gloss(ctx, CX - 20, 74, 14, 5, -0.2, 0.6)
    // Head / clypeus with the toothed front that holds the marble.
    const head = symBlob([
      [0, 16],
      [10, 18],
      [20, 22],
      [32, 34],
      [34, 50],
      [22, 62],
      [0, 64],
    ])
    solid(ctx, head, 0x0c6a6a, { x: CX, y: 44, r: 34, rim: 0x7affd8, texture: () => irid(CX, 44, 34) })
    mouth(ctx, 14, 9, 36, '#041a1a')
    for (const side of [-1, 1]) {
      // Clubbed antennae.
      tube(ctx, [[CX + side * 26, 30, 2], [CX + side * 42, 16, 2]], 0x1a1a24)
      solid(ctx, ellipse(CX + side * 44, 14, 6, 4, side * 0.6), 0xc89a2a, { x: CX + side * 44, y: 14, r: 6, ink: 0.5, inkWidth: 1.2 })
      eye(ctx, CX + side * 30, 52, 8, {
        iris: ['#c8ffff', '#1a8a9a', '#022a30'],
        lid: shell,
        blink: o.blink,
        full: true,
        pupil: 'none',
      })
    }
    jewel(ctx, CX, 82, 9, 0xff3a1a)
    ctx.strokeStyle = GOLD === 0xf2b52a ? '#f2b52a' : '#f2b52a'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(CX, 82, 12, 0, TAU)
    ctx.stroke()
  },
}

export const robot: CharacterArt = {
  id: 'robot',
  glow: 0x37e6ff,
  aura: true,
  paint(ctx, o) {
    aura(ctx, 0x37e6ff, 0.35)
    const steel = 0x8a9ab8
    const dark = 0x2a3346
    contactShadow(ctx, CX, 126, 76, 84)
    const plate = (path: (c: Ctx) => void, x: number, y: number, r: number, col = steel): void =>
      solid(ctx, path, col, { x, y, r, rim: 0x6af0ff, rimAlpha: 0.7, texture: () => metal(ctx, x, y, r, 0.8) })
    const rivets = (pts: Array<[number, number]>): void => {
      for (const [x, y] of pts) {
        const g = ctx.createRadialGradient(x - 1, y - 1, 0, x, y, 2.6)
        g.addColorStop(0, '#ffffff')
        g.addColorStop(1, '#4a5468')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(x, y, 2.4, 0, TAU)
        ctx.fill()
      }
    }
    // Treads.
    for (const side of [-1, 1]) {
      const x = CX + side * 52
      plate((c) => c.roundRect(x - 13, 90, 26, 100, 12), x, 140, 50, dark)
      ctx.strokeStyle = 'rgba(150,170,200,0.55)'
      ctx.lineWidth = 2
      for (let y = 98; y < 186; y += 9) {
        ctx.beginPath()
        ctx.moveTo(x - 10, y)
        ctx.lineTo(x + 10, y)
        ctx.stroke()
      }
    }
    // Chassis.
    plate((c) => c.roundRect(CX - 42, 92, 84, 96, 18), CX, 140, 56)
    ctx.strokeStyle = 'rgba(20,30,50,0.55)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(CX - 42, 124)
    ctx.lineTo(CX + 42, 124)
    ctx.moveTo(CX, 92)
    ctx.lineTo(CX, 124)
    ctx.stroke()
    rivets([
      [CX - 34, 100],
      [CX + 34, 100],
      [CX - 34, 180],
      [CX + 34, 180],
    ])
    // Reactor core in the back (the next-marble socket).
    const core = ctx.createRadialGradient(BACKX, BACKY, 2, BACKX, BACKY, 24)
    core.addColorStop(0, 'rgba(200,255,255,0.95)')
    core.addColorStop(0.4, 'rgba(55,230,255,0.6)')
    core.addColorStop(1, 'rgba(55,230,255,0)')
    ctx.fillStyle = core
    ctx.beginPath()
    ctx.arc(BACKX, BACKY, 24, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = '#2a3346'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(BACKX, BACKY, 19, 0, TAU)
    ctx.stroke()
    // Arms.
    for (const side of [-1, 1]) {
      tube(ctx, [[CX + side * 40, 104, 7], [CX + side * 60, 86, 6], [CX + side * 54, 60, 5]], steel, { rim: 0x6af0ff })
      plate((c) => c.arc(CX + side * 54, 56, 9, 0, TAU), CX + side * 54, 56, 9, dark)
    }
    // Head.
    plate((c) => c.roundRect(CX - 44, 40, 88, 54, 16), CX, 66, 48)
    // Antenna.
    tube(ctx, [[CX + 30, 90, 2.5], [CX + 44, 104, 2]], 0xc8d0e0)
    const tip = ctx.createRadialGradient(CX + 45, 106, 0, CX + 45, 106, 8)
    tip.addColorStop(0, '#ffffff')
    tip.addColorStop(0.4, '#ff4a6a')
    tip.addColorStop(1, 'rgba(255,74,106,0)')
    ctx.fillStyle = tip
    ctx.beginPath()
    ctx.arc(CX + 45, 106, 8, 0, TAU)
    ctx.fill()
    // Visor with LED eyes.
    plate((c) => c.roundRect(CX - 38, 56, 76, 24, 12), CX, 68, 38, 0x0c1424)
    for (const side of [-1, 1]) {
      const x = CX + side * 20
      ctx.save()
      ctx.shadowColor = '#37e6ff'
      ctx.shadowBlur = 12
      ctx.fillStyle = '#9af8ff'
      ctx.beginPath()
      if (o.blink) ctx.roundRect(x - 11, 67, 22, 3, 1.5)
      else ctx.roundRect(x - 10, 61, 20, 14, 6)
      ctx.fill()
      ctx.restore()
      if (!o.blink) {
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(x - 4, 65, 2.6, 0, TAU)
        ctx.fill()
      }
    }
    // Cannon muzzle (the mouth).
    plate((c) => c.roundRect(CX - 22, 18, 44, 30, 8), CX, 33, 24, dark)
    mouth(ctx, 17, 12, 34, '#03141c')
    ctx.strokeStyle = 'rgba(55,230,255,0.85)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(CX, 34, 18, 13, 0, 0, TAU)
    ctx.stroke()
    rivets([
      [CX - 38, 46],
      [CX + 38, 46],
      [CX - 38, 88],
      [CX + 38, 88],
    ])
  },
}

const BACKX = CX
const BACKY = 152

export { withClip }
