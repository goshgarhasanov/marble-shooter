/**
 * Portal SDK'sını sayfaya ekler.
 *
 * SDK'lar paketin içine gömülmüyor, portalın kendi alan adından çekiliyor —
 * her ikisi de bunu şart koşuyor (sürüm güncellemelerini kendileri yapıyor).
 * "Dış istek yok" kuralının istisnası da tam olarak bu: portalın kendi SDK'sı.
 */
export function loadScript(src: string, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script')
    el.src = src
    el.async = true

    // Zaman aşımı şart: reklam engelleyici script'i sessizce yutunca ne load
    // ne error olayı geliyor ve oyun açılışta sonsuza kadar bekliyordu.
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
