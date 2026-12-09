import { itemById } from '../core/shop'
import { getEquippedMarbleSet } from '../profile'
import { BALANCE } from '../core'
import type { ThemeId } from '../core/levels'
import { getSettings, type ColorMode } from '../settings'
import type { MarbleSymbol } from './paint'

/**
 * Bölüme göre değişen görsel tema.
 *
 * Bölüm sistemi yol, renk sayısı ve hızı değiştiriyor; ortam değişmezse bunlar
 * fark edilmiyor. Oyuncu 4. bölüme geçtiğini rakamdan değil, dünyanın rengi
 * değiştiği için anlamalı. Bu dosya sadece PALET tutar — çizimi
 * `src/game/textures.ts` yapar, böylece renk kararları tek yerde toplanıyor.
 *
 * Palet seçiminin iki sert kısıtı var:
 *
 * 1. Toplar her temada okunaklı kalmalı. Mermerlerin altı rengi (kırmızı,
 *    mavi, yeşil, sarı, mor, turuncu) canlı ve doygun; zemin de doygun olursa
 *    top zemine karışır. Bu yüzden arka planlar KOYU ve DÜŞÜK DOYGUNLUKTA —
 *    ayrım tondan (koyu zemin / parlak top) geliyor, renkten değil.
 * 2. Kurbağa zeminden ayrışmalı. Her temada kurbağaya, o temanın hâkim
 *    renginin karşıtı bir ten veriliyor: yeşil ormanda pembe, ateşte yeşim,
 *    mor alacakaranlıkta kehribar. Karşıt renk, koyu zeminde en ucuz kontrast.
 */
export interface Theme {
  id: ThemeId
  /** Arka plan radyal gradyanı. */
  background: { inner: number; outer: number }
  /** Arka plandaki yumuşak renk lekeleri. */
  nebula: readonly number[]
  /** Taş kanal: kenar taşı, iç oluk, altın kılavuz çizgisi. */
  track: { stone: number; channel: number; guide: number }
  /** Bu bölümün kurbağa rengi. */
  frog: number
  /** Vurgu rengi (parıltı, kıvılcım). */
  accent: number
  /**
   * Per-level background variant: part of the background texture key, and
   * it picks the faint motif drawn over the floor. Empty for menu screens.
   */
  variant?: string
  /** Background motif index (see `drawBackground`). */
  motif?: number
}

/**
 * Oyunun açılış teması ve tüm geriye uyumluluğun dayanağı: tema verilmeyen
 * her çağrı bunu kullanır, bu yüzden değerleri tema sisteminden önceki
 * görüntünün birebir aynısı.
 */
const TEMPLE: Theme = {
  id: 'temple',
  background: { inner: 0x243149, outer: 0x0a0d15 },
  nebula: [0x7896c8, 0x6b8fd0, 0xc8a45a],
  track: { stone: 0x3a4256, channel: 0x0e1420, guide: 0xe2be60 },
  frog: 0x53c14f,
  accent: 0xe2be60,
}

