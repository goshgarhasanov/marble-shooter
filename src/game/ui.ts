import Phaser from 'phaser'
import { Audio } from '../audio'
import { TEX } from './textures'
import { RS } from './dpr'
import { paintPlaque, plaqueCanvasSize } from './egyptPaint'
import { paintGildedPanel, toneOfAccent } from './gildedPaint'

/** Carved display face shared with the title screen (egyptMenu.ANCIENT_FONT). */
const ANCIENT_FONT = '"Cinzel Decorative", "Trajan Pro", Georgia, serif'

export const FONT = 'Trebuchet MS, Segoe UI, Verdana, sans-serif'

export const PALETTE = {
  gold: '#f5d90a',
  goldInt: 0xf5d90a,
  text: '#eef2f8',
  dim: '#8b97ad',
  red: '#e5484d',
  green: '#30a46c',

  // --- Arayüz yüzeyleri ---
  // Eski palet sadece "altın + soluk gri" idi; kaydırıcı rayı, kapalı düğme ve
  // seçilmemiş dil rozeti hep aynı sönük griye düşüyor, koyu zeminde
  // kayboluyordu. Aşağıdaki tonlar KADEMELİ: her etkileşimli öğenin dolu/boş,
  // seçili/seçilmemiş hâli arasında gözle görülür bir parlaklık farkı var.

  /** Boş ray / kapalı anahtar gövdesi — zeminden belirgin biçimde AÇIK. */
  surface: '#26324a',
  surfaceInt: 0x26324a,
  /** Yükseltilmiş rozet (seçilmemiş dil, değer etiketi arkası). */
  raised: '#2f3d59',
  raisedInt: 0x2f3d59,
  /** Yüzey kenarı — koyu zeminde sınırı çizer, öğe "yüzer" görünür. */
  border: '#6a7ea6',
  borderInt: 0x6a7ea6,

  /** İkincil metin: eski `dim` gövde metni için fazla soluktu. */
  muted: '#b6c2d9',
  mutedInt: 0xb6c2d9,

  /** Açık anahtar dolgusu. */
  on: '#2fbf71',
  onInt: 0x2fbf71,
  /** Açık anahtarın üzerindeki yazı — yeşil üstüne KOYU okunur. */
  onText: '#06210f',
  /** Seçili altın rozetin üzerindeki yazı. */
  goldText: '#171203',

  /** Kaydırıcı dolgusunun açık ucu — düz altın yerine hacimli görünsün. */
  goldLightInt: 0xfff08a,
}

/**
 * İşletim sistemi "hareketi azalt" diyorsa true. Girişler, sayaçlar ve sahne
 * geçişleri bu durumda anında tamamlanır — animasyon bir bilgi taşımıyor,
 * sadece süsleme; erişilebilirlik için feda edilebilir.
 */
export function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/**
 * Yaldızlı çerçeveli panel dokusu. Menü, HUD ve düğmeler aynı görsel dili
 * paylaşsın diye tek yerden üretiliyor.
 */
export function panelTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  accent: number,
  opts: { radius?: number; alpha?: number } = {},
): void {
  if (scene.textures.exists(key)) return
  const tex = scene.textures.createCanvas(key, Math.round(w), Math.round(h))
  if (!tex) return

  paintGildedPanel(tex.getContext(), Math.round(w), Math.round(h), accent, opts)
  tex.refresh()
}

/**
 * Yuvarlak köşeli düz rozet dokusu. Dil seçici ve değer etiketleri gibi küçük
 * öğeler için panelTexture'ın gradyanı fazla ağır kaçıyor.
 */
