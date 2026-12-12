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
  /** Taş kanal: kenar taşı, iç oluk, altın kılavuz çizgisi. */
  track: { stone: number; channel: number; guide: number }
  /** Air tint the groove's inner shadow is pushed towards (track3d.ts). */
  air: number
  /** Bu bölümün kurbağa rengi. */
  frog: number
}

/**
 * Oyunun açılış teması ve tüm geriye uyumluluğun dayanağı: tema verilmeyen
 * her çağrı bunu kullanır, bu yüzden değerleri tema sisteminden önceki
 * görüntünün birebir aynısı.
 */
const TEMPLE: Theme = {
  id: 'temple',
  air: 0x7896c8,
  track: { stone: 0x3a4256, channel: 0x0e1420, guide: 0xe2be60 },
  frog: 0x53c14f,
}

const THEMES: Record<ThemeId, Theme> = {
  temple: TEMPLE,

  // Nemli orman: yosunlu taş, yeşile boğulmuş zemin. Yeşil bir kurbağa burada
  // kaybolurdu — zehirli ok kurbağasının pembesi hem doğru hem de en okunaklı.
  jungle: {
    id: 'jungle',
    air: 0x4f9b5e,
    track: { stone: 0x33401f, channel: 0x0b1610, guide: 0xc8e07a },
    frog: 0xe0569b,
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
  // `air` da koyulaştı, çünkü kanalın iç gölgesi (track3d.ts) onu %50
  // saydamlıkla oluğun ortasına sürüyor: buzul teması
  // GERÇEKTE görünen kanal renginde 1,01:1 ile açık ara sondaydı, şimdi
  // 2,55:1 ile diğerlerinin (1,98-2,65) arasında.
  ice: {
    id: 'ice',
    air: 0x3a586e,
    track: { stone: 0x344248, channel: 0x0a161c, guide: 0xdff4ff },
    frog: 0x86e0dc,
  },

  // Volkan: bazalt ve köz. Zemin sıcak olduğu için kurbağa soğuk yeşim —
  // sıcak zeminde sıcak kurbağa erirdi.
  volcano: {
    id: 'volcano',
    air: 0xd93b2b,
    track: { stone: 0x3a322f, channel: 0x140a08, guide: 0xff9a45 },
    frog: 0x18b8a0,
  },

  // Alacakaranlık: tozlu mor gökyüzü. Kehribar kurbağa morun karşıtı; sarı
  // mermerden ayrılsın diye bilerek yanık/donuk tutuldu.
  dusk: {
    id: 'dusk',
    air: 0xc86fa0,
    track: { stone: 0x4a4055, channel: 0x140f1c, guide: 0xf0c07a },
    frog: 0xd9902e,
  },

  // Uçurum: neredeyse siyah derin su. Tek ışık kaynağı biyolüminesans, o
  // yüzden kurbağa da parlıyor.
  abyss: {
    id: 'abyss',
    air: 0x2fd0c0,
    track: { stone: 0x27404a, channel: 0x050c12, guide: 0x66e8d8 },
    frog: 0xaadb45,
  },
}

/** Tema kimliğini palete çevirir. Bilinmeyen kimlikte açılış temasına düşer. */
export function themeOf(id: ThemeId): Theme {
  return THEMES[id] ?? TEMPLE
}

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
 * The level's theme.
 *
 * The scenery decides the base theme; a level-specific hue shift of the air
 * tint (kept within ±40° so jungle still reads as jungle) keeps neighbouring
 * levels' grooves apart. Track stone, frog and guide are left alone: their
 * contrast against the marbles was measured and must not drift.
 */
export function levelTheme(id: ThemeId, level: number): Theme {
  const base = themeOf(id)
  const n = Math.max(1, Math.floor(level))
  // Golden-ratio steps spread the shifts evenly without neighbours matching.
  const phase = (n * 0.618034) % 1
  const shift = Math.round((phase - 0.5) * 80)
  return { ...base, air: hueRotate(base.air, shift) }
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
