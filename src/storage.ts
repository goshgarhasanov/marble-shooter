/**
 * localStorage wrapper. EVERY persistent key goes through here (tested in
 * test/storage.test.ts); never touch `localStorage` directly.
 *
 * Portals serve the game in a CROSS-ORIGIN iframe. Under Safari's tracking
 * protection, with "block site data" and in private tabs, touching
 * localStorage throws SecurityError. One bare getItem call (exactly what
 * happened when the language was read at boot) drops the whole game to a
 * black screen. Poki explicitly requires this protection.
 *
 * Without access we fall back to an in-memory copy: the game stays fully
 * playable, settings and profile are just lost when the tab closes. The
 * cloud save (src/platform/cloudSync.ts) reads and writes the same keys.
 */

/** What we wrote this session. Always the most recent copy. */
const memory = new Map<string, string>()

/** null = no access. undefined = not tried yet. */
let backend: Storage | null | undefined

function store(): Storage | null {
  if (backend !== undefined) return backend

  try {
    // `globalThis`, not `window`: when the game runs in a web worker or a test
    // runner `window` is undefined, and the ReferenceError here would silently
    // switch persistence off entirely. In the browser both are the same object.
    const s = globalThis.localStorage
    // An existence check is not enough: Safari's private tab allows reads but
    // sets the write quota to 0, so the error only showed on the first setItem.
    const probe = '__ms_probe__'
    s.setItem(probe, '1')
    s.removeItem(probe)
    backend = s
  } catch {
    backend = null
  }

  return backend
}

/** Reads a key (memory copy first). Never throws. */
export function getItem(key: string): string | null {
  const cached = memory.get(key)
  if (cached !== undefined) return cached

  try {
    return store()?.getItem(key) ?? null
  } catch {
    return null
  }
}

/** Writes a key to memory and, when possible, to localStorage. Never throws. */
export function setItem(key: string, value: string): void {
  memory.set(key, value)

  try {
    store()?.setItem(key, value)
  } catch {
    // Quota full or access revoked mid-session. The memory copy is enough.
  }
}

/** Removes a key. Never throws. */
export function removeItem(key: string): void {
  memory.delete(key)

  try {
    store()?.removeItem(key)
  } catch {
    // Ignored: what should be deleted cannot be read anyway.
  }
}

/**
 * Does persistence really work?
 *
 * No screen asks today; kept for a screen that wants to warn "your progress
 * will not be saved".
 */
export function isPersistent(): boolean {
  return store() !== null
}