export function pillTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  opts: { fill?: string; stroke?: string; lineWidth?: number; radius?: number } = {},
): void {
  if (scene.textures.exists(key)) return
  const tex = scene.textures.createCanvas(key, Math.round(w), Math.round(h))
  if (!tex) return

  const ctx = tex.getContext()
  const r = opts.radius ?? Math.round(h / 2)
  const lw = opts.lineWidth ?? 2

  ctx.fillStyle = opts.fill ?? PALETTE.raised
  ctx.beginPath()
  ctx.roundRect(lw, lw, w - lw * 2, h - lw * 2, r)
  ctx.fill()

  if (opts.stroke) {
    ctx.strokeStyle = opts.stroke
    ctx.lineWidth = lw
    ctx.beginPath()
    ctx.roundRect(lw, lw, w - lw * 2, h - lw * 2, r)
    ctx.stroke()
  }

  tex.refresh()
}

/**
 * Sahne geçişi. `scene.start` tek karede zıplıyordu; burada kamera kısa bir
 * fade ile kararıp yeni sahneye devrediyor.
 *
 * Kamera olayına GÜVENİLMİYOR: önceki geçişten kalan bir efekt varsa Phaser
 * yeni fadeOut'u yok sayar ve 'camerafadeoutcomplete' hiç tetiklenmez —
 * düğme siyah ekranda ölü kalırdı. Zamanlayıcı her koşulda çalışır.
 */
export function transitionTo(scene: Phaser.Scene, key: string, data?: object): void {
  const flag = scene as Phaser.Scene & { __leaving?: boolean }
  if (flag.__leaving) return
  flag.__leaving = true

  if (reducedMotion()) {
    scene.scene.start(key, data)
    return
  }

  scene.cameras.main.fadeOut(200, 4, 7, 14)
  scene.time.delayedCall(215, () => scene.scene.start(key, data))
}

/** Sahne açılışındaki yumuşak giriş — `transitionTo`'nun karşılığı. */
export function fadeInScene(scene: Phaser.Scene): void {
  const flag = scene as Phaser.Scene & { __leaving?: boolean }
  flag.__leaving = false
  if (reducedMotion()) return
  scene.cameras.main.fadeIn(240, 4, 7, 14)
}

/**
 * Öğeleri sırayla (stagger) içeri sokar. Hepsini aynı anda göstermek ekranı
 * tek hamlede "yapıştırıyor"; kademeli giriş göze hiyerarşiyi de anlatıyor.
 */
export function appear(
  scene: Phaser.Scene,
  targets: ReadonlyArray<{ x: number; y: number; setAlpha(value: number): unknown }>,
  opts: { delay?: number; step?: number; duration?: number; dy?: number } = {},
): void {
  if (reducedMotion()) return

  const step = opts.step ?? 70
  const base = opts.delay ?? 60
  const dy = opts.dy ?? 22

  targets.forEach((target, i) => {
    const toY = target.y
    target.setAlpha(0)
    target.y = toY + dy

    scene.tweens.add({
      targets: target,
      y: toY,
      alpha: 1,
      duration: opts.duration ?? 320,
      delay: base + i * step,
      ease: 'Back.easeOut',
    })
  })
}

/**
 * Sayıyı 0'dan hedefe sayarak doldurur. Profil ekranında istatistikler
 * "kazanılmış" hissettirsin diye; hareket kısıtlıysa doğrudan yazılır.
 */
export function countUp(
  scene: Phaser.Scene,
  text: Phaser.GameObjects.Text,
  to: number,
  format: (v: number) => string,
  opts: { duration?: number; delay?: number } = {},
): void {
  if (reducedMotion() || to <= 0) {
    text.setText(format(to))
    return
  }

  const proxy = { v: 0 }
  text.setText(format(0))

  scene.tweens.add({
    targets: proxy,
    v: to,
    duration: opts.duration ?? 900,
    delay: opts.delay ?? 0,
    ease: 'Cubic.easeOut',
    onUpdate: () => text.setText(format(Math.round(proxy.v))),
    onComplete: () => text.setText(format(to)),
  })
}

export interface ButtonHandle {
  container: Phaser.GameObjects.Container
  setLabel(text: string): void
  setEnabled(value: boolean): void
}

