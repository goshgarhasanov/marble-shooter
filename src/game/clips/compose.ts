/**
 * The 9:16 frame: branding strip, the game view, the hook / moment captions,
 * score and combo overlays, and the end card. Plain Canvas 2D on a
 * 1080×1920 canvas, drawn once per rendered game frame.
 *
 * Text sizes are for a phone held upright: the platform's own UI covers
 * the bottom ~18% and the right edge of a short, so everything that must
 * be read sits in the top two thirds.
 */
import type { Highlight, HighlightKind } from '../../core/clips'
import { CLIP } from '../../core/clips'
import { tc, type ClipKey } from '../../i18n/clips'
import { FONT } from '../ui'

export const W = CLIP.width
export const H = CLIP.height
/** Branding strip height; the game view fills the rest. */
export const BAND = 210
export const VIEW = { x: 0, y: BAND, w: W, h: H - BAND }

const LOGO_FONT = '"Cinzel Decorative", Georgia, serif'

const KIND_COLOR: Record<HighlightKind, string> = {
  nearSave: '#7fe0a8',
  boss: '#ff6b78',
  combo: '#ffd25a',
  power: '#c9b8ff',
  gap: '#7ad6ff',
  win: '#ffd25a',
}

const HOOK: Record<HighlightKind, ClipKey> = {
  nearSave: 'hookNearSave',
  boss: 'hookBoss',
  combo: 'hookCombo',
  power: 'hookPower',
  gap: 'hookGap',
  win: 'hookWin',
}

const PEAK: Record<HighlightKind, ClipKey> = {
  nearSave: 'peakNearSave',
  boss: 'peakBoss',
  combo: 'peakCombo',
  power: 'peakPower',
  gap: 'peakGap',
  win: 'peakWin',
}

export function hookText(h: Highlight): string {
  return tc(HOOK[h.kind], { n: h.value })
}

export function peakText(h: Highlight): string {
  return tc(PEAK[h.kind], { n: h.value })
}

export interface FrameInfo {
  highlight: Highlight
  levelLabel: string
  name: string | null
  score: number
  /** ms since footage start. */
  ms: number
  /** ms since the moment (negative before it), or null if not reached. */
  sincePeak: number | null
  combo: { n: number; age: number } | null
  banner: { text: string; age: number } | null
}

export interface CardInfo {
  highlight: Highlight
  levelLabel: string
  name: string | null
  score: number
  linkText: string
  linkNote: string
  /** 0..1 fade-in of the card. */
  t: number
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number, px: number, weight: string, family: string): number {
  let size = px
  ctx.font = `${weight} ${size}px ${family}`
  while (size > 14 && ctx.measureText(text).width > maxW) {
    size -= 2
    ctx.font = `${weight} ${size}px ${family}`
  }
  return size
}

