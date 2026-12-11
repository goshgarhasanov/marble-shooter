/**
 * Scene archetypes 11-20: sky islands, coral reef, crystal cave, steampunk
 * factory, cherry-blossom Japan, aurora tundra, swamp, space station, candy
 * land, pirate cove.
 */
import {
  type Archetype,
  type Painter,
  TAU,
  brazier,
  bushTree,
  cloud,
  crystal,
  css,
  glow,
  haze,
  lantern,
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

// ============================================================== sky islands

function island(p: Painter, x: number, y: number, s: number, color: number, grass: number, trees: boolean, fall: boolean): void {
  const { ctx, r } = p
  // Rocky underside hanging to a point.
  ctx.beginPath()
  ctx.moveTo(x - s, y)
  for (let i = 0; i <= 8; i++) {
    const t = i / 8
    const px = x - s + t * s * 2
    const py = y + Math.sin(t * Math.PI) * s * (0.7 + r() * 0.3) + (i === 4 ? s * 0.4 : 0)
    ctx.lineTo(px, py)
  }
  ctx.closePath()
  litFill(ctx, color, p.mood.light, x - s, y, x + s, y + s, 0.3)
  // Strata.
  ctx.strokeStyle = css(shade(color, 0.7), 0.6)
  ctx.lineWidth = Math.max(1, s * 0.02)
  for (let i = 1; i < 4; i++) {
    ctx.beginPath()
    ctx.moveTo(x - s * (1 - i * 0.18), y + s * i * 0.12)
    ctx.lineTo(x + s * (1 - i * 0.18), y + s * i * 0.12)
    ctx.stroke()
  }
  // Grass cap.
  ctx.fillStyle = css(grass)
  ctx.beginPath()
  ctx.ellipse(x, y, s * 1.04, s * 0.12, 0, Math.PI, 0)
  ctx.lineTo(x + s * 1.04, y + s * 0.05)
  ctx.lineTo(x - s * 1.04, y + s * 0.05)
  ctx.fill()
  if (trees) {
    for (let i = 0; i < 3; i++) bushTree(ctx, x + (r() - 0.5) * s * 1.2, y, s * (0.4 + r() * 0.3), grass, p.mood.light, r)
  }
  if (fall) {
    const fx = x + s * 0.5
    vgrad(ctx, fx - s * 0.04, y, s * 0.08, s * 1.8, [
      [0, css(0xe8f8ff, 0.85)],
      [1, css(0xe8f8ff, 0)],
    ])
    p.anchor('fall', fx, y + s * 0.1, s * 0.08)
  }
}

const skyIslands: Archetype = {
  track: 'temple',
  life: ['clouds', 'birds'],
  moods: [
    { seed: 101, sky: [0x2a70c8, 0x7ab8e8, 0xd8f0ff], ground: 0x24341c, light: 0xfff8e0, orb: { kind: 'sun', x: 0.75, y: 0.15, r: 0.05 } },
    { seed: 102, sky: [0x3a2a6a, 0xc06a8a, 0xffc080], ground: 0x261822, light: 0xffd0a0, orb: { kind: 'sun', x: 0.3, y: 0.5, r: 0.08 } },
    { seed: 103, sky: [0x060c24, 0x142050, 0x3a4a80], ground: 0x0c1020, light: 0xd0d8ff, orb: { kind: 'moon', x: 0.7, y: 0.2, r: 0.06 }, stars: 0.8 },
    { seed: 104, sky: [0x4a7aa0, 0xa0d0c0, 0xf8f0d0], ground: 0x223a26, light: 0xffffe0, orb: { kind: 'sun', x: 0.2, y: 0.38, r: 0.05 } },
    { seed: 105, sky: [0x1a1a3a, 0x3a3a6a, 0x7a7aa0], ground: 0x14142a, light: 0xe0e0ff, weather: ['rain', 'lightning'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    for (let i = 0; i < 10; i++) cloud(ctx, r() * w, h * (0.15 + r() * 0.5), u * (0.08 + r() * 0.12), mix(p.mood.sky[2], 0xffffff, 0.4), 0.25, r)
    for (let i = 0; i < 5; i++) {
      const s = u * (0.04 + r() * 0.06)
      island(p, w * (0.1 + r() * 0.8), h * (0.25 + r() * 0.35), s, L(p, 2.6), mix(L(p, 2.6), 0x4a8a3a, 0.25), true, r() < 0.5)
    }
    // Sea of clouds below.
    for (let i = 0; i < 30; i++) cloud(ctx, r() * w, h * (0.8 + r() * 0.2), u * (0.1 + r() * 0.1), mix(p.mood.sky[2], 0xffffff, 0.5), 0.35, r)
    haze(p, h * 0.85, h * 0.12, mix(p.mood.sky[2], 0xffffff, 0.3), 0.5)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const grass = mix(g, 0x3a7a2a, 0.45)
    island(p, w * 0.06, h * 0.5, u * 0.22, mix(g, 0x5a4a3a, 0.3), grass, true, true)
    island(p, w * 0.95, h * 0.68, u * 0.18, mix(g, 0x5a4a3a, 0.3), grass, true, true)
    island(p, w * 0.2, h * 0.88, u * 0.08, mix(g, 0x5a4a3a, 0.3), grass, false, false)
    island(p, w * 0.82, h * 0.25, u * 0.06, mix(g, 0x5a4a3a, 0.3), grass, false, false)
    // A tiny shrine on the big island.
    ctx.fillStyle = css(mix(g, 0xd8c8a0, 0.5))
    ctx.fillRect(w * 0.06 - u * 0.05, h * 0.5 - u * 0.09, u * 0.1, u * 0.09)
    ctx.beginPath()
    ctx.moveTo(w * 0.06 - u * 0.065, h * 0.5 - u * 0.09)
    ctx.lineTo(w * 0.06, h * 0.5 - u * 0.14)
    ctx.lineTo(w * 0.06 + u * 0.065, h * 0.5 - u * 0.09)
    ctx.fill()
    p.anchor('glow', w * 0.06, h * 0.5 - u * 0.04, u * 0.08, p.mood.light)
    // Front clouds at the bottom corners.
    for (let i = 0; i < 12; i++) cloud(ctx, i < 6 ? r() * w * 0.3 : w - r() * w * 0.3, h * (0.95 + r() * 0.05), u * (0.06 + r() * 0.06), mix(p.mood.sky[2], 0xffffff, 0.6), 0.35, r)
  },
}

// ================================================================ coral reef

function coral(p: Painter, x: number, y: number, s: number, color: number, kind: number): void {
  const { ctx, r } = p
  const lit = mix(color, 0xffffff, 0.3)
  if (kind === 0) {
    // Branching.
    ctx.strokeStyle = css(color)
    ctx.lineCap = 'round'
    const br = (bx: number, by: number, len: number, a: number, wid: number, d: number): void => {
      const ex = bx + Math.cos(a) * len
      const ey = by + Math.sin(a) * len
      ctx.lineWidth = wid
      ctx.strokeStyle = css(mix(color, lit, 1 - d / 4))
      ctx.beginPath()
      ctx.moveTo(bx, by)
      ctx.lineTo(ex, ey)
      ctx.stroke()
      if (d <= 0) return
      br(ex, ey, len * 0.75, a - 0.4 - r() * 0.3, wid * 0.75, d - 1)
      br(ex, ey, len * 0.75, a + 0.4 + r() * 0.3, wid * 0.75, d - 1)
    }
    br(x, y, s * 0.35, -Math.PI / 2, s * 0.08, 4)
  } else if (kind === 1) {
    // Sea fan: a lacy disc.
    ctx.save()
    ctx.translate(x, y)
    const g = ctx.createRadialGradient(0, -s * 0.5, 0, 0, -s * 0.5, s * 0.6)
    g.addColorStop(0, css(lit, 0.95))
    g.addColorStop(1, css(color, 0.75))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(0, -s * 0.5, s * 0.5, s * 0.5, 0, Math.PI * 0.95, Math.PI * 2.05)
    ctx.lineTo(0, 0)
    ctx.fill()
    ctx.strokeStyle = css(shade(color, 0.6), 0.6)
    ctx.lineWidth = Math.max(1, s * 0.01)
    for (let i = 0; i < 12; i++) {
      const a = Math.PI + (i / 11) * Math.PI
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(Math.cos(a) * s * 0.5, -s * 0.5 + Math.sin(a) * s * 0.5)
      ctx.stroke()
    }
    ctx.restore()
  } else if (kind === 2) {
    // Brain coral dome.
    ctx.beginPath()
    ctx.ellipse(x, y, s * 0.35, s * 0.25, 0, Math.PI, 0)
    ctx.closePath()
    litFill(ctx, color, 0xffffff, x - s * 0.3, y - s * 0.3, x + s * 0.3, y, 0.35)
    ctx.strokeStyle = css(shade(color, 0.6), 0.7)
    ctx.lineWidth = Math.max(1, s * 0.015)
    for (let i = 0; i < 5; i++) {
      ctx.beginPath()
      ctx.ellipse(x, y, s * (0.3 - i * 0.055), s * (0.2 - i * 0.04), 0, Math.PI, 0)
      ctx.stroke()
    }
  } else {
    // Tube sponges.
    for (let i = 0; i < 4; i++) {
      const tx = x + (i - 1.5) * s * 0.12
      const th = s * (0.3 + r() * 0.4)
      ctx.beginPath()
      ctx.roundRect(tx - s * 0.05, y - th, s * 0.1, th, s * 0.04)
      litFill(ctx, color, 0xffffff, tx - s * 0.05, 0, tx + s * 0.05, 0, 0.4)
      ctx.fillStyle = css(shade(color, 0.4))
      ctx.beginPath()
      ctx.ellipse(tx, y - th, s * 0.04, s * 0.015, 0, 0, TAU)
      ctx.fill()
    }
  }
}

const reef: Archetype = {
  track: 'abyss',
  life: ['fish', 'bubbles', 'godrays'],
  moods: [
    { seed: 111, sky: [0x5ad8e0, 0x1a90b0, 0x0a4a6a], haze: 0x1a7a9a, ground: 0x0a2a3a, light: 0xd0ffff, accents: [0xff6a8a, 0xffa03a, 0xc05aff, 0xffe05a] },
    { seed: 112, sky: [0x7ac0b0, 0x3a7a8a, 0x163a4a], haze: 0x3a6a78, ground: 0x0a1e26, light: 0xffe0a0, accents: [0xff7a5a, 0xffd05a, 0xff5aa0, 0x5affd0] },
    { seed: 113, sky: [0x3a8ae0, 0x1a4aa0, 0x0a1a50], haze: 0x1a3a8a, ground: 0x060e2a, light: 0xc0e0ff, accents: [0xff5a7a, 0x5affe0, 0xffa05a, 0xe05aff] },
    { seed: 114, sky: [0x0e3a4a, 0x08202e, 0x020a12], haze: 0x082030, ground: 0x01070c, light: 0x7affe0, accents: [0x3affd0, 0xd05aff, 0x5a8aff, 0xff5ad0], weather: ['fireflies'] },
    { seed: 115, sky: [0x8ae0b0, 0x3aa08a, 0x14504a], haze: 0x2a806a, ground: 0x0a2a24, light: 0xf0ffd0, accents: [0xff8a5a, 0xffe05a, 0xff5a8a, 0x8a5aff] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    // Caustic net near the surface.
    additive(p, () => {
      ctx.strokeStyle = css(p.mood.light, 0.07)
      ctx.lineWidth = Math.max(1, u * 0.006)
      for (let i = 0; i < 60; i++) {
        const x = r() * w
        const y = r() * h * 0.35
        ctx.beginPath()
        ctx.ellipse(x, y, u * (0.03 + r() * 0.04), u * (0.01 + r() * 0.015), r() * 3, 0, TAU)
        ctx.stroke()
      }
    })
    shafts(p, w * 0.5, p.mood.light, 0.18, 9, 1.6)
    ridge(p, h * 0.7, h * 0.12, L(p, 3), { seed: 25, jag: 0.6 })
    const acc = p.mood.accents ?? [p.mood.light]
    for (let i = 0; i < 18; i++) coral(p, r() * w, h * (0.7 + r() * 0.03), u * (0.08 + r() * 0.08), mix(acc[i % acc.length], L(p, 2.6), 0.65), i % 4)
    haze(p, h * 0.74, h * 0.06, p.mood.haze ?? p.mood.sky[1], 0.45)
    ridge(p, h * 0.82, h * 0.06, L(p, 1.6), { seed: 26, jag: 0.4 })
    for (let i = 0; i < 16; i++) coral(p, r() * w, h * (0.82 + r() * 0.02), u * (0.08 + r() * 0.08), mix(acc[i % acc.length], L(p, 1.6), 0.4), i % 4)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const acc = p.mood.accents ?? [p.mood.light]
    ridge(p, h * 0.95, h * 0.04, mix(g, 0xc0a070, 0.3), { seed: 27, jag: 0.2, light: 0.3 })
    const spots = [0.02, 0.08, 0.14, 0.2, 0.8, 0.86, 0.92, 0.98, 0.32, 0.66]
    spots.forEach((sx, i) => coral(p, w * sx + (r() - 0.5) * u * 0.03, h * (0.98 + r() * 0.02), u * (i < 8 ? 0.2 + r() * 0.18 : 0.1), acc[i % acc.length], i % 4))
    // Starfish.
    for (let k = 0; k < 3; k++) {
      const sx = w * (0.25 + r() * 0.5)
      const sy = h * (0.97 + r() * 0.02)
      const s = u * 0.018
      ctx.fillStyle = css(acc[(k + 1) % acc.length])
      ctx.beginPath()
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * TAU
        const rr = i % 2 ? s * 0.4 : s
        ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr * 0.6)
      }
      ctx.fill()
    }
    for (let i = 0; i < 4; i++) p.anchor('kelp', i < 2 ? w * (0.1 + r() * 0.12) : w * (0.78 + r() * 0.12), h * 1.01, u * (0.2 + r() * 0.15), mix(g, 0x3a8a4a, 0.6))
  },
}

// ============================================================= crystal cave

const crystalCave: Archetype = {
  track: 'ice',
  life: ['sparkles', 'dust'],
  moods: [
    { seed: 121, sky: [0x0a0614, 0x1e1030, 0x3a1e50], ground: 0x07040c, light: 0xd08aff, accents: [0xb05aff, 0x5ad0ff] },
    { seed: 122, sky: [0x020c08, 0x0a2418, 0x14402a], ground: 0x020806, light: 0x6aff9a, accents: [0x2ad07a, 0x9aff5a] },
    { seed: 123, sky: [0x0e0406, 0x2a0a12, 0x4a1420], ground: 0x080204, light: 0xff6a8a, accents: [0xff3a5a, 0xffa04a] },
    { seed: 124, sky: [0x02061a, 0x0a1640, 0x16306a], ground: 0x02040e, light: 0x6ab0ff, accents: [0x3a7aff, 0x5affff] },
    { seed: 125, sky: [0x08060e, 0x1a1428, 0x2a2440], ground: 0x050408, light: 0xffffff, accents: [0xff5ad0, 0x5ad0ff, 0xffe05a, 0x7aff7a] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    const acc = p.mood.accents ?? [p.mood.light]
    // Rock strata of the far wall.
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = css(L(p, 2.6 - (i % 3) * 0.3), 0.5)
      ctx.beginPath()
      ctx.ellipse(r() * w, r() * h * 0.7, u * (0.2 + r() * 0.3), u * (0.05 + r() * 0.08), (r() - 0.5) * 0.5, 0, TAU)
      ctx.fill()
    }
    for (let k = 0; k < 7; k++) {
      const cx = r() * w
      const cy = h * (0.55 + r() * 0.25)
      const c = mix(acc[k % acc.length], L(p, 2.2), 0.45)
      additive(p, () => glow(ctx, cx, cy - u * 0.05, u * 0.25, acc[k % acc.length], 0.3))
      for (let i = 0; i < 5; i++) crystal(ctx, cx + (r() - 0.5) * u * 0.1, cy, u * (0.05 + r() * 0.12), u * (0.02 + r() * 0.02), (r() - 0.5) * 1.2, c, p.mood.light)
    }
    haze(p, h * 0.8, h * 0.1, p.mood.sky[2], 0.4)
    ridge(p, h * 0.86, h * 0.05, L(p, 1.3), { seed: 28, jag: 0.8 })
    // Stalactites.
    ctx.fillStyle = css(L(p, 1.4))
    for (let i = 0; i < 26; i++) {
      const x = r() * w
      const len = u * (0.05 + r() * 0.2)
      ctx.beginPath()
      ctx.moveTo(x - len * 0.15, 0)
      ctx.lineTo(x, len)
      ctx.lineTo(x + len * 0.15, 0)
      ctx.fill()
    }
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const acc = p.mood.accents ?? [p.mood.light]
    ridge(p, h * 0.96, h * 0.05, g, { seed: 29, jag: 1 })
    const clusters: Array<[number, number, number]> = [
      [0.05, 0.98, 1],
      [0.95, 0.99, 0.9],
      [0.22, 1.0, 0.45],
      [0.75, 1.0, 0.5],
      [0.02, 0.45, 0.4],
      [0.98, 0.3, 0.35],
    ]
    clusters.forEach(([fx, fy, k], i) => {
      const cx = w * fx
      const cy = h * fy
      const c = acc[i % acc.length]
      additive(p, () => glow(ctx, cx, cy - u * 0.1 * k, u * 0.35 * k, c, 0.35))
      for (let j = 0; j < 7; j++) {
        const ang = (fx < 0.5 ? 1 : -1) * (0.1 + r() * 0.7) * (j % 2 ? 1 : -0.5)
        crystal(ctx, cx + (r() - 0.5) * u * 0.12 * k, cy, u * (0.12 + r() * 0.25) * k, u * (0.04 + r() * 0.03) * k, ang, c, p.mood.light)
      }
      p.anchor('glow', cx, cy - u * 0.1 * k, u * 0.4 * k, c)
    })
  },
}

// ======================================================== steampunk factory

const steampunk: Archetype = {
  track: 'volcano',
  life: ['steam', 'embers'],
  moods: [
    { seed: 131, sky: [0x1a120a, 0x4a2e14, 0xa06a2a], ground: 0x0e0a06, light: 0xffb04a },
    { seed: 132, sky: [0x10140c, 0x2a3420, 0x5a6a3a], ground: 0x0a0c06, light: 0xd0ff8a },
    { seed: 133, sky: [0x060810, 0x141a28, 0x3a3040], ground: 0x06060a, light: 0xff8a4a, stars: 0.3, orb: { kind: 'moon', x: 0.25, y: 0.15, r: 0.04 } },
    { seed: 134, sky: [0x10161c, 0x26323e, 0x4a5a68], ground: 0x080a0e, light: 0xffd08a, weather: ['rain'] },
    { seed: 135, sky: [0x14060a, 0x3a1010, 0x8a2a14], ground: 0x0c0404, light: 0xff7a2a, weather: ['ash'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    const factory = (base: number, d: number, maxH: number): void => {
      const c = L(p, d)
      let x = -u * 0.03
      while (x < w) {
        const bw = u * (0.08 + r() * 0.12)
        const bh = maxH * (0.4 + r() * 0.5)
        ctx.fillStyle = css(c)
        // Saw-tooth roof.
        ctx.beginPath()
        ctx.moveTo(x, base)
        ctx.lineTo(x, base - bh)
        const teeth = 3
        for (let i = 0; i < teeth; i++) {
          ctx.lineTo(x + ((i + 0.8) * bw) / teeth, base - bh - u * 0.03)
          ctx.lineTo(x + ((i + 1) * bw) / teeth, base - bh)
        }
        ctx.lineTo(x + bw, base)
        ctx.fill()
        windows(ctx, x, base - bh + u * 0.02, bw, bh * 0.6, Math.round(bw / (u * 0.02)), 3, p.mood.light, d > 2.5 ? 0.3 : 0.55, r)
        if (r() < 0.6) {
          const sx = x + bw * (0.2 + r() * 0.6)
          const sh = maxH * (0.6 + r() * 0.7)
          ctx.fillStyle = css(c)
          ctx.fillRect(sx - u * 0.012, base - bh - sh, u * 0.024, sh)
          ctx.fillRect(sx - u * 0.016, base - bh - sh, u * 0.032, u * 0.012)
          if (d < 3) p.anchor('smoke', sx, base - bh - sh, u * 0.08 * (3.5 - d))
        }
        x += bw + u * 0.01
      }
    }
    factory(h * 0.64, 3.2, h * 0.16)
    haze(p, h * 0.64, h * 0.06, p.mood.sky[2], 0.45)
    factory(h * 0.78, 2.1, h * 0.2)
    // Pipes across the mid ground.
    ctx.strokeStyle = css(L(p, 1.6))
    ctx.lineWidth = u * 0.018
    ctx.beginPath()
    ctx.moveTo(0, h * 0.74)
    ctx.lineTo(w * 0.3, h * 0.74)
    ctx.quadraticCurveTo(w * 0.34, h * 0.74, w * 0.34, h * 0.7)
    ctx.lineTo(w * 0.34, h * 0.66)
    ctx.moveTo(w * 0.55, h * 0.8)
    ctx.lineTo(w, h * 0.8)
    ctx.stroke()
  },
  front(p) {
    const { ctx, w, h, u } = p
    const g = L(p, 0)
    const brass = mix(g, 0x8a6a2a, 0.55)
    const copper = mix(g, 0x8a4a2a, 0.55)
    ctx.fillStyle = css(g)
    ctx.fillRect(0, h * 0.94, w, h * 0.06)
    // Big pipes with flanges.
    for (const [y, x0, x1] of [
      [h * 0.93, 0, w * 0.35],
      [h * 0.95, w * 0.62, w],
    ] as const) {
      const pg = ctx.createLinearGradient(0, y - u * 0.025, 0, y + u * 0.025)
      pg.addColorStop(0, css(mix(copper, p.mood.light, 0.4)))
      pg.addColorStop(0.5, css(copper))
      pg.addColorStop(1, css(shade(copper, 0.5)))
      ctx.fillStyle = pg
      ctx.fillRect(x0, y - u * 0.025, x1 - x0, u * 0.05)
      for (let x = x0 + u * 0.05; x < x1; x += u * 0.16) {
        ctx.fillStyle = css(brass)
        ctx.fillRect(x, y - u * 0.033, u * 0.018, u * 0.066)
      }
    }
    // Vertical pipe and pressure gauge on the right.
    const vx = w * 0.95
    ctx.fillStyle = css(copper)
    ctx.fillRect(vx - u * 0.02, h * 0.3, u * 0.04, h * 0.65)
    ctx.beginPath()
    ctx.arc(vx - u * 0.06, h * 0.55, u * 0.04, 0, TAU)
    litFill(ctx, brass, p.mood.light, vx - u * 0.1, h * 0.5, vx, h * 0.6, 0.5)
    ctx.fillStyle = css(0xe8dcc0)
    ctx.beginPath()
    ctx.arc(vx - u * 0.06, h * 0.55, u * 0.03, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = css(0x8a1a1a)
    ctx.lineWidth = Math.max(1, u * 0.004)
    ctx.beginPath()
    ctx.moveTo(vx - u * 0.06, h * 0.55)
    ctx.lineTo(vx - u * 0.04, h * 0.535)
    ctx.stroke()
    p.anchor('smoke', vx, h * 0.3, u * 0.06)
    // Gears: live, turning sprites.
    p.anchor('gear', w * 0.03, h * 0.62, u * 0.17, brass)
    p.anchor('gear', w * 0.13, h * 0.78, u * 0.1, copper)
    p.anchor('gear', w * 0.06, h * 0.9, u * 0.07, brass)
    p.anchor('gear', w * 0.87, h * 0.82, u * 0.12, brass)
    p.anchor('gear', w * 1.0, h * 0.68, u * 0.1, copper)
    // Furnace mouth.
    const fx = w * 0.24
    ctx.fillStyle = css(shade(g, 1.4))
    ctx.fillRect(fx - u * 0.07, h * 0.94 - u * 0.1, u * 0.14, u * 0.1)
    vgrad(ctx, fx - u * 0.04, h * 0.94 - u * 0.065, u * 0.08, u * 0.05, [
      [0, css(0xff5a1a)],
      [1, css(0xffd060)],
    ])
    p.anchor('glow', fx, h * 0.94 - u * 0.04, u * 0.2, 0xff7a2a)
  },
}

// ===================================================== cherry-blossom Japan

function torii(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: number): void {
  ctx.fillStyle = css(color)
  ctx.fillRect(x - s * 0.4, y - s, s * 0.08, s)
  ctx.fillRect(x + s * 0.32, y - s, s * 0.08, s)
  ctx.fillRect(x - s * 0.48, y - s * 0.78, s * 0.96, s * 0.06)
  ctx.beginPath()
  ctx.moveTo(x - s * 0.6, y - s * 0.98)
  ctx.quadraticCurveTo(x, y - s * 0.9, x + s * 0.6, y - s * 0.98)
  ctx.lineTo(x + s * 0.62, y - s * 1.06)
  ctx.quadraticCurveTo(x, y - s * 0.98, x - s * 0.62, y - s * 1.06)
  ctx.fill()
  ctx.fillStyle = css(0x111111, 0.6)
  ctx.fillRect(x - s * 0.55, y - s * 0.95, s * 1.1, s * 0.03)
}

function pagoda(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: number): void {
  ctx.fillStyle = css(color)
  for (let i = 0; i < 5; i++) {
    const wid = s * (0.5 - i * 0.07)
    const ty = y - i * s * 0.22
    ctx.fillRect(x - wid * 0.6, ty - s * 0.16, wid * 1.2, s * 0.16)
    ctx.beginPath()
    ctx.moveTo(x - wid * 1.05, ty - s * 0.15)
    ctx.quadraticCurveTo(x - wid * 0.6, ty - s * 0.19, x, ty - s * 0.25)
    ctx.quadraticCurveTo(x + wid * 0.6, ty - s * 0.19, x + wid * 1.05, ty - s * 0.15)
    ctx.fill()
  }
  ctx.fillRect(x - s * 0.01, y - s * 1.35, s * 0.02, s * 0.3)
}

const sakura: Archetype = {
  track: 'dusk',
  life: ['petals', 'birds'],
  moods: [
    { seed: 141, sky: [0x5a90c8, 0xb0c8e0, 0xf8e0e8], ground: 0x26161e, light: 0xfff0f0, orb: { kind: 'sun', x: 0.8, y: 0.2, r: 0.04 } },
    { seed: 142, sky: [0x3a2a5a, 0xd07a8a, 0xffb880], ground: 0x22101a, light: 0xffc0a0, orb: { kind: 'sun', x: 0.5, y: 0.42, r: 0.11, color: 0xff6a4a } },
    { seed: 143, sky: [0x080a1e, 0x1a1e40, 0x3a3a60], ground: 0x0a0a14, light: 0xffd0e0, orb: { kind: 'moon', x: 0.72, y: 0.18, r: 0.07 }, stars: 0.5, weather: ['fireflies'] },
    { seed: 144, sky: [0x7a8a9a, 0xb0b8c4, 0xdcdcdc], ground: 0x2e262e, light: 0xffffff, weather: ['fog'] },
    { seed: 145, sky: [0x1a1440, 0x5a3a7a, 0xd08ab0], ground: 0x140e1e, light: 0xffd8f0, orb: { kind: 'moon', x: 0.25, y: 0.2, r: 0.04 }, stars: 0.3 },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    // A lone snow-capped volcano.
    const fx = w * (0.3 + r() * 0.4)
    const base = h * 0.66
    const top = h * 0.32
    const c = L(p, 3.2)
    ctx.beginPath()
    ctx.moveTo(fx - u * 0.9, base)
    ctx.quadraticCurveTo(fx - u * 0.25, top + u * 0.08, fx - u * 0.08, top)
    ctx.lineTo(fx + u * 0.08, top)
    ctx.quadraticCurveTo(fx + u * 0.25, top + u * 0.08, fx + u * 0.9, base)
    ctx.closePath()
    litFill(ctx, c, p.mood.light, fx - u * 0.5, 0, fx + u * 0.5, 0, 0.2)
    ctx.fillStyle = css(mix(0xffffff, p.mood.light, 0.3), 0.9)
    ctx.beginPath()
    ctx.moveTo(fx - u * 0.08, top)
    ctx.lineTo(fx + u * 0.08, top)
    ctx.lineTo(fx + u * 0.17, top + u * 0.08)
    for (let i = 0; i < 6; i++) ctx.lineTo(fx + u * (0.12 - i * 0.05), top + u * (0.06 + (i % 2) * 0.04))
    ctx.lineTo(fx - u * 0.17, top + u * 0.08)
    ctx.closePath()
    ctx.fill()
    haze(p, h * 0.62, h * 0.08, p.mood.sky[2], 0.55)
    ridge(p, h * 0.72, h * 0.08, L(p, 2.1), { seed: 30 })
    pagoda(ctx, w * (fx > w * 0.5 ? 0.22 : 0.78), h * 0.7, u * 0.3, L(p, 2))
    for (let i = 0; i < 12; i++) bushTree(ctx, r() * w, h * 0.73, u * (0.06 + r() * 0.06), L(p, 1.9), p.mood.light, r, true, mix(0xffb0c8, L(p, 1.9), 0.5))
    haze(p, h * 0.76, h * 0.04, p.mood.sky[2], 0.3)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    ridge(p, h * 0.95, h * 0.04, g, { seed: 31 })
    const pink = mix(0xffa8c8, p.mood.light, 0.2)
    // Cherry trees overhanging from the corners.
    for (const [x, dir] of [
      [w * 0.02, 1],
      [w * 0.98, -1],
    ] as const) {
      ctx.strokeStyle = css(mix(g, 0x2a1a14, 0.4))
      ctx.lineCap = 'round'
      ctx.lineWidth = u * 0.04
      ctx.beginPath()
      ctx.moveTo(x, h)
      ctx.quadraticCurveTo(x + dir * u * 0.05, h * 0.6, x + dir * u * 0.22, h * 0.35)
      ctx.stroke()
      ctx.lineWidth = u * 0.018
      ctx.beginPath()
      ctx.moveTo(x + dir * u * 0.04, h * 0.65)
      ctx.quadraticCurveTo(x + dir * u * 0.2, h * 0.6, x + dir * u * 0.3, h * 0.52)
      ctx.stroke()
      for (let i = 0; i < 40; i++) {
        const bx = x + dir * u * (0.02 + r() * 0.36)
        const by = h * (0.25 + r() * 0.42)
        const br = u * (0.02 + r() * 0.045)
        const tint = mix(pink, 0xffffff, r() * 0.4)
        const gr = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.1, bx, by, br)
        gr.addColorStop(0, css(mix(tint, 0xffffff, 0.4)))
        gr.addColorStop(1, css(shade(tint, 0.72)))
        ctx.fillStyle = gr
        ctx.beginPath()
        ctx.arc(bx, by, br, 0, TAU)
        ctx.fill()
      }
    }
    torii(ctx, w * 0.84, h * 0.96, u * 0.3, mix(0xc0301e, g, 0.25))
    // Stone lanterns.
    for (const x of [w * 0.2, w * 0.7]) {
      const y = h * 0.97
      const s = u * 0.05
      ctx.fillStyle = css(mix(g, 0x6a6a6a, 0.4))
      ctx.fillRect(x - s * 0.2, y - s * 1.2, s * 0.4, s * 1.2)
      ctx.fillRect(x - s * 0.5, y - s * 1.3, s, s * 0.15)
      ctx.fillRect(x - s * 0.35, y - s * 1.75, s * 0.7, s * 0.45)
      ctx.beginPath()
      ctx.moveTo(x - s * 0.7, y - s * 1.75)
      ctx.lineTo(x, y - s * 2.1)
      ctx.lineTo(x + s * 0.7, y - s * 1.75)
      ctx.fill()
      ctx.fillStyle = css(0xffc870)
      ctx.fillRect(x - s * 0.18, y - s * 1.65, s * 0.36, s * 0.25)
      p.anchor('fire', x, y - s * 1.5, s * 0.25)
    }
  },
}

// ============================================================ aurora tundra

function auroraBand(p: Painter, colors: number[]): void {
  const { ctx, w, h, r } = p
  additive(p, () => {
    colors.forEach((c, k) => {
      const y0 = h * (0.12 + k * 0.1)
      for (let x = 0; x < w; x += 3) {
        const t = x / w
        const y = y0 + Math.sin(t * 5 + k * 2) * h * 0.06 + Math.sin(t * 13 + k) * h * 0.015
        const len = h * (0.12 + 0.08 * Math.sin(t * 9 + k * 3) + r() * 0.02)
        const g = ctx.createLinearGradient(0, y - len, 0, y + h * 0.02)
        g.addColorStop(0, css(c, 0))
        g.addColorStop(0.75, css(c, 0.16))
        g.addColorStop(1, css(mix(c, 0xffffff, 0.4), 0))
        ctx.fillStyle = g
        ctx.fillRect(x, y - len, 3, len + h * 0.02)
      }
    })
  })
}

const tundra: Archetype = {
  track: 'ice',
  life: ['aurora', 'shooting'],
  moods: [
    { seed: 151, sky: [0x020a14, 0x06202a, 0x14404a], ground: 0x0e1c26, light: 0x7affb0, stars: 1, accents: [0x3aff8a, 0x3ad0ff], weather: ['snow'] },
    { seed: 152, sky: [0x060414, 0x1a0e30, 0x3a2a5a], ground: 0x100e20, light: 0xd08aff, stars: 1, accents: [0xc05aff, 0x5a8aff] },
    { seed: 153, sky: [0x1a2028, 0x3a4652, 0x7a8a96], ground: 0x2a3440, light: 0xe0f0ff, weather: ['snow', 'fog'] },
    { seed: 154, sky: [0x2a2a5a, 0x8a6aa0, 0xf0b8c0], ground: 0x2a2a44, light: 0xffe0e0, orb: { kind: 'sun', x: 0.5, y: 0.6, r: 0.06 } },
    { seed: 155, sky: [0x02080c, 0x0a1e24, 0x1a3a3a], ground: 0x0a161c, light: 0x5affd0, stars: 1, accents: [0x3affc0, 0xff4a8a] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    if (p.mood.accents) auroraBand(p, p.mood.accents)
    mountains(p, h * 0.64, h * 0.26, L(p, 3), { peaks: 5, snow: 0.85, seed: 32 })
    haze(p, h * 0.63, h * 0.05, p.mood.sky[2], 0.4)
    const snow = mix(L(p, 2), 0xe8f4ff, 0.35)
    ridge(p, h * 0.74, h * 0.07, snow, { seed: 33, jag: 0, light: 0.4 })
    for (let i = 0; i < 40; i++) pine(ctx, r() * w, h * (0.72 + r() * 0.05), u * (0.05 + r() * 0.07), L(p, 1.8), 0.7, p.mood.light)
    haze(p, h * 0.8, h * 0.04, p.mood.sky[2], 0.25)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const snow = mix(g, 0xdceaf8, 0.55)
    ridge(p, h * 0.94, h * 0.06, snow, { seed: 34, jag: 0, light: 0.5 })
    pine(ctx, w * 0.04, h * 1.0, u * 0.55, mix(g, 0x123a2a, 0.4), 0.85, p.mood.light)
    pine(ctx, w * 0.13, h * 1.0, u * 0.32, mix(g, 0x123a2a, 0.4), 0.85, p.mood.light)
    pine(ctx, w * 0.96, h * 1.0, u * 0.45, mix(g, 0x123a2a, 0.4), 0.85, p.mood.light)
    // Log cabin with a warm window and smoking chimney.
    const cx = w * 0.84
    const cy = h * 0.95
    const s = u * 0.14
    ctx.fillStyle = css(mix(g, 0x4a2a1a, 0.6))
    ctx.fillRect(cx - s * 0.6, cy - s * 0.5, s * 1.2, s * 0.5)
    ctx.fillRect(cx + s * 0.25, cy - s * 0.95, s * 0.15, s * 0.4)
    ctx.fillStyle = css(snow)
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.75, cy - s * 0.45)
    ctx.lineTo(cx, cy - s * 0.95)
    ctx.lineTo(cx + s * 0.75, cy - s * 0.45)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = css(0xffc060)
    ctx.fillRect(cx - s * 0.35, cy - s * 0.35, s * 0.22, s * 0.18)
    p.anchor('glow', cx - s * 0.24, cy - s * 0.26, s * 1.2, 0xffa040)
    p.anchor('smoke', cx + s * 0.32, cy - s * 0.95, u * 0.06)
    for (let i = 0; i < 5; i++) rock(ctx, w * (0.2 + r() * 0.6), h * (0.985 + r() * 0.02), u * (0.015 + r() * 0.02), mix(snow, 0x8aa0b0, 0.4), 0xffffff, r)
  },
}

// ==================================================================== swamp

function cypress(p: Painter, x: number, y: number, s: number, color: number, moss: number): void {
  const { ctx, r } = p
  ctx.fillStyle = css(color)
  ctx.beginPath()
  ctx.moveTo(x - s * 0.2, y)
  ctx.quadraticCurveTo(x - s * 0.05, y - s * 0.2, x - s * 0.04, y - s * 0.8)
  ctx.lineTo(x + s * 0.04, y - s * 0.8)
  ctx.quadraticCurveTo(x + s * 0.05, y - s * 0.2, x + s * 0.22, y)
  ctx.fill()
  // Gnarled limbs and a flat crown.
  ctx.strokeStyle = css(color)
  ctx.lineCap = 'round'
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i - 1.5) * 0.6
    ctx.lineWidth = s * 0.03
    ctx.beginPath()
    ctx.moveTo(x, y - s * 0.6)
    ctx.quadraticCurveTo(x + Math.cos(a) * s * 0.2, y - s * 0.75, x + Math.cos(a) * s * 0.45, y - s * 0.8 + Math.sin(a) * s * 0.1)
    ctx.stroke()
  }
  for (let i = 0; i < 9; i++) {
    ctx.beginPath()
    ctx.ellipse(x + (r() - 0.5) * s * 0.9, y - s * (0.82 + r() * 0.12), s * (0.12 + r() * 0.1), s * 0.05, 0, 0, TAU)
    ctx.fill()
  }
  // Hanging moss.
  ctx.strokeStyle = css(moss, 0.8)
  ctx.lineWidth = Math.max(1, s * 0.008)
  for (let i = 0; i < 16; i++) {
    const mx = x + (r() - 0.5) * s * 0.9
    const my = y - s * 0.78
    ctx.beginPath()
    ctx.moveTo(mx, my)
    ctx.lineTo(mx + (r() - 0.5) * s * 0.03, my + s * (0.08 + r() * 0.2))
    ctx.stroke()
  }
}

const swamp: Archetype = {
  track: 'jungle',
  life: ['fireflies', 'ghosts'],
  moods: [
    { seed: 161, sky: [0x06100c, 0x10261a, 0x2a4a32], ground: 0x040a06, light: 0xc8ff9a, orb: { kind: 'moon', x: 0.7, y: 0.2, r: 0.05 }, stars: 0.4, weather: ['fog'] },
    { seed: 162, sky: [0x0e0a1a, 0x2a1e3a, 0x4a3a5a], ground: 0x08060c, light: 0xe0c0ff, orb: { kind: 'moon', x: 0.3, y: 0.17, r: 0.06 }, stars: 0.4, weather: ['fog'] },
    { seed: 163, sky: [0x10140e, 0x262e22, 0x4a5440], ground: 0x080a06, light: 0xd0e0b0, weather: ['rain', 'fog'] },
    { seed: 164, sky: [0x1a1410, 0x4a3420, 0x9a6a3a], ground: 0x0c0a06, light: 0xffc070, orb: { kind: 'sun', x: 0.35, y: 0.55, r: 0.07 }, weather: ['fog'] },
    { seed: 165, sky: [0x040a18, 0x0e2036, 0x2a4a5a], ground: 0x030810, light: 0xa0d8ff, orb: { kind: 'moon', x: 0.42, y: 0.14, r: 0.09 }, stars: 0.6, weather: ['fog'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    ridge(p, h * 0.6, h * 0.05, L(p, 3.2), { seed: 35 })
    for (let i = 0; i < 9; i++) cypress(p, r() * w, h * 0.62, u * (0.2 + r() * 0.15), L(p, 3), L(p, 2.6))
    haze(p, h * 0.62, h * 0.06, p.mood.sky[2], 0.6)
    // Still water with the orb's reflection.
    const water = h * 0.66
    vgrad(ctx, 0, water, w, h - water, [
      [0, css(mix(p.mood.sky[2], p.mood.ground, 0.3))],
      [1, css(mix(p.mood.sky[1], p.mood.ground, 0.7))],
    ])
    const o = p.mood.orb
    if (o) {
      additive(p, () => {
        for (let i = 0; i < 14; i++) {
          ctx.fillStyle = css(p.mood.light, 0.25 - i * 0.015)
          ctx.fillRect(w * o.x - u * (0.05 - i * 0.002) + (r() - 0.5) * u * 0.02, water + i * h * 0.015, u * (0.1 - i * 0.004), h * 0.004)
        }
      })
    }
    for (let i = 0; i < 6; i++) cypress(p, r() * w, h * (0.7 + r() * 0.05), u * (0.25 + r() * 0.15), L(p, 1.8), L(p, 1.4))
    haze(p, h * 0.78, h * 0.05, p.mood.sky[2], 0.4)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    const moss = mix(g, 0x5a7a4a, 0.5)
    cypress(p, w * 0.03, h * 1.0, u * 0.75, g, moss)
    cypress(p, w * 0.97, h * 1.0, u * 0.65, g, moss)
    // Reeds and cattails.
    ctx.lineCap = 'round'
    for (let i = 0; i < 70; i++) {
      const x = i % 2 ? r() * w * 0.32 : w - r() * w * 0.32
      const len = u * (0.05 + r() * 0.12)
      const lean = (r() - 0.5) * len * 0.4
      ctx.strokeStyle = css(mix(g, 0x2a3a1a, 0.4))
      ctx.lineWidth = Math.max(1, u * 0.003)
      ctx.beginPath()
      ctx.moveTo(x, h)
      ctx.quadraticCurveTo(x, h - len * 0.5, x + lean, h - len)
      ctx.stroke()
      if (r() < 0.25) {
        ctx.fillStyle = css(mix(g, 0x4a2a14, 0.6))
        ctx.beginPath()
        ctx.ellipse(x + lean, h - len, u * 0.004, u * 0.014, 0, 0, TAU)
        ctx.fill()
      }
    }
    // Lily pads.
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = css(mix(g, 0x2a5a2a, 0.5))
      const x = w * (0.2 + r() * 0.6)
      ctx.beginPath()
      ctx.ellipse(x, h * (0.96 + r() * 0.04), u * 0.025, u * 0.008, 0, 0.3, TAU)
      ctx.lineTo(x, h * 0.98)
      ctx.fill()
    }
    // Hut on stilts with a lantern.
    const hx = w * 0.85
    const hy = h * 0.8
    const s = u * 0.16
    ctx.strokeStyle = css(g)
    ctx.lineWidth = s * 0.04
    for (const dx of [-0.4, -0.1, 0.25, 0.45]) {
      ctx.beginPath()
      ctx.moveTo(hx + dx * s, hy)
      ctx.lineTo(hx + dx * s, h)
      ctx.stroke()
    }
    ctx.fillStyle = css(mix(g, 0x3a2a1a, 0.4))
    ctx.fillRect(hx - s * 0.5, hy - s * 0.4, s, s * 0.42)
    ctx.beginPath()
    ctx.moveTo(hx - s * 0.65, hy - s * 0.38)
    ctx.lineTo(hx - s * 0.1, hy - s * 0.75)
    ctx.lineTo(hx + s * 0.62, hy - s * 0.4)
    ctx.fill()
    lantern(p, hx - s * 0.62, hy - s * 0.25, s * 0.12, g, 0xffb050)
    ctx.fillStyle = css(0xffc060, 0.9)
    ctx.fillRect(hx + s * 0.1, hy - s * 0.3, s * 0.15, s * 0.14)
  },
}

// ============================================================ space station

function nebula(p: Painter, colors: number[]): void {
  const { ctx, w, h, u, r } = p
  additive(p, () => {
    for (let i = 0; i < 26; i++) {
      const c = colors[i % colors.length]
      const t = r()
      const x = w * t
      const y = h * (0.2 + 0.5 * t + (r() - 0.5) * 0.35)
      glow(ctx, x, y, u * (0.15 + r() * 0.35), c, 0.12)
    }
  })
}

const space: Archetype = {
  track: 'abyss',
  life: ['shooting'],
  moods: [
    { seed: 171, sky: [0x02020a, 0x0a0620, 0x1a0e30], ground: 0x1a1e28, light: 0xb08aff, stars: 1.6, orb: { kind: 'planet', x: 0.78, y: 0.25, r: 0.09, color: 0xd08a5a }, accents: [0x8a3aff, 0xff3a8a] },
    { seed: 172, sky: [0x010410, 0x041030, 0x0a2050], ground: 0x1a2230, light: 0x6ab0ff, stars: 1.6, orb: { kind: 'planet', x: 0.2, y: 0.2, r: 0.1, color: 0x5a9aff }, accents: [0x2a6aff, 0x2affd0] },
    { seed: 173, sky: [0x080204, 0x200610, 0x3a0e14], ground: 0x221a22, light: 0xff8a5a, stars: 1.4, orb: { kind: 'planet', x: 0.7, y: 0.3, r: 0.08, color: 0xffb06a }, accents: [0xff3a2a, 0xffa03a] },
    { seed: 174, sky: [0x020806, 0x061a14, 0x0e3020], ground: 0x18221e, light: 0x8affc0, stars: 1.4, orb: { kind: 'planet', x: 0.3, y: 0.25, r: 0.07, color: 0x5affa0 }, accents: [0x2aff8a, 0x2a8aff] },
    { seed: 175, sky: [0x060402, 0x1a1006, 0x30200a], ground: 0x201c16, light: 0xffd08a, stars: 1.4, orb: { kind: 'planet', x: 0.75, y: 0.2, r: 0.12, color: 0xffd08a }, accents: [0xffa03a, 0xff5a8a] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    nebula(p, p.mood.accents ?? [p.mood.light])
    // A small far moon.
    const mx = w * (0.1 + r() * 0.8)
    const my = h * (0.55 + r() * 0.2)
    const mr = u * 0.03
    const g = ctx.createRadialGradient(mx - mr * 0.4, my - mr * 0.4, 0, mx, my, mr)
    g.addColorStop(0, css(0xd8d8e0))
    g.addColorStop(1, css(0x30303a))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(mx, my, mr, 0, TAU)
    ctx.fill()
    // Asteroids.
    for (let i = 0; i < 14; i++) rock(ctx, r() * w, r() * h, u * (0.004 + r() * 0.012), L(p, 2), p.mood.light, r)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const hull = mix(p.mood.ground, 0x8a90a0, 0.35)
    const light = p.mood.light
    const module = (x: number, y: number, len: number, rad: number, vertical: boolean): void => {
      const [ww, hh] = vertical ? [rad * 2, len] : [len, rad * 2]
      const g = vertical ? ctx.createLinearGradient(x - rad, 0, x + rad, 0) : ctx.createLinearGradient(0, y - rad, 0, y + rad)
      g.addColorStop(0, css(mix(hull, light, 0.45)))
      g.addColorStop(0.4, css(hull))
      g.addColorStop(1, css(shade(hull, 0.4)))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.roundRect(x - ww / 2, y - hh / 2, ww, hh, rad * 0.6)
      ctx.fill()
      // Panel seams and portholes.
      ctx.strokeStyle = css(shade(hull, 0.6), 0.7)
      ctx.lineWidth = Math.max(1, rad * 0.04)
      const n = Math.max(2, Math.round(len / (rad * 1.2)))
      for (let i = 1; i < n; i++) {
        ctx.beginPath()
        if (vertical) {
          ctx.moveTo(x - rad, y - hh / 2 + (i * hh) / n)
          ctx.lineTo(x + rad, y - hh / 2 + (i * hh) / n)
        } else {
          ctx.moveTo(x - ww / 2 + (i * ww) / n, y - rad)
          ctx.lineTo(x - ww / 2 + (i * ww) / n, y + rad)
        }
        ctx.stroke()
        const px = vertical ? x : x - ww / 2 + ((i - 0.5) * ww) / n
        const py = vertical ? y - hh / 2 + ((i - 0.5) * hh) / n : y
        ctx.fillStyle = css(r() < 0.6 ? 0xffe0a0 : 0x8ad0ff, 0.9)
        ctx.beginPath()
        ctx.arc(px, py, rad * 0.18, 0, TAU)
        ctx.fill()
      }
    }
    const panel = (x: number, y: number, wid: number, hgt: number): void => {
      const g = ctx.createLinearGradient(x, y, x + wid, y + hgt)
      g.addColorStop(0, css(0x2a4a9a))
      g.addColorStop(0.5, css(0x4a7ad0))
      g.addColorStop(1, css(0x1a2a5a))
      ctx.fillStyle = g
      ctx.fillRect(x, y, wid, hgt)
      ctx.strokeStyle = css(0x0a1430, 0.8)
      ctx.lineWidth = Math.max(1, u * 0.002)
      for (let i = 1; i < 6; i++) {
        ctx.beginPath()
        ctx.moveTo(x + (i * wid) / 6, y)
        ctx.lineTo(x + (i * wid) / 6, y + hgt)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.moveTo(x, y + hgt / 2)
      ctx.lineTo(x + wid, y + hgt / 2)
      ctx.stroke()
    }
    // Left: a vertical spine with modules and a solar wing.
    ctx.fillStyle = css(shade(hull, 0.7))
    ctx.fillRect(w * 0.06 - u * 0.006, 0, u * 0.012, h)
    module(w * 0.06, h * 0.3, u * 0.32, u * 0.05, true)
    module(w * 0.06, h * 0.8, u * 0.3, u * 0.06, true)
    module(w * 0.12, h * 0.55, u * 0.18, u * 0.035, false)
    panel(w * 0.0 - u * 0.05, h * 0.08, u * 0.3, u * 0.07)
    // Right: truss and modules from the bottom corner.
    ctx.strokeStyle = css(shade(hull, 0.8))
    ctx.lineWidth = Math.max(1, u * 0.004)
    const tx = w * 0.9
    for (let i = 0; i < 10; i++) {
      const y0 = h * (0.35 + i * 0.07)
      ctx.strokeRect(tx, y0, u * 0.05, h * 0.07)
      ctx.beginPath()
      ctx.moveTo(tx, y0)
      ctx.lineTo(tx + u * 0.05, y0 + h * 0.07)
      ctx.stroke()
    }
    module(w * 0.96, h * 0.72, u * 0.3, u * 0.07, true)
    module(w * 0.88, h * 0.92, u * 0.35, u * 0.045, false)
    panel(w * 0.93, h * 0.3, u * 0.22, u * 0.08)
    p.anchor('blink', w * 0.06, h * 0.13, u * 0.03, 0xff3a3a)
    p.anchor('blink', w * 0.96, h * 0.55, u * 0.03, 0x3aff6a)
    p.anchor('blink', w * 0.88 - u * 0.17, h * 0.92, u * 0.03, 0xffffff)
    p.anchor('glow', w * 0.12 + u * 0.09, h * 0.55, u * 0.08, p.mood.light)
  },
}

// =============================================================== candy land

function candyCane(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, stripe: number): void {
  ctx.lineCap = 'round'
  const path = (): void => {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x, y - s)
    ctx.arc(x + s * 0.15, y - s, s * 0.15, Math.PI, 0)
  }
  ctx.lineWidth = s * 0.08
  ctx.strokeStyle = css(0xfaf4f0)
  path()
  ctx.stroke()
  ctx.setLineDash([s * 0.06, s * 0.06])
  ctx.strokeStyle = css(stripe)
  path()
  ctx.stroke()
  ctx.setLineDash([])
}

function lollipop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, a: number, b: number): void {
  ctx.fillStyle = css(0xf0eae0)
  ctx.fillRect(x - s * 0.02, y - s, s * 0.04, s)
  const cy = y - s
  const rad = s * 0.3
  ctx.fillStyle = css(a)
  ctx.beginPath()
  ctx.arc(x, cy, rad, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = css(b)
  ctx.lineWidth = rad * 0.18
  ctx.beginPath()
  for (let t = 0; t < 18; t += 0.2) {
    const rr = (t / 18) * rad * 0.9
    ctx.lineTo(x + Math.cos(t) * rr, cy + Math.sin(t) * rr)
  }
  ctx.stroke()
  const g = ctx.createRadialGradient(x - rad * 0.4, cy - rad * 0.4, 0, x, cy, rad)
  g.addColorStop(0, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.5, 'rgba(255,255,255,0)')
  g.addColorStop(1, 'rgba(0,0,0,0.2)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, cy, rad, 0, TAU)
  ctx.fill()
}

const candy: Archetype = {
  track: 'dusk',
  life: ['sparkles', 'clouds', 'bubbles'],
  moods: [
    { seed: 181, sky: [0x8ab8f0, 0xf0c0e0, 0xfff0f0], ground: 0x5a2a3a, light: 0xffffff, accents: [0xff6ab0, 0x6ad0ff, 0xfff06a, 0x8aff9a], orb: { kind: 'sun', x: 0.8, y: 0.18, r: 0.05, color: 0xfff0a0 } },
    { seed: 182, sky: [0x6a4aa0, 0xf08ab0, 0xffd090], ground: 0x4a1a30, light: 0xfff0d0, accents: [0xff5a8a, 0xffd05a, 0x5ad0ff, 0xc08aff], orb: { kind: 'sun', x: 0.3, y: 0.55, r: 0.08, color: 0xffa070 } },
    { seed: 183, sky: [0x1a1040, 0x3a2a70, 0x8a5ab0], ground: 0x1e1030, light: 0xffd0f0, accents: [0xff6ad0, 0x6affe0, 0xffe06a, 0xa06aff], orb: { kind: 'moon', x: 0.7, y: 0.2, r: 0.06, color: 0xfff0c0 }, stars: 0.6 },
    { seed: 184, sky: [0x6ad0c0, 0xb0f0e0, 0xf8fff0], ground: 0x2a4a3a, light: 0xffffff, accents: [0xff7aa0, 0xffd06a, 0x7aa0ff, 0xd07aff] },
    { seed: 185, sky: [0x8a7ad0, 0xc0b0f0, 0xf8e8ff], ground: 0x3a2a5a, light: 0xffffff, accents: [0xff8ac0, 0x8affd0, 0xfff08a, 0x8ac0ff] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    const acc = p.mood.accents ?? [p.mood.light]
    for (let i = 0; i < 8; i++) cloud(ctx, r() * w, h * (0.1 + r() * 0.35), u * (0.08 + r() * 0.1), mix(acc[i % acc.length], 0xffffff, 0.6), 0.3, r)
    // Gumdrop hills.
    for (let i = 0; i < 9; i++) {
      const x = r() * w
      const s = u * (0.12 + r() * 0.15)
      const base = h * 0.68
      const c = mix(acc[i % acc.length], L(p, 2.8), 0.55)
      ctx.beginPath()
      ctx.ellipse(x, base, s, s * 0.8, 0, Math.PI, 0)
      ctx.closePath()
      litFill(ctx, c, 0xffffff, x - s, base - s, x + s, base, 0.35)
      ctx.fillStyle = css(0xffffff, 0.35)
      for (let k = 0; k < 14; k++) {
        const a = Math.PI + r() * Math.PI
        const rr = r() * 0.9
        ctx.fillRect(x + Math.cos(a) * s * rr, base + Math.sin(a) * s * 0.8 * rr, u * 0.004, u * 0.004)
      }
    }
    // Candy castle.
    const cx = w * (0.35 + r() * 0.3)
    const base = h * 0.7
    const c = mix(acc[0], L(p, 2), 0.5)
    const tower = (x: number, wid: number, hgt: number, cone: number): void => {
      ctx.fillStyle = css(c)
      ctx.fillRect(x - wid / 2, base - hgt, wid, hgt)
      ctx.fillStyle = css(mix(cone, L(p, 2), 0.35))
      ctx.beginPath()
      ctx.moveTo(x - wid * 0.65, base - hgt)
      ctx.lineTo(x, base - hgt - wid * 1.4)
      ctx.lineTo(x + wid * 0.65, base - hgt)
      ctx.fill()
      ctx.strokeStyle = css(0xffffff, 0.5)
      ctx.lineWidth = Math.max(1, wid * 0.06)
      for (let k = 1; k < 4; k++) {
        ctx.beginPath()
        ctx.moveTo(x - wid * 0.65 * (1 - k / 4), base - hgt - wid * 1.4 * (k / 4) + wid * 0.05)
        ctx.lineTo(x + wid * 0.65 * (1 - k / 4), base - hgt - wid * 1.4 * (k / 4) - wid * 0.05)
        ctx.stroke()
      }
      ctx.fillStyle = css(0xfff0f0, 0.8)
      ctx.beginPath()
      ctx.ellipse(x, base - hgt * 0.6, wid * 0.15, wid * 0.22, 0, 0, TAU)
      ctx.fill()
    }
    ctx.fillStyle = css(c)
    ctx.fillRect(cx - u * 0.15, base - u * 0.1, u * 0.3, u * 0.1)
    tower(cx - u * 0.15, u * 0.06, u * 0.2, acc[1 % acc.length])
    tower(cx, u * 0.08, u * 0.3, acc[2 % acc.length])
    tower(cx + u * 0.15, u * 0.06, u * 0.18, acc[3 % acc.length])
    haze(p, h * 0.72, h * 0.05, mix(p.mood.sky[2], 0xffffff, 0.3), 0.4)
    ridge(p, h * 0.8, h * 0.05, L(p, 1.6), { seed: 36, jag: 0 })
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const acc = p.mood.accents ?? [p.mood.light]
    const choc = mix(p.mood.ground, 0x4a2414, 0.5)
    ridge(p, h * 0.95, h * 0.04, choc, { seed: 37, jag: 0, light: 0.3 })
    // Icing drip along the chocolate ground.
    ctx.fillStyle = css(mix(acc[0], 0xffffff, 0.55))
    ctx.fillRect(0, h * 0.94, w, h * 0.012)
    for (let x = 0; x < w; x += u * 0.03) {
      if (r() < 0.5) continue
      ctx.beginPath()
      ctx.roundRect(x, h * 0.94, u * 0.012, u * (0.01 + r() * 0.03), u * 0.006)
      ctx.fill()
    }
    candyCane(ctx, w * 0.04, h * 1.0, u * 0.45, acc[0])
    candyCane(ctx, w * 0.95, h * 1.0, u * 0.38, acc[1 % acc.length])
    lollipop(ctx, w * 0.12, h * 0.98, u * 0.3, acc[2 % acc.length], acc[1 % acc.length])
    lollipop(ctx, w * 0.87, h * 0.98, u * 0.26, acc[3 % acc.length], acc[0])
    // Gumdrops.
    for (let i = 0; i < 9; i++) {
      const x = i < 5 ? w * (0.16 + r() * 0.16) : w * (0.68 + r() * 0.16)
      const s = u * (0.02 + r() * 0.025)
      const y = h * (0.97 + r() * 0.03)
      const c = acc[i % acc.length]
      ctx.beginPath()
      ctx.ellipse(x, y, s, s * 1.1, 0, Math.PI, 0)
      ctx.closePath()
      litFill(ctx, c, 0xffffff, x - s, y - s, x + s, y, 0.45)
    }
  },
}

// ============================================================== pirate cove

const pirate: Archetype = {
  track: 'temple',
  life: ['birds', 'glints'],
  moods: [
    { seed: 191, sky: [0x2a7ac8, 0x8ac8e8, 0xe0f8ff], ground: 0x2a1c10, light: 0xfff8d0, orb: { kind: 'sun', x: 0.7, y: 0.2, r: 0.05 } },
    { seed: 192, sky: [0x2a1a4a, 0xa04a5a, 0xffa050], ground: 0x1c0e10, light: 0xffc080, orb: { kind: 'sun', x: 0.55, y: 0.56, r: 0.09 } },
    { seed: 193, sky: [0x040a1c, 0x0e1c3a, 0x2a3e5e], ground: 0x060a12, light: 0xd0e0ff, orb: { kind: 'moon', x: 0.3, y: 0.2, r: 0.06 }, stars: 0.8 },
    { seed: 194, sky: [0x0a0c10, 0x1e242c, 0x3a444e], ground: 0x08090c, light: 0xc0d8ff, weather: ['rain', 'lightning'] },
    { seed: 195, sky: [0x3a4a7a, 0xc09ab0, 0xffd8b0], ground: 0x2a1e1e, light: 0xffe8d0, orb: { kind: 'sun', x: 0.2, y: 0.58, r: 0.06 }, weather: ['fog'] },
  ],
  back(p) {
    const { ctx, w, h, u, r } = p
    for (let i = 0; i < 6; i++) cloud(ctx, r() * w, h * (0.1 + r() * 0.3), u * (0.08 + r() * 0.1), mix(p.mood.sky[2], 0xffffff, 0.4), 0.22, r)
    const sea = h * 0.62
    // Far island.
    const ix = w * (0.15 + r() * 0.7)
    ctx.fillStyle = css(L(p, 3))
    ctx.beginPath()
    ctx.ellipse(ix, sea, u * 0.2, u * 0.05, 0, Math.PI, 0)
    ctx.fill()
    palm(ctx, ix - u * 0.05, sea - u * 0.03, u * 0.1, L(p, 3), 0.15, r)
    palm(ctx, ix + u * 0.04, sea - u * 0.035, u * 0.08, L(p, 3), -0.1, r)
    // The sea.
    vgrad(ctx, 0, sea, w, h - sea, [
      [0, css(mix(p.mood.sky[2], 0x1a5a7a, 0.45))],
      [1, css(mix(p.mood.sky[0], 0x06202e, 0.6))],
    ])
    const o = p.mood.orb
    additive(p, () => {
      for (let i = 0; i < 160; i++) {
        const near = o && r() < 0.5
        const x = near ? w * o.x + (r() - 0.5) * u * 0.25 : r() * w
        const y = sea + r() * (h - sea)
        ctx.fillStyle = css(p.mood.light, near ? 0.3 : 0.08)
        ctx.fillRect(x, y, u * (0.01 + r() * 0.03), Math.max(1, u * 0.002))
      }
    })
    // Pirate ship under sail.
    const sx = w * (ix > w * 0.5 ? 0.3 : 0.68)
    const sy = sea + h * 0.06
    const s = u * 0.22
    const hull = L(p, 1.6)
    ctx.fillStyle = css(hull)
    ctx.beginPath()
    ctx.moveTo(sx - s, sy - s * 0.2)
    ctx.lineTo(sx + s * 0.8, sy - s * 0.15)
    ctx.lineTo(sx + s * 1.05, sy - s * 0.32)
    ctx.lineTo(sx + s * 0.75, sy + s * 0.05)
    ctx.lineTo(sx - s * 0.8, sy + s * 0.05)
    ctx.lineTo(sx - s * 1.0, sy - s * 0.35)
    ctx.closePath()
    ctx.fill()
    for (const [mx, mh] of [
      [-0.45, 1.1],
      [0.1, 1.35],
      [0.6, 0.95],
    ] as const) {
      ctx.fillRect(sx + mx * s - s * 0.015, sy - s * mh - s * 0.2, s * 0.03, s * mh)
      for (let k = 0; k < 2; k++) {
        const top = sy - s * mh - s * 0.12 + k * s * mh * 0.45
        ctx.fillStyle = css(mix(hull, 0xe8dcc0, 0.55))
        ctx.beginPath()
        ctx.moveTo(sx + mx * s - s * 0.25, top)
        ctx.quadraticCurveTo(sx + mx * s + s * 0.05, top + s * 0.2, sx + mx * s - s * 0.22, top + s * 0.38)
        ctx.lineTo(sx + mx * s + s * 0.22, top + s * 0.38)
        ctx.quadraticCurveTo(sx + mx * s + s * 0.35, top + s * 0.2, sx + mx * s + s * 0.25, top)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = css(hull)
      }
    }
    // Black flag.
    ctx.fillStyle = css(0x111111)
    ctx.fillRect(sx + 0.1 * s, sy - s * 1.62, s * 0.18, s * 0.11)
    haze(p, sea, h * 0.015, p.mood.sky[2], 0.5)
  },
  front(p) {
    const { ctx, w, h, u, r } = p
    const g = L(p, 0)
    // Cliff on the left with a lighthouse.
    ctx.beginPath()
    ctx.moveTo(0, h)
    ctx.lineTo(0, h * 0.45)
    ctx.lineTo(w * 0.1, h * 0.47)
    ctx.lineTo(w * 0.13, h * 0.58)
    ctx.lineTo(w * 0.17, h * 0.75)
    ctx.lineTo(w * 0.2, h)
    ctx.closePath()
    litFill(ctx, g, p.mood.light, 0, h * 0.45, w * 0.2, h, 0.25)
    const lx = w * 0.05
    const ly = h * 0.46
    const s = u * 0.25
    ctx.beginPath()
    ctx.moveTo(lx - s * 0.12, ly)
    ctx.lineTo(lx - s * 0.08, ly - s * 0.8)
    ctx.lineTo(lx + s * 0.08, ly - s * 0.8)
    ctx.lineTo(lx + s * 0.12, ly)
    ctx.closePath()
    ctx.fillStyle = css(0xe8e0d0)
    ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.fillStyle = css(0xb02a2a)
    for (let i = 0; i < 3; i++) ctx.fillRect(lx - s * 0.2, ly - s * (0.2 + i * 0.25), s * 0.4, s * 0.1)
    ctx.fillStyle = css(0x000000, 0.35)
    ctx.fillRect(lx, ly - s, s * 0.2, s)
    ctx.restore()
    ctx.fillStyle = css(0x2a2a2a)
    ctx.fillRect(lx - s * 0.11, ly - s * 0.82, s * 0.22, s * 0.04)
    ctx.fillStyle = css(0xfff0a0)
    ctx.fillRect(lx - s * 0.06, ly - s * 0.95, s * 0.12, s * 0.13)
    ctx.fillStyle = css(0x2a2a2a)
    ctx.beginPath()
    ctx.moveTo(lx - s * 0.09, ly - s * 0.95)
    ctx.lineTo(lx, ly - s * 1.05)
    ctx.lineTo(lx + s * 0.09, ly - s * 0.95)
    ctx.fill()
    p.anchor('beam', lx, ly - s * 0.88, u * 1.2, 0xfff0a0)
    // Beach on the right with palms, barrels, and a chest.
    const sand = mix(g, 0xc0a070, 0.35)
    ctx.beginPath()
    ctx.moveTo(w * 0.62, h)
    ctx.quadraticCurveTo(w * 0.8, h * 0.88, w, h * 0.84)
    ctx.lineTo(w, h)
    ctx.closePath()
    litFill(ctx, sand, p.mood.light, w * 0.7, h * 0.85, w, h, 0.25)
    palm(ctx, w * 0.93, h * 0.9, u * 0.5, mix(g, 0x2a3a14, 0.4), -0.25, r)
    palm(ctx, w * 0.84, h * 0.94, u * 0.32, mix(g, 0x2a3a14, 0.4), -0.1, r)
    for (let i = 0; i < 3; i++) {
      const bx = w * (0.72 + i * 0.04)
      const by = h * (0.96 - i * 0.01)
      const bs = u * 0.035
      ctx.beginPath()
      ctx.roundRect(bx - bs * 0.7, by - bs * 1.6, bs * 1.4, bs * 1.6, bs * 0.3)
      litFill(ctx, mix(g, 0x6a4020, 0.5), p.mood.light, bx - bs, 0, bx + bs, 0, 0.4)
      ctx.fillStyle = css(0x2a2a2a)
      ctx.fillRect(bx - bs * 0.7, by - bs * 1.25, bs * 1.4, bs * 0.12)
      ctx.fillRect(bx - bs * 0.7, by - bs * 0.45, bs * 1.4, bs * 0.12)
    }
    const cx = w * 0.85
    const cy = h * 0.985
    const cs = u * 0.045
    ctx.fillStyle = css(mix(g, 0x5a3a1a, 0.6))
    ctx.fillRect(cx - cs, cy - cs * 0.8, cs * 2, cs * 0.8)
    ctx.fillStyle = css(0xffd060)
    ctx.fillRect(cx - cs * 0.8, cy - cs * 0.95, cs * 1.6, cs * 0.18)
    p.anchor('glow', cx, cy - cs, cs * 3, 0xffd060)
    brazier(p, w * 0.25, h * 0.995, u * 0.1, mix(g, 0x40301c, 0.5))
    brazier(p, w * 0.66, h * 0.995, u * 0.1, mix(g, 0x40301c, 0.5))
  },
}

export const ARCHETYPES_B = {
  skyIslands,
  reef,
  crystal: crystalCave,
  steampunk,
  sakura,
  tundra,
  swamp,
  space,
  candy,
  pirate,
} satisfies Record<string, Archetype>
