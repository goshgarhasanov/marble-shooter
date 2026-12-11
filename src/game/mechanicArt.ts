import type Phaser from 'phaser'
import type { Mechanic } from '../core'

/**
 * Canvas-drawn art for the level mechanics: map/HUD icons and the overlays
 * drawn over locked and chameleon marbles. Self-contained on purpose — the
 * marble and track painters live in textures.ts and are owned elsewhere;
 * these overlays only sit on top of whatever marble is drawn underneath.
 */

/** Signature colour of each mechanic (map nodes, chips, cards). */
export const MECHANIC_COLOR: Readonly<Record<Mechanic, number>> = {
  ice: 0x7fd6f5,
  stone: 0xa8a29e,
  shots: 0xf76b15,
  boss: 0xe5484d,
  timer: 0xf5d90a,
  tide: 0x3e9bdd,
  twin: 0x30a46c,
  chameleon: 0xd16ee8,
}

function canvas(scene: Phaser.Scene, key: string, size: number): CanvasRenderingContext2D | null {
  if (scene.textures.exists(key)) return null
  const tex = scene.textures.createCanvas(key, size, size)
  return tex ? tex.getContext() : null
}

function refresh(scene: Phaser.Scene, key: string): void {
  ;(scene.textures.get(key) as Phaser.Textures.CanvasTexture).refresh()
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

/** Mechanic icon texture key (drawn once per size). */
export function mechanicIcon(scene: Phaser.Scene, m: Mechanic, size = 64): string {
  const key = `mech_icon_${m}_${size}`
  const ctx = canvas(scene, key, size)
  if (!ctx) return key
  const s = size
  const c = s / 2
  const col = hex(MECHANIC_COLOR[m])
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // Round badge behind every icon.
  ctx.fillStyle = 'rgba(8,12,22,0.85)'
  ctx.beginPath()
  ctx.arc(c, c, s * 0.48, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = col
  ctx.lineWidth = s * 0.06
  ctx.stroke()

  ctx.fillStyle = col
  ctx.strokeStyle = col
  ctx.lineWidth = s * 0.07
  switch (m) {
    case 'ice': {
      // Snowflake: three crossing bars with tips.
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3
        const dx = Math.cos(a) * s * 0.3
        const dy = Math.sin(a) * s * 0.3
        ctx.beginPath()
        ctx.moveTo(c - dx, c - dy)
        ctx.lineTo(c + dx, c + dy)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.arc(c, c, s * 0.07, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'stone': {
      ctx.fillStyle = '#8a8580'
      ctx.beginPath()
      ctx.arc(c, c, s * 0.28, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#2b2724'
      ctx.lineWidth = s * 0.045
      ctx.beginPath()
      ctx.moveTo(c - s * 0.12, c - s * 0.24)
      ctx.lineTo(c, c - s * 0.04)
      ctx.lineTo(c - s * 0.06, c + s * 0.08)
      ctx.lineTo(c + s * 0.12, c + s * 0.24)
      ctx.stroke()
      break
    }
    case 'shots': {
      // Crosshair.
      ctx.beginPath()
      ctx.arc(c, c, s * 0.22, 0, Math.PI * 2)
      ctx.stroke()
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.beginPath()
        ctx.moveTo(c + dx * s * 0.12, c + dy * s * 0.12)
        ctx.lineTo(c + dx * s * 0.34, c + dy * s * 0.34)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.arc(c, c, s * 0.05, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'boss': {
      // Pharaoh mask: headdress stripes, face, two eyes.
      ctx.fillStyle = '#f5c531'
      ctx.beginPath()
      ctx.moveTo(c - s * 0.3, c + s * 0.28)
      ctx.lineTo(c - s * 0.24, c - s * 0.2)
      ctx.quadraticCurveTo(c, c - s * 0.4, c + s * 0.24, c - s * 0.2)
      ctx.lineTo(c + s * 0.3, c + s * 0.28)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#3e63dd'
      for (const y of [-0.08, 0.06, 0.2]) ctx.fillRect(c - s * 0.3, c + s * y, s * 0.08, s * 0.05)
      for (const y of [-0.08, 0.06, 0.2]) ctx.fillRect(c + s * 0.22, c + s * y, s * 0.08, s * 0.05)
      ctx.fillStyle = '#c98f2a'
      ctx.beginPath()
      ctx.ellipse(c, c + s * 0.04, s * 0.14, s * 0.19, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#e5484d'
      ctx.beginPath()
      ctx.arc(c - s * 0.06, c, s * 0.035, 0, Math.PI * 2)
      ctx.arc(c + s * 0.06, c, s * 0.035, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'timer': {
      // Hourglass.
      ctx.beginPath()
      ctx.moveTo(c - s * 0.2, c - s * 0.28)
      ctx.lineTo(c + s * 0.2, c - s * 0.28)
      ctx.lineTo(c, c)
      ctx.lineTo(c + s * 0.2, c + s * 0.28)
      ctx.lineTo(c - s * 0.2, c + s * 0.28)
      ctx.lineTo(c, c)
      ctx.closePath()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(c - s * 0.12, c + s * 0.24)
      ctx.lineTo(c + s * 0.12, c + s * 0.24)
      ctx.lineTo(c, c + s * 0.1)
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'tide': {
      for (const dy of [-0.1, 0.1]) {
        ctx.beginPath()
        for (let i = 0; i <= 20; i++) {
          const x = c - s * 0.3 + (i / 20) * s * 0.6
          const y = c + s * dy + Math.sin((i / 20) * Math.PI * 2) * s * 0.07
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
      break
    }
    case 'twin': {
      for (const dx of [-0.14, 0.14]) {
        ctx.beginPath()
        ctx.arc(c + s * dx, c, s * 0.13, 0, Math.PI * 1.6)
        ctx.stroke()
      }
      break
    }
    case 'chameleon': {
      const cols = ['#e5484d', '#f5d90a', '#30a46c', '#3e63dd']
      cols.forEach((cc, i) => {
        ctx.fillStyle = cc
        ctx.beginPath()
        ctx.moveTo(c, c)
        ctx.arc(c, c, s * 0.27, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2)
        ctx.closePath()
        ctx.fill()
      })
      break
    }
  }
  refresh(scene, key)
  return key
}

/**
 * Overlay over a locked marble. `lock` 1 = ice (or cracked stone, drawn
 * with cracks), 2 = solid stone. The marble's colour stays readable through
 * a window in the middle: the player plans the shot after the lock breaks.
 */
export function lockOverlay(scene: Phaser.Scene, kind: 'ice' | 'stone' | 'cracked', size = 96): string {
  const key = `lock_${kind}_${size}`
  const ctx = canvas(scene, key, size)
  if (!ctx) return key
  const c = size / 2
  const r = size * 0.48

  if (kind === 'ice') {
    // Frost glaze: pale blue rim, clear centre, sharp highlight.
    const g = ctx.createRadialGradient(c, c, r * 0.35, c, c, r)
    g.addColorStop(0, 'rgba(210,240,255,0.10)')
    g.addColorStop(0.7, 'rgba(170,225,255,0.55)')
    g.addColorStop(1, 'rgba(235,250,255,0.95)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(c, c, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'
    ctx.lineWidth = size * 0.05
    ctx.beginPath()
    ctx.arc(c, c, r * 0.72, Math.PI * 1.1, Math.PI * 1.45)
    ctx.stroke()
    ctx.lineWidth = size * 0.025
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + 0.3
      ctx.beginPath()
      ctx.moveTo(c + Math.cos(a) * r * 0.62, c + Math.sin(a) * r * 0.62)
      ctx.lineTo(c + Math.cos(a) * r * 0.95, c + Math.sin(a) * r * 0.95)
      ctx.stroke()
    }
  } else {
    // Stone shell with a round window; cracks when one hit is left.
    ctx.fillStyle = '#7d7771'
    ctx.beginPath()
    ctx.arc(c, c, r, 0, Math.PI * 2)
    ctx.arc(c, c, r * 0.42, 0, Math.PI * 2, true)
    ctx.fill('evenodd')
    // Speckle for a granite read.
    for (let i = 0; i < 70; i++) {
      const a = (i * 2.399) % (Math.PI * 2)
      const d = r * (0.48 + ((i * 37) % 50) / 100)
      ctx.fillStyle = i % 3 === 0 ? 'rgba(40,36,32,0.55)' : 'rgba(200,195,188,0.45)'
      ctx.fillRect(c + Math.cos(a) * d, c + Math.sin(a) * d, size * 0.03, size * 0.03)
    }
    ctx.strokeStyle = 'rgba(30,26,22,0.9)'
    ctx.lineWidth = size * 0.04
    ctx.beginPath()
    ctx.arc(c, c, r * 0.97, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'
    ctx.lineWidth = size * 0.035
    ctx.beginPath()
    ctx.arc(c, c, r * 0.8, Math.PI * 1.05, Math.PI * 1.5)
    ctx.stroke()
    if (kind === 'cracked') {
      ctx.strokeStyle = 'rgba(15,12,10,0.95)'
      ctx.lineWidth = size * 0.045
      for (const a0 of [0.4, 2.5, 4.3]) {
        ctx.beginPath()
        ctx.moveTo(c + Math.cos(a0) * r * 0.44, c + Math.sin(a0) * r * 0.44)
        ctx.lineTo(c + Math.cos(a0 + 0.25) * r * 0.7, c + Math.sin(a0 + 0.25) * r * 0.7)
        ctx.lineTo(c + Math.cos(a0 - 0.1) * r * 0.98, c + Math.sin(a0 - 0.1) * r * 0.98)
        ctx.stroke()
      }
    }
  }
  refresh(scene, key)
  return key
}

/** Rainbow ring drawn around a chameleon marble (spun by the view). */
export function chameleonRing(scene: Phaser.Scene, size = 96): string {
  const key = `chameleon_ring_${size}`
  const ctx = canvas(scene, key, size)
  if (!ctx) return key
  const c = size / 2
  const cols = ['#e5484d', '#f76b15', '#f5d90a', '#30a46c', '#3e63dd', '#8e4ec6']
  ctx.lineWidth = size * 0.09
  cols.forEach((col, i) => {
    ctx.strokeStyle = col
    ctx.beginPath()
    ctx.arc(c, c, size * 0.44, (i * Math.PI * 2) / cols.length, ((i + 1) * Math.PI * 2) / cols.length)
    ctx.stroke()
  })
  refresh(scene, key)
  return key
}

/** Chest texture for the world map: closed (gold lock) or open (glowing). */
export function chestTexture(scene: Phaser.Scene, open: boolean, size = 96): string {
  const key = `chest_${open ? 'open' : 'closed'}_${size}`
  const ctx = canvas(scene, key, size)
  if (!ctx) return key
  const s = size
  const x = s * 0.14
  const w = s * 0.72
  const y = s * 0.42
  const h = s * 0.42
  // Body.
  ctx.fillStyle = '#7a4a22'
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = '#5c3416'
  ctx.fillRect(x, y + h * 0.45, w, h * 0.1)
  // Gold bands.
  ctx.fillStyle = '#f5c531'
  ctx.fillRect(x + w * 0.12, y, w * 0.08, h)
  ctx.fillRect(x + w * 0.8, y, w * 0.08, h)
  ctx.strokeStyle = '#2a1608'
  ctx.lineWidth = s * 0.03
  ctx.strokeRect(x, y, w, h)
  if (open) {
    // Lid tipped back, light pouring out.
    const g = ctx.createRadialGradient(s / 2, y, 2, s / 2, y, s * 0.42)
    g.addColorStop(0, 'rgba(255,240,170,0.95)')
    g.addColorStop(1, 'rgba(255,215,90,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, s, y + h * 0.2)
    ctx.fillStyle = '#8a5a2e'
    ctx.fillRect(x, y - s * 0.3, w, s * 0.12)
    ctx.strokeRect(x, y - s * 0.3, w, s * 0.12)
  } else {
    ctx.fillStyle = '#8a5a2e'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(s / 2, y - s * 0.32, x + w, y)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#f5c531'
    ctx.fillRect(s / 2 - s * 0.07, y - s * 0.04, s * 0.14, s * 0.16)
    ctx.fillStyle = '#2a1608'
    ctx.fillRect(s / 2 - s * 0.015, y + s * 0.02, s * 0.03, s * 0.06)
  }
  refresh(scene, key)
  return key
}

/** Shimmering gold halo for the rare golden marble. */
export function goldenRing(scene: Phaser.Scene, size = 96): string {
  const key = `golden_ring_${size}`
  const ctx = canvas(scene, key, size)
  if (!ctx) return key
  const c = size / 2
  const g = ctx.createRadialGradient(c, c, size * 0.3, c, c, size * 0.5)
  g.addColorStop(0, 'rgba(255,215,90,0)')
  g.addColorStop(0.55, 'rgba(255,215,90,0.95)')
  g.addColorStop(1, 'rgba(255,240,170,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4
    ctx.beginPath()
    ctx.arc(c + Math.cos(a) * size * 0.41, c + Math.sin(a) * size * 0.41, size * 0.035, 0, Math.PI * 2)
    ctx.fill()
  }
  refresh(scene, key)
  return key
}
