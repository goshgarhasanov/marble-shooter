import Phaser from 'phaser'
import { getSettings } from '../settings'
import { RS } from './dpr'

/**
 * Ekran boyutundan türetilen yerleşim. Sabit 960x640 tasarıma göre
 * ölçeklenmiyor — gerçek görüntü alanına göre YENİDEN kuruluyor.
 *
 * Bu fark önemli: sabit tasarımı ortalayıp kenarlara siyah bant koymak
 * (Scale.FIT) telefonda oyunu ekranın ortasında küçücük bırakıyordu.
 * Burada sarmalın kendisi ekranın en-boy oranına göre şekil alıyor.
 */
export interface Layout {
  w: number
  h: number
  isPortrait: boolean
  /**
   * Yazı ve düğme ölçeği (küçük ekranda okunabilirliği korur).
   * Oyuncunun metin boyutu tercihi (`settings.textScale`) buna ÇARPAN olarak
   * giriyor — yani tek bir sayıyı büyütmek tüm arayüzü büyütüyor.
   */
  ui: number
  /** Oyun dünyası ölçeği — top boyutu ve hızlar bununla çarpılır. */
  scale: number
  hudTop: number
  hudBottom: number
  /**
   * Sistem çubuklarının (çentik, ana ekran göstergesi, yuvarlak köşe) yediği
   * kenar payları — `env(safe-area-inset-*)` değerleri, CSS pikseli.
   *
   * Oyun alanı bunları zaten hesaba katıyor. HUD öğelerini ekranın MUTLAK
   * kenarına yerleştiren kod (`Hud.ts`) bu payları kendi konumlarına eklemeli:
   * çentikli telefonda ses/☰ düğmeleri ve tehlike şeridi sistem çubuğunun
   * altında kalıyor.
   */
  safeTop: number
  safeBottom: number
  safeLeft: number
  safeRight: number
  play: {
    cx: number
    cy: number
    outer: number
    inner: number
    squash: number
    turns: number
    /** Half the free play area (the canonical board is fitted into it). */
    halfW: number
    halfH: number
  }
  shooter: { x: number; y: number }
}

/** Tasarımın referans sarmal yarıçapı; `scale` buna göre hesaplanır. */
const REFERENCE_OUTER = 244

/** Güvenli alan payları (CSS pikseli). */
export interface SafeInsets {
  top: number
  bottom: number
  left: number
  right: number
}

const NO_INSETS: SafeInsets = { top: 0, bottom: 0, left: 0, right: 0 }

/**
 * `env(safe-area-inset-*)` değerlerini okur.
 *
 * Doğrudan `--safe-top` özel değişkenini okumak İŞE YARAMAZ: özel değişkenin
 * hesaplanmış değeri `env(...)` ifadesinin kendisi olarak döner, sayı olarak
 * değil. Bu yüzden index.html'de değişkenleri DOLGU (padding) olarak kullanan
 * görünmez bir ölçüm kutusu duruyor — dolgunun hesaplanmış değeri her zaman
 * çözülmüş pikseldir.
 */
function readSafeInsets(): SafeInsets {
  if (typeof document === 'undefined') return NO_INSETS
  const probe = document.getElementById('safe-area')
  if (!probe) return NO_INSETS
  const cs = getComputedStyle(probe)
  const px = (v: string): number => {
    const n = Number.parseFloat(v)
    return Number.isFinite(n) ? n : 0
  }
  return {
    top: px(cs.paddingTop),
    bottom: px(cs.paddingBottom),
    left: px(cs.paddingLeft),
    right: px(cs.paddingRight),
  }
}

export function computeLayout(w: number, h: number): Layout {
  const isPortrait = h > w
  // Layout is in canvas pixels; safe-area insets are read in CSS pixels.
  const css = readSafeInsets()
  const safe = { top: css.top * RS, bottom: css.bottom * RS, left: css.left * RS, right: css.right * RS }

  // Arayüz ölçeği ekranın DAR kenarına bağlı: dikey telefonda yazılar
  // okunaklı kalsın, geniş masaüstünde de abartılı büyümesin. Oyuncunun metin
  // boyutu tercihi bunun ÜSTÜNE çarpan olarak biniyor: taban değer dikey
  // telefonda hep alt sınıra (0,62) çakılıyor ve yazılar 9-11 px'e düşüyordu,
  // tarayıcının kendi yakınlaştırması da tuvalin üstünde çalışmıyor.
  const ui =
    Phaser.Math.Clamp(Math.min(w / RS / 900, h / RS / 620), 0.62, 1.3) * getSettings().textScale * RS

  // Sistem çubukları oyun alanından düşülüyor: çentiğin altına top yürümesin.
  const hudTop = 96 * ui + safe.top
  const hudBottom = 68 * ui + safe.bottom

  const availW = w - 26 * ui - safe.left - safe.right
  const availH = h - hudTop - hudBottom

  // Sarmalı ekranın oranına oturt: yatayda geniş elips, dikeyde dar elips.
  // Sınırlar geniş tutuldu; daha dar bir aralık uzun telefonlarda alt tarafta
  // kullanılmayan boşluk bırakıyordu.
  const squash = Phaser.Math.Clamp(availW / availH, 0.5, 1.9)
  const outer = Math.min(availW / 2 / squash, availH / 2) * 0.97
  const inner = outer * 0.4

  // Yatayda çentik tek kenarda olabilir (telefon yan yatınca); sarmal iki
  // payın ORTASINA oturuyor, yoksa çentik tarafına kayıyor.
  const cx = safe.left + (w - safe.left - safe.right) / 2
  const cy = hudTop + availH / 2

  return {
    w,
    h,
    isPortrait,
    ui,
    scale: outer / REFERENCE_OUTER,
    hudTop,
    hudBottom,
    safeTop: safe.top,
    safeBottom: safe.bottom,
    safeLeft: safe.left,
    safeRight: safe.right,
    play: { cx, cy, outer, inner, squash, turns: 2.45, halfW: availW / 2, halfH: availH / 2 },
    shooter: { x: cx, y: cy - outer * 0.2 },
  }
}

export function layoutOf(scene: Phaser.Scene): Layout {
  return computeLayout(scene.scale.width, scene.scale.height)
}

/**
 * Yeniden boyutlandırmayı geciktirerek dinler. Pencere sürüklenirken
 * onlarca resize olayı gelir; her birinde sahne kurmak pahalı ve titrek olur.
 */
export function onResize(scene: Phaser.Scene, handler: (l: Layout) => void, delay = 220): void {
  let timer: Phaser.Time.TimerEvent | null = null

  const listener = (): void => {
    timer?.remove()
    timer = scene.time.delayedCall(delay, () => {
      // A scene already leaving (transitionTo) must not rebuild itself: on a
      // slow device a resize during the fade restarted the menu, which
      // cancelled the pending scene change and swallowed the PLAY tap.
      if ((scene as Phaser.Scene & { __leaving?: boolean }).__leaving) return
      handler(layoutOf(scene))
    })
  }

  scene.scale.on('resize', listener)
  scene.events.once('shutdown', () => {
    scene.scale.off('resize', listener)
    timer?.remove()
  })
}
