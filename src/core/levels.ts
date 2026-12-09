/**
 * Bölüm tanımları.
 *
 * Oyun tek prosedürel sarmaldan çıkıp bölümlere ayrılıyor. Her bölüm dört şeyi
 * değiştiriyor: YOL (masa), RENK SAYISI, HIZ ve GÖRSEL TEMA (kurbağa rengi
 * dahil). Dördü birden değişince aynı mekanik on iki kez taze hissettiriyor —
 * portalda oyuncuyu kaybettiren şey "hep aynı" hissidir.
 *
 * Bu dosya Phaser'a dokunmaz: eğri üretimi `src/game/levelPath.ts`, renk ve
 * doku `src/game/theme.ts` tarafında. Burada sadece SAYILAR var, böylece
 * zorluk eğrisi tarayıcı açmadan test edilebiliyor.
 */

import { BALANCE } from './balance'

/** Yolun şekli — üretimi `src/game/levelPath.ts` yapar. */
export type PathKind =
  | 'spiral'
  | 'doubleSpiral'
  | 'serpentine'
  | 'figureEight'
  | 'labyrinth'
  | 'loop'

/** Görsel tema kimliği — paleti `src/game/theme.ts` çözer. */
export type ThemeId = 'temple' | 'jungle' | 'ice' | 'volcano' | 'dusk' | 'abyss'

export interface LevelSpec {
  /** 1'den başlar. */
  number: number
  path: PathKind
  /** Bu bölümde kaç farklı renk var (3..6). Az renk = kolay eşleşme. */
  colors: number
  /** Zincir yürüyüş hızı çarpanı. */
  speed: number
  /** Bölümdeki toplam top. */
  balls: number
  /** Zuma çubuğu hedefi: bu puana ulaşınca besleme kesilir. */
  meterTarget: number
  /**
   * Üç yıldız için makul atış sayısı. Tabloda verilmezse `balls` ve
   * `colors`'tan türetilir; elle yazılan değer türetilene göre önceliklidir,
   * çünkü tek tek bölümlerin yolu (dar viraj, uzun düzlük) parı türetmenin
   * göremediği kadar değiştirebiliyor.
   */
  parShots: number
  theme: ThemeId
  /** Marbles already on the track when the level starts. */
  preFill: number
  /**
   * Chance that a new marble repeats the previous colour. High values make
   * long single-colour runs and huge chain reactions (easy); low values make
   * a mixed chain (hard). Playtests showed late levels collapsing in a dozen
   * shots at a flat 0.5, so this falls with the level too.
   */
  cluster: number
}

/** Total number of levels. The game ends after the last one. */
export const LEVEL_COUNT = 100

/** Levels shown per page on the level map. */
export const LEVELS_PER_PAGE = 10

const PATHS: readonly PathKind[] = [
  'spiral',
  'serpentine',
  'loop',
  'doubleSpiral',
  'figureEight',
  'labyrinth',
]
const THEMES: readonly ThemeId[] = ['temple', 'jungle', 'ice', 'dusk', 'volcano', 'abyss']

/**
 * Track and theme of the first twelve levels, kept from the original
 * hand-made set so the opening plays the same as before.
 */
const OPENING: ReadonlyArray<{ path: PathKind; theme: ThemeId }> = [
  { path: 'spiral', theme: 'temple' },
  { path: 'serpentine', theme: 'jungle' },
  { path: 'spiral', theme: 'temple' },
  { path: 'loop', theme: 'ice' },
  { path: 'doubleSpiral', theme: 'dusk' },
  { path: 'figureEight', theme: 'jungle' },
  { path: 'labyrinth', theme: 'volcano' },
  { path: 'serpentine', theme: 'ice' },
  { path: 'doubleSpiral', theme: 'abyss' },
  { path: 'figureEight', theme: 'volcano' },
  { path: 'labyrinth', theme: 'dusk' },
  { path: 'doubleSpiral', theme: 'abyss' },
]

/** Difficulty endpoints: level 1 → level 100. */
const CURVE = {
  speed: [0.9, 2.2],
  balls: [62, 230],
  meter: [1800, 9000],
  preFill: [24, 44],
  cluster: [0.55, 0.28],
} as const