const THEMES: Record<ThemeId, Theme> = {
  temple: TEMPLE,

  // Nemli orman: yosunlu taş, yeşile boğulmuş zemin. Yeşil bir kurbağa burada
  // kaybolurdu — zehirli ok kurbağasının pembesi hem doğru hem de en okunaklı.
  jungle: {
    id: 'jungle',
    background: { inner: 0x1b3126, outer: 0x050b08 },
    nebula: [0x4f9b5e, 0x2f7d6a, 0xb0c06a],
    track: { stone: 0x33401f, channel: 0x0b1610, guide: 0xc8e07a },
    frog: 0xe0569b,
    accent: 0x8fd94a,
  },

  // Buzul: soğuk çelik mavisi. Kurbağa kırağı tonunda — ayrımı renkten değil
  // TONDAN alıyor: koyu zeminde açık bir gövde.
  //
  // Bu tema bir kez kırıktı: zemin (#3d6a78) ve kanal (#16303c) diğer beş
  // temanın 4-5 katı parlaktı, mavi ve mor mermer üzerlerinde ÖLÇÜLEN
  // 1,14:1 ve 2,65:1 kontrastla pratikte kaybolmuştu. Değerler ölçüyle
  // yeniden kuruldu: nominal kanalda en düşük kontrast 3,50:1 (diğer
  // temalar 3,54-3,78), zeminde 2,68:1 (diğerleri 2,50-2,80).
  //
  // `nebula[0]` da koyulaştı, çünkü kanalın iç gölgesi (textures.ts, 5.
  // katman) onu %50 saydamlıkla oluğun ortasına sürüyor: buzul teması
  // GERÇEKTE görünen kanal renginde 1,01:1 ile açık ara sondaydı, şimdi
  // 2,55:1 ile diğerlerinin (1,98-2,65) arasında.
  ice: {
    id: 'ice',
    background: { inner: 0x1b2f36, outer: 0x0b1a22 },
    nebula: [0x3a586e, 0x6fa8d0, 0xa8e6f0],
    track: { stone: 0x344248, channel: 0x0a161c, guide: 0xdff4ff },
    frog: 0x86e0dc,
    accent: 0x9fe3ff,
  },

  // Volkan: bazalt ve köz. Zemin sıcak olduğu için kurbağa soğuk yeşim —
  // sıcak zeminde sıcak kurbağa erirdi.
  volcano: {
    id: 'volcano',
    background: { inner: 0x3d231b, outer: 0x0b0504 },
    nebula: [0xd93b2b, 0xff7a33, 0xffb648],
    track: { stone: 0x3a322f, channel: 0x140a08, guide: 0xff9a45 },
    frog: 0x18b8a0,
    accent: 0xff7a2b,
  },

  // Alacakaranlık: tozlu mor gökyüzü. Kehribar kurbağa morun karşıtı; sarı
  // mermerden ayrılsın diye bilerek yanık/donuk tutuldu.
  dusk: {
    id: 'dusk',
    background: { inner: 0x342b46, outer: 0x0c0812 },
    nebula: [0xc86fa0, 0x6f5fc0, 0xe0a05a],
    track: { stone: 0x4a4055, channel: 0x140f1c, guide: 0xf0c07a },
    frog: 0xd9902e,
    accent: 0xe08a5a,
  },

  // Uçurum: neredeyse siyah derin su. Tek ışık kaynağı biyolüminesans, o
  // yüzden kurbağa da parlıyor.
  abyss: {
    id: 'abyss',
    background: { inner: 0x0e2c3a, outer: 0x02060a },
    nebula: [0x2fd0c0, 0x2f7fd0, 0x7f5fd0],
    track: { stone: 0x27404a, channel: 0x050c12, guide: 0x66e8d8 },
    frog: 0xaadb45,
    accent: 0x4fe0d0,
  },
}

/** Tema kimliğini palete çevirir. Bilinmeyen kimlikte açılış temasına düşer. */
export function themeOf(id: ThemeId): Theme {
  return THEMES[id] ?? TEMPLE
}

/** Number of background motifs `drawBackground` knows how to draw. */
export const MOTIF_COUNT = 6

function hueRotate(color: number, degrees: number): number {
  const r = ((color >> 16) & 0xff) / 255
  const g = ((color >> 8) & 0xff) / 255
  const b = (color & 0xff) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return color
  const s = d / (1 - Math.abs(2 * l - 1))
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + degrees + 360) % 360

  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r1, g1, b1] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
      : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  const to = (v: number) => Math.round(Math.min(1, Math.max(0, v + m)) * 255)
  return (to(r1) << 16) | (to(g1) << 8) | to(b1)
}

/**
 * The level's theme with its own background.
 *
 * Only the floor and its colour blobs change: the base theme sets the mood,
 * and a level-specific hue shift (kept within ±40° so jungle still reads as
 * jungle) plus a motif makes each of the hundred levels look different. The
 * track, frog and accent are left alone — their contrast against the marbles
 * was measured and must not drift.
 */
export function levelTheme(id: ThemeId, level: number): Theme {
  const base = themeOf(id)
  const n = Math.max(1, Math.floor(level))
  // Golden-ratio steps spread the shifts evenly without neighbours matching.
  const phase = (n * 0.618034) % 1
  const shift = Math.round((phase - 0.5) * 80)
  const rotate = (c: number) => hueRotate(c, shift)
  return {
    ...base,
    background: { inner: rotate(base.background.inner), outer: rotate(base.background.outer) },
    nebula: base.nebula.map(rotate),
    variant: `L${n}`,
    motif: n % MOTIF_COUNT,
  }
}

/** Tema verilmeyen çağrılar için varsayılan palet (eski görüntü). */
export const DEFAULT_THEME = TEMPLE

// --------------------------------------------------- renk körlüğü paletleri

