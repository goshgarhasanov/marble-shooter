/**
 * From a stored moment to a shared clip: the link a friend lands on, the
 * render, and the hand-off to the platform.
 *
 * Links: a verified campaign run becomes a ghost duel (`?duel=`, the
 * existing duel feature: the friend races this very run); a duel shares
 * the same duel; a Daily Tomb run links the tomb (`?tomb`). Offline or
 * unverified runs link the game itself. No new server endpoint.
 *
 * Sharing: Web Share API level 2 with the file where the platform takes
 * files (mobile: TikTok, Shorts, Reels, Telegram, VK, WhatsApp come from
 * the system share sheet), else the file is downloaded and the link copied.
 */
import { decodeLog, fromBase64 } from '../../core/sim'
import { loadMoments, patchMoment, addMoment, type Moment } from '../../core/clips'
import { tombNumber } from '../../core/tomb'
import { tc } from '../../i18n/clips'
import { tt } from '../../i18n/tomb'
import * as net from '../../net/server'
import { getProfile, isGuest } from '../../profile'
import * as storage from '../../storage'
import { copyText } from '../ProfileScene'
import { platform } from '../../platform'
// The renderer (hidden Phaser game, composer, recorder) is its own chunk,
// loaded on the first clip request: most sessions never make one.
import type { ClipResult, ClipStage } from './render'

export const momentStore = { getItem: storage.getItem, setItem: storage.setItem }

export function myMoments(): Moment[] {
  return loadMoments(momentStore)
}

export function rememberMoment(m: Moment): void {
  addMoment(momentStore, m)
}

export interface ShareLink {
  url: string
  /** What the end card prints (no scheme). */
  text: string
  note: string
}

function base(): string {
  return `${location.origin}${location.pathname}`
}

export function linkText(): string {
  return `${location.host}${location.pathname}`.replace(/\/(index\.html)?$/, '')
}

/**
 * The friend's landing link. `sent`: the finish request of this run (a duel
 * can only be made from a run the server accepted).
 */
export async function resolveLink(m: Moment, sent?: Promise<net.FinishResult | null>): Promise<ShareLink> {
  const text = linkText()
  if (m.mode === 'daily') return { url: `${base()}?tomb`, text: `${text}/?tomb`, note: tc('tombInPost') }
  let duelId = m.duelId
  if (!duelId && m.mode === 'campaign' && m.runId && net.SERVER_MODE) {
    const accepted = sent ? (await sent.catch(() => null))?.accepted !== false : true
    duelId = accepted ? ((await net.createDuel(m.runId).catch(() => null)) ?? undefined) : undefined
    if (duelId) patchMoment(momentStore, m.id, { duelId })
  }
  if (duelId) return { url: `${base()}?duel=${duelId}`, text, note: tc('duelInPost') }
  return { url: base(), text, note: '' }
}

export function levelLabel(m: Moment): string {
  if (m.mode === 'daily') return m.day ? tt('tombNumber', { n: tombNumber(m.day) }) : tt('tombTitle')
  if (m.mode === 'duel') return tt('duelTitle')
  return tc('level', { n: m.level })
}

/** The display name the player chose; nothing for guests. */
export function displayName(): string | null {
  if (isGuest()) return null
  const name = getProfile().name?.trim()
  return name ? name.slice(0, 16) : null
}

let busy = false

export function isRendering(): boolean {
  return busy
}

export async function renderMoment(m: Moment, link: ShareLink, onProgress: (p: number, stage: ClipStage) => void, signal?: AbortSignal): Promise<ClipResult> {
  if (busy) throw new Error('busy')
  busy = true
  try {
    const log = decodeLog(fromBase64(m.log))
    const { renderClip } = await import('./render')
    return await renderClip(
      {
        params: m.params,
        log,
        highlight: m.highlight,
        aim: m.aim,
        levelLabel: levelLabel(m),
        name: displayName(),
        linkText: link.text,
        linkNote: link.note,
        finalScore: m.score,
      },
      onProgress,
      signal,
    )
  } finally {
    busy = false
  }
}

export type ShareOutcome = 'shared' | 'saved' | 'cancelled'

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** Must run inside a tap (Web Share needs a fresh user gesture). */
export async function shareClip(res: ClipResult, link: ShareLink): Promise<ShareOutcome> {
  // Through the platform layer: on a portal the link is the portal's page
  // (Poki shareable URL, CrazyGames invite), Telegram shares via its sheet.
  const plat = platform()
  const url = await plat.linkFor(link.url).catch(() => link.url)
  const file = new File([res.blob], res.fileName, { type: res.mime })
  const out = await plat.shareFile(file, url, tc('shareText')).catch(() => 'unsupported' as const)
  if (out === 'shared') return 'shared'
  if (out === 'cancelled') return 'cancelled'
  download(res.blob, res.fileName)
  // The file is saved; the link goes out the platform's way (or to the clipboard).
  const shared = await plat.share(url, tc('shareText')).catch(() => false)
  if (!shared) await copyText(url)
  return 'saved'
}
