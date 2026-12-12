/**
 * Cloud copy of the save on portals that offer one (Yandex player data,
 * CrazyGames data module, Telegram CloudStorage).
 *
 * Rule: the device wins while it has a profile; a fresh device (no
 * profile yet) takes the cloud copy at boot, before any scene reads the
 * save. The copy is written when the page is hidden and every few
 * minutes, so a closed tab loses at most that much.
 */
import * as storage from '../storage'
import type { Platform } from './types'

/** Keys that make up a save (settings and language stay per device). */
export const SAVE_KEYS = ['ms.profile', 'ms.best', 'ms.achievements', 'ms.missions', 'ms.events', 'ms.tomb', 'ms.seenMechanics'] as const

export function snapshot(get: (k: string) => string | null = storage.getItem): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of SAVE_KEYS) {
    const v = get(k)
    if (v !== null) out[k] = v
  }
  return out
}

/** Restores `cloud` into an empty device. Returns true when it did. */
export function restoreInto(
  cloud: Record<string, string> | null,
  get: (k: string) => string | null = storage.getItem,
  set: (k: string, v: string) => void = storage.setItem,
): boolean {
  if (!cloud || get('ms.profile') !== null || typeof cloud['ms.profile'] !== 'string') return false
  for (const k of SAVE_KEYS) if (typeof cloud[k] === 'string') set(k, cloud[k])
  return true
}

export async function startCloudSync(p: Platform, everyMs = 180_000): Promise<void> {
  if (!p.caps.cloudSave) return
  restoreInto(await p.cloudLoad().catch(() => null))
  let last = ''
  const push = (): void => {
    const data = snapshot()
    const raw = JSON.stringify(data)
    if (raw === last || !data['ms.profile']) return
    last = raw
    void p.cloudSave(data)
  }
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && push())
  window.setInterval(push, everyMs)
}