/**
 * Basılabilir düğme.
 *
 * GİRDİ ve GÖRSEL bilerek ayrı nesnelerde:
 *  - Girdi bir `Zone` üzerinde. Zone'un isabet alanı kendi genişlik/yüksekliği
 *    olduğundan tüm yüzey tıklanabilir; imleç sadece kenarda değil her yerde
 *    "pointer" olur.
 *  - Animasyon iç container'da. Özel isabet alanı olan bir Container'ı
 *    ölçeklemek Phaser'da isabet testini bozuyor (düğme büyüyor ama
 *    tıklanmıyordu) — o yüzden girdi taşıyan nesne asla ölçeklenmiyor.
 */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onClick: () => void,
  opts: { accent?: number; fontSize?: number } = {},
): ButtonHandle {
  const accent = opts.accent ?? PALETTE.goldInt
  // Gilded plaque, the same object as the main menu buttons: the accent
  // picks the inlaid stone (gold = lapis, green = turquoise, red = carnelian).
  const tone = toneOfAccent(accent)
  const cs = plaqueCanvasSize(w, h)
  const key = `btn_plq_${Math.round(w)}x${Math.round(h)}_${tone}`
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, Math.round(cs.w), Math.round(cs.h))
    if (tex) {
      paintPlaque(tex.getContext(), Math.round(cs.w), Math.round(cs.h), false, tone)
      tex.refresh()
    }
  }

  const bg = scene.add.image(0, 0, key)

  // Sürekli hafifçe nefes alan kenar parıltısı — durağan düğme cansız görünür.
  const glow = scene.add
    .image(0, 0, key)
    .setTint(tone === 'turquoise' || tone === 'malachite' ? 0x7affe0 : 0xffd060)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.04)

  // Basma anında çakan beyaz parlama. Yalnız ölçek küçülmesi dokunmatik
  // ekranda parmağın altında kalıyor, geri bildirim görünmüyordu.
  const flash = scene.add
    .image(0, 0, key)
    .setTint(0xffffff)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0)

  const fontSize = opts.fontSize ?? 26 * RS
  const text = scene.add
    .text(0, -h * 0.02, label, {
      fontFamily: ANCIENT_FONT,
      fontSize: `${fontSize}px`,
      fontStyle: '900',
      color: '#ffe9a8',
      stroke: '#1a0c02',
      strokeThickness: Math.max(2, fontSize * 0.14),
      shadow: { offsetX: 0, offsetY: fontSize * 0.07, color: 'rgba(0,0,0,0.8)', blur: fontSize * 0.12, fill: true, stroke: true },
      padding: { x: 2, y: 2 },
    })
    .setOrigin(0.5)
  const gold = (): void => {
    const grad = text.context.createLinearGradient(0, 0, 0, text.height)
    grad.addColorStop(0.2, '#fffbe6')
    grad.addColorStop(0.55, '#ffd25a')
    grad.addColorStop(0.85, '#c8801e')
    text.setFill(grad)
  }
  gold()
  // Long labels (translations, narrow side column) must not spill out of
  // the button: shrink to fit instead of clipping at the screen edge.
  // Wrap to two lines first (keeps the font readable), then shrink if needed.
  const fitText = (): void => {
    text.setScale(1)
    const maxW = w * 0.78
    if (text.width > maxW && !text.style.wordWrapWidth) {
      text.setWordWrapWidth(w * 0.76).setAlign('center').setLineSpacing(-4)
    }
    const fit = Math.min(maxW / Math.max(1, text.width), (h * 0.74) / Math.max(1, text.height))
    if (fit < 1) text.setScale(fit)
  }
  fitText()

  const visual = scene.add.container(0, 0, [bg, glow, flash, text])

  const idle = scene.tweens.add({
    targets: glow,
    alpha: 0.12,
    duration: 1500,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
    paused: reducedMotion(),
  })

  // Girdi katmanı: asla ölçeklenmez, isabet alanı tüm yüzeyi kaplar.
  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true })

  const container = scene.add.container(x, y, [visual, zone])

  let enabled = true

  zone.on('pointerover', () => {
    if (!enabled) return
    Audio.get().sfx.uiHover()
    idle.pause()
    scene.tweens.add({ targets: visual, scale: 1.06, duration: 140, ease: 'Back.easeOut' })
    scene.tweens.add({ targets: glow, alpha: 0.45, duration: 140 })
    sparkleBurst(scene, container.x, container.y, w, h, accent)
  })

  zone.on('pointerout', () => {
    scene.tweens.add({ targets: visual, scale: 1, duration: 150, ease: 'Quad.easeOut' })
    scene.tweens.add({
      targets: glow,
      alpha: 0.04,
      duration: 150,
      onComplete: () => {
        if (!reducedMotion()) idle.resume()
      },
    })
  })

  zone.on('pointerdown', () => {
    if (!enabled) return
    Audio.get().unlock()
    Audio.get().sfx.uiClick()

    pressBounce(scene, visual)
    scene.tweens.add({
      targets: flash,
      alpha: { from: 0.34, to: 0 },
      duration: 240,
      ease: 'Quad.easeOut',
    })
    // Geri çağrıyı tween'in onComplete'inden AYIR: sahne değişiminde tween
    // yok edilirse tıklama yutuluyordu.
    scene.time.delayedCall(90, onClick)
  })

  return {
    container,
    setLabel: (value) => {
      text.setText(value)
      fitText()
      if (enabled) gold()
    },
    setEnabled: (value) => {
      enabled = value
      // Devre dışı düğme SÖNÜK ama OKUNUR kalmalı: 0.55 alfa yazıyı koyu
      // zeminde görünmez yapıyordu ("ON" düğmesi kayboluyordu).
      if (value) gold()
      else text.setColor(PALETTE.muted)
      bg.setTint(value ? 0xffffff : 0x9a9aa6)
      container.setAlpha(value ? 1 : 0.85)
      glow.setAlpha(value ? 0.04 : 0)
      zone.input!.enabled = value
    },
  }
}

