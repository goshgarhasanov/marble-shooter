/**
 * Track geometry, deterministic.
 *
 * Moved from src/game/levelPath.ts so the simulation (browser AND server
 * replay) builds bit-identical tracks: the shapes use the deterministic
 * `dsin/dcos/dtanh/dpowAbs` of ./dmath instead of `Math.*`, distances use
 * `Math.sqrt`, and every point is rounded to 1/16 px.
 *
 * The simulation builds tracks in CANONICAL space (centre 0,0, outer
 * radius 244 = BALANCE scale 1); the screen only scales and moves the
 * picture (see src/game/simView.ts).
 */
import { Polyline } from '../Polyline'
import type { PathKind } from '../levels'
import type { Vec2 } from '../types'
import { D_PI, dcos, dpowAbs, dsin, dtanh, q16 } from './dmath'

function dist(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.sqrt(dx * dx + dy * dy)
}

export interface LevelPath {
  points: Vec2[]
  geometry: Polyline
}

export interface PathOptions {
  cx: number
  cy: number
  outer: number
  inner: number
  squash: number
  turns: number
}

/**
 * Örnekleme sıklığı. Referans ölçekte (~3000 px yol) nokta aralığını ~4 px
 * yapıyor: daha seyreği eğriyi köşeli gösteriyor, daha sıkısı Polyline'ın
 * mesafe tablosunu boşuna şişiriyor.
 */
const STEPS = 760

function build(points: Vec2[]): LevelPath {
  const q = points.map((p) => ({ x: q16(p.x), y: q16(p.y) }))
  return { points: q, geometry: new Polyline(q) }
}

/**
 * Ham örnek sayısı. Şekiller açıya göre örnekleniyor, sonra yay uzunluğuna
 * göre yeniden dağıtılıyor; ham örnek bol olmalı ki yeniden dağıtım eğriyi
 * kesmesin.
 */
const RAW = 6000

function sample(steps: number, at: (t: number) => Vec2): Vec2[] {
  const points: Vec2[] = []
  for (let i = 0; i <= steps; i++) points.push(at(i / steps))
  return points
}

/** Kutupsal konumu ekran koordinatına çevirir (x ekranın oranıyla ezilir). */
function place(o: PathOptions, angle: number, radius: number): Vec2 {
  return {
    x: o.cx + dcos(angle) * radius * o.squash,
    y: o.cy + dsin(angle) * radius,
  }
}

/**
 * Ham örnekleri yay uzunluğuna göre eşit aralığa dağıtır.
 *
 * Açıya göre örneklemede nokta sıklığı eğrinin hızına bağlı: süperelipsin
 * köşelerinde aralık on katına çıkıyor. Zincir mantığı bundan etkilenmiyor
 * (Polyline zaten yay uzunluğu kullanıyor) ama çizilen yol köşeli görünüyor.
 */
function resample(raw: Vec2[], steps: number): Vec2[] {
  const cum = new Float64Array(raw.length)
  for (let i = 1; i < raw.length; i++) {
    cum[i] = cum[i - 1] + dist(raw[i], raw[i - 1])
  }
  const total = cum[cum.length - 1]

  const out: Vec2[] = []
  let j = 0
  for (let i = 0; i <= steps; i++) {
    const target = (i / steps) * total
    while (j < raw.length - 2 && cum[j + 1] < target) j++
    const span = cum[j + 1] - cum[j]
    const f = span > 0 ? (target - cum[j]) / span : 0
    out.push({
      x: raw[j].x + (raw[j + 1].x - raw[j].x) * f,
      y: raw[j].y + (raw[j + 1].y - raw[j].y) * f,
    })
  }
  return out
}

/**
 * Noktaları oyun alanı kutusuna hapseder. Şekiller zaten kutuya göre
 * ölçekleniyor; bu yalnızca yuvarlama payının yolu ekranın dışına
 * taşırmayacağının garantisi.
 */
