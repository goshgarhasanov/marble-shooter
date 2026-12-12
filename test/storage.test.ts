import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

/**
 * The ONLY reason `src/storage.ts` exists is keeping the game alive when
 * localStorage is not accessible: in a portal iframe, under Safari's
 * tracking protection and in private tabs, access throws SecurityError and
 * an unprotected getItem drops the game to a black screen. These tests
 * lock down that fallback path.
 *
 * The module caches its `backend` on first access, so every scenario needs
 * a FRESH module copy; that is why the dynamic import uses a query string.
 */

type StorageModule = typeof import('../src/storage')

let seq = 0

/** An uncached storage copy that will discover its behaviour from scratch. */
async function freshStorage(): Promise<StorageModule> {
  const url = `${new URL('../src/storage.ts', import.meta.url).href}?n=${++seq}`
  return (await import(url)) as StorageModule
}

/** Temporarily replaces globalThis.localStorage. */
function stubLocalStorage(value: unknown): void {
  Object.defineProperty(globalThis, 'localStorage', { value, configurable: true })
}

/** A localStorage whose very access throws: Safari's tracking protection. */
function stubThrowingAccess(): void {
  Object.defineProperty(globalThis, 'localStorage', {
    get() {
      throw new Error('SecurityError')
    },
    configurable: true,
  })
}

function fakeStorage(overrides: Partial<Storage> = {}): Storage {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    get length() {
      return map.size
    },
    ...overrides,
  } as Storage
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'localStorage')
})

test('localStorage erişimi fırlattığında bellek yedeğine düşer', async () => {
  stubThrowingAccess()
  const storage = await freshStorage()

  assert.equal(storage.isPersistent(), false, 'kalıcılık yok sayılmalı')
  // Writing and reading despite a throwing store is a must: the game stays
  // fully playable, settings are only lost when the tab closes.
  storage.setItem('ms.test', 'v')
  assert.equal(storage.getItem('ms.test'), 'v')
  storage.removeItem('ms.test')
  assert.equal(storage.getItem('ms.test'), null)
})

test('yazma kotası sıfır olan depo (gizli sekme) yedeğe düşürür', async () => {
  // Safari's private tab allowed READS but refused writes; the error only
  // showed on the first setItem, so an existence check is not enough.
  stubLocalStorage(
    fakeStorage({
      setItem() {
        throw new Error('QuotaExceededError')
      },
    }),
  )
  const storage = await freshStorage()

  assert.equal(storage.isPersistent(), false)
  storage.setItem('ms.test', 'v')
  assert.equal(storage.getItem('ms.test'), 'v')
})

test('localStorage yoksa (worker, test koşucusu) çökmez', async () => {
  const storage = await freshStorage()

  assert.equal(storage.isPersistent(), false)
  assert.equal(storage.getItem('ms.yok'), null)
  storage.setItem('ms.test', 'v')
  assert.equal(storage.getItem('ms.test'), 'v')
})

test('çalışan localStorage gerçekten kullanılır', async () => {
  const real = fakeStorage()
  stubLocalStorage(real)
  const storage = await freshStorage()

  assert.equal(storage.isPersistent(), true)
  storage.setItem('ms.test', 'v')
  assert.equal(real.getItem('ms.test'), 'v', 'değer gerçek depoya da yazılmalı')

  storage.removeItem('ms.test')
  assert.equal(real.getItem('ms.test'), null)
})

test('erişim oturum ortasında iptal edilse bile okuma sürer', async () => {
  let alive = true
  stubLocalStorage(
    fakeStorage({
      setItem() {
        if (!alive) throw new Error('SecurityError')
      },
      getItem() {
        if (!alive) throw new Error('SecurityError')
        return null
      },
    }),
  )
  const storage = await freshStorage()
  assert.equal(storage.isPersistent(), true)

  storage.setItem('ms.test', 'v')
  alive = false
  // The in-memory copy is always the newest: even when the store drops out
  // mid-session the player keeps playing without losing their settings.
  assert.equal(storage.getItem('ms.test'), 'v')
  storage.setItem('ms.test', 'v2')
  assert.equal(storage.getItem('ms.test'), 'v2')
})

test('only storage.ts touches localStorage (portal iframes, cloud save)', async () => {
  const { readdirSync, readFileSync, statSync } = await import('node:fs')
  const { join } = await import('node:path')
  const src = join(import.meta.dirname, '..', 'src')
  const offenders: string[] = []
  const walk = (d: string): void => {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (p.endsWith('.ts') && !p.endsWith('/storage.ts')) {
        // Code only: comments may name it.
        const code = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
        if (/\b(localStorage|sessionStorage)\s*[.[]/.test(code)) offenders.push(p.slice(src.length + 1))
      }
    }
  }
  walk(src)
  assert.deepEqual(offenders, [])
})
