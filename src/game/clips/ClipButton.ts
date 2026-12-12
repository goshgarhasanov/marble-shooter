/**
 * The "Share clip" button: one tap renders (the label shows progress), the
 * next tap shares. Two taps because Web Share needs a fresh gesture, and a
 * 10-second render outlives the first one.
 *
 * The render starts only when asked, after the level, so gameplay never
 * pays for it; leaving the screen cancels it.
 */
import Phaser from 'phaser'
import type { Moment } from '../../core/clips'
import { tc } from '../../i18n/clips'
import type * as net from '../../net/server'
import { makeButton, type ButtonHandle } from '../ui'
import type { ClipResult } from './render'
import { isRendering, renderMoment, resolveLink, shareClip, type ShareLink } from './share'

export interface ClipButtonOptions {
  /** The run's finish request (a duel link waits for the server's verdict). */
  sent?: Promise<net.FinishResult | null>
  fontSize?: number
  accent?: number
  label?: string
}

export function clipButton(scene: Phaser.Scene, x: number, y: number, w: number, h: number, moment: Moment, opts: ClipButtonOptions = {}): ButtonHandle {
  const idle = opts.label ?? `🎬 ${tc('shareClip')}`
  let result: ClipResult | null = null
  let link: ShareLink | null = null
  let working = false
  const abort = new AbortController()
  scene.events.once('shutdown', () => abort.abort())

  const label = (s: string): void => {
    if (scene.sys.isActive()) btn.setLabel(s)
  }

  const start = async (): Promise<void> => {
    if (working || isRendering()) return
    working = true
    label(tc('preparing'))
    try {
      link = link ?? (await resolveLink(moment, opts.sent))
      let shown = -1
      result = await renderMoment(
        moment,
        link,
        (p) => {
          const n = Math.floor(p * 100)
          if (n !== shown) {
            shown = n
            label(tc('making', { n }))
          }
        },
        abort.signal,
      )
      label(result.kind === 'video' ? `▶ ${tc('shareNow')}` : `▶ ${tc('shareCard')}`)
    } catch {
      result = null
      if (!abort.signal.aborted) label(tc('failed'))
    } finally {
      working = false
    }
  }

  const share = async (): Promise<void> => {
    if (!result || !link || working) return
    working = true
    try {
      const out = await shareClip(result, link)
      if (out === 'saved') label(tc('savedCopied'))
      else if (out === 'shared') label(`✓ ${tc('shareNow')}`)
    } finally {
      working = false
    }
  }

  const btn = makeButton(scene, x, y, w, h, idle, () => void (result ? share() : start()), {
    fontSize: opts.fontSize,
    accent: opts.accent ?? 0x30a46c,
  })
  return btn
}