function clampToBox(points: Vec2[], o: PathOptions): Vec2[] {
  const ax = o.outer * o.squash
  const ay = o.outer
  return points.map((p) => ({
    x: Math.min(o.cx + ax, Math.max(o.cx - ax, p.x)),
    y: Math.min(o.cy + ay, Math.max(o.cy - ay, p.y)),
  }))
}

/**
 * Yumuşak kare dalga. tanh sinüsün tepelerini düzleştiriyor: yılankavi
 * yolda yatay kolları uzatıp dönüşleri kısaltıyor, sekizde de loblari
 * sivri bırakmak yerine şişiriyor.
 */
function flatten(s: number, k: number): number {
  return dtanh(k * s) / dtanh(k)
}

/** Dışarıdan içeri sarmal. Klasik marble-shooter düzeni. */
export function spiralPath(
  cx: number,
  cy: number,
  opts: { turns?: number; outer?: number; inner?: number; squash?: number; steps?: number } = {},
): LevelPath {
  const { turns = 2.45, outer = 300, inner = 104, squash = 1.34, steps = 720 } = opts

  const points: Vec2[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const angle = t * D_PI * 2 * turns - D_PI / 2
    const radius = outer + (inner - outer) * t
    points.push({
      x: cx + dcos(angle) * radius * squash,
      y: cy + dsin(angle) * radius,
    })
  }
  return build(points)
}

/**
 * İçe sarılıp merkezde dönerek dışa çıkan tek sürekli yol.
 *
 * Dönüş kolu ters yönde ve giden kolla AYNI adımla açılıyor: bu sayede iki
 * kol tam ortadan geçerek asla kesişmiyor. Aynı yönde dönen bir dönüş kolu
 * er geç giden kolu keser — deneyip gördük, toplar üst üste biniyordu.
 * Merkezdeki U dönüşü yarım tur boşluğun yarısı kadar yarıçapta; dönüş
 * ekranın altına denk getirildi ki kurbağanın olduğu üst bölge boş kalsın.
 */
function doubleSpiralPath(o: PathOptions): Vec2[] {
  const rOut = 0.98
  const rMid = 0.3
  const turnsIn = 1.5
  const gap = (rOut - rMid) / turnsIn
  const turnsOut = 1.0
  const start = -D_PI / 2
  const endAngle = start + D_PI * 2 * turnsIn

  const raw: Vec2[] = []
  const inSteps = Math.round(RAW * 0.55)
  for (let i = 0; i <= inSteps; i++) {
    const u = (i / inSteps) * turnsIn
    raw.push(place(o, start + D_PI * 2 * u, (rOut - gap * u) * o.outer))
  }

  // Merkezdeki U dönüşü: yarıçapı gap/4 olan yarım çember, giden kolu
  // dönüş koluna yarım tur boşluk kaydırarak bağlıyor.
  const hub = gap / 4
  const ur = { x: dcos(endAngle), y: dsin(endAngle) }
  const ut = { x: -dsin(endAngle), y: dcos(endAngle) }
  const cxr = (rMid + hub) * ur.x
  const cyr = (rMid + hub) * ur.y
  const hubSteps = Math.round(RAW * 0.05)
  for (let i = 1; i <= hubSteps; i++) {
    const w = (i / hubSteps) * D_PI
    const dx = -dcos(w) * ur.x + dsin(w) * ut.x
    const dy = -dcos(w) * ur.y + dsin(w) * ut.y
    raw.push({
      x: o.cx + (cxr + hub * dx) * o.outer * o.squash,
      y: o.cy + (cyr + hub * dy) * o.outer,
    })
  }

  const outSteps = Math.round(RAW * 0.4)
  for (let i = 1; i <= outSteps; i++) {
    const v = (i / outSteps) * turnsOut
    raw.push(place(o, endAngle - D_PI * 2 * v, (rMid + gap / 2 + gap * v) * o.outer))
  }
  return resample(raw, STEPS)
}

