/**
 * Motordan bağımsız canvas çizimleri.
 *
 * Buradaki fonksiyonlar Phaser'a dokunmaz, sadece bir 2D bağlamı alır. Sebep:
 * aynı çizimi hem oyunda (Phaser canvas dokusu) hem de Node'da ikon üretirken
 * (`scripts/icons.ts` → @napi-rs/canvas) kullanabilmek. İkonun oyundaki
 * mermerin birebir aynısı olması, "her şey koddan üretilir" ilkesini ikon
 * dosyalarına kadar sürdürüyor.
 */

const TAU = Math.PI * 2

/**
 * Mermerin İKİNCİ kanalı: renkten bağımsız işaret.
 *
 * Renk körlüğünde bilgiyi yalnız renkle taşımak oyunu çözülemez yapıyor —
 * döteranopide kırmızı ile yeşilin ölçülen parlaklığı birebir aynı (L*=58,5),
 * yani gri tonlamada bile ayrılmıyorlar. İşaretin kendisi renkten bağımsız
 * olduğu için her CVD türünde çalışır ve mermer küçüldüğünde de okunur:
 * bu yüzden ikon değil, GÜÇLÜ SİLUET (nokta, üçgen, elmas, artı, halka, çubuk).
 */
export type MarbleSymbol = 'none' | 'dot' | 'triangle' | 'diamond' | 'plus' | 'ring' | 'bar'

/**
 * İşaretin yolunu (cx, cy) merkezine `s` yarı-boyuyla çizer.
 *
 * Yalnızca yol kurar, boyamaz: aynı yol hem açık hem koyu geçişte iki kez
 * kullanılıyor (oyma etkisi) — iki kere yazmamak için ayrıldı.
 */
export function symbolPath(
  ctx: CanvasRenderingContext2D,
  symbol: MarbleSymbol,
  cx: number,
  cy: number,
  s: number,
): void {
  ctx.beginPath()
  switch (symbol) {
    case 'dot':
      ctx.arc(cx, cy, s * 0.66, 0, TAU)
      break
    case 'triangle': {
      // Eşkenar, tepesi yukarı. Ağırlık merkezi biraz aşağıda kalsın diye
      // dairesel yarıçapın kendisi kullanılıyor.
      const h = s * 1.05
      ctx.moveTo(cx, cy - h)
      ctx.lineTo(cx + h * 0.92, cy + h * 0.72)
      ctx.lineTo(cx - h * 0.92, cy + h * 0.72)
      ctx.closePath()
      break
    }
    case 'diamond':
      ctx.moveTo(cx, cy - s)
      ctx.lineTo(cx + s * 0.86, cy)
      ctx.lineTo(cx, cy + s)
      ctx.lineTo(cx - s * 0.86, cy)
      ctx.closePath()
      break
    case 'plus': {
      const a = s * 0.3
      const b = s
      ctx.moveTo(cx - a, cy - b)
      ctx.lineTo(cx + a, cy - b)
      ctx.lineTo(cx + a, cy - a)
      ctx.lineTo(cx + b, cy - a)
      ctx.lineTo(cx + b, cy + a)
      ctx.lineTo(cx + a, cy + a)
      ctx.lineTo(cx + a, cy + b)
      ctx.lineTo(cx - a, cy + b)
      ctx.lineTo(cx - a, cy + a)
      ctx.lineTo(cx - b, cy + a)
      ctx.lineTo(cx - b, cy - a)
      ctx.lineTo(cx - a, cy - a)
      ctx.closePath()
      break
    }
    case 'ring':
      // Dış çember saat yönünde, iç çember TERS yönde: sarım kuralı deliği
      // açıyor. Delik çapın %48'i — 10 px yarıçaplı mermerde bile görünür.
      ctx.arc(cx, cy, s, 0, TAU, false)
      ctx.arc(cx, cy, s * 0.48, 0, TAU, true)
      break
    case 'bar':
      ctx.rect(cx - s * 1.02, cy - s * 0.34, s * 2.04, s * 0.68)
      break
    default:
      break
  }
}