/**
 * Button press feel: a quick squash under the finger, then a springy
 * overshoot back (Back.easeOut). Reduced motion: a short, small dip only.
 */
export function pressBounce(scene: Phaser.Scene, target: Phaser.GameObjects.Container): void {
  scene.tweens.killTweensOf(target)
  if (reducedMotion()) {
    target.setScale(1)
    return
  }
  scene.tweens.chain({
    targets: target,
    tweens: [
      { scaleX: 0.9, scaleY: 0.86, duration: 60, ease: 'Quad.easeOut' },
      { scaleX: 1, scaleY: 1, duration: 260, ease: 'Back.easeOut', easeParams: [3] },
    ],
  })
}

/** Düğme kenarından fırlayan küçük parıltılar. */
function sparkleBurst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
): void {
  if (reducedMotion()) return

  for (let i = 0; i < 7; i++) {
    const px = x + Phaser.Math.FloatBetween(-w / 2, w / 2)
    const py = y + (Math.random() > 0.5 ? -h / 2 : h / 2)

    const spark = scene.add
      .image(px, py, TEX.spark)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(14 * RS, 14 * RS)
      .setDepth(70)

    scene.tweens.add({
      targets: spark,
      y: py + Phaser.Math.Between(-26, -10) * RS,
      alpha: 0,
      scale: 0,
      duration: Phaser.Math.Between(320, 620),
      ease: 'Quad.easeOut',
      onComplete: () => spark.destroy(),
    })
  }
}

export interface SliderHandle {
  container: Phaser.GameObjects.Container
  setValue(value: number): void
}