/**
 * Yukarıdan aşağı inen yılankavi.
 *
 * Kıvrım sayısı ekranın oranına bağlı: dar (dikey) ekranda yatay koşular
 * kısaldığı için yol da kısalır, bir iki kıvrım eklemek uzunluğu diğer
 * masalarla aynı bantta tutuyor.
 *
 * Faz, atıcının bulunduğu yükseklikte (cy - outer * 0.2) eğrinin yatay uca
 * denk gelmesi için kaydırıldı: aksi halde S'nin orta geçişi tam kurbağanın
 * üstünden geçiyordu.
 */
function serpentinePath(o: PathOptions): Vec2[] {
  const waves = Math.min(2.8, Math.max(2, 2 + 0.4 / o.squash))
  const ax = o.outer * o.squash * 0.94
  const top = -o.outer * 0.94
  const span = o.outer * 1.88

  // Atıcının hizasına (y = cy - 0.2 * outer) düşen t.
  const tShooter = (-0.2 * o.outer - top) / span
  const phase = D_PI / 2 - D_PI * 2 * waves * tShooter

  const raw = sample(RAW, (t) => ({
    x: o.cx + ax * flatten(dsin(D_PI * 2 * waves * t + phase), 1.45),
    y: o.cy + top + span * t,
  }))
  return resample(raw, STEPS)
}

/**
 * Yatık sekiz — iç içe iki tur.
 *
 * Tek turluk bir sekiz sarmalın yarısı kadar uzunluk veriyor (yatay ve dikey
 * gidiş geliş toplamı kutuyla sınırlı), o yüzden eğri küçülerek ikinci turu
 * atıyor. Merkez tur boyunca aşağı kayıyor: kesişme noktaları üst üste
 * binmesin ve hiçbiri kurbağanın durduğu yere denk gelmesin diye.
 *
 * Gerono eğrisinin sivri loblari tanh ile şişirildi, yoksa yol ortada iki
 * ince dile dönüşüyor.
 */
function figureEightPath(o: PathOptions): Vec2[] {
  const laps = 2
  const raw = sample(RAW, (t) => {
    const a = D_PI * 2 * laps * t - D_PI / 2
    const ax = o.outer * o.squash * (0.97 - 0.5 * t)
    const ay = o.outer * (0.58 - 0.24 * t)
    const yc = o.outer * (0.16 + 0.34 * t)
    return {
      x: o.cx + ax * flatten(dsin(a), 1.5),
      y: o.cy + yc + ay * dsin(a * 2),
    }
  })
  return resample(raw, STEPS)
}

/**
 * Köşeleri yuvarlatılmış, içe doğru küçülen dikdörtgen turlar.
 *
 * Süperelips kullanılıyor: üsteli düşürünce elips dikdörtgene yaklaşıyor,
 * ama köşeler yine türevli kalıyor — kırık çizgiden farklı olarak toplar
 * köşede takılmadan dönüyor. Açıya göre örneklendiğinde köşelerde nokta
 * aralığı on katına çıktığı için çıktı yay uzunluğuna göre yeniden
 * dağıtılıyor.
 */
function labyrinthPath(o: PathOptions): Vec2[] {
  const turnsL = 2.15
  const exponent = 0.42
  const shrinkTo = 0.4

  const raw = sample(RAW, (t) => {
    const a = t * D_PI * 2 * turnsL - D_PI / 2
    const s = (1 - (1 - shrinkTo) * t) * 0.97
    const c = dcos(a)
    const n = dsin(a)
    return {
      x: o.cx + Math.sign(c) * dpowAbs(c, exponent) * o.outer * o.squash * s,
      y: o.cy + Math.sign(n) * dpowAbs(n, exponent) * o.outer * s,
    }
  })
  return resample(raw, STEPS)
}

/**
 * Tek büyük elips, sonunda içeriye kıvrılıp küçük bir halkada biten kuyruk.
 *
 * Sarmaldan farkı: yolun büyük kısmı sabit yarıçapta — oyuncu uzun süre aynı
 * çemberi görüyor. Kıvrım başta hızlı iniyor (kare geçiş), yoksa halkayı
 * ikinci kez teğet geçip kendi üstüne biniyordu.
 */
