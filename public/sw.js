/*
 * Service worker — çevrimdışı oynanabilirlik ve ana ekrana kurulum için.
 *
 * Oyun hiçbir dış istek yapmıyor, tüm görsel ve sesler kodla üretiliyor;
 * dolayısıyla ilk yüklemeden sonra oyunun uçakta da çalışmaması için hiçbir
 * sebep yok. Kütüphane kullanmıyoruz, kural sayısı bunu gerektirmeyecek
 * kadar az.
 *
 * NOT: bu dosya yalnızca kendi barındırdığımız sürümde kaydediliyor.
 * Portal iframe'inde SW istenmez (bkz. src/main.ts).
 *
 * ÖNBELLEK KUŞAĞI — buradaki asıl incelik:
 * Bu dosyanın İÇERİĞİ derlemeden derlemeye değişmiyor. Tarayıcı da yalnızca
 * baytları değişen bir service worker'ı "yeni" sayıyor. Yani sabit bir
 * `CACHE = 'marble-shooter-v1'` adıyla `activate` bir daha HİÇ çalışmıyor:
 * eski hash'li `/assets/` dosyaları sonsuza kadar birikiyor ve `skipWaiting`
 * de boşa yazılmış oluyor.
 *
 * Çözüm, kasa adını service worker'dan değil YAYINDAKİ İÇERİKTEN türetmek:
 * `index.html` içindeki hash'li dosya adlarının özeti kasa adı oluyor. Yeni
 * derleme yayına çıkınca ad kendiliğinden değişiyor, eski kuşak toptan
 * siliniyor ve bunun için service worker'ın güncellenmesi gerekmiyor.
 */

const CACHE_PREFIX = 'marble-shooter-'
/** Henüz hiç `index.html` görülmediği andaki geçici kasa. */
const BOOT_CACHE = `${CACHE_PREFIX}boot`

self.addEventListener('install', () => {
  // Yeni sürüm beklemeden devralsın: oyun tek sayfa, yarım kalmış durum yok.
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Bize ait olmayan (eski deneme) kasaları temizle. Kuşak temizliği
      // burada YAPILMIYOR: hangi kuşağın güncel olduğunu ancak taze bir
      // index.html söyleyebilir, o da ağ gerektirir.
      const keys = await caches.keys()
      await Promise.all(
        keys.filter((k) => !k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  )
})

// Sayfa "hemen devral" derse bekleme aşamasını atla. main.ts'teki güncelleme
// akışı bunu kullanıyor.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

/** Yayındaki hash'li dosya adlarından kısa bir kuşak imzası. */
function generationOf(html) {
  const names = html.match(/assets\/[A-Za-z0-9._-]+/g)
  if (!names || names.length === 0) return null

  const key = [...new Set(names)].sort().join('|')
  // djb2: kriptografik olması gerekmiyor, sadece derlemeden derlemeye
  // değişmesi yeterli.
  let hash = 5381
  for (let i = 0; i < key.length; i++) hash = ((hash * 33) ^ key.charCodeAt(i)) >>> 0
  return `${CACHE_PREFIX}${hash.toString(36)}`
}

/** Şu an geçerli olan kasa. Kuşak bilinmiyorsa geçici kasaya yazılır. */
async function openCache() {
  const keys = await caches.keys()
  const mine = keys.filter((k) => k.startsWith(CACHE_PREFIX))
  return caches.open(mine[0] ?? BOOT_CACHE)
}

/**
 * Taze bir index.html geldi: kuşak değiştiyse eski kasayı (içindeki tüm eski
 * `/assets/` dosyalarıyla birlikte) sil.
 *
 * Silme yalnızca ağdan BAŞARIYLA yeni bir sayfa alındığında yapılıyor;
 * çevrimdışı oyuncunun önbelleği hiçbir koşulda boşaltılmıyor.
 */
async function reconcile(html) {
  const want = generationOf(html)
  if (!want) return

  const keys = await caches.keys()
  if (keys.length === 1 && keys[0] === want) return

  // Önce yeni kasa açılıyor: silme sırasında hiçbir an kasasız kalmayalım.
  await caches.open(want)
  await Promise.all(
    keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== want).map((k) => caches.delete(k)),
  )
}

function isDocument(request, url) {
  return request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')
}

async function cacheFirst(request) {
  const hit = await caches.match(request)
  if (hit) return hit

  const response = await fetch(request)
  if (response.ok) {
    const cache = await openCache()
    cache.put(request, response.clone())
  }
  return response
}

async function networkFirst(request, url) {
  try {
    const response = await fetch(request)
    if (response.ok) {
      // Kuşak uzlaştırması yazmadan ÖNCE: taze sayfa yeni kasaya düşsün,
      // az sonra silinecek eski kasaya değil.
      if (isDocument(request, url)) await reconcile(await response.clone().text())
      const cache = await openCache()
      cache.put(request, response.clone())
    }
    return response
  } catch (err) {
    const hit = await caches.match(request)
    if (hit) return hit
    // Gezinme isteği ve önbellekte yoksa: kayıtlı giriş sayfasına düş.
    if (request.mode === 'navigate') {
      const index = await caches.match('./index.html')
      if (index) return index
    }
    throw err
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // API answers are per-player and authoritative: never cache them (stale
  // profiles, personal data left in CacheStorage). Let the network handle it.
  if (url.pathname.includes('/api/')) return

  // Vite hash'li dosya adı üretiyor: içerik değişirse ad da değişir, yani
  // bu dosyalar sonsuza kadar önbellekten servis edilebilir. Eskiyenler
  // dosya dosya değil, kuşak değişince kasa olarak siliniyor.
  const immutable = url.pathname.includes('/assets/')
  event.respondWith(immutable ? cacheFirst(request) : networkFirst(request, url))
})