/**
 * 0..1 arası sürüklenebilir ayar çubuğu.
 *
 * Eski hâlinde ray ile dolgu arasındaki fark ayırt edilmiyordu (ikisi de koyu
 * gri), 70 ile 80 aynı görünüyordu. Şimdi:
 *  - boş ray AÇIK lacivert + belirgin kenar,
 *  - dolu kısım altın gradyan,
 *  - tutamak beyaz göbek + altın halka + koyu dış halka (her zeminde ayrışır),
 *  - sürüklerken tutamak büyür ve arkasında hale yanar.
 */
export function makeSlider(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  value: number,
  onChange: (value: number) => void,
  opts: { ui?: number } = {},
): SliderHandle {
  const ui = opts.ui ?? 1
  const th = Math.max(12, Math.round(14 * ui))
  const r = th / 2
  const knobR = Math.max(12, Math.round(15 * ui))

  const bar = scene.add.graphics()

  // Tutamağın arkasındaki hale — sürüklerken parlar, boştayken sönük durur.
  const halo = scene.add
    .image(0, 0, TEX.glow)
    .setDisplaySize(knobR * 5, knobR * 5)
    .setTint(PALETTE.goldInt)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.16)

  // Tutamak iki halkalı: koyu dış halka altın dolgunun üstünde de,
  // açık ray üzerinde de tutamağın sınırını çizer.
  const knobRing = scene.add.circle(0, 0, knobR + 3, 0x0a1020, 0.95)
  const knob = scene.add.circle(0, 0, knobR, 0xfffdf2)
  knob.setStrokeStyle(Math.max(3, Math.round(3.5 * ui)), PALETTE.goldInt)

  let current = Phaser.Math.Clamp(value, 0, 1)

  const draw = (): void => {
    bar.clear()

    // Boş ray.
    bar.fillStyle(0x1a2437, 1)
    bar.fillRoundedRect(0, -r, width, th, r)
    bar.lineStyle(2, PALETTE.borderInt, 0.9)
    bar.strokeRoundedRect(0, -r, width, th, r)

    // Dolu kısım: altın gövde + üstünde açık bir vurgu şeridi (hacim hissi).
    const fw = Math.max(current * width, current > 0 ? th : 0)
    if (fw > 0) {
      bar.fillStyle(PALETTE.goldInt, 1)
      bar.fillRoundedRect(0, -r, fw, th, r)
      bar.fillStyle(PALETTE.goldLightInt, 0.75)
      bar.fillRoundedRect(2, -r + 2, Math.max(fw - 4, 1), th * 0.38, th * 0.19)
    }

    const kx = current * width
    halo.setPosition(kx, 0)
    knobRing.setPosition(kx, 0)
    knob.setPosition(kx, 0)
  }

  draw()

  // Girdi yine ayrı bir Zone'da — çubuğun her yerine basılabilsin.
  const zone = scene.add
    .zone(width / 2, 0, width + 40 * ui, Math.max(46, 50 * ui))
    .setInteractive({ useHandCursor: true })

  const container = scene.add.container(x, y, [bar, halo, knobRing, knob, zone])

  let dragging = false

  const apply = (pointerX: number): void => {
    // Dunya matrisi kullaniliyor: kaydirici bir satir container'inin ICINDE
    // durunca `container.x` yerel koordinat olur ve surukleme kayardi.
    const originX = container.getWorldTransformMatrix().tx
    const local = Phaser.Math.Clamp((pointerX - originX) / width, 0, 1)
    current = local
    draw()
    onChange(local)
  }

  const setDragging = (on: boolean): void => {
    dragging = on
    scene.tweens.killTweensOf([knob, knobRing, halo])
    scene.tweens.add({
      targets: [knob, knobRing],
      scale: on ? 1.28 : 1,
      duration: 130,
      ease: on ? 'Back.easeOut' : 'Quad.easeOut',
    })
    scene.tweens.add({ targets: halo, alpha: on ? 0.42 : 0.16, duration: 130 })
  }

  zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
    Audio.get().unlock()
    setDragging(true)
    apply(p.worldX)
  })
  scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
    if (dragging) apply(p.worldX)
  })
  scene.input.on('pointerup', () => {
    if (!dragging) return
    Audio.get().sfx.uiClick()
    setDragging(false)
  })

  return {
    container,
    setValue: (v) => {
      current = Phaser.Math.Clamp(v, 0, 1)
      draw()
    },
  }
}

