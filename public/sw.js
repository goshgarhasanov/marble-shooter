/*
 * Service worker for offline play and install to the home screen.
 *
 * The game makes no external requests, every image and sound is generated
 * by code, so there is no reason for it not to work on a plane after the
 * first load. No library: there are too few rules to need one.
 *
 * NOTE: this file is registered only on the build we host ourselves.
 * A portal iframe does not want a SW (see src/main.ts).
 *
 * CACHE GENERATION, the real subtlety here:
 * The CONTENT of this file does not change between builds, and the browser
 * only treats a service worker whose bytes changed as "new". So with a
 * fixed name like `CACHE = 'marble-shooter-v1'`, `activate` NEVER runs
 * again: old hashed `/assets/` files pile up forever and `skipWaiting` is
 * written for nothing.
 *
 * The fix is to derive the cache name not from the service worker but
 * FROM THE PUBLISHED CONTENT: a digest of the hashed file names in
 * `index.html` becomes the cache name. When a new build goes live the name
 * changes by itself, the old generation is deleted wholesale, and the
 * service worker itself never needs updating.
 */

const CACHE_PREFIX = 'marble-shooter-'
/** Temporary cache for the moment no `index.html` has been seen yet. */
const BOOT_CACHE = `${CACHE_PREFIX}boot`

self.addEventListener('install', () => {
  // Take over without waiting for the new version: a single-page game, no half-done state.
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Clean up caches that are not ours (old experiments). Generation
      // cleanup is NOT done here: only a fresh index.html can tell which
      // generation is current, and that needs the network.
      const keys = await caches.keys()
      await Promise.all(
        keys.filter((k) => !k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  )
})

// If the page says "take over now", skip the waiting phase. The update flow
// in main.ts uses this.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

/** A short generation signature from the published hashed file names. */
function generationOf(html) {
  const names = html.match(/assets\/[A-Za-z0-9._-]+/g)
  if (!names || names.length === 0) return null

  const key = [...new Set(names)].sort().join('|')
  // djb2: it does not need to be cryptographic, it only has to change from
  // build to build.
  let hash = 5381
  for (let i = 0; i < key.length; i++) hash = ((hash * 33) ^ key.charCodeAt(i)) >>> 0
  return `${CACHE_PREFIX}${hash.toString(36)}`
}

/** The cache currently in effect. If the generation is unknown, writes go to the temporary cache. */
async function openCache() {
  const keys = await caches.keys()
  const mine = keys.filter((k) => k.startsWith(CACHE_PREFIX))
  return caches.open(mine[0] ?? BOOT_CACHE)
}

/**
 * A fresh index.html arrived: if the generation changed, delete the old
 * cache (with all the old `/assets/` files in it).
 *
 * Deletion happens only when a new page was fetched SUCCESSFULLY from the
 * network; an offline player's cache is never emptied under any condition.
 */
async function reconcile(html) {
  const want = generationOf(html)
  if (!want) return

  const keys = await caches.keys()
  if (keys.length === 1 && keys[0] === want) return

  // Open the new cache first, so there is never a moment without one during deletion.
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
      // Reconcile the generation BEFORE writing: the fresh page must land in
      // the new cache, not in the old one about to be deleted.
      if (isDocument(request, url)) await reconcile(await response.clone().text())
      const cache = await openCache()
      cache.put(request, response.clone())
    }
    return response
  } catch (err) {
    const hit = await caches.match(request)
    if (hit) return hit
    // A navigation request not in the cache: fall back to the stored entry page.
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

  // Vite produces hashed file names: if the content changes the name changes,
  // so these files can be served from the cache forever. Stale ones are not
  // deleted file by file but as a whole cache when the generation changes.
  const immutable = url.pathname.includes('/assets/')
  event.respondWith(immutable ? cacheFirst(request) : networkFirst(request, url))
})
