import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

/**
 * `src/storage.ts`'in TEK varlık sebebi localStorage'a erişilemediğinde oyunun
 * ayakta kalması: portal iframe'inde, Safari'nin izleme korumasında ve gizli
 * sekmede erişim SecurityError fırlatıyor ve korumasız bir getItem oyunu siyah
 * ekrana düşürüyor. Buradaki testler o düşüş yolunu kilitliyor.
 *
 * Modül `backend`i ilk erişimde önbelleğe aldığı için her senaryo TAZE bir
 * modül kopyası ister — bu yüzden dinamik import sorgu dizesiyle çağrılıyor.
 */

type StorageModule = typeof import('../src/storage')

let seq = 0

/** Önbelleğe alınmamış, davranışı sıfırdan keşfedecek bir storage kopyası. */
async function freshStorage(): Promise<StorageModule> {
  const url = `${new URL('../src/storage.ts', import.meta.url).href}?n=${++seq}`
  return (await import(url)) as StorageModule
}

/** globalThis.localStorage'ı geçici olarak değiştirir. */
function stubLocalStorage(value: unknown): void {
  Object.defineProperty(globalThis, 'localStorage', { value, configurable: true })
}

/** Erişimin kendisi fırlatan localStorage — Safari'nin izleme koruması. */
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
  // Fırlatan depoya rağmen yazıp okuyabilmek şart: oyun tam oynanır kalır,
  // sadece sekme kapanınca ayarlar kaybolur.
  storage.setItem('ms.test', 'v')
  assert.equal(storage.getItem('ms.test'), 'v')
  storage.removeItem('ms.test')
  assert.equal(storage.getItem('ms.test'), null)
})

test('yazma kotası sıfır olan depo (gizli sekme) yedeğe düşürür', async () => {
  // Safari gizli sekmede OKUMAYA izin verip yazmayı reddediyordu; hata ancak
  // ilk setItem'da ortaya çıktığı için varlık kontrolü yetmiyor.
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
  // Bellekteki kopya her zaman en güncel olan: depo ortada koptuğunda bile
  // oyuncu ayarını kaybetmeden oynamaya devam eder.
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