export interface ToggleHandle {
  container: Phaser.GameObjects.Container
  setValue(value: boolean): void
  setEnabled(value: boolean): void
}

/**
 * Gerçek bir açık/kapalı anahtarı.
 *
 * Eskiden bu bir `makeButton` idi: kapalıyken gri aksanlı koyu panel, koyu
 * zeminde neredeyse görünmüyordu ve "şu an açık mı, basınca mı açılır"
 * belirsizdi. Anahtarda durum konumdan (topuz solda/sağda) ve renkten
 * (yeşil/gri) aynı anda okunur.
 */
export function makeToggle(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  value: boolean,
  onChange: (value: boolean) => void,
  labels: { on: string; off: string },
  opts: { fontSize?: number } = {},
): ToggleHandle {
  const r = h / 2
  const knobR = r - Math.max(4, h * 0.09)
  const pad = r - knobR

  const track = scene.add.graphics()
  const label = scene.add
    .text(0, 0, value ? labels.on : labels.off, {
      fontFamily: FONT,
      fontSize: `${opts.fontSize ?? Math.round(h * 0.36)}px`,
      fontStyle: 'bold',
      color: value ? PALETTE.onText : PALETTE.muted,
    })
    .setOrigin(0.5)

  const knob = scene.add.circle(0, 0, knobR, 0xffffff)
  knob.setStrokeStyle(2, 0x0a1020, 0.5)

  let on = value
  let enabled = true

  const onX = w / 2 - r
  const offX = -w / 2 + r

  // Yazı, topuzun BOŞ BIRAKTIĞI yarıya ortalanır. Sabit bir kaydırma
  // kullanınca uzun çeviriler ("KAPALI", "ВЫКЛ") rayın dışına taşıyordu.
  const inset = pad * 1.2
  const offLabelX = (offX + knobR + (w / 2 - inset)) / 2
  const onLabelX = (-w / 2 + inset + (onX - knobR)) / 2
  const freeWidth = w / 2 - inset - (offX + knobR)

  const draw = (): void => {
    track.clear()
    track.fillStyle(on ? PALETTE.onInt : PALETTE.surfaceInt, 1)
    track.fillRoundedRect(-w / 2, -h / 2, w, h, r)
    track.lineStyle(2.5, on ? 0x7ff0b4 : PALETTE.borderInt, on ? 0.85 : 0.95)
    track.strokeRoundedRect(-w / 2, -h / 2, w, h, r)
  }

  const layout = (animate: boolean): void => {
    draw()
    label.setText(on ? labels.on : labels.off)
    label.setColor(on ? PALETTE.onText : PALETTE.muted)

    // Uzun çeviri boşluğa sığmıyorsa yazı küçültülür — kırpmaktansa küçült.
    label.setScale(1)
    if (label.width > freeWidth) label.setScale(freeWidth / label.width)

    const kx = on ? onX : offX
    const lx = on ? onLabelX : offLabelX

    if (animate && !reducedMotion()) {
      scene.tweens.add({ targets: knob, x: kx, duration: 180, ease: 'Back.easeOut' })
      scene.tweens.add({ targets: label, x: lx, alpha: { from: 0.4, to: 1 }, duration: 180 })
    } else {
      knob.x = kx
      label.x = lx
    }
  }

  layout(false)

  const zone = scene.add.zone(0, 0, w + 12, h + 12).setInteractive({ useHandCursor: true })
  const container = scene.add.container(x, y, [track, label, knob, zone])

  zone.on('pointerover', () => {
    if (!enabled) return
    Audio.get().sfx.uiHover()
    scene.tweens.add({ targets: knob, scale: 1.12, duration: 130, ease: 'Back.easeOut' })
  })
  zone.on('pointerout', () => {
    scene.tweens.add({ targets: knob, scale: 1, duration: 130 })
  })
  zone.on('pointerdown', () => {
    if (!enabled) return
    Audio.get().unlock()
    Audio.get().sfx.uiClick()
    on = !on
    layout(true)
    onChange(on)
  })

  return {
    container,
    setValue: (v) => {
      on = v
      layout(true)
    },
    setEnabled: (v) => {
      enabled = v
      // Devre dışı da olsa OKUNUR kalsın; 0.5 alfa yazıyı yok ediyordu.
      container.setAlpha(v ? 1 : 0.72)
      zone.input!.enabled = v
    },
  }
}

