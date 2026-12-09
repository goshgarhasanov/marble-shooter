/**
 * localStorage sarmalayıcısı.
 *
 * Oyun portallarda FARKLI ORIGIN'Lİ bir iframe içinde servis ediliyor.
 * Safari'nin izleme korumasında, "site verilerini engelle" ayarında ve gizli
 * sekmede localStorage'a erişmek SecurityError fırlatır. Çıplak bir getItem
 * çağrısı — ki açılışta dil okunurken tam olarak bu oluyordu — oyunu komple
 * siyah ekrana düşürür. Poki bu korumayı açıkça şart koşuyor.
 *
 * Erişim yoksa bellek içi yedeğe düşülür: oyun tam oynanır kalır, sadece sekme
 * kapanınca ayarlar ve profil kaybolur.
 */

/** Bu oturumda yazdıklarımız. Her zaman en güncel kopya burasıdır. */
const memory = new Map<string, string>()

/** null = erişim yok. undefined = henüz denenmedi. */
let backend: Storage | null | undefined

function store(): Storage | null {
  if (backend !== undefined) return backend

  try {
    // `window` değil `globalThis`: oyun bir web worker'da veya test koşucusunda
    // çalıştığında `window` tanımsız olur ve buradaki ReferenceError sessizce
    // kalıcılığı komple kapatırdı. Tarayıcıda ikisi zaten aynı nesne.
    const s = globalThis.localStorage
    // Varlık kontrolü yetmez: Safari gizli sekmede okumaya izin verip yazma
    // kotasını 0 yaptığı için hata ancak ilk setItem'da ortaya çıkıyordu.
    const probe = '__ms_probe__'
    s.setItem(probe, '1')
    s.removeItem(probe)
    backend = s
  } catch {
    backend = null
  }

  return backend
}

export function getItem(key: string): string | null {
  const cached = memory.get(key)
  if (cached !== undefined) return cached

  try {
    return store()?.getItem(key) ?? null
  } catch {
    return null
  }
}

export function setItem(key: string, value: string): void {
  memory.set(key, value)

  try {
    store()?.setItem(key, value)
  } catch {
    // Kota doldu veya erişim ortada iptal edildi. Bellekteki kopya yeterli.
  }
}

export function removeItem(key: string): void {
  memory.delete(key)

  try {
    store()?.removeItem(key)
  } catch {
    // Yok sayılır: silinmesi gereken şey zaten okunamıyor.
  }
}

/**
 * Kalıcılık gerçekten çalışıyor mu?
 *
 * Şu an hiçbir ekran sormuyor; "ilerlemen kaydedilmeyecek" uyarısını
 * göstermek isteyen ekran için duruyor.
 */
export function isPersistent(): boolean {
  return store() !== null
}