function outlined(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, stroke = 'rgba(5,7,12,0.92)', width = 10): void {
  ctx.lineJoin = 'round'
  ctx.strokeStyle = stroke
  ctx.lineWidth = width
  ctx.strokeText(text, x, y)
  ctx.fillStyle = fill
  ctx.fillText(text, x, y)
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string): void {
  const r = h / 2
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

/** Logo: carved-gold MARBLE over lapis SHOOTER. */
export function drawLogo(ctx: CanvasRenderingContext2D, cx: number, y: number, px: number): void {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `900 ${px}px ${LOGO_FONT}`
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#2a1404'
  ctx.lineWidth = px * 0.12
  ctx.strokeText('MARBLE', cx, y)
  ctx.fillStyle = '#f5c95a'
  ctx.fillText('MARBLE', cx, y)
  // a lighter top edge: the carved look without a gradient
  ctx.save()
  ctx.beginPath()
  ctx.rect(cx - px * 4, y - px * 0.82, px * 8, px * 0.3)
  ctx.clip()
  ctx.fillStyle = '#fff1bf'
  ctx.fillText('MARBLE', cx, y)
  ctx.restore()
  const sub = Math.round(px * 0.42)
  ctx.font = `700 ${sub}px ${LOGO_FONT}`
  ctx.lineWidth = sub * 0.16
  ctx.strokeStyle = '#06142e'
  ctx.strokeText('S H O O T E R', cx, y + sub * 1.35)
  ctx.fillStyle = '#6fb1ff'
  ctx.fillText('S H O O T E R', cx, y + sub * 1.35)
  ctx.restore()
}

function drawBand(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#0a0e18'
  ctx.fillRect(0, 0, W, BAND)
  ctx.fillStyle = '#d9a63a'
  ctx.fillRect(0, BAND - 6, W, 6)
  drawLogo(ctx, W / 2, 118, 92)
}

/** One footage frame. `game` is the hidden Phaser canvas. */
export function drawFrame(ctx: CanvasRenderingContext2D, game: CanvasImageSource, f: FrameInfo): void {
  ctx.fillStyle = '#070a12'
  ctx.fillRect(0, 0, W, H)
  ctx.drawImage(game, VIEW.x, VIEW.y, VIEW.w, VIEW.h)
  drawBand(ctx)
  const h = f.highlight
  const color = KIND_COLOR[h.kind]
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'

  // Level (and the chosen display name) top-left, score top-right.
  const tag = f.name ? `${f.levelLabel} · ${f.name}` : f.levelLabel
  let px = fit(ctx, tag, W * 0.5, 34, '700', FONT)
  const tagW = ctx.measureText(tag).width + 44
  pill(ctx, 24, BAND + 22, tagW, px + 26, 'rgba(8,11,20,0.78)')
  ctx.fillStyle = '#f3e2b3'
  ctx.fillText(tag, 46, BAND + 22 + (px + 26) / 2)

  const score = `${tc('scoreLabel')} ${f.score.toLocaleString()}`
  px = fit(ctx, score, W * 0.4, 38, '800', FONT)
  const sw = ctx.measureText(score).width + 48
  pill(ctx, W - 24 - sw, BAND + 20, sw, px + 30, 'rgba(8,11,20,0.78)')
  ctx.fillStyle = '#ffd25a'
  ctx.fillText(score, W - 24 - sw + 24, BAND + 20 + (px + 30) / 2)

  ctx.textAlign = 'center'
  // Hook: the first seconds say what to watch for (the 3-second rule).
  if (f.ms < 2900 && (f.sincePeak === null || f.sincePeak < 0)) {
    const a = Math.min(1, f.ms / 250, (2900 - f.ms) / 300)
    ctx.globalAlpha = Math.max(0, a)
    const text = hookText(h)
    const size = fit(ctx, text, W * 0.86, 76, '900', FONT)
    pill(ctx, W / 2 - Math.min(W * 0.92, ctx.measureText(text).width + 80) / 2, 380 - size * 0.9, Math.min(W * 0.92, ctx.measureText(text).width + 80), size * 1.8, 'rgba(8,11,20,0.7)')
    ctx.font = `900 ${size}px ${FONT}`
    outlined(ctx, text, W / 2, 380, '#ffffff')
    ctx.globalAlpha = 1
  }

  // The moment: big, coloured, with a pop.
  if (f.sincePeak !== null && f.sincePeak >= 0 && f.sincePeak < 2200) {
    const t = f.sincePeak
    const pop = t < 160 ? 0.6 + (t / 160) * 0.55 : t < 300 ? 1.15 - ((t - 160) / 140) * 0.15 : 1
    const a = Math.min(1, (2200 - t) / 300)
    ctx.globalAlpha = a
    const text = peakText(h)
    const base = fit(ctx, text, W * 0.9, 128, '900', FONT)
    ctx.font = `900 ${Math.round(base * pop)}px ${FONT}`
    outlined(ctx, text, W / 2, 520, color, 'rgba(5,7,12,0.95)', 16)
    ctx.globalAlpha = 1
  }

  // Combo callouts from the run itself.
  const peakShowing = f.sincePeak !== null && f.sincePeak >= 0 && f.sincePeak < 2200
  if (f.combo && f.combo.age < 900 && !peakShowing) {
    const a = Math.min(1, (900 - f.combo.age) / 250)
    ctx.globalAlpha = a
    const size = 96 + Math.min(4, f.combo.n) * 6
    ctx.font = `900 ${size}px ${FONT}`
    outlined(ctx, `COMBO x${f.combo.n}`, W / 2, 700 - f.combo.age * 0.06, '#ffd25a', 'rgba(5,7,12,0.95)', 14)
    ctx.globalAlpha = 1
  }

  if (f.banner && f.banner.age < 1600) {
    const a = Math.min(1, f.banner.age / 150, (1600 - f.banner.age) / 300)
    ctx.globalAlpha = Math.max(0, a)
    const size = fit(ctx, f.banner.text, W * 0.8, 44, '800', FONT)
    const bw = Math.min(W * 0.86, ctx.measureText(f.banner.text).width + 70)
    pill(ctx, W / 2 - bw / 2, 1330 - size, bw, size * 2, 'rgba(8,11,20,0.75)')
    ctx.font = `800 ${size}px ${FONT}`
    ctx.fillStyle = '#f3e2b3'
    ctx.fillText(f.banner.text, W / 2, 1330)
    ctx.globalAlpha = 1
  }
}

/** The end card over the last frame. */
export function drawCard(ctx: CanvasRenderingContext2D, c: CardInfo): void {
  const a = Math.min(1, Math.max(0, c.t))
  ctx.fillStyle = `rgba(6,8,14,${0.86 * a})`
  ctx.fillRect(0, BAND, W, H - BAND)
  drawBand(ctx)
  ctx.globalAlpha = a
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  drawLogo(ctx, W / 2, 560, 150)

  const head = tc('canYouBeat')
  let px = fit(ctx, head, W * 0.88, 92, '900', FONT)
  outlined(ctx, head, W / 2, 860, '#ffffff', 'rgba(5,7,12,0.95)', 12)

  ctx.font = `900 132px ${FONT}`
  outlined(ctx, c.score.toLocaleString(), W / 2, 1010, '#ffd25a', 'rgba(5,7,12,0.95)', 14)
  const sub = c.name ? `${c.levelLabel} · ${c.name}` : c.levelLabel
  px = fit(ctx, sub, W * 0.8, 44, '700', FONT)
  ctx.fillStyle = '#f3e2b3'
  ctx.fillText(sub, W / 2, 1110)

  // The link, in a plate the eye finds.
  px = fit(ctx, c.linkText, W * 0.8, 52, '800', FONT)
  const lw = Math.min(W * 0.9, ctx.measureText(c.linkText).width + 90)
  pill(ctx, W / 2 - lw / 2, 1240 - px, lw, px * 2, '#d9a63a')
  ctx.fillStyle = '#1a0c02'
  ctx.fillText(c.linkText, W / 2, 1242)
  px = fit(ctx, c.linkNote, W * 0.86, 40, '700', FONT)
  ctx.fillStyle = KIND_COLOR[c.highlight.kind]
  ctx.fillText(c.linkNote, W / 2, 1345)
  fit(ctx, tc('playFree'), W * 0.8, 36, '600', FONT)
  ctx.fillStyle = '#9aa7bd'
  ctx.fillText(tc('playFree'), W / 2, 1420)
  ctx.globalAlpha = 1
}

/** Still share card (no video recorder): the moment, then the call to action. */
export function drawStill(ctx: CanvasRenderingContext2D, game: CanvasImageSource, f: FrameInfo, c: CardInfo): void {
  drawFrame(ctx, game, { ...f, ms: 99_999, sincePeak: 400, combo: null, banner: null })
  const top = 1370
  ctx.fillStyle = 'rgba(6,8,14,0.9)'
  ctx.fillRect(0, top, W, H - top)
  ctx.fillStyle = '#d9a63a'
  ctx.fillRect(0, top, W, 6)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  fit(ctx, tc('canYouBeat'), W * 0.88, 78, '900', FONT)
  outlined(ctx, tc('canYouBeat'), W / 2, top + 110, '#ffffff')
  ctx.font = `900 96px ${FONT}`
  outlined(ctx, c.score.toLocaleString(), W / 2, top + 230, '#ffd25a')
  const px = fit(ctx, c.linkText, W * 0.8, 46, '800', FONT)
  const lw = Math.min(W * 0.9, ctx.measureText(c.linkText).width + 80)
  pill(ctx, W / 2 - lw / 2, top + 350 - px, lw, px * 2, '#d9a63a')
  ctx.fillStyle = '#1a0c02'
  ctx.fillText(c.linkText, W / 2, top + 352)
  fit(ctx, c.linkNote, W * 0.86, 36, '700', FONT)
  ctx.fillStyle = KIND_COLOR[c.highlight.kind]
  ctx.fillText(c.linkNote, W / 2, top + 450)
}
