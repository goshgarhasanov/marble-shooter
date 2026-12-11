/**
 * Scene archetypes 1-10: graveyard, ruins, underwater, volcano, haunted
 * castle, jungle temple, desert pyramids, ice cave, night city, mushroom
 * forest. Each has five moods (the variants) and two painters: `back` for the
 * sky and far layers, `front` for the near silhouettes.
 */
import {
  type Archetype,
  type Painter,
  TAU,
  arch,
  brazier,
  bushTree,
  column,
  crystal,
  css,
  deadTree,
  glow,
  grassTufts,
  haze,
  layerColor,
  litFill,
  mix,
  mountains,
  palm,
  pine,
  ridge,
  rock,
  shade,
  shafts,
  tombstone,
  vgrad,
  windows,
} from './kit'

const L = (p: Painter, d: number) => layerColor(p.mood, d)

function additive(p: Painter, draw: () => void): void {
  p.ctx.save()
  p.ctx.globalCompositeOperation = 'lighter'
  draw()
  p.ctx.restore()
}

// ================================================================ graveyard

const graveyard: Archetype = {
  track: 'dusk',
  life: ['embers', 'bats', 'ghosts'],
  moods: [
    { seed: 1, sky: [0x0d0b22, 0x2a2350, 0x5a4a78], ground: 0x110e1a, light: 0xcfd8ff, orb: { kind: 'moon', x: 0.78, y: 0.16, r: 0.075 }, stars: 0.8, weather: ['fog'] },
    { seed: 2, sky: [0x1a0710, 0x5a1424, 0xc0452e], ground: 0x150909, light: 0xff8a4a, orb: { kind: 'sun', x: 0.28, y: 0.5, r: 0.09, color: 0xff5a2a }, stars: 0.2, weather: ['ash'] },
    { seed: 3, sky: [0x07090f, 0x1c2430, 0x3a4652], ground: 0x0a0c10, light: 0xaecbff, weather: ['rain', 'lightning'] },
    { seed: 4, sky: [0x16283a, 0x3d5d6a, 0x8aa39a], ground: 0x121a1e, light: 0xe6f0d0, orb: { kind: 'moon', x: 0.2, y: 0.18, r: 0.05 }, stars: 0.2, weather: ['fog'] },
    { seed: 5, sky: [0x06120c, 0x14301f, 0x3f6a3a], ground: 0x09110b, light: 0xb8ff8a, orb: { kind: 'moon', x: 0.52, y: 0.13, r: 0.09, color: 0xd8ffb0 }, stars: 0.6, weather: ['fog', 'fireflies'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    ridge(p, h * 0.6, h * 0.12, L(p, 3.2), { seed: 1 })
    // Distant chapel on the hill.
    const cx = w * (0.25 + r() * 0.5)
    const cy = h * 0.55
    const c = L(p, 2.6)
    ctx.fillStyle = css(c)
    ctx.fillRect(cx - u * 0.05, cy - u * 0.06, u * 0.1, u * 0.08)
    ctx.beginPath()
    ctx.moveTo(cx - u * 0.06, cy - u * 0.06)
    ctx.lineTo(cx, cy - u * 0.1)
    ctx.lineTo(cx + u * 0.06, cy - u * 0.06)
    ctx.fill()
    ctx.fillRect(cx + u * 0.03, cy - u * 0.16, u * 0.03, u * 0.12)
    ctx.beginPath()
    ctx.moveTo(cx + u * 0.025, cy - u * 0.16)
    ctx.lineTo(cx + u * 0.045, cy - u * 0.22)
    ctx.lineTo(cx + u * 0.065, cy - u * 0.16)
    ctx.fill()
    additive(p, () => glow(ctx, cx - u * 0.015, cy - u * 0.03, u * 0.04, 0xffb050, 0.6))
    ctx.fillStyle = css(0xffd080)
    ctx.fillRect(cx - u * 0.02, cy - u * 0.04, u * 0.012, u * 0.02)
    haze(p, h * 0.62, h * 0.05, p.mood.haze ?? p.mood.sky[2], 0.45)
    ridge(p, h * 0.72, h * 0.08, L(p, 2), { seed: 2 })
    for (let i = 0; i < 5; i++) deadTree(ctx, w * (0.05 + r() * 0.9), h * (0.7 + r() * 0.02), u * (0.12 + r() * 0.1), L(p, 2), r)
    for (let i = 0; i < 26; i++) {
      tombstone(ctx, r() * w, h * (0.72 + r() * 0.06), u * (0.015 + r() * 0.015), L(p, 1.7), p.mood.light, Math.floor(r() * 4), (r() - 0.5) * 0.3)
    }
    haze(p, h * 0.78, h * 0.06, p.mood.haze ?? p.mood.sky[2], 0.35)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    ridge(p, h * 0.93, h * 0.06, g, { seed: 3, light: 0.2 })
    deadTree(ctx, w * 0.05, h * 0.95, u * 0.6, g, r)
    deadTree(ctx, w * 0.97, h * 0.97, u * 0.45, g, r)
    // Iron fence along the bottom right.
    ctx.strokeStyle = css(mix(g, p.mood.light, 0.1))
    ctx.lineWidth = Math.max(1, u * 0.004)
    const fy = h * 0.9
    ctx.beginPath()
    ctx.moveTo(w * 0.62, fy - u * 0.05)
    ctx.lineTo(w * 0.94, fy - u * 0.06)
    ctx.moveTo(w * 0.62, fy - u * 0.015)
    ctx.lineTo(w * 0.94, fy - u * 0.02)
    ctx.stroke()
    for (let x = w * 0.62; x < w * 0.94; x += u * 0.014) {
      ctx.beginPath()
      ctx.moveTo(x, fy + u * 0.02)
      ctx.lineTo(x, fy - u * 0.07)
      ctx.stroke()
      ctx.fillStyle = css(g)
      ctx.beginPath()
      ctx.moveTo(x - u * 0.004, fy - u * 0.07)
      ctx.lineTo(x, fy - u * 0.08)
      ctx.lineTo(x + u * 0.004, fy - u * 0.07)
      ctx.fill()
    }
    for (let i = 0; i < 16; i++) {
      const x = i < 8 ? w * (0.02 + r() * 0.3) : w * (0.64 + r() * 0.34)
      tombstone(ctx, x, h * (0.92 + r() * 0.07), u * (0.04 + r() * 0.04), mix(g, 0x3a3a48, 0.5), p.mood.light, Math.floor(r() * 4), (r() - 0.5) * 0.35)
    }
    brazier(p, w * 0.14, h * 0.93, u * 0.15, mix(g, 0x302820, 0.5))
    brazier(p, w * 0.86, h * 0.92, u * 0.13, mix(g, 0x302820, 0.5))
    // Candles on graves.
    for (const x of [w * 0.24, w * 0.7, w * 0.38]) {
      const y = h * (0.95 + r() * 0.03)
      ctx.fillStyle = css(0xe8dcc0)
      ctx.fillRect(x - u * 0.005, y - u * 0.025, u * 0.01, u * 0.025)
      p.anchor('fire', x, y - u * 0.028, u * 0.025)
    }
    grassTufts(p, h * 0.99, g, 60, u * 0.03)
  },
}

// ==================================================================== ruins

const ruins: Archetype = {
  track: 'temple',
  life: ['birds'],
  moods: [
    { seed: 11, sky: [0x2c5a90, 0x8aaac0, 0xe8d0a0], ground: 0x261c14, light: 0xffe0a0, orb: { kind: 'sun', x: 0.72, y: 0.26, r: 0.055 }, weather: ['dust'] },
    { seed: 12, sky: [0x241a40, 0x8a3a50, 0xf09a50], ground: 0x1a1016, light: 0xffb070, orb: { kind: 'sun', x: 0.26, y: 0.53, r: 0.085 }, weather: ['dust'] },
    { seed: 13, sky: [0x0a1024, 0x1c2c50, 0x4a5a80], ground: 0x0b0e16, light: 0xc8d8ff, orb: { kind: 'moon', x: 0.74, y: 0.17, r: 0.05 }, stars: 0.7, weather: ['fireflies'] },
    { seed: 14, sky: [0x2a3036, 0x4a545a, 0x7a847e], ground: 0x141818, light: 0xd8e0d0, weather: ['rain', 'fog'] },
    { seed: 15, sky: [0x3a3a5a, 0xb07a8a, 0xf0c0a0], ground: 0x261c24, light: 0xffd0b0, orb: { kind: 'sun', x: 0.5, y: 0.5, r: 0.05 }, weather: ['fog', 'leaves'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    ridge(p, h * 0.6, h * 0.16, L(p, 3.4), { seed: 4, jag: 0.25 })
    // Cypress trees on the far hills.
    for (let i = 0; i < 14; i++) {
      const x = r() * w
      const th = u * (0.05 + r() * 0.06)
      ctx.fillStyle = css(L(p, 3))
      ctx.beginPath()
      ctx.ellipse(x, h * 0.6 - th * 0.5, th * 0.14, th * 0.6, 0, 0, TAU)
      ctx.fill()
    }
    haze(p, h * 0.58, h * 0.06, p.mood.sky[2], 0.5)
    ridge(p, h * 0.68, h * 0.07, L(p, 2.3), { seed: 5 })
    // Colonnade with a broken architrave.
    const c = L(p, 1.8)
    const base = h * 0.67
    const x0 = w * (0.15 + r() * 0.3)
    const n = 7
    const step = u * 0.06
    for (let i = 0; i < n; i++) {
      const broken = i === 2 || i === 5 ? 0.6 + r() * 0.5 : 0
      const hh = broken ? u * (0.08 + r() * 0.05) : u * 0.16
      column(ctx, x0 + i * step, base, u * 0.025, hh, c, p.mood.light, broken)
    }
    ctx.fillStyle = css(mix(c, p.mood.light, 0.1))
    ctx.fillRect(x0 - step * 0.4, base - u * 0.175, step * 2.2, u * 0.025)
    ctx.fillRect(x0 + step * 3.2, base - u * 0.175, step * 1.4, u * 0.025)
    arch(ctx, w * (0.7 + r() * 0.15), base + u * 0.01, u * 0.12, u * 0.18, c, p.mood.light)
    haze(p, h * 0.72, h * 0.05, p.mood.sky[2], 0.3)
    ridge(p, h * 0.78, h * 0.05, L(p, 1.3), { seed: 6 })
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const stone = mix(g, 0x6a5a48, 0.45)
    ridge(p, h * 0.94, h * 0.05, g, { seed: 7 })
    column(ctx, w * 0.06, h * 0.96, u * 0.07, u * 0.5, stone, p.mood.light, 0)
    column(ctx, w * 0.15, h * 0.97, u * 0.06, u * 0.26, stone, p.mood.light, 1)
    column(ctx, w * 0.92, h * 0.96, u * 0.065, u * 0.34, stone, p.mood.light, 0.8)
    arch(ctx, w * 0.99, h * 0.97, u * 0.2, u * 0.42, stone, p.mood.light)
    // Fallen drums.
    for (let i = 0; i < 6; i++) {
      const x = i < 3 ? w * (0.2 + r() * 0.15) : w * (0.66 + r() * 0.18)
      const y = h * (0.95 + r() * 0.03)
      const s = u * (0.03 + r() * 0.025)
      ctx.beginPath()
      ctx.ellipse(x, y, s * 1.3, s, r() * 0.5, 0, TAU)
      litFill(ctx, stone, p.mood.light, x - s, y - s, x + s, y + s, 0.35)
    }
    // Vines hanging from the tall column.
    ctx.strokeStyle = css(mix(g, 0x3a6a2a, 0.6))
    ctx.lineWidth = Math.max(1, u * 0.004)
    for (let i = 0; i < 5; i++) {
      const x = w * 0.06 + (r() - 0.5) * u * 0.07
      ctx.beginPath()
      ctx.moveTo(x, h * 0.96 - u * 0.5)
      ctx.bezierCurveTo(x + u * 0.03, h * 0.96 - u * 0.4, x - u * 0.03, h * 0.96 - u * 0.3, x + (r() - 0.5) * u * 0.04, h * 0.96 - u * (0.15 + r() * 0.15))
      ctx.stroke()
    }
    brazier(p, w * 0.26, h * 0.95, u * 0.12, mix(g, 0x40301c, 0.5))
    brazier(p, w * 0.8, h * 0.95, u * 0.12, mix(g, 0x40301c, 0.5))
    grassTufts(p, h * 0.99, mix(g, 0x2a3a1a, 0.4), 50, u * 0.03)
  },
}

// =============================================================== underwater

function kelpRow(p: Painter, y: number, count: number, color: number, hgt: number): void {
  const { ctx, w, r } = p
  ctx.strokeStyle = css(color)
  ctx.lineCap = 'round'
  for (let i = 0; i < count; i++) {
    const x = r() * w
    const hh = hgt * (0.5 + r())
    ctx.lineWidth = Math.max(1, hgt * 0.05)
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let t = 1; t <= 8; t++) ctx.lineTo(x + Math.sin(t * 0.9 + i) * hgt * 0.06, y - (hh * t) / 8)
    ctx.stroke()
  }
}

const underwater: Archetype = {
  track: 'abyss',
  life: ['bubbles', 'fish', 'jellyfish', 'godrays'],
  moods: [
    { seed: 21, sky: [0x2aa0b0, 0x0f5a78, 0x072a3c], haze: 0x0f4a66, ground: 0x04141c, light: 0x9ff0ff },
    { seed: 22, sky: [0x2a6ad0, 0x123a80, 0x061630], haze: 0x10306a, ground: 0x030a1a, light: 0x8ab8ff },
    { seed: 23, sky: [0x0a2a40, 0x061826, 0x02080e], haze: 0x061a28, ground: 0x01060a, light: 0x5affd0, weather: ['fireflies'] },
    { seed: 24, sky: [0x5a9a6a, 0x2a5a40, 0x0e2418], haze: 0x2a5038, ground: 0x06120a, light: 0xd0ffb0 },
    { seed: 25, sky: [0x6a5ac0, 0x302a70, 0x0e0c2a], haze: 0x2a2464, ground: 0x070616, light: 0xd0b0ff },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    // Surface shimmer at the top.
    additive(p, () => {
      for (let i = 0; i < 40; i++) {
        const x = r() * w
        const y = r() * h * 0.08
        ctx.fillStyle = css(p.mood.light, 0.05 + r() * 0.08)
        ctx.beginPath()
        ctx.ellipse(x, y, u * (0.03 + r() * 0.05), u * 0.006, 0, 0, TAU)
        ctx.fill()
      }
    })
    shafts(p, w * 0.5, p.mood.light, 0.14, 8, 1.4)
    ridge(p, h * 0.66, h * 0.16, L(p, 3), { seed: 8, jag: 0.4 })
    // Sunken ship, tilted, on the far reef.
    const c = L(p, 2.2)
    ctx.save()
    ctx.translate(w * (0.3 + r() * 0.4), h * 0.68)
    ctx.rotate(-0.18)
    const s = u * 0.32
    ctx.fillStyle = css(c)
    ctx.beginPath()
    ctx.moveTo(-s, -s * 0.18)
    ctx.lineTo(s * 0.9, -s * 0.22)
    ctx.lineTo(s * 0.7, s * 0.08)
    ctx.lineTo(-s * 0.8, s * 0.1)
    ctx.closePath()
    ctx.fill()
    ctx.fillRect(-s * 0.35, -s * 0.85, s * 0.03, s * 0.65)
    ctx.fillRect(s * 0.25, -s * 0.7, s * 0.03, s * 0.5)
    ctx.fillRect(-s * 0.55, -s * 0.62, s * 0.4, s * 0.02)
    // Torn sail.
    ctx.globalAlpha = 0.6
    ctx.beginPath()
    ctx.moveTo(-s * 0.33, -s * 0.8)
    ctx.lineTo(-s * 0.05, -s * 0.7)
    ctx.lineTo(-s * 0.12, -s * 0.45)
    ctx.lineTo(-s * 0.33, -s * 0.4)
    ctx.fill()
    ctx.restore()
    haze(p, h * 0.72, h * 0.08, p.mood.haze ?? p.mood.sky[1], 0.5)
    ridge(p, h * 0.8, h * 0.1, L(p, 1.6), { seed: 9, jag: 0.5 })
    kelpRow(p, h * 0.8, 24, L(p, 1.4), u * 0.12)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    // Sandy floor with ripples.
    ridge(p, h * 0.94, h * 0.04, mix(g, 0x4a4430, 0.25), { seed: 10 })
    for (let i = 0; i < 9; i++) {
      const x = i < 5 ? w * (0.0 + r() * 0.25) : w * (0.75 + r() * 0.25)
      rock(ctx, x, h * (0.96 + r() * 0.04), u * (0.04 + r() * 0.06), mix(g, p.mood.light, 0.05), p.mood.light, r)
    }
    // Rock arch on the left.
    ctx.beginPath()
    ctx.moveTo(0, h)
    ctx.lineTo(0, h * 0.55)
    ctx.quadraticCurveTo(w * 0.1, h * 0.5, w * 0.14, h * 0.7)
    ctx.quadraticCurveTo(w * 0.16, h * 0.85, w * 0.2, h)
    ctx.closePath()
    litFill(ctx, g, p.mood.light, 0, h * 0.5, w * 0.2, h, 0.2)
    // Treasure chest glinting on the floor.
    const tx = w * 0.84
    const ty = h * 0.95
    const ts = u * 0.05
    ctx.fillStyle = css(mix(g, 0x5a3a1a, 0.6))
    ctx.fillRect(tx - ts, ty - ts * 0.8, ts * 2, ts * 0.8)
    ctx.beginPath()
    ctx.ellipse(tx, ty - ts * 0.8, ts, ts * 0.35, 0, Math.PI, 0)
    ctx.fill()
    ctx.fillStyle = css(0xc09a3a)
    ctx.fillRect(tx - ts, ty - ts * 0.55, ts * 2, ts * 0.12)
    p.anchor('glow', tx, ty - ts * 0.8, ts * 3, 0xffd060)
    for (let i = 0; i < 6; i++) {
      const x = i < 3 ? w * (0.04 + r() * 0.2) : w * (0.76 + r() * 0.22)
      p.anchor('kelp', x, h * (0.98 + r() * 0.03), u * (0.25 + r() * 0.2), mix(g, 0x2a6a4a, 0.5))
    }
  },
}

// ================================================================== volcano

const volcano: Archetype = {
  track: 'volcano',
  life: ['embers'],
  moods: [
    { seed: 31, sky: [0x0a0408, 0x2a0a0c, 0x6a1a10], ground: 0x0c0606, light: 0xff6a2a, stars: 0.3, weather: ['ash'] },
    { seed: 32, sky: [0x3a3634, 0x5a4e48, 0x8a6a58], ground: 0x181412, light: 0xffa060, weather: ['ash'] },
    { seed: 33, sky: [0x120a24, 0x3a1440, 0x8a2a3a], ground: 0x0c0812, light: 0xff7a40, stars: 0.5 },
    { seed: 34, sky: [0x2a1018, 0x8a3418, 0xf0882a], ground: 0x140808, light: 0xffb050, weather: ['ash'] },
    { seed: 35, sky: [0x040a18, 0x0c1a34, 0x2a2a48], ground: 0x06070c, light: 0xff5a20, stars: 0.6, weather: ['lightning'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    mountains(p, h * 0.62, h * 0.2, L(p, 3.3), { peaks: 6, seed: 11 })
    // The volcano: a broad cone with a glowing crater and lava rivers.
    const vx = w * (0.55 + r() * 0.25)
    const top = h * 0.3
    const base = h * 0.72
    const half = u * 0.55
    const c = L(p, 1.8)
    ctx.beginPath()
    ctx.moveTo(vx - half * 1.6, base)
    ctx.quadraticCurveTo(vx - half * 0.5, base - (base - top) * 0.4, vx - half * 0.18, top)
    ctx.lineTo(vx + half * 0.18, top)
    ctx.quadraticCurveTo(vx + half * 0.5, base - (base - top) * 0.4, vx + half * 1.6, base)
    ctx.closePath()
    litFill(ctx, c, p.mood.light, vx - half, 0, vx + half, 0, 0.18)
    additive(p, () => {
      glow(ctx, vx, top, u * 0.35, p.mood.light, 0.7)
      // Lava rivers down the flanks.
      for (let i = 0; i < 4; i++) {
        let x = vx + (r() - 0.5) * half * 0.3
        let y = top + u * 0.01
        ctx.strokeStyle = css(0xff7a2a, 0.75)
        ctx.lineWidth = u * (0.004 + r() * 0.005)
        ctx.beginPath()
        ctx.moveTo(x, y)
        const dir = i % 2 ? 1 : -1
        while (y < base - u * 0.02) {
          y += u * 0.03
          x += dir * u * (0.005 + r() * 0.025) + (r() - 0.5) * u * 0.01
          ctx.lineTo(x, y)
        }
        ctx.stroke()
        ctx.strokeStyle = css(0xffd060, 0.5)
        ctx.lineWidth *= 0.4
        ctx.stroke()
      }
    })
    p.anchor('smoke', vx, top, u * 0.25)
    p.anchor('lava', vx, top + u * 0.01, u * 0.2, 0xff7a2a)
    haze(p, h * 0.72, h * 0.06, p.mood.sky[2], 0.4)
    ridge(p, h * 0.8, h * 0.08, L(p, 1.2), { seed: 12, jag: 0.5 })
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    // Lava pool along the bottom, under jagged basalt.
    vgrad(ctx, 0, h * 0.9, w, h * 0.1, [
      [0, css(0xff5a1a, 0)],
      [0.4, css(0xff6a1a, 0.6)],
      [1, css(0xffa03a, 0.9)],
    ])
    for (let i = 0; i < 4; i++) p.anchor('lava', w * (0.15 + i * 0.23 + r() * 0.08), h * 0.98, u * 0.16, 0xff6a1a)
    ridge(p, h * 0.97, h * 0.06, g, { seed: 13, jag: 0.35, freq: 1.4, light: 0.35 })
    // Basalt spires at the sides.
    for (const [x0, dir] of [
      [0, 1],
      [w, -1],
    ] as const) {
      ctx.beginPath()
      ctx.moveTo(x0, h)
      ctx.lineTo(x0, h * 0.42)
      let x = x0
      for (let i = 0; i < 6; i++) {
        x += dir * u * (0.03 + r() * 0.04)
        ctx.lineTo(x, h * (0.45 + i * 0.09 + r() * 0.04))
      }
      ctx.lineTo(x + dir * u * 0.1, h)
      ctx.closePath()
      litFill(ctx, g, p.mood.light, x0, h, x0 + dir * u * 0.3, h * 0.5, 0.25)
    }
    // Glowing cracks.
    additive(p, () => {
      ctx.strokeStyle = css(0xff7a2a, 0.6)
      ctx.lineWidth = Math.max(1, u * 0.003)
      for (let i = 0; i < 8; i++) {
        let x = i < 4 ? r() * w * 0.12 : w - r() * w * 0.12
        let y = h * (0.55 + r() * 0.35)
        ctx.beginPath()
        ctx.moveTo(x, y)
        for (let k = 0; k < 4; k++) {
          x += (r() - 0.5) * u * 0.04
          y += u * 0.02
          ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
    })
  },
}

// =========================================================== haunted castle

function castle(p: Painter, cx: number, base: number, s: number, color: number): void {
  const { ctx, r } = p
  const tower = (x: number, wid: number, hgt: number, spire: boolean): void => {
    ctx.fillStyle = css(color)
    ctx.fillRect(x - wid / 2, base - hgt, wid, hgt)
    if (spire) {
      ctx.beginPath()
      ctx.moveTo(x - wid * 0.65, base - hgt)
      ctx.lineTo(x, base - hgt - wid * 1.6)
      ctx.lineTo(x + wid * 0.65, base - hgt)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = css(color)
      ctx.lineWidth = Math.max(1, wid * 0.04)
      ctx.beginPath()
      ctx.moveTo(x, base - hgt - wid * 1.6)
      ctx.lineTo(x, base - hgt - wid * 2)
      ctx.lineTo(x + wid * 0.25, base - hgt - wid * 1.9)
      ctx.lineTo(x, base - hgt - wid * 1.8)
      ctx.stroke()
    } else {
      for (let i = 0; i < 4; i++) ctx.fillRect(x - wid / 2 + (i * wid) / 3.5, base - hgt - wid * 0.15, wid * 0.18, wid * 0.15)
    }
    // Lit windows.
    for (let i = 0; i < 3; i++) {
      if (r() < 0.45) continue
      const wy = base - hgt * (0.3 + i * 0.22)
      ctx.fillStyle = css(0xffc860, 0.9)
      ctx.beginPath()
      ctx.ellipse(x, wy, wid * 0.08, wid * 0.13, 0, 0, TAU)
      ctx.fill()
      p.anchor('blink', x, wy, wid * 0.5, 0xffb850)
    }
  }
  ctx.fillStyle = css(color)
  ctx.fillRect(cx - s * 0.5, base - s * 0.25, s, s * 0.25)
  for (let i = 0; i < 12; i++) ctx.fillRect(cx - s * 0.5 + (i * s) / 11.5, base - s * 0.28, s * 0.04, s * 0.03)
  tower(cx - s * 0.5, s * 0.12, s * 0.45, true)
  tower(cx - s * 0.18, s * 0.1, s * 0.62, true)
  tower(cx + s * 0.08, s * 0.16, s * 0.8, true)
  tower(cx + s * 0.35, s * 0.11, s * 0.5, false)
  tower(cx + s * 0.52, s * 0.09, s * 0.38, true)
}

const hauntedCastle: Archetype = {
  track: 'dusk',
  life: ['bats', 'ghosts'],
  moods: [
    { seed: 41, sky: [0x0e0a20, 0x2c1e4a, 0x6a4a7a], ground: 0x0b0813, light: 0xe8e0ff, orb: { kind: 'moon', x: 0.62, y: 0.22, r: 0.12 }, stars: 0.7, weather: ['fog'] },
    { seed: 42, sky: [0x06080c, 0x182028, 0x323e48], ground: 0x08090c, light: 0xb8d0ff, weather: ['rain', 'lightning'] },
    { seed: 43, sky: [0x14040a, 0x4a0e1c, 0x9a2a2a], ground: 0x0d0507, light: 0xff9070, orb: { kind: 'moon', x: 0.3, y: 0.22, r: 0.09, color: 0xff7a5a }, stars: 0.3, weather: ['fog'] },
    { seed: 44, sky: [0x0a1a2a, 0x1e3e5a, 0x5a7a9a], ground: 0x0a1018, light: 0xd0ecff, orb: { kind: 'moon', x: 0.8, y: 0.15, r: 0.05 }, stars: 0.5, weather: ['snow'] },
    { seed: 45, sky: [0x061410, 0x103026, 0x2a5a48], ground: 0x060c0a, light: 0x9affc8, orb: { kind: 'moon', x: 0.5, y: 0.12, r: 0.065 }, stars: 0.5, weather: ['fog'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    mountains(p, h * 0.66, h * 0.22, L(p, 3.4), { peaks: 5, seed: 14, snow: p.mood.weather?.includes('snow') ? 0.6 : 0 })
    haze(p, h * 0.64, h * 0.05, p.mood.sky[2], 0.5)
    // Cliff with the castle on top.
    const cx = w * (0.62 + (r() - 0.5) * 0.3)
    const c = L(p, 2)
    const top = h * 0.5
    ctx.fillStyle = css(c)
    ctx.beginPath()
    ctx.moveTo(cx - u * 0.45, h)
    ctx.lineTo(cx - u * 0.3, top + u * 0.05)
    ctx.lineTo(cx - u * 0.2, top)
    ctx.lineTo(cx + u * 0.25, top)
    ctx.lineTo(cx + u * 0.3, top + u * 0.08)
    ctx.lineTo(cx + u * 0.5, h)
    ctx.closePath()
    ctx.fill()
    castle(p, cx, top + 1, u * 0.45, c)
    haze(p, h * 0.74, h * 0.06, p.mood.sky[2], 0.35)
    ridge(p, h * 0.8, h * 0.06, L(p, 1.3), { seed: 15 })
    for (let i = 0; i < 26; i++) pine(ctx, r() * w, h * (0.78 + r() * 0.04), u * (0.06 + r() * 0.06), L(p, 1.3), 0, p.mood.light)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    ridge(p, h * 0.94, h * 0.05, g, { seed: 16 })
    deadTree(ctx, w * 0.03, h * 0.97, u * 0.7, g, r)
    deadTree(ctx, w * 0.98, h * 0.98, u * 0.55, g, r)
    // Gate posts with lanterns.
    for (const x of [w * 0.12, w * 0.88]) {
      ctx.fillStyle = css(mix(g, 0x2a2430, 0.5))
      ctx.fillRect(x - u * 0.025, h * 0.95 - u * 0.2, u * 0.05, u * 0.2)
      ctx.fillRect(x - u * 0.032, h * 0.95 - u * 0.21, u * 0.064, u * 0.02)
      p.anchor('fire', x, h * 0.95 - u * 0.225, u * 0.04)
    }
    grassTufts(p, h * 0.99, g, 50, u * 0.03)
  },
}

// ============================================================ jungle temple

const jungleTemple: Archetype = {
  track: 'jungle',
  life: ['birds', 'leaves'],
  moods: [
    { seed: 51, sky: [0x3a7a6a, 0x7ab0a0, 0xd0e0c0], ground: 0x0b180f, light: 0xf0ffd0, orb: { kind: 'sun', x: 0.72, y: 0.2, r: 0.05 }, weather: ['fog'] },
    { seed: 52, sky: [0x2a2a50, 0xa05a50, 0xf0b060], ground: 0x0f1308, light: 0xffc070, orb: { kind: 'sun', x: 0.3, y: 0.48, r: 0.08 }, weather: ['fireflies'] },
    { seed: 53, sky: [0x061018, 0x0e2a2a, 0x2a4a3a], ground: 0x050c08, light: 0xd0ffb0, orb: { kind: 'moon', x: 0.3, y: 0.15, r: 0.05 }, stars: 0.6, weather: ['fireflies'] },
    { seed: 54, sky: [0x26363a, 0x3e5a52, 0x6a8a78], ground: 0x09130d, light: 0xe0f0d0, weather: ['rain', 'fog'] },
    { seed: 55, sky: [0x4a5a8a, 0xd08aa0, 0xf8d0b0], ground: 0x131e0f, light: 0xfff0d0, orb: { kind: 'sun', x: 0.2, y: 0.42, r: 0.06 } },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    const canopy = (y: number, d: number, n: number, s: number): void => {
      ridge(p, y + s * 0.3, s * 0.4, L(p, d), { seed: Math.round(d * 10) })
      for (let i = 0; i < n; i++) bushTree(ctx, r() * w, y + s * 0.3, s * (0.7 + r() * 0.6), L(p, d), p.mood.light, r, false)
    }
    canopy(h * 0.55, 3.4, 14, u * 0.18)
    haze(p, h * 0.56, h * 0.06, p.mood.sky[2], 0.6)
    // Step pyramid with a shrine.
    const px = w * (0.32 + r() * 0.35)
    const base = h * 0.7
    const c = L(p, 2.1)
    const steps = 6
    for (let i = 0; i < steps; i++) {
      const half = u * (0.3 - i * 0.042)
      const y = base - i * u * 0.045
      ctx.fillStyle = css(mix(c, p.mood.light, i * 0.012))
      ctx.fillRect(px - half, y - u * 0.045, half * 2, u * 0.045)
      ctx.fillStyle = css(shade(c, 0.75))
      ctx.fillRect(px - half, y - u * 0.008, half * 2, u * 0.008)
    }
    // Central staircase.
    ctx.fillStyle = css(shade(c, 0.85))
    ctx.fillRect(px - u * 0.04, base - steps * u * 0.045, u * 0.08, steps * u * 0.045)
    const sy = base - steps * u * 0.045
    ctx.fillStyle = css(c)
    ctx.fillRect(px - u * 0.06, sy - u * 0.07, u * 0.12, u * 0.07)
    ctx.fillStyle = css(0x140c06)
    ctx.fillRect(px - u * 0.02, sy - u * 0.05, u * 0.04, u * 0.05)
    additive(p, () => glow(ctx, px, sy - u * 0.02, u * 0.05, 0xffa040, 0.6))
    p.anchor('fire', px - u * 0.05, sy - u * 0.075, u * 0.022)
    p.anchor('fire', px + u * 0.05, sy - u * 0.075, u * 0.022)
    // Waterfall from a cliff on the far side.
    const wx = px < w * 0.5 ? w * 0.82 : w * 0.16
    ctx.fillStyle = css(L(p, 2.3))
    ctx.fillRect(wx - u * 0.12, h * 0.42, u * 0.24, h * 0.35)
    vgrad(ctx, wx - u * 0.025, h * 0.42, u * 0.05, h * 0.3, [
      [0, css(0xe0f8ff, 0.75)],
      [1, css(0xc0e8ff, 0.3)],
    ])
    p.anchor('fall', wx, h * 0.7, u * 0.06)
    haze(p, h * 0.72, h * 0.06, p.mood.sky[2], 0.45)
    canopy(h * 0.76, 1.5, 18, u * 0.14)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const leaf = mix(g, 0x1e4a1a, 0.5)
    ridge(p, h * 0.95, h * 0.05, g, { seed: 17 })
    palm(ctx, w * 0.04, h * 1.0, u * 0.55, leaf, 0.2, r)
    palm(ctx, w * 0.96, h * 1.0, u * 0.5, leaf, -0.25, r)
    // Big fronds in the corners.
    for (let i = 0; i < 14; i++) {
      const left = i % 2 === 0
      const x0 = left ? -u * 0.02 : w + u * 0.02
      const y0 = h * (0.85 + r() * 0.15)
      const len = u * (0.18 + r() * 0.15)
      const a = left ? -0.4 - r() * 0.9 : Math.PI + 0.4 + r() * 0.9
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      const ex = x0 + Math.cos(a) * len
      const ey = y0 + Math.sin(a) * len
      ctx.quadraticCurveTo((x0 + ex) / 2 - Math.sin(a) * len * 0.25, (y0 + ey) / 2 + Math.cos(a) * len * 0.25, ex, ey)
      ctx.quadraticCurveTo((x0 + ex) / 2 + Math.sin(a) * len * 0.25, (y0 + ey) / 2 - Math.cos(a) * len * 0.25, x0, y0)
      litFill(ctx, leaf, p.mood.light, x0, y0 - len, x0, y0, 0.25)
    }
    // Vines from the top edge.
    ctx.strokeStyle = css(leaf)
    ctx.lineWidth = Math.max(1, u * 0.004)
    for (let i = 0; i < 10; i++) {
      const x = i < 5 ? w * r() * 0.2 : w * (0.8 + r() * 0.2)
      const len = h * (0.12 + r() * 0.25)
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.bezierCurveTo(x + u * 0.04, len * 0.3, x - u * 0.04, len * 0.6, x, len)
      ctx.stroke()
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = css(leaf)
        ctx.beginPath()
        ctx.ellipse(x + (r() - 0.5) * u * 0.02, len * (0.3 + k * 0.15), u * 0.008, u * 0.004, r() * 3, 0, TAU)
        ctx.fill()
      }
    }
    for (const x of [w * 0.18, w * 0.82]) {
      ctx.fillStyle = css(mix(g, 0x4a341a, 0.5))
      ctx.fillRect(x - u * 0.006, h * 0.96 - u * 0.13, u * 0.012, u * 0.13)
      p.anchor('fire', x, h * 0.96 - u * 0.14, u * 0.04)
    }
  },
}

// ========================================================= desert pyramids

function pyramid(p: Painter, cx: number, base: number, half: number, hgt: number, color: number): void {
  const { ctx } = p
  const apex = base - hgt
  ctx.fillStyle = css(mix(color, p.mood.light, 0.25))
  ctx.beginPath()
  ctx.moveTo(cx, apex)
  ctx.lineTo(cx - half, base)
  ctx.lineTo(cx + half * 0.2, base)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = css(shade(color, 0.7))
  ctx.beginPath()
  ctx.moveTo(cx, apex)
  ctx.lineTo(cx + half * 0.2, base)
  ctx.lineTo(cx + half, base)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = css(0x000000, 0.12)
  ctx.lineWidth = 1
  const rows = Math.max(4, Math.round(hgt / (p.u * 0.012)))
  for (let i = 1; i < rows; i++) {
    const y = apex + (hgt * i) / rows
    const k = (y - apex) / hgt
    ctx.beginPath()
    ctx.moveTo(cx - half * k, y)
    ctx.lineTo(cx + half * k, y)
    ctx.stroke()
  }
}

const desert: Archetype = {
  track: 'temple',
  life: ['birds', 'dust'],
  moods: [
    { seed: 61, sky: [0x2a6ab0, 0x7ab0d8, 0xf0e0b0], ground: 0x5a3820, light: 0xfff0c0, orb: { kind: 'sun', x: 0.8, y: 0.15, r: 0.055 } },
    { seed: 62, sky: [0x1a1640, 0x7a2a50, 0xf08040], ground: 0x341a12, light: 0xffb060, orb: { kind: 'sun', x: 0.4, y: 0.56, r: 0.1 } },
    { seed: 63, sky: [0x060a1c, 0x141e40, 0x2a3456], ground: 0x13111a, light: 0xc8d0ff, orb: { kind: 'moon', x: 0.7, y: 0.18, r: 0.05 }, stars: 1 },
    { seed: 64, sky: [0x6a4a2a, 0xa07a4a, 0xd0a870], ground: 0x40281a, light: 0xffd8a0, orb: { kind: 'sun', x: 0.6, y: 0.3, r: 0.05, color: 0xfff0d0 }, weather: ['dust'] },
    { seed: 65, sky: [0x2a4a6a, 0x9a8aa0, 0xf0c8a0], ground: 0x40281e, light: 0xffe0c0, orb: { kind: 'sun', x: 0.15, y: 0.55, r: 0.06 } },
  ],
  back(p) {
    const { w, h, u, r } = p
    ridge(p, h * 0.66, h * 0.05, L(p, 3), { seed: 18, jag: 0 })
    const sand = L(p, 2)
    const n = 3 + Math.floor(r() * 2)
    for (let i = 0; i < n; i++) {
      const s = u * (0.12 + r() * 0.18)
      pyramid(p, w * (0.15 + (i / n) * 0.75 + r() * 0.08), h * (0.66 + r() * 0.02), s, s * 0.95, mix(sand, 0xc09060, 0.3))
    }
    haze(p, h * 0.68, h * 0.04, p.mood.sky[2], 0.5)
    ridge(p, h * 0.76, h * 0.06, L(p, 1.4), { seed: 19, jag: 0 })
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    ridge(p, h * 0.95, h * 0.07, mix(g, 0x8a5a30, 0.3), { seed: 20, jag: 0, light: 0.3 })
    // Oasis: palms and a pool on the left.
    const pool = ctx.createLinearGradient(0, h * 0.95, 0, h)
    pool.addColorStop(0, css(mix(p.mood.sky[1], 0x2a8aa0, 0.4)))
    pool.addColorStop(1, css(mix(p.mood.sky[0], 0x0a2a3a, 0.5)))
    ctx.fillStyle = pool
    ctx.beginPath()
    ctx.ellipse(w * 0.12, h * 0.98, w * 0.11, h * 0.025, 0, 0, TAU)
    ctx.fill()
    const leaf = mix(g, 0x2a3a14, 0.6)
    palm(ctx, w * 0.04, h * 0.99, u * 0.5, leaf, 0.18, r)
    palm(ctx, w * 0.14, h * 0.99, u * 0.36, leaf, -0.1, r)
    palm(ctx, w * 0.95, h * 1.0, u * 0.42, leaf, -0.2, r)
    // Obelisk on the right.
    const ox = w * 0.86
    ctx.beginPath()
    ctx.moveTo(ox - u * 0.03, h * 0.96)
    ctx.lineTo(ox - u * 0.02, h * 0.96 - u * 0.36)
    ctx.lineTo(ox, h * 0.96 - u * 0.4)
    ctx.lineTo(ox + u * 0.02, h * 0.96 - u * 0.36)
    ctx.lineTo(ox + u * 0.03, h * 0.96)
    ctx.closePath()
    litFill(ctx, mix(g, 0x8a6a40, 0.4), p.mood.light, ox - u * 0.03, 0, ox + u * 0.03, 0, 0.5)
    brazier(p, w * 0.24, h * 0.97, u * 0.11, mix(g, 0x5a4020, 0.4))
    brazier(p, w * 0.77, h * 0.97, u * 0.11, mix(g, 0x5a4020, 0.4))
  },
}

// ================================================================= ice cave

const iceCave: Archetype = {
  track: 'ice',
  life: ['sparkles'],
  moods: [
    { seed: 71, sky: [0x0a1a30, 0x1a4a70, 0x6ab0d0], ground: 0x081420, light: 0xc0f0ff, weather: ['snow'] },
    { seed: 72, sky: [0x062024, 0x0e4a50, 0x5ac0c0], ground: 0x061416, light: 0xb0fff0 },
    { seed: 73, sky: [0x140a2a, 0x3a2a70, 0x9a8ad0], ground: 0x0c0818, light: 0xe0d0ff },
    { seed: 74, sky: [0x10182a, 0x2a4060, 0xf0b080], ground: 0x0a0e18, light: 0xffd0a0 },
    { seed: 75, sky: [0x02060e, 0x081a2a, 0x1a3a50], ground: 0x02060a, light: 0x80d0ff, weather: ['snow'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    // The cave mouth: an opening of brighter light in the middle distance.
    const mx = w * (0.35 + r() * 0.3)
    const my = h * 0.45
    additive(p, () => glow(ctx, mx, my, u * 0.6, p.mood.sky[2], 0.55))
    shafts(p, mx, p.mood.light, 0.1, 5, 0.5)
    // Ice pillars fading into the light.
    for (let d = 3; d >= 1.5; d -= 0.75) {
      const c = L(p, d)
      for (let i = 0; i < 7; i++) {
        const x = r() * w
        const wid = u * (0.03 + r() * 0.05) * (4 - d)
        ctx.fillStyle = css(c)
        ctx.beginPath()
        ctx.moveTo(x - wid, h)
        ctx.lineTo(x - wid * 0.4, 0)
        ctx.lineTo(x + wid * 0.4, 0)
        ctx.lineTo(x + wid, h)
        ctx.fill()
      }
      ridge(p, h * (0.95 - (d - 1.5) * 0.12), h * 0.08, c, { seed: Math.round(d * 7), jag: 0.6 })
    }
    // Ceiling with icicles.
    const ceil = L(p, 1.2)
    ctx.fillStyle = css(ceil)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    for (let x = 0; x <= w; x += u * 0.02) {
      const y = h * 0.06 + Math.sin(x / (u * 0.2)) * h * 0.03 + (r() < 0.25 ? u * (0.05 + r() * 0.1) : 0)
      ctx.lineTo(x, y)
      ctx.lineTo(x + u * 0.01, h * 0.06 + Math.sin(x / (u * 0.2)) * h * 0.03)
    }
    ctx.lineTo(w, 0)
    ctx.fill()
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const ice = mix(g, p.mood.light, 0.35)
    // Cave walls framing the view.
    for (const [x0, dir] of [
      [0, 1],
      [w, -1],
    ] as const) {
      ctx.beginPath()
      ctx.moveTo(x0, 0)
      ctx.lineTo(x0 + dir * w * 0.12, 0)
      ctx.quadraticCurveTo(x0 + dir * w * 0.02, h * 0.4, x0 + dir * w * 0.09, h)
      ctx.lineTo(x0, h)
      ctx.closePath()
      litFill(ctx, g, p.mood.light, x0 + dir * w * 0.12, 0, x0, 0, 0.3)
    }
    // Icicles across the top.
    for (let i = 0; i < 40; i++) {
      const x = r() * w
      const len = u * (0.03 + r() * 0.1) * (Math.abs(x / w - 0.5) * 1.6 + 0.3)
      const wid = len * 0.18
      ctx.beginPath()
      ctx.moveTo(x - wid, 0)
      ctx.lineTo(x, len)
      ctx.lineTo(x + wid, 0)
      ctx.closePath()
      litFill(ctx, ice, 0xffffff, x - wid, 0, x + wid, 0, 0.5)
    }
    ctx.fillStyle = css(g)
    ctx.fillRect(0, 0, w, u * 0.012)
    // Ice floor and crystal clusters.
    ridge(p, h * 0.96, h * 0.04, mix(g, p.mood.light, 0.12), { seed: 21, jag: 0.5 })
    for (const [cx, n] of [
      [w * 0.07, 6],
      [w * 0.93, 5],
      [w * 0.3, 3],
      [w * 0.68, 3],
    ] as const) {
      for (let i = 0; i < n; i++) {
        crystal(ctx, cx + (r() - 0.5) * u * 0.1, h * 0.99, u * (0.08 + r() * 0.16), u * (0.03 + r() * 0.025), (r() - 0.5) * 0.9, ice, p.mood.light)
      }
      p.anchor('glow', cx, h * 0.95, u * 0.18, p.mood.light)
    }
  },
}

// =============================================================== night city

function skyline(p: Painter, base: number, d: number, maxH: number, lit: number): void {
  const { ctx, w, u, r } = p
  const c = L(p, d)
  let x = -u * 0.02
  while (x < w) {
    const bw = u * (0.04 + r() * 0.07)
    const bh = maxH * (0.35 + r() * 0.65)
    ctx.fillStyle = css(c)
    ctx.fillRect(x, base - bh, bw, bh)
    if (r() < 0.25) {
      ctx.fillRect(x + bw * 0.4, base - bh - u * 0.04, bw * 0.08, u * 0.04)
      if (d < 2.5) p.anchor('blink', x + bw * 0.44, base - bh - u * 0.04, u * 0.02, 0xff3a3a)
    } else if (r() < 0.2) {
      ctx.beginPath()
      ctx.moveTo(x, base - bh)
      ctx.lineTo(x + bw / 2, base - bh - bw * 0.6)
      ctx.lineTo(x + bw, base - bh)
      ctx.fill()
    }
    windows(ctx, x, base - bh + u * 0.01, bw, bh, Math.max(2, Math.round(bw / (u * 0.012))), Math.round(bh / (u * 0.016)), lit, d > 2.5 ? 0.25 : 0.4, r)
    x += bw + u * 0.004
  }
}

const nightCity: Archetype = {
  track: 'dusk',
  life: ['clouds'],
  moods: [
    { seed: 81, sky: [0x0a0620, 0x2a1050, 0x8a2a7a], ground: 0x08060e, light: 0xff5ad0, stars: 0.3, accents: [0xff3ab0, 0x3ad0ff] },
    { seed: 82, sky: [0x040a1a, 0x0c1e3a, 0x2a4a6a], ground: 0x04080e, light: 0xffd080, orb: { kind: 'moon', x: 0.2, y: 0.15, r: 0.045 }, stars: 0.3, accents: [0xffb03a, 0x3affd0] },
    { seed: 83, sky: [0x0a0e14, 0x1a222c, 0x3a4652], ground: 0x06080a, light: 0x6ad0ff, weather: ['rain'], accents: [0x3a9aff, 0xff3a6a] },
    { seed: 84, sky: [0x1a1a40, 0x7a3a5a, 0xf09050], ground: 0x0e0a14, light: 0xffb070, orb: { kind: 'sun', x: 0.7, y: 0.58, r: 0.08 }, accents: [0xff7a3a, 0xffe05a] },
    { seed: 85, sky: [0x06141a, 0x103a3a, 0x2a6a6a], ground: 0x040c0c, light: 0x6affd0, weather: ['fog'], accents: [0x3affb0, 0xb03aff] },
  ],
  back(p) {
    const { h } = p
    skyline(p, h * 0.66, 3.2, h * 0.22, mix(p.mood.light, 0xffe0a0, 0.5))
    haze(p, h * 0.64, h * 0.06, p.mood.sky[2], 0.5)
    skyline(p, h * 0.76, 2.1, h * 0.35, 0xffd890)
    haze(p, h * 0.78, h * 0.05, p.mood.sky[2], 0.3)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const acc = p.mood.accents ?? [p.mood.light]
    // Rooftops at both sides.
    ctx.fillStyle = css(g)
    ctx.fillRect(0, h * 0.62, w * 0.14, h)
    ctx.fillRect(w * 0.88, h * 0.7, w * 0.12, h)
    ctx.fillRect(0, h * 0.92, w, h * 0.08)
    windows(ctx, 0, h * 0.64, w * 0.14, h * 0.3, 6, 12, 0xffd890, 0.35, r)
    windows(ctx, w * 0.88, h * 0.72, w * 0.12, h * 0.22, 5, 9, 0xffd890, 0.35, r)
    // Water tower.
    const tx = w * 0.07
    const ty = h * 0.62
    ctx.strokeStyle = css(g)
    ctx.lineWidth = Math.max(1, u * 0.005)
    ctx.beginPath()
    ctx.moveTo(tx - u * 0.04, ty)
    ctx.lineTo(tx - u * 0.03, ty - u * 0.08)
    ctx.moveTo(tx + u * 0.04, ty)
    ctx.lineTo(tx + u * 0.03, ty - u * 0.08)
    ctx.stroke()
    ctx.fillStyle = css(mix(g, 0x3a2a20, 0.5))
    ctx.fillRect(tx - u * 0.045, ty - u * 0.17, u * 0.09, u * 0.09)
    ctx.beginPath()
    ctx.moveTo(tx - u * 0.05, ty - u * 0.17)
    ctx.lineTo(tx, ty - u * 0.21)
    ctx.lineTo(tx + u * 0.05, ty - u * 0.17)
    ctx.fill()
    // Antenna with a beacon.
    const ax = w * 0.94
    ctx.strokeStyle = css(g)
    ctx.beginPath()
    ctx.moveTo(ax, h * 0.7)
    ctx.lineTo(ax, h * 0.7 - u * 0.25)
    ctx.stroke()
    p.anchor('blink', ax, h * 0.7 - u * 0.25, u * 0.05, 0xff3a3a)
    // Neon signs.
    for (const [x, y, c] of [
      [w * 0.03, h * 0.7, acc[0]],
      [w * 0.9, h * 0.78, acc[1 % acc.length]],
    ] as const) {
      ctx.save()
      ctx.shadowColor = css(c)
      ctx.shadowBlur = u * 0.02
      ctx.strokeStyle = css(mix(c, 0xffffff, 0.4))
      ctx.lineWidth = Math.max(1, u * 0.005)
      ctx.strokeRect(x, y, u * 0.08, u * 0.035)
      ctx.beginPath()
      ctx.moveTo(x + u * 0.012, y + u * 0.025)
      ctx.lineTo(x + u * 0.025, y + u * 0.01)
      ctx.lineTo(x + u * 0.04, y + u * 0.025)
      ctx.lineTo(x + u * 0.055, y + u * 0.01)
      ctx.lineTo(x + u * 0.068, y + u * 0.025)
      ctx.stroke()
      ctx.restore()
      p.anchor('glow', x + u * 0.04, y + u * 0.018, u * 0.12, c)
    }
    p.anchor('beam', w * 0.25, h * 1.02, u * 0.9, acc[0])
    p.anchor('beam', w * 0.75, h * 1.02, u * 0.9, acc[1 % acc.length])
  },
}

// ========================================================== mushroom forest

function mushroom(p: Painter, x: number, y: number, hgt: number, cap: number, stem: number, glowAnchor: boolean): void {
  const { ctx, r } = p
  const cw = hgt * (0.45 + r() * 0.25)
  const lean = (r() - 0.5) * hgt * 0.2
  ctx.beginPath()
  ctx.moveTo(x - hgt * 0.06, y)
  ctx.quadraticCurveTo(x - hgt * 0.04 + lean * 0.5, y - hgt * 0.5, x - hgt * 0.04 + lean, y - hgt * 0.85)
  ctx.lineTo(x + hgt * 0.04 + lean, y - hgt * 0.85)
  ctx.quadraticCurveTo(x + hgt * 0.04 + lean * 0.5, y - hgt * 0.5, x + hgt * 0.07, y)
  ctx.closePath()
  litFill(ctx, stem, p.mood.light, x - hgt * 0.06, 0, x + hgt * 0.06, 0, 0.35)
  const cx = x + lean
  const cy = y - hgt * 0.85
  // Glowing gills under the cap.
  p.ctx.save()
  p.ctx.globalCompositeOperation = 'lighter'
  glow(ctx, cx, cy + hgt * 0.02, cw * 1.1, cap, 0.35)
  p.ctx.restore()
  ctx.beginPath()
  ctx.ellipse(cx, cy, cw, hgt * 0.22, 0, Math.PI, 0)
  ctx.quadraticCurveTo(cx, cy + hgt * 0.06, cx - cw, cy)
  const g = ctx.createRadialGradient(cx - cw * 0.3, cy - hgt * 0.15, cw * 0.05, cx, cy, cw)
  g.addColorStop(0, css(mix(cap, 0xffffff, 0.45)))
  g.addColorStop(0.6, css(cap))
  g.addColorStop(1, css(shade(cap, 0.5)))
  ctx.fillStyle = g
  ctx.fill()
  ctx.fillStyle = css(mix(cap, 0xffffff, 0.7), 0.85)
  for (let i = 0; i < 6; i++) {
    const a = Math.PI + (0.15 + r() * 0.7) * Math.PI
    const rr = r() * 0.8
    ctx.beginPath()
    ctx.ellipse(cx + Math.cos(a) * cw * rr, cy + Math.sin(a) * hgt * 0.18 * rr, cw * 0.07, hgt * 0.03, 0, 0, TAU)
    ctx.fill()
  }
  if (glowAnchor) p.anchor('glow', cx, cy, cw * 2.2, cap)
}

const mushroomForest: Archetype = {
  track: 'jungle',
  life: ['spores', 'fireflies'],
  moods: [
    { seed: 91, sky: [0x0a0a24, 0x1e1a4a, 0x4a3a7a], ground: 0x08061a, light: 0x8af0ff, accents: [0x7a4ad0, 0x3ad0ff], stars: 0.4 },
    { seed: 92, sky: [0x041416, 0x0c3434, 0x2a6a60], ground: 0x041010, light: 0xa0ffd0, accents: [0x2ad0a0, 0xd05aff] },
    { seed: 93, sky: [0x1a0a20, 0x4a1a4a, 0x9a4a7a], ground: 0x10060e, light: 0xffa0e0, accents: [0xff4a8a, 0xffd05a], weather: ['fog'] },
    { seed: 94, sky: [0x141008, 0x3a2a14, 0x7a5a2a], ground: 0x0c0a04, light: 0xffd080, accents: [0xff7a2a, 0xffe05a] },
    { seed: 95, sky: [0x06140a, 0x123a1a, 0x3a7a3a], ground: 0x040c06, light: 0xd0ff80, accents: [0x8aff3a, 0x3affd0], weather: ['fog'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    const acc = p.mood.accents ?? [p.mood.light]
    for (let i = 0; i < 18; i++) {
      const x = r() * w
      const c = L(p, 3.3)
      ctx.fillStyle = css(c)
      ctx.fillRect(x, 0, u * (0.01 + r() * 0.03), h)
    }
    haze(p, h * 0.55, h * 0.2, p.mood.sky[2], 0.4)
    ridge(p, h * 0.7, h * 0.06, L(p, 2.6), { seed: 22 })
    for (let i = 0; i < 6; i++) {
      mushroom(p, r() * w, h * 0.7, u * (0.2 + r() * 0.25), mix(acc[i % acc.length], L(p, 2.4), 0.45), L(p, 2.4), false)
    }
    haze(p, h * 0.74, h * 0.05, p.mood.sky[2], 0.35)
    ridge(p, h * 0.82, h * 0.06, L(p, 1.5), { seed: 23 })
    for (let i = 0; i < 8; i++) {
      mushroom(p, r() * w, h * 0.82, u * (0.08 + r() * 0.1), mix(acc[i % acc.length], L(p, 1.4), 0.25), L(p, 1.4), false)
    }
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const acc = p.mood.accents ?? [p.mood.light]
    ridge(p, h * 0.95, h * 0.05, g, { seed: 24 })
    const stem = mix(g, 0xd8d0c0, 0.35)
    mushroom(p, w * 0.06, h * 1.0, u * 0.6, acc[0], stem, true)
    mushroom(p, w * 0.17, h * 1.0, u * 0.25, acc[1 % acc.length], stem, true)
    mushroom(p, w * 0.93, h * 1.0, u * 0.5, acc[1 % acc.length], stem, true)
    mushroom(p, w * 0.84, h * 1.0, u * 0.2, acc[0], stem, true)
    for (let i = 0; i < 10; i++) {
      const x = i < 5 ? w * (0.2 + r() * 0.12) : w * (0.66 + r() * 0.14)
      mushroom(p, x, h * (0.99 + r() * 0.01), u * (0.04 + r() * 0.05), acc[i % acc.length], stem, false)
    }
    // Ferns.
    ctx.strokeStyle = css(mix(g, 0x1a3a2a, 0.4))
    ctx.lineWidth = Math.max(1, u * 0.003)
    for (let i = 0; i < 16; i++) {
      const x = r() * w
      const y = h
      const len = u * (0.06 + r() * 0.08)
      const a = -Math.PI / 2 + (r() - 0.5) * 1.4
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.6, y + Math.sin(a) * len * 0.6 - len * 0.2, x + Math.cos(a) * len, y + Math.sin(a) * len)
      ctx.stroke()
    }
  },
}

export const ARCHETYPES_A = {
  graveyard,
  ruins,
  underwater,
  volcano,
  castle: hauntedCastle,
  jungle: jungleTemple,
  desert,
  iceCave,
  city: nightCity,
  mushroom: mushroomForest,
} satisfies Record<string, Archetype>