/**
 * `BALANCE.colors`'ın yerine geçen alternatif paletler.
 *
 * Oyunun kendi paleti bir CVD türünde çöküyor: döteranopide kırmızı ile
 * yeşilin ölçülen L* değeri BİREBİR aynı (58,5) — gri tonlamada bile
 * ayrılmıyorlar; protanopide mavi ↔ mor ΔE=8,3; tritanopide kırmızı ↔
 * turuncu ΔE=11,2. 9. bölümde altı renge çıkınca her türde en az bir çift
 * birleşiyor ve oyun çözülemez oluyor.
 *
 * Aşağıdaki üç palet aramayla üretildi ve ÖLÇEREK seçildi. Her biri kendi
 * CVD türünde şunları sağlıyor:
 *   - en yakın ikili ΔE ≥ 32   (öncesi 8,3 / 21,9 / 11,2)
 *   - en yakın ikili |ΔL*| ≥ 8 (öncesi 0,0 — deuteran kırmızı/yeşil)
 *   - normal görüşte de en yakın ikili ΔE ≥ 35 (paylaşılan ekranda bozulmasın)
 *   - her rengin bağıl parlaklığı ≥ 0,15 → en açık tema zemininde 2,48:1,
 *     nominal kanalda 3,5:1 üstü kontrast (koyu zeminde kaybolmuyorlar)
 *
 * İndeks sırası `BALANCE.colors` ile aynı: aynı indeksin rengi değişir ama
 * kimliği değişmez, dolayısıyla eşleşme mantığı hiç etkilenmez. Sıralama
 * ayrıca orijinal renklere en yakın eşleşmeye göre atandı — kırmızının
 * yerinde kırmızımsı, mavinin yerinde mavimsi bir ton duruyor.
 */
const CVD_PALETTES: Record<ColorMode, readonly number[]> = {
  default: BALANCE.colors,
  protan: [0xf5426f, 0x3481f4, 0x58fddc, 0xf7d302, 0xafa3e0, 0xd0290b],
  deutan: [0xe8023c, 0x026ae8, 0x0cedc0, 0xe2ea99, 0xbe7aeb, 0xd9a302],
  tritan: [0xf39e82, 0x166ff3, 0x37e19d, 0xcdf066, 0xae86df, 0xc2410a],
}

/**
 * Mermer indeksine düşen işaret.
 *
 * Altı renk = altı ayrı siluet. Karmaşık ikon yok: telefonda top yarıçapı
 * ~10 px'e iniyor, o boyutta okunan tek şey siluet.
 */
const SYMBOLS: readonly MarbleSymbol[] = ['dot', 'triangle', 'diamond', 'plus', 'ring', 'bar']

/** Rengin palet içindeki indeksi; paletin dışındaysa -1. */
export function marbleIndexOf(color: number): number {
  // `BALANCE.colors` sabit değer birliği (literal union) olarak tiplenmiş;
  // gelen renk çalışma anındaki bir sayı, o yüzden karşılaştırma genişletilmiş
  // dizi üzerinden yapılıyor.
  return (BALANCE.colors as readonly number[]).indexOf(color)
}

/** Etkin renk körlüğü modunun paleti. */
export function marblePalette(): readonly number[] {
  return CVD_PALETTES[getSettings().colorMode]
}

/**
 * Oyun mantığındaki renk kimliğini EKRANDA çizilecek renge çevirir.
 *
 * Kimlik (`BALANCE.colors` değeri) hiç değişmiyor — eşleşme, kaydedilmiş
 * bölüm ve testler aynı sayılarla çalışmaya devam ediyor. Değişen yalnızca
 * dokunun boyandığı renk, o da tek noktada.
 */
export function marbleColorOf(color: number): number {
  const i = marbleIndexOf(color)
  return i < 0 ? color : (marblePalette()[i] ?? color)
}

/** Rengin işareti. Ayar kapalıysa ya da renk palet dışındaysa 'none'. */
export function marbleSymbolOf(color: number): MarbleSymbol {
  if (!getSettings().symbols) return 'none'
  const i = marbleIndexOf(color)
  return i < 0 ? 'none' : (SYMBOLS[i] ?? 'none')
}

/**
 * Doku anahtarına giren varyant eki. Ayarlar değişince ESKİ doku dönmesin
 * diye anahtarın parçası: varsayılan ayarda boş kalıyor, yani ayarlara hiç
 * dokunmamış oyuncunun doku anahtarları eskisiyle birebir aynı.
 */
export function marbleVariantKey(): string {
  const { colorMode, symbols } = getSettings()
  const mode = colorMode === 'default' ? '' : `_${colorMode}`
  const set = equippedMarbleStyle()
  return (symbols ? `${mode}_s` : mode) + (set ? `_m${set}` : '')
}

/** Material of the equipped premium marble set; undefined = classic glass. */
export function equippedMarbleStyle(): string | undefined {
  const id = getEquippedMarbleSet()
  return id ? itemById(id)?.marbleStyle : undefined
}