/**
 * Colour count by level. Steps up early and then holds at the palette's six
 * colours; from there speed, chain length and pre-fill carry the difficulty.
 */
function colorsFor(n: number): number {
  if (n <= 4) return 3
  if (n <= 15) return 4
  if (n <= 35) return 5
  return 6
}

function lerp([a, b]: readonly [number, number], t: number): number {
  return a + (b - a) * t
}

/**
 * Track and theme. After the opening, the track cycles every six levels and
 * the theme shifts by one extra step each cycle, so the same track/theme pair
 * does not come back in lock-step; neighbouring levels never share either.
 */
function layoutFor(n: number): { path: PathKind; theme: ThemeId } {
  if (n <= OPENING.length) return OPENING[n - 1]
  const i = n - 1
  return {
    path: PATHS[i % PATHS.length],
    theme: THEMES[(i + Math.floor(i / PATHS.length)) % THEMES.length],
  }
}

/**
 * Definition of level n, clamped to 1..LEVEL_COUNT.
 *
 * Every number grows strictly from one level to the next, so each level is
 * harder than the one before: faster chain, more marbles, a higher meter
 * target and more marbles already on the track when it starts.
 */
export function levelSpec(n: number): LevelSpec {
  const number = Math.min(LEVEL_COUNT, Math.max(1, Math.floor(n) || 1))
  const t = (number - 1) / (LEVEL_COUNT - 1)

  const speed = Math.round(lerp(CURVE.speed, t) * 1000) / 1000
  // Linear with a slope above one marble per level, so it never stalls.
  const balls = Math.round(lerp(CURVE.balls, t))
  const meterTarget = Math.round(lerp(CURVE.meter, t) / 10) * 10
  const preFill = Math.round(lerp(CURVE.preFill, t))
  const cluster = Math.round(lerp(CURVE.cluster, t) * 1000) / 1000
  const colors = colorsFor(number)

  return {
    number,
    ...layoutFor(number),
    colors,
    speed,
    balls,
    meterTarget,
    preFill,
    cluster,
    parShots: parFor(balls, colors),
  }
}

/** Whether level n is the final level. */
export function isLastLevel(n: number): boolean {
  return Math.floor(n) >= LEVEL_COUNT
}

/**
 * Par atış sayısı.
 *
 * Teorik taban: bir atış zincirden net `ballsPerShot` top eksiltir (attığın
 * top zincire girer, üçlü patlar). Bunun altına inen bir par 3 yıldızı
 * imkânsız kılar, o yüzden `parSlack` her zaman 1'in üstünde.
 */
function parFor(balls: number, colors: number): number {
  const { ballsPerShot, parSlack, parPerColor } = BALANCE.stars
  const colorPenalty = 1 + parPerColor * (colors - 3)
  return Math.round((balls / ballsPerShot) * parSlack * colorPenalty)
}

/**
 * Bölüm sonu yıldızı — ölçüt SÜRE DEĞİL, ATIŞ VERİMLİLİĞİ.
 *
 * Bitirilmeyen bölüm 0 yıldız alır; bitirilen bölüm par ne kadar aşılırsa
 * aşılsın en az 1 yıldız alır. Bunun sebebi ilerlemenin yıldıza bağlanacak
 * olması: bitirdiği bölümden sıfır alan oyuncu tıkanır ve oyunu bırakır.
 */
export function starsFor(level: number, shotsFired: number, cleared: boolean): 0 | 1 | 2 | 3 {
  if (!cleared) return 0

  const par = levelSpec(level).parShots
  const shots = Math.max(0, Math.floor(shotsFired))

  // Eşikler yuvarlanmış tam sayı: "par * 1.3 atışla 2 yıldız" sözü ondalık
  // karşılaştırmada tutmuyordu (33.8 > 33.8 değil ama 34 > 33.8).
  if (shots <= par) return 3
  if (shots <= Math.round(par * BALANCE.stars.twoStar)) return 2
  return 1
}