/**
 * Dil seçici satırı — her ekranda aynı yerde.
 *
 * Seçili dil ALTIN DOLU rozet + koyu yazı; seçilmemişler açık lacivert rozet +
 * açık gri yazı. Eskiden seçilmemişler sadece soluk gri metindi ve koyu
 * zeminde "tıklanabilir" olduklarına dair hiçbir işaret yoktu.
 */
export function makeLanguageRow(
  scene: Phaser.Scene,
  x: number,
  y: number,
  locales: readonly string[],
  active: string,
  onSelect: (code: string) => void,
  ui = 1,
): Phaser.GameObjects.Text[] {
  const pw = Math.round(48 * ui)
  const ph = Math.round(34 * ui)
  const step = pw + Math.round(8 * ui)

  const onKey = `lang_on_${pw}x${ph}`
  const offKey = `lang_off_${pw}x${ph}`
  pillTexture(scene, onKey, pw, ph, { fill: PALETTE.gold, stroke: '#fff6b0', lineWidth: 2 })
  pillTexture(scene, offKey, pw, ph, { fill: PALETTE.raised, stroke: PALETTE.border, lineWidth: 2 })

  return locales.map((code, i) => {
    // x,y satırın SOL-ÜST köşesi (eski davranışla aynı); rozet oradan büyür.
    const cxp = x + i * step + pw / 2
    const cyp = y + ph / 2
    const isActive = code === active

    const bg = scene.add.image(cxp, cyp, isActive ? onKey : offKey).setDepth(54)

    if (isActive && !reducedMotion()) {
      // Seçili rozet hafifçe nefes alsın — hangisinin etkin olduğu bir bakışta.
      scene.tweens.add({
        targets: bg,
        scale: 1.06,
        duration: 1400,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    }

    const btn = scene.add
      .text(cxp, cyp, code.toUpperCase(), {
        fontFamily: FONT,
        fontSize: `${Math.round(17 * ui)}px`,
        fontStyle: 'bold',
        color: isActive ? PALETTE.goldText : PALETTE.text,
      })
      .setOrigin(0.5)
      .setDepth(55)

    // Dokunma hedefi METNİN DEĞİL, ayrı bir görünmez dikdörtgenin üstünde.
    // Metnin kendisini etkileşimli yapmak ui=0,62'de ~16×13 px'lik bir hedef
    // bırakıyordu; WCAG 2.5.8 asgarisi 24×24, mobil kılavuzu 44×44.
    const hit = scene.add
      .rectangle(cxp, cyp, Math.max(pw, 44), Math.max(ph, 44), 0x000000, 0)
      .setDepth(56)
      .setInteractive({ useHandCursor: true })

    hit.on('pointerover', () => {
      if (isActive) return
      Audio.get().sfx.uiHover()
      btn.setColor(PALETTE.gold)
      scene.tweens.add({ targets: bg, scale: 1.09, duration: 120, ease: 'Back.easeOut' })
    })
    hit.on('pointerout', () => {
      if (isActive) return
      btn.setColor(PALETTE.text)
      scene.tweens.add({ targets: bg, scale: 1, duration: 120 })
    })
    hit.on('pointerdown', () => {
      Audio.get().unlock()
      Audio.get().sfx.uiClick()
      onSelect(code)
    })

    // Zemin ve hedef metne bağlı: çağıran satırı tek parça hâlinde taşıyabilsin.
    btn.setData('bg', bg)
    btn.setData('hit', hit)
    return btn
  })
}

/** Arka planda süzülen mermerler — menü ekranlarını canlandırır. */
export function driftingMarbles(
  scene: Phaser.Scene,
  textureFor: (i: number) => string,
  count: number,
  width: number,
  height: number,
): void {
  for (let i = 0; i < count; i++) {
    const size = Phaser.Math.Between(26, 64) * RS
    const sprite = scene.add
      .image(Phaser.Math.Between(0, width), Phaser.Math.Between(0, height), textureFor(i))
      .setDisplaySize(size, size)
      .setAlpha(Phaser.Math.FloatBetween(0.12, 0.34))
      .setDepth(1)

    if (reducedMotion()) continue

    scene.tweens.add({
      targets: sprite,
      y: sprite.y - Phaser.Math.Between(120, 300) * RS,
      x: sprite.x + Phaser.Math.Between(-70, 70) * RS,
      duration: Phaser.Math.Between(7000, 15000),
      repeat: -1,
      yoyo: true,
      ease: 'Sine.easeInOut',
      delay: Phaser.Math.Between(0, 3000),
    })
    scene.tweens.add({
      targets: sprite,
      angle: Phaser.Math.Between(-40, 40),
      duration: Phaser.Math.Between(6000, 12000),
      repeat: -1,
      yoyo: true,
      ease: 'Sine.easeInOut',
    })
  }
}

/**
 * Yavaşça süzülen renkli ışık lekeleri. Düz koyu zemini canlandırır ve
 * sahneye derinlik verir; oyun alanının okunurluğunu bozmayacak kadar soluk.
 */
export function nebula(scene: Phaser.Scene, w: number, h: number, colors: readonly number[]): void {
  for (let i = 0; i < 5; i++) {
    const blob = scene.add
      .image(Phaser.Math.Between(0, w), Phaser.Math.Between(0, h), TEX.glow)
      .setDisplaySize(Phaser.Math.Between(320, 620) * RS, Phaser.Math.Between(320, 620) * RS)
      .setTint(colors[i % colors.length])
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.055)
      .setDepth(1)

    if (reducedMotion()) continue

    scene.tweens.add({
      targets: blob,
      x: blob.x + Phaser.Math.Between(-180, 180) * RS,
      y: blob.y + Phaser.Math.Between(-140, 140) * RS,
      alpha: Phaser.Math.FloatBetween(0.03, 0.1),
      duration: Phaser.Math.Between(9000, 17000),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
  }
}

/** Arka planda yanıp sönen yıldızlar. */
export function twinkles(scene: Phaser.Scene, w: number, h: number, count = 26): void {
  for (let i = 0; i < count; i++) {
    const star = scene.add
      .image(Phaser.Math.Between(0, w), Phaser.Math.Between(0, h), TEX.spark)
      .setDisplaySize(Phaser.Math.Between(4, 11) * RS, Phaser.Math.Between(4, 11) * RS)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(Phaser.Math.FloatBetween(0.1, 0.4))
      .setDepth(2)

    if (reducedMotion()) continue

    scene.tweens.add({
      targets: star,
      alpha: Phaser.Math.FloatBetween(0.5, 0.95),
      duration: Phaser.Math.Between(900, 2600),
      yoyo: true,
      repeat: -1,
      delay: Phaser.Math.Between(0, 2500),
      ease: 'Sine.easeInOut',
    })
  }
}