function loopPath(o: PathOptions): Vec2[] {
  const rRing = 0.95
  const rEnd = 0.44
  const ring = 0.9
  const curl = 0.75
  const tail = 0.45
  const total = ring + curl + tail

  const raw = sample(RAW, (t) => {
    const turned = t * total
    let radius = rRing
    if (turned > ring + curl) radius = rEnd
    else if (turned > ring) {
      const u = (turned - ring) / curl
      radius = rRing - (rRing - rEnd) * (1 - (1 - u) * (1 - u) * (1 - u))
    }
    return place(o, turned * D_PI * 2 - D_PI / 2, radius * o.outer)
  })
  return resample(raw, STEPS)
}

/** Bölümün yol tipini geometriye çevirir. */
export function buildLevelPath(kind: PathKind, o: PathOptions): LevelPath {
  switch (kind) {
    case 'doubleSpiral':
      return build(clampToBox(doubleSpiralPath(o), o))
    case 'serpentine':
      return build(clampToBox(serpentinePath(o), o))
    case 'figureEight':
      return build(clampToBox(figureEightPath(o), o))
    case 'labyrinth':
      return build(clampToBox(labyrinthPath(o), o))
    case 'loop':
      return build(clampToBox(loopPath(o), o))
    case 'spiral':
    default:
      return spiralPath(o.cx, o.cy, {
        outer: o.outer,
        inner: o.inner,
        squash: o.squash,
        turns: o.turns,
      })
  }
}

/**
 * Twin-track levels: two spirals side by side (landscape) or one above the
 * other (portrait), each ending in its own hole, with the frog in the gap
 * between them. `gap` is the clearance kept free around the frog.
 *
 * The second spiral turns the other way, so the board reads as a mirrored
 * pair rather than a copy.
 */
export function buildTwinPaths(o: PathOptions, gap: number): [LevelPath, LevelPath] {
  const halfW = o.outer * o.squash
  const halfH = o.outer
  const wide = halfW >= halfH
  const make = (side: -1 | 1): LevelPath => {
    let cx = o.cx
    let cy = o.cy
    let rx: number
    let ry: number
    if (wide) {
      rx = (halfW - gap / 2) / 2
      ry = halfH
      cx = o.cx + side * (gap / 2 + rx)
    } else {
      rx = halfW
      ry = (halfH - gap / 2) / 2
      cy = o.cy + side * (gap / 2 + ry)
    }
    const outer = ry
    const squash = rx / ry
    const turns = 1.7
    const inner = outer * 0.34
    const raw = sample(RAW, (t) => {
      const angle = side * (t * D_PI * 2 * turns) - D_PI / 2
      const radius = outer + (inner - outer) * t
      return { x: cx + dcos(angle) * radius * squash, y: cy + dsin(angle) * radius }
    })
    return build(resample(raw, Math.round(STEPS * 0.7)))
  }
  return [make(-1), make(1)]
}

/** Outer radius of the canonical board (BALANCE distances are at this scale). */
export const CANON_OUTER = 244

/**
 * The board's aspect ×32 — ONE value for every screen (61/32 ≈ 1.9, the
 * desktop board). It used to follow the player's screen, and a portrait
 * phone got tracks up to half as long (twin levels became unwinnable, the
 * Daily Tomb was not the same board for everyone). Now every device plays
 * the same board; the view scales it, and turns it by 90° on a portrait
 * screen (src/game/simView.ts).
 */
export const CANON_SQUASH32 = 61

/** The canonical board: identical on every device. */
export function canonicalOptions(): PathOptions {
  return { cx: 0, cy: 0, outer: CANON_OUTER, inner: CANON_OUTER * 0.4, squash: CANON_SQUASH32 / 32, turns: 2.45 }
}

/** The frog sits a fifth of the radius above the board's centre. */
export const FROG_OFFSET_Y = -CANON_OUTER * 0.2
