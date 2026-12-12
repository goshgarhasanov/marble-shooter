/**
 * Clip timing and format choices: pure, so they are tested without a
 * browser.
 *
 * A clip is game footage around one highlight plus an end card. The viewer
 * must see the set-up (about 3 s before the moment: the hook has to land
 * in the first seconds of a short), the moment, a short tail, then
 * "Can you beat this?". Total 8–12 s: long enough to read, short enough
 * to loop on TikTok / Shorts / Reels.
 */
import type { Highlight } from './highlights'

export const TICKS_PER_SECOND = 60

export const CLIP = {
  /** Footage shown before the moment, ideally (s). */
  lead: 3,
  /** Never more set-up than this before the moment (s). */
  maxLead: 6,
  /** Footage after the moment: at least / at most (s). */
  minTail: 2,
  maxTail: 4,
  /** The end card (s). */
  endCard: 2.5,
  /** Whole clip, footage + end card (s). */
  minTotal: 8,
  maxTotal: 12,
  /** Output size (9:16). */
  width: 1080,
  height: 1920,
  fps: 30,
  /** Video bitrate: ~9 MB for 12 s, small enough for every messenger. */
  videoBps: 6_000_000,
  audioBps: 128_000,
  /** Hard cap on recorded bytes; past it the recording is abandoned. */
  maxBytes: 40 * 1024 * 1024,
} as const

export interface ClipWindow {
  /** First and last simulation tick of the footage. */
  from: number
  to: number
  /** The moment (inside [from, to]). */
  peak: number
  footageMs: number
  endCardMs: number
  totalMs: number
}

const T = (s: number): number => Math.round(s * TICKS_PER_SECOND)

/**
 * The footage window for a highlight. `endTick`: the last tick of the run
 * (the log's end). The window never crosses into another attempt
 * (`h.floor`) nor past the log.
 */
export function clipWindow(h: Pick<Highlight, 'tick' | 'from' | 'to' | 'floor'>, endTick: number): ClipWindow {
  const floor = Math.max(0, h.floor)
  const ceil = Math.max(floor, endTick)
  const peak = Math.min(Math.max(h.tick, floor), ceil)
  // Start: the action's own start or 3 s before the moment, whichever is
  // earlier, but never a long dull wait (6 s at most).
  let from = Math.max(peak - T(CLIP.maxLead), Math.min(h.from, peak - T(CLIP.lead)))
  let to = Math.min(Math.max(h.to, peak + T(CLIP.minTail)), peak + T(CLIP.maxTail))
  from = Math.max(floor, from)
  to = Math.min(ceil, Math.max(to, peak))

  const card = T(CLIP.endCard)
  const minFootage = T(CLIP.minTotal) - card
  const maxFootage = T(CLIP.maxTotal) - card
  // Too short: more set-up first (context helps), then more tail.
  if (to - from < minFootage) from = Math.max(floor, to - minFootage)
  if (to - from < minFootage) to = Math.min(ceil, from + minFootage)
  // Too long: trim the set-up down to the ideal lead, then the tail.
  if (to - from > maxFootage) from = Math.min(Math.max(from, peak - T(CLIP.lead)), to - maxFootage)
  if (to - from > maxFootage) to = from + maxFootage

  const footageMs = Math.round(((to - from) * 1000) / TICKS_PER_SECOND)
  const endCardMs = Math.round(CLIP.endCard * 1000)
  return { from, to, peak, footageMs, endCardMs, totalMs: footageMs + endCardMs }
}

/** What the clip is doing `ms` after it started. */
export function clipPhase(w: ClipWindow, ms: number): { phase: 'footage' | 'card' | 'done'; tick: number; progress: number } {
  const progress = Math.min(1, Math.max(0, ms / w.totalMs))
  if (ms >= w.totalMs) return { phase: 'done', tick: w.to, progress: 1 }
  if (ms >= w.footageMs) return { phase: 'card', tick: w.to, progress }
  return { phase: 'footage', tick: Math.min(w.to, w.from + Math.floor((ms * TICKS_PER_SECOND) / 1000)), progress }
}

/**
 * Camera framing over the footage: a slow push-in towards the moment, held
 * through it, easing back out at the end. 1 = the whole board.
 */
export function framingZoom(w: ClipWindow, tick: number, maxZoom = 1.3): number {
  const span = Math.max(1, w.peak - w.from)
  const into = Math.min(1, Math.max(0, (tick - w.from) / span))
  const ease = into * into * (3 - 2 * into)
  const out = Math.min(1, Math.max(0, (tick - w.peak) / Math.max(1, w.to - w.peak)))
  const back = out > 0.6 ? ((out - 0.6) / 0.4) ** 2 : 0
  return 1 + (maxZoom - 1) * ease * (1 - back * 0.7)
}

/**
 * Recorder format. H.264 MP4 first where the browser records it (Safari,
 * Chrome with its codecs): it plays everywhere, including WhatsApp and the
 * iOS share sheet. Otherwise WebM, VP9 before VP8. A bare "video/mp4" comes
 * last: without H.264 (Chromium) it means VP9 inside MP4, which fewer apps
 * accept than the same VP9 in WebM. Null: no MediaRecorder format.
 */
export const MIME_PREFERENCE = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
] as const

export function pickMime(isTypeSupported: (type: string) => boolean): string | null {
  for (const m of MIME_PREFERENCE) {
    try {
      if (isTypeSupported(m)) return m
    } catch {
      // some engines throw on unknown codec strings
    }
  }
  return null
}

export function extensionOf(mime: string): 'mp4' | 'webm' {
  return mime.startsWith('video/mp4') ? 'mp4' : 'webm'
}

/** A file name with no personal data: game, level, kind. */
export function clipFileName(level: number, kind: string, ext: string): string {
  const safeKind = kind.replace(/[^a-z]/gi, '').toLowerCase() || 'clip'
  return `marble-l${Math.max(1, Math.floor(level))}-${safeKind}.${ext}`
}