/** Rengi açar (amount > 0) veya karartır (amount < 0). CSS rgba dizesi döner. */
export function shade(color: number, amount: number, alpha = 1): string {
  const red = (color >> 16) & 0xff
  const green = (color >> 8) & 0xff
  const blue = color & 0xff

  const target = amount < 0 ? 0 : 255
  const p = Math.abs(amount)

  const r = Math.round((target - red) * p + red)
  const g = Math.round((target - green) * p + green)
  const b = Math.round((target - blue) * p + blue)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/**
 * İki rengi karıştırır (t=0 → a, t=1 → b). Sayı döner, çünkü sonuç genelde
 * yeni bir paletin girdisi oluyor: tema renklerinden ara ton türetirken
 * gradyanın orta durağını elle yazmak yerine burada hesaplıyoruz.
 */
export function mix(a: number, b: number, t: number): number {
  const p = Math.min(1, Math.max(0, t))
  const r = Math.round(((a >> 16) & 0xff) * (1 - p) + ((b >> 16) & 0xff) * p)
  const g = Math.round(((a >> 8) & 0xff) * (1 - p) + ((b >> 8) & 0xff) * p)
  const bl = Math.round((a & 0xff) * (1 - p) + (b & 0xff) * p)
  return (r << 16) | (g << 8) | bl
}

/**
 * Cam mermer. Yedi katman: gövde küresi, iç saçılma, alt-sağ sekme ışığı,
 * camdan geçen ışığın alt kenarda yaptığı parlak hilal (kostik), koyu iç
 * kenar, ana parlama ve keskin ikincil parlama.
 *
 * Bu katmanların hepsi gerçek camın davranışı: düz renk + tek beyaz nokta
 * plastik düğme gibi duruyordu.
 *
 * `symbol` verilirse camın İÇİNE oyulmuş bir işaret eklenir (bkz.
 * `MarbleSymbol`). Sırası bilerek 3. ile 4. katmanın arasında: kostik ve iki
 * parlamanın ALTINDA kaldığı için cam hissi bozulmuyor, işaret yüzeye
 * yapıştırılmış çıkartma gibi durmuyor. Varsayılan 'none' — eski çağrılar
 * (özellikle `scripts/icons.ts`) tek harf değişmeden aynı görüntüyü alır.
 *
 * `size` kenar uzunluğu; çizim (0,0)-(size,size) karesini doldurur.
 */
export function paintMarble(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: number,
  symbol: MarbleSymbol = 'none',
): void {
  const R = size / 2
  const r = R - size * 0.025

  // 1) Gövde küresi — ışık kaynağı üst-solda.
  const body = ctx.createRadialGradient(R * 0.62, R * 0.56, r * 0.04, R, R, r)
  body.addColorStop(0.0, shade(color, 0.68))
  body.addColorStop(0.22, shade(color, 0.3))
  body.addColorStop(0.52, shade(color, 0.0))
  body.addColorStop(0.8, shade(color, -0.3))
  body.addColorStop(1.0, shade(color, -0.62))
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(R, R, r, 0, TAU)
  ctx.fill()

  // Bundan sonraki her şey topun içinde kalsın.
  ctx.save()
  ctx.beginPath()
  ctx.arc(R, R, r, 0, TAU)
  ctx.clip()

  // 2) İç saçılma: cam kürenin ortasında kalan yumuşak renk yoğunluğu.
  const core = ctx.createRadialGradient(R * 0.9, R * 1.05, r * 0.05, R, R, r * 0.9)
  core.addColorStop(0.0, shade(color, 0.25, 0.55))
  core.addColorStop(1.0, shade(color, 0.25, 0))
  ctx.fillStyle = core
  ctx.fillRect(0, 0, size, size)

  // 3) Sekme ışığı: alt-sağ kenardan içeri vuran yansıma.
  const rim = ctx.createRadialGradient(R * 1.38, R * 1.42, r * 0.06, R * 1.38, R * 1.42, r * 1.05)
  rim.addColorStop(0.0, shade(color, 0.85, 0.6))
  rim.addColorStop(0.55, shade(color, 0.6, 0.12))
  rim.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = rim
  ctx.fillRect(0, 0, size, size)

  // 3b) Renkten bağımsız işaret — camın içine oyulmuş gibi.
  //
  // İki geçiş: önce bir piksel aşağıya kaydırılmış AÇIK kopya (oyuğun alt
  // pahı), sonra üstüne KOYU asıl işaret. Tek geçiş, sarı mermerde koyu /
  // lacivert mermerde açık kalıp birinde kayboluyordu; ikili geçişte her
  // gövde renginde en az bir kenar görünür kalıyor.
  if (symbol !== 'none') {
    const cx = R
    const cy = R * 1.04
    const s = r * 0.4

    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
    symbolPath(ctx, symbol, cx, cy + r * 0.075, s)
    ctx.fill()

    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)'
    symbolPath(ctx, symbol, cx, cy, s)
    ctx.fill()
  }

  // 4) Kostik: camdan geçen ışığın alt kenarda topladığı parlak hilal.
  ctx.save()
  ctx.translate(R, R)
  ctx.rotate(Math.PI * 0.72)
  const caustic = ctx.createLinearGradient(0, r * 0.4, 0, r)
  caustic.addColorStop(0, shade(color, 0.95, 0))
  caustic.addColorStop(0.75, shade(color, 0.95, 0.5))
  caustic.addColorStop(1, shade(color, 1, 0.75))
  ctx.strokeStyle = caustic
  ctx.lineWidth = r * 0.16
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.78, -0.85, 0.85)
  ctx.stroke()
  ctx.restore()

  // 5) İç kenar karartması — kürenin hacmini bitirir.
  const inner = ctx.createRadialGradient(R, R, r * 0.72, R, R, r)
  inner.addColorStop(0, 'rgba(0,0,0,0)')
  inner.addColorStop(1, 'rgba(0,0,0,0.45)')
  ctx.fillStyle = inner
  ctx.fillRect(0, 0, size, size)

  ctx.restore()

  // 6) Dış kenar çizgisi: topu zeminden ayırır.
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.lineWidth = size * 0.022
  ctx.beginPath()
  ctx.arc(R, R, r - size * 0.006, 0, TAU)
  ctx.stroke()

  // 7) Ana parlama — yumuşak, hafif basık elips.
  ctx.save()
  ctx.translate(R * 0.62, R * 0.48)
  ctx.rotate(-0.4)
  ctx.scale(1, 0.66)
  const spec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.46)
  spec.addColorStop(0.0, 'rgba(255,255,255,0.98)')
  spec.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  spec.addColorStop(0.72, 'rgba(255,255,255,0.14)')
  spec.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = spec
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.46, 0, TAU)
  ctx.fill()
  ctx.restore()

  // 8) Keskin ikincil parlama — cam hissini kilitler.
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  ctx.beginPath()
  ctx.ellipse(R * 0.5, R * 0.32, r * 0.12, r * 0.075, -0.5, 0, TAU)
  ctx.fill()
}
