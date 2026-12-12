/**
 * Adds a portal SDK script to the page.
 *
 * SDKs are not bundled but fetched from the portal's own domain: both
 * portals require it (they ship SDK updates themselves). This is exactly
 * the exception to the "no external requests" rule: the portal's own SDK.
 */
export function loadScript(src: string, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script')
    el.src = src
    el.async = true

    // The timeout is required: when an ad blocker silently swallows the
    // script, neither load nor error fires and boot waited forever.
    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error(`SDK zaman aşımı: ${src}`))
    }, timeoutMs)

    const cleanup = (): void => {
      window.clearTimeout(timer)
      el.onload = null
      el.onerror = null
    }

    el.onload = () => {
      cleanup()
      resolve()
    }
    el.onerror = () => {
      cleanup()
      reject(new Error(`SDK yüklenemedi: ${src}`))
    }

    document.head.appendChild(el)
  })
}
