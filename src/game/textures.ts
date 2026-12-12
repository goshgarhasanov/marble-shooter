import Phaser from 'phaser'
import { FROG_STYLES, paintAura, type FrogStyle, type FrogStyleId } from './frogStyles'
import { BALANCE, type Vec2 } from '../core'
import { mix, shade } from './paint'
import { paintStyledMarble, type MarbleStyleId } from './marbleStyles'
import { DEFAULT_THEME, equippedMarbleStyle, marbleColorOf, marbleSymbolOf, marbleVariantKey, type Theme } from './theme'
import { RS } from './dpr'
import { createMarble3D, paintStaticMarble3D } from './marble3d'
import { paintHole3D, paintTrack3D } from './track3d'

/**
 * Tüm görseller çalışma anında canvas ile üretiliyor — projede tek bir resim
 * dosyası yok. Bu, Poki'nin 8 MB ilk-indirme limiti için büyük avantaj.
 *
 * Kalite için Graphics yerine canvas 2D kullanılıyor: gradyan, gölge ve desen
 * (pattern) desteği sayesinde cam mermer ve oyulmuş taş kanal gibi şeyler
 * düz renk çizimlerle kıyaslanamayacak kadar gerçekçi çıkıyor.
 *
 * Zemin, kanal ve kurbağa artık bölümün temasından besleniyor (`theme.ts`).
 * Tema parametresi her yerde İSTEĞE BAĞLI: verilmezse açılış teması kullanılır,
 * yani menü sahneleri tek satır değişmeden eski görüntüyü almaya devam eder.
 */

const TAU = Math.PI * 2
/** Mermerler yüksek çözünürlükte üretilip küçültülüyor: retina ekranda net durur. */
const MARBLE_RES = 128
/** Frog texture supersampling (logical frog canvas is 220 px). */
const FROG_RES = 3

export const TEX = {
  /**
   * Mermer dokusu anahtarı. Erişilebilirlik varyantı (renk körlüğü paleti +
   * işaretler) anahtarın PARÇASI: ayar değişince Phaser'ın önbelleğinden eski
   * doku dönmesin. Varsayılan ayarda ek boş kalır, yani eski anahtarların
   * birebir aynısı üretilir.
   */
  marble: (color: number) => `marble_${color.toString(16)}${marbleVariantKey()}`,
  glow: 'fx_glow',
  spark: 'fx_spark',
  ring: 'fx_ring',
  hole: 'hole',
  /** Varsayılan (yeşil) kurbağa — HUD, isim ve profil ekranları bunu kullanır. */
  frog: 'frog',
  /** Bölüm temasının kurbağası. Varsayılan renkte `frog` anahtarına düşer. */
  frogOf: (color: number) => (color === DEFAULT_THEME.frog ? 'frog' : `frog_${color.toString(16)}`),
  cursor: 'cursor_frog',
  cursorOf: (color: number) =>
    color === DEFAULT_THEME.frog ? 'cursor_frog' : `cursor_frog_${color.toString(16)}`,
  power: (kind: string) => `power_${kind}`,
  premiumFrog: (id: string) => `frog_p_${id}`,
  coin: 'coin',
  gem: 'gem_icon',
} as const

function canvas(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
): CanvasRenderingContext2D | null {
  if (scene.textures.exists(key)) return null
  const tex = scene.textures.createCanvas(key, Math.round(w), Math.round(h))
  return tex ? tex.getContext() : null
}

function commit(scene: Phaser.Scene, key: string): void {
  const tex = scene.textures.get(key)
  if (tex instanceof Phaser.Textures.CanvasTexture) tex.refresh()
}

// ---------------------------------------------------------------- mermerler

/**
 * Cam mermer. Çizimin kendisi `paint.ts` içinde, motordan bağımsız duruyor —
 * aynı kod ikon üretiminde de kullanılıyor. Burada sadece Phaser dokusuna
 * bağlanıyor.
 *
 * `color` OYUN MANTIĞININ renk kimliği; ekrana çizilen renk ondan
 * türetiliyor (renk körlüğü modunda başka bir palet). Çeviri tek nokta
 * burası: zincir, atıcı ve efektler kimlikle çalışmaya devam ediyor.
 */
function drawMarble(scene: Phaser.Scene, color: number): void {
  const key = TEX.marble(color)
  const ctx = canvas(scene, key, MARBLE_RES, MARBLE_RES)
  if (!ctx) return

  const style = equippedMarbleStyle() as MarbleStyleId | undefined
  if (style && style !== 'classic') {
    paintStyledMarble(ctx, MARBLE_RES, marbleColorOf(color), marbleSymbolOf(color), style)
  } else {
    paintStaticMarble3D(ctx, MARBLE_RES, marbleColorOf(color), marbleSymbolOf(color))
  }
  commit(scene, key)
}

// ------------------------------------------------------------------ efektler

function drawGlow(scene: Phaser.Scene): void {
  const size = 160
  const ctx = canvas(scene, TEX.glow, size, size)
  if (!ctx) return

  const R = size / 2
  const g = ctx.createRadialGradient(R, R, 0, R, R, R)
  g.addColorStop(0.0, 'rgba(255,255,255,0.85)')
  g.addColorStop(0.28, 'rgba(255,255,255,0.3)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.07)')
  g.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  commit(scene, TEX.glow)
}

function drawSpark(scene: Phaser.Scene): void {
  const size = 32
  const ctx = canvas(scene, TEX.spark, size, size)
  if (!ctx) return

  const R = size / 2
  const g = ctx.createRadialGradient(R, R, 0, R, R, R)
  g.addColorStop(0.0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)')
  g.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  commit(scene, TEX.spark)
}

function drawRing(scene: Phaser.Scene): void {
  const size = 128
  const ctx = canvas(scene, TEX.ring, size, size)
  if (!ctx) return

  const R = size / 2
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(R, R, R - 8, 0, TAU)
  ctx.stroke()

  commit(scene, TEX.ring)
}

/** Yolun sonundaki kuyu: taş ağız + içeri çöken karanlık + sıcak parıltı. */
function drawHole(scene: Phaser.Scene): void {
  const size = 256
  const ctx = canvas(scene, TEX.hole, size, size)
  if (!ctx) return
  paintHole3D(ctx, size, 0x6b6257, 'rgba(255,110,50,ALPHA)')
  commit(scene, TEX.hole)
}

// ------------------------------------------------------------------ kurbağa

/**
 * Gövde rengi sarıya kaçınca altın iris gövdeye karışıyor ve kurbağa gözsüz
 * görünüyor. Bu yüzden iris rengi elle listelenmiyor, TEN RENGİNDEN türüyor:
 * sıcak gövdede soğuk gümüş göz, diğer her yerde klasik altın.
 */
function irisTone(color: number): [string, string, string] {
  const r = (color >> 16) & 0xff
  const g = (color >> 8) & 0xff
  const b = color & 0xff
  const warm = r > b + 40 && g > b + 20
  return warm ? ['#e8f6ff', '#8fb6d6', '#2c4a63'] : ['#ffe680', '#f0b429', '#a86b12']
}

/**
 * Tepeden görünen kurbağa — Zuma'nın klasik atıcısı. Yukarı (-Y) bakacak
 * şekilde çizilir; nişan alırken `rotation = angle + PI/2` ile döndürülür.
 *
 * Temaya göre değişen tek şey `color`: gölgeler, benekler ve ağız hep bu
 * renkten türetiliyor (`shade`), böylece hangi renk verilirse verilsin hacim
 * ve koyu kontur korunuyor.
 */
function drawFrog(
  scene: Phaser.Scene,
  color: number = DEFAULT_THEME.frog,
  style?: FrogStyle,
): void {
  // Painted at 3x (660 px): the frog is the most looked-at sprite in the game.
  const S = 220 * FROG_RES
  const key = style ? TEX.premiumFrog(style.id) : TEX.frogOf(color)
  FROG_SOURCES.set(key, { color: style ? style.base : color, style })
  const ctx = canvas(scene, key, S, S)
  if (!ctx) return
  ctx.scale(FROG_RES, FROG_RES)
  paintFrog(ctx, style ? style.base : color, style)
  commit(scene, key)
}

/** What each frog texture was painted from, so its animated rig can be built. */
const FROG_SOURCES = new Map<string, { color: number; style?: FrogStyle }>()

/**
 * Registers a frog texture painted elsewhere (shop pattern frogs, gem
 * premium frogs: characters/shooterTextures.ts) so `frogRig` can build its
 * living rig too — the paid frogs used to be the only ones with dead eyes.
 */
export function registerFrogSource(key: string, color: number, style?: FrogStyle): void {
  FROG_SOURCES.set(key, { color, style })
}

/** Textures of the live frog: body without pupils, plus moving eye parts. */
export interface FrogRig {
  body: string
  eye: string
  pupil: string
  glint: string
  lid: string
  tongue: string
}

/**
 * Builds the animated rig for a frog texture made by `drawFrog` (null for
 * styles that replace the eyes, e.g. a visor). Geometry: 220 canvas units,
 * eyes at (110 ± 30, 42), iris r13, bulge r21, mouth (110, 36).
 */
export function frogRig(scene: Phaser.Scene, frogKey: string): FrogRig | null {
  const src = FROG_SOURCES.get(frogKey)
  if (!src || src.style?.replacesEyes) return null
  const rig: FrogRig = {
    body: `${frogKey}_rig`,
    eye: `${frogKey}_eye`,
    pupil: 'frog_pupil',
    glint: 'frog_glint',
    lid: `${frogKey}_lid`,
    tongue: 'frog_tongue',
  }
  const S = 220 * FROG_RES
  const body = canvas(scene, rig.body, S, S)
  if (body) {
    body.scale(FROG_RES, FROG_RES)
    paintFrog(body, src.color, src.style, { eyes: false })
    commit(scene, rig.body)
  }
  const L = 46 * FROG_RES
  const eye = canvas(scene, rig.eye, L, L)
  if (eye) {
    eye.scale(FROG_RES, FROG_RES)
    paintEye(eye, 23, 23, src.color, src.style, false)
    commit(scene, rig.eye)
  }
  const E = 32 * FROG_RES
  const pupil = canvas(scene, rig.pupil, E, E)
  if (pupil) {
    pupil.scale(FROG_RES, FROG_RES)
    const g = pupil.createRadialGradient(16, 14, 1, 16, 16, 12)
    g.addColorStop(0, '#202020')
    g.addColorStop(1, '#000000')
    pupil.fillStyle = g
    pupil.beginPath()
    pupil.ellipse(16, 16, 4.6, 11, 0, 0, TAU)
    pupil.fill()
    commit(scene, rig.pupil)
  }
  const glint = canvas(scene, rig.glint, E, E)
  if (glint) {
    glint.scale(FROG_RES, FROG_RES)
    glint.fillStyle = 'rgba(255,255,255,0.95)'
    glint.beginPath()
    glint.ellipse(16, 16, 4.6, 3.2, -0.5, 0, TAU)
    glint.fill()
    glint.fillStyle = 'rgba(255,255,255,0.6)'
    glint.beginPath()
    glint.arc(22, 23, 1.6, 0, TAU)
    glint.fill()
    commit(scene, rig.glint)
  }
  const lid = canvas(scene, rig.lid, L, L)
  if (lid) {
    lid.scale(FROG_RES, FROG_RES)
    const skin = (a: number) => shade(src.color, a)
    const g = lid.createRadialGradient(17, 16, 3, 23, 23, 22)
    g.addColorStop(0, skin(0.55))
    g.addColorStop(0.6, skin(0.05))
    g.addColorStop(1, skin(-0.4))
    lid.fillStyle = g
    lid.beginPath()
    lid.arc(23, 23, 21, 0, TAU)
    lid.fill()
    lid.strokeStyle = 'rgba(0,0,0,0.5)'
    lid.lineWidth = 3
    lid.stroke()
    // Lid crease near the lower edge.
    lid.strokeStyle = shade(src.color, -0.55, 0.8)
    lid.lineWidth = 2.5
    lid.beginPath()
    lid.arc(23, 23, 15, Math.PI * 0.15, Math.PI * 0.85)
    lid.stroke()
    commit(scene, rig.lid)
  }
  const tongue = canvas(scene, rig.tongue, 40 * FROG_RES, 120 * FROG_RES)
  if (tongue) {
    tongue.scale(FROG_RES, FROG_RES)
    const g = tongue.createLinearGradient(8, 0, 32, 0)
    g.addColorStop(0, '#a8264a')
    g.addColorStop(0.45, '#ff7aa0')
    g.addColorStop(1, '#b8305a')
    tongue.fillStyle = g
    tongue.strokeStyle = 'rgba(60,0,20,0.7)'
    tongue.lineWidth = 2.5
    tongue.beginPath()
    tongue.moveTo(13, 120)
    tongue.lineTo(12, 22)
    tongue.quadraticCurveTo(20, 2, 28, 22)
    tongue.lineTo(27, 120)
    tongue.closePath()
    tongue.fill()
    tongue.stroke()
    tongue.fillStyle = 'rgba(255,255,255,0.5)'
    tongue.beginPath()
    tongue.ellipse(17, 26, 2.5, 7, 0, 0, TAU)
    tongue.fill()
    commit(scene, rig.tongue)
  }
  return rig
}

/** One bulging frog eye at (ex, ey) in frog canvas units. */
export function paintEye(
  ctx: CanvasRenderingContext2D,
  ex: number,
  ey: number,
  color: number,
  style: FrogStyle | undefined,
  pupils: boolean,
): void {
  const skin = (a: number, alpha = 1) => shade(color, a, alpha)
  const [irisLight, irisMid, irisDark] = style ? style.eyes : irisTone(color)

  // Göz kabartısı.
  const bulge = ctx.createRadialGradient(ex - 6, ey - 7, 3, ex, ey, 22)
  bulge.addColorStop(0, skin(0.62))
  bulge.addColorStop(0.6, skin(0.08))
  bulge.addColorStop(1, skin(-0.4))
  ctx.fillStyle = bulge
  ctx.beginPath()
  ctx.arc(ex, ey, 21, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'
  ctx.lineWidth = 4
  ctx.stroke()

  // İris. Çevresindeki ince koyu halka, iris ile tenin yakın olduğu
  // temalarda (kehribar, limon) gözün sınırını koruyor.
  const iris = ctx.createRadialGradient(ex - 3, ey - 4, 1, ex, ey, 13)
  iris.addColorStop(0, irisLight)
  iris.addColorStop(0.65, irisMid)
  iris.addColorStop(1, irisDark)
  ctx.fillStyle = iris
  if (style?.eyeGlow) {
    ctx.shadowColor = style.eyeGlow
    ctx.shadowBlur = 14
  }
  ctx.beginPath()
  ctx.arc(ex, ey, 13, 0, TAU)
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineWidth = 2.5
  ctx.stroke()

  // Iris fibres and a dark limbal ring: an eye, not a dot.
  ctx.save()
  ctx.beginPath()
  ctx.arc(ex, ey, 12.5, 0, TAU)
  ctx.clip()
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'
  ctx.lineWidth = 0.8
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * TAU
    ctx.beginPath()
    ctx.moveTo(ex + Math.cos(a) * 5, ey + Math.sin(a) * 5)
    ctx.lineTo(ex + Math.cos(a) * 12.5, ey + Math.sin(a) * 12.5)
    ctx.stroke()
  }
  const limbal = ctx.createRadialGradient(ex, ey, 8, ex, ey, 13)
  limbal.addColorStop(0, 'rgba(0,0,0,0)')
  limbal.addColorStop(1, 'rgba(0,0,0,0.45)')
  ctx.fillStyle = limbal
  ctx.fillRect(ex - 13, ey - 13, 26, 26)
  ctx.restore()

  if (!pupils) return
  // Dikey gözbebeği.
  ctx.fillStyle = '#0a0a0a'
  ctx.beginPath()
  ctx.ellipse(ex, ey, 4.5, 11, 0, 0, TAU)
  ctx.fill()

  // Parlama.
  ctx.fillStyle = 'rgba(255,255,255,0.92)'
  ctx.beginPath()
  ctx.ellipse(ex - 5, ey - 7, 4.5, 3.2, -0.5, 0, TAU)
  ctx.fill()
}

/** The frog painter itself; engine-free so previews and icons share it. */
export function paintFrog(
  ctx: CanvasRenderingContext2D,
  color: number,
  style?: FrogStyle,
  opts: { pupils?: boolean; eyes?: boolean } = {},
): void {
  const pupils = opts.pupils !== false
  const S = 220
  const cx = S / 2
  const skin = (a: number, alpha = 1) => shade(color, a, alpha)

  ctx.lineJoin = 'round'
  if (style) paintAura(ctx, cx, style.aura)

  // Premium material: painted into each part right after the part itself,
  // clipped just inside its outline — later parts then cover earlier ones
  // exactly like the plain frog, and every outline survives.
  const base = ctx.getTransform()
  /**
   * Inside one part: the premium material (if any), then a VOLUME pass —
   * key light from the top-left, soft falloff, dark rim and a bounce light
   * from below — so every part reads as a rounded 3D form, not a flat shape.
   */
  const material = (clip: () => void, x: number, y: number, r: number): void => {
    ctx.save()
    ctx.beginPath()
    clip()
    ctx.clip()
    ctx.setTransform(base)
    style?.surface(ctx, cx)
    const vol = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.04, x, y, r * 1.08)
    vol.addColorStop(0, 'rgba(255,255,255,0.38)')
    vol.addColorStop(0.35, 'rgba(255,255,255,0.06)')
    vol.addColorStop(0.62, 'rgba(0,0,0,0)')
    vol.addColorStop(0.86, 'rgba(0,0,0,0.18)')
    vol.addColorStop(1, 'rgba(0,0,0,0.5)')
    ctx.fillStyle = vol
    ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4)
    const bx = x + r * 0.3
    const by = y + r * 0.85
    const bounce = ctx.createRadialGradient(bx, by, 0, bx, by, r * 0.6)
    bounce.addColorStop(0, style ? shade(style.aura, 0.3, 0.35) : 'rgba(255,255,255,0.14)')
    bounce.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = bounce
    ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4)
    ctx.restore()
  }
  /** Wet-skin specular: a sharp highlight inside a soft halo. */
  const gloss = (x: number, y: number, rx: number, ry: number): void => {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-0.55)
    ctx.scale(1, ry / rx)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * 1.6)
    g.addColorStop(0, 'rgba(255,255,255,0.8)')
    g.addColorStop(0.3, 'rgba(255,255,255,0.4)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, rx * 1.6, 0, TAU)
    ctx.fill()
    ctx.restore()
  }

  /** Webbed toes with round pads at a foot tip (local, leg frame). */
  const toes = (tipY: number, spread: number, pad: number): void => {
    const dir = Math.sign(tipY)
    for (const k of [-1, 0, 1]) {
      const bx = k * spread * 0.35
      const by = tipY - dir * pad * 1.6
      const tx = k * spread
      const ty = tipY + dir * (k === 0 ? pad * 1.4 : pad * 0.8)
      ctx.strokeStyle = 'rgba(0,0,0,0.42)'
      ctx.lineCap = 'round'
      ctx.lineWidth = pad * 1.25 + 2.4
      ctx.beginPath()
      ctx.moveTo(bx, by)
      ctx.lineTo(tx, ty)
      ctx.stroke()
      ctx.strokeStyle = skin(0.12)
      ctx.lineWidth = pad * 1.25
      ctx.stroke()
      const g = ctx.createRadialGradient(tx - pad * 0.3, ty - pad * 0.4, 0, tx, ty, pad)
      g.addColorStop(0, skin(0.6))
      g.addColorStop(1, skin(-0.1))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(tx, ty, pad, 0, TAU)
      ctx.fill()
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'
      ctx.lineWidth = 1.4
      ctx.stroke()
    }
  }

  // Contact shadow on the ground: anchors the frog in 3D space.
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.55)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetX = 5
  ctx.shadowOffsetY = 9
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(cx, 118, 66, 72, 0, 0, TAU)
  ctx.fill()
  ctx.restore()

  // Toes first, so the legs cover their roots.
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(cx + side * 52, 148)
    ctx.rotate(side * 0.62)
    toes(37, 12, 5.5)
    ctx.restore()
    ctx.save()
    ctx.translate(cx + side * 44, 92)
    ctx.rotate(side * -0.35)
    toes(-25, 8, 4)
    ctx.restore()
  }

  // --- Arka bacaklar (gövdenin altında kalsın diye önce) ---
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(cx + side * 52, 148)
    ctx.rotate(side * 0.62)
    const g = ctx.createLinearGradient(-24, -30, 24, 30)
    g.addColorStop(0, skin(0.28))
    g.addColorStop(1, skin(-0.42))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(0, 0, 26, 38, 0, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.42)'
    ctx.lineWidth = 4
    ctx.stroke()
    material(() => ctx.ellipse(0, 0, 24, 36, 0, 0, TAU), cx + side * 52, 148, 38)
    ctx.restore()
  }

  // --- Ön ayaklar ---
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(cx + side * 44, 92)
    ctx.rotate(side * -0.35)
    const g = ctx.createLinearGradient(0, -20, 0, 20)
    g.addColorStop(0, skin(0.2))
    g.addColorStop(1, skin(-0.38))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(0, 0, 16, 26, 0, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'
    ctx.lineWidth = 3.5
    ctx.stroke()
    material(() => ctx.ellipse(0, 0, 14.2, 24.2, 0, 0, TAU), cx + side * 44, 92, 26)
    ctx.restore()
  }

  // --- Gövde ---
  const body = ctx.createRadialGradient(cx - 22, 88, 8, cx, 112, 76)
  body.addColorStop(0.0, skin(0.5))
  body.addColorStop(0.45, skin(0.05))
  body.addColorStop(0.8, skin(-0.3))
  body.addColorStop(1.0, skin(-0.58))
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.ellipse(cx, 112, 58, 66, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'
  ctx.lineWidth = 4.5
  ctx.stroke()
  material(() => ctx.ellipse(cx, 112, 55.8, 63.8, 0, 0, TAU), cx, 112, 66)
  gloss(cx - 26, 90, 14, 7)
  gloss(cx + 18, 132, 7, 3.5)
  // Subsurface: light passing through the thin skin at the lower-right edge.
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(cx, 112, 56, 64, 0, 0, TAU)
  ctx.clip()
  const sss = ctx.createRadialGradient(cx - 10, 100, 40, cx - 10, 100, 72)
  sss.addColorStop(0, 'rgba(0,0,0,0)')
  sss.addColorStop(0.8, shade(color, 0.5, 0))
  sss.addColorStop(1, shade(color, 0.6, 0.35))
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = sss
  ctx.fillRect(cx - 70, 40, 140, 150)
  ctx.restore()

  // Sırt benekleri (premium materials bring their own pattern).
  if (!style) {
    ctx.save()
    ctx.beginPath()
    ctx.ellipse(cx, 112, 56, 64, 0, 0, TAU)
    ctx.clip()
    ctx.fillStyle = skin(-0.45, 0.55)
    for (const [px, py, rx, ry] of [
      [cx - 26, 128, 13, 9],
      [cx + 22, 140, 11, 8],
      [cx - 6, 156, 14, 9],
      [cx + 32, 106, 9, 7],
    ]) {
      ctx.beginPath()
      ctx.ellipse(px, py, rx, ry, 0.3, 0, TAU)
      ctx.fill()
    }
    // Skin texture: small raised bumps, each catching the key light.
    let seed = 11
    const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU
      const rr = Math.sqrt(rnd())
      const bx = cx + Math.cos(a) * 52 * rr
      const by = 116 + Math.sin(a) * 58 * rr
      const br = 1.4 + rnd() * 2.4
      ctx.fillStyle = skin(-0.3, 0.3)
      ctx.beginPath()
      ctx.arc(bx + 0.6, by + 0.8, br, 0, TAU)
      ctx.fill()
      ctx.fillStyle = skin(0.45, 0.35)
      ctx.beginPath()
      ctx.arc(bx - br * 0.3, by - br * 0.35, br * 0.55, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  // --- Kafa (gövdeyle kaynaşık, öne uzanır) ---
  const head = ctx.createRadialGradient(cx - 16, 52, 6, cx, 66, 54)
  head.addColorStop(0.0, skin(0.58))
  head.addColorStop(0.5, skin(0.12))
  head.addColorStop(1.0, skin(-0.42))
  ctx.fillStyle = head
  ctx.beginPath()
  ctx.ellipse(cx, 68, 48, 46, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'
  ctx.lineWidth = 4.5
  ctx.stroke()
  material(() => ctx.ellipse(cx, 68, 45.8, 43.8, 0, 0, TAU), cx, 68, 48)
  gloss(cx - 18, 54, 12, 6)

  // --- Ağız: topun çıktığı koyu açıklık ---
  const mouth = ctx.createRadialGradient(cx, 34, 2, cx, 36, 24)
  mouth.addColorStop(0, '#1a0d16')
  mouth.addColorStop(0.7, '#2d1524')
  mouth.addColorStop(1, skin(-0.62))
  ctx.fillStyle = mouth
  ctx.beginPath()
  ctx.ellipse(cx, 36, 25, 20, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineWidth = 4
  ctx.stroke()

  // --- Gözler: kafanın üstünde kabarık ---
  if (opts.eyes !== false) {
    for (const side of style?.replacesEyes ? [] : [-1, 1]) paintEye(ctx, cx + side * 30, 42, color, style, pupils)
  }

  style?.accessory?.(ctx, cx)
}

/** Kurbağa kafası biçiminde fare imleci (32x32, CSS için data URI). */
function drawCursor(scene: Phaser.Scene, color: number = DEFAULT_THEME.frog): void {
  const S = 40
  const ctx = canvas(scene, TEX.cursorOf(color), S, S)
  if (!ctx) return

  const cx = S / 2
  const skin = (a: number) => shade(color, a)
  const [, irisMid] = irisTone(color)

  // Kafa.
  const head = ctx.createRadialGradient(cx - 4, 20, 2, cx, 24, 15)
  head.addColorStop(0, skin(0.55))
  head.addColorStop(1, skin(-0.4))
  ctx.fillStyle = head
  ctx.beginPath()
  ctx.ellipse(cx, 24, 13, 12, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.65)'
  ctx.lineWidth = 2
  ctx.stroke()

  // Gözler.
  for (const side of [-1, 1]) {
    const ex = cx + side * 7
    ctx.fillStyle = skin(0.35)
    ctx.beginPath()
    ctx.arc(ex, 14, 6.5, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.65)'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = irisMid
    ctx.beginPath()
    ctx.arc(ex, 14, 4, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#0a0a0a'
    ctx.beginPath()
    ctx.ellipse(ex, 14, 1.6, 3.4, 0, 0, TAU)
    ctx.fill()
  }

  commit(scene, TEX.cursorOf(color))
}

/**
 * İmleci CSS değeri olarak döner. Sahne `input.setDefaultCursor()` ile uygular;
 * düğmelerin üzerinde Phaser otomatik olarak "pointer"a geçer.
 *
 * Doku burada gerekirse üretiliyor: imleç bölüm temasıyla değişebildiği için
 * çağıranın önce `createAllTextures` çağırmış olmasına güvenmiyoruz.
 */
export function frogCursorCss(scene: Phaser.Scene, color: number = DEFAULT_THEME.frog): string {
  drawCursor(scene, color)
  const tex = scene.textures.get(TEX.cursorOf(color))
  if (!(tex instanceof Phaser.Textures.CanvasTexture)) return 'crosshair'
  return `url(${tex.getCanvas().toDataURL()}) 20 20, crosshair`
}

// ------------------------------------------------------------------ zeminler

/** Küçük, tekrarlanabilir taş grenli desen — büyük yüzeylerde doku verir. */
function stonePattern(ctx: CanvasRenderingContext2D, stone: number): CanvasPattern | null {
  const tile = document.createElement('canvas')
  tile.width = 64
  tile.height = 64
  const t = tile.getContext('2d')
  if (!t) return null

  t.fillStyle = shade(stone, 0)
  t.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 900; i++) {
    const v = Math.random()
    t.fillStyle = v > 0.5 ? `rgba(255,255,255,${v * 0.09})` : `rgba(0,0,0,${(1 - v) * 0.14})`
    t.fillRect(Math.random() * 64, Math.random() * 64, 1.6, 1.6)
  }
  return ctx.createPattern(tile, 'repeat')
}

/**
 * Faint per-level pattern over the floor, so levels sharing a theme still
 * look like different places. Kept at very low alpha: it must never compete
 * with the marbles or the track for contrast.
 */
function drawMotif(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  motif: number,
  tint: number,
): void {
  ctx.save()
  // Draw in CSS pixels so the pattern keeps its size on HiDPI canvases.
  ctx.scale(RS, RS)
  w /= RS
  h /= RS
  const cx = w / 2
  const cy = h * 0.46
  const big = Math.hypot(w, h)
  ctx.strokeStyle = shade(tint, 0.35, 0.07)
  ctx.fillStyle = shade(tint, 0.35, 0.07)
  ctx.lineWidth = 2

  switch (motif) {
    case 0: // concentric rings
      for (let r = 60; r < big; r += 70) {
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.stroke()
      }
      break
    case 1: // diagonal stripes
      ctx.lineWidth = 14
      for (let x = -h; x < w + h; x += 64) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x + h, h)
        ctx.stroke()
      }
      break
    case 2: // dot grid
      for (let y = 20; y < h; y += 44) {
        for (let x = 20 + ((y / 44) % 2) * 22; x < w; x += 44) {
          ctx.beginPath()
          ctx.arc(x, y, 3.2, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      break
    case 3: {
      // hexagon lattice
      const r = 34
      const dx = r * Math.sqrt(3)
      for (let row = 0, y = 0; y < h + r; row++, y += r * 1.5) {
        for (let x = (row % 2) * (dx / 2); x < w + dx; x += dx) {
          ctx.beginPath()
          for (let k = 0; k < 6; k++) {
            const a = Math.PI / 6 + (k * Math.PI) / 3
            const px = x + Math.cos(a) * r
            const py = y + Math.sin(a) * r
            if (k === 0) ctx.moveTo(px, py)
            else ctx.lineTo(px, py)
          }
          ctx.closePath()
          ctx.stroke()
        }
      }
      break
    }
    case 4: // waves
      ctx.lineWidth = 3
      for (let y = 0; y < h + 40; y += 38) {
        ctx.beginPath()
        for (let x = 0; x <= w; x += 8) {
          const py = y + Math.sin(x / 46 + y / 90) * 12
          if (x === 0) ctx.moveTo(x, py)
          else ctx.lineTo(x, py)
        }
        ctx.stroke()
      }
      break
    default: // sun rays
      for (let k = 0; k < 36; k += 2) {
        const a0 = (k * Math.PI) / 18
        const a1 = ((k + 1) * Math.PI) / 18
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx + Math.cos(a0) * big, cy + Math.sin(a0) * big)
        ctx.lineTo(cx + Math.cos(a1) * big, cy + Math.sin(a1) * big)
        ctx.closePath()
        ctx.fill()
      }
  }
  ctx.restore()
}

/**
 * Taş zemin: koyu taban + büyük ölçekli lekelenme + kenarlara doğru koyulaşan
 * vinyet + ince gren. Düz radyal gradyan plastik görünüyordu.
 */
export function drawBackground(
  scene: Phaser.Scene,
  w: number,
  h: number,
  theme: Theme = DEFAULT_THEME,
): void {
  // Anahtarda tema var: bölüm değişince aynı ölçüdeki eski zemin dönmesin.
  const key = `bg_${theme.id}${theme.variant ?? ''}_${Math.round(w)}x${Math.round(h)}`

  if (!scene.textures.exists(key)) {
    const ctx = canvas(scene, key, w, h)
    if (ctx) {
      // Taban. Ara durak iki uçtan türetiliyor — tema başına üçüncü bir renk
      // tanımlamak gerekmesin diye.
      // Per-level themes get a brighter, more colourful floor: the inner glow
      // is pulled towards the theme's light colour. Safe for contrast — the
      // marbles sit in the dark track channel, not on the floor.
      const lift = theme.variant ? 0.3 : 0
      const inner = mix(theme.background.inner, theme.nebula[0] ?? theme.background.inner, lift)
      const outer = mix(
        theme.background.outer,
        theme.nebula[1] ?? theme.background.outer,
        lift * 0.4,
      )
      const base = ctx.createRadialGradient(w / 2, h * 0.44, 40, w / 2, h / 2, Math.max(w, h) * 0.7)
      base.addColorStop(0, shade(inner, 0))
      base.addColorStop(0.45, shade(mix(inner, outer, 0.5), 0))
      base.addColorStop(1, shade(outer, 0))
      ctx.fillStyle = base
      ctx.fillRect(0, 0, w, h)

      // Büyük ölçekli lekelenme: taşın düzensizliği. Açık lekeler temanın
      // nebula renklerinden geliyor, ortamın rengi zemine de sinsin.
      for (let i = 0; i < 46; i++) {
        const bx = Math.random() * w
        const by = Math.random() * h
        const br = (90 + Math.random() * 240) * RS
        const dark = Math.random() > 0.5
        const tint = theme.nebula[i % theme.nebula.length]
        const blob = ctx.createRadialGradient(bx, by, 0, bx, by, br)
        blob.addColorStop(0, dark ? 'rgba(0,0,0,0.14)' : shade(tint, 0, 0.07))
        blob.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = blob
        ctx.fillRect(bx - br, by - br, br * 2, br * 2)
      }

      // İnce gren.
      const pattern = stonePattern(ctx, theme.track.stone)
      if (pattern) {
        ctx.save()
        ctx.globalAlpha = 0.14
        ctx.globalCompositeOperation = 'overlay'
        ctx.fillStyle = pattern
        ctx.fillRect(0, 0, w, h)
        ctx.restore()
      }

      if (theme.motif !== undefined)
        drawMotif(ctx, w, h, theme.motif, theme.nebula[1] ?? theme.accent)

      // Vinyet: gözü ortadaki oyun alanına toplar.
      const vig = ctx.createRadialGradient(
        w / 2,
        h / 2,
        Math.min(w, h) * 0.32,
        w / 2,
        h / 2,
        Math.max(w, h) * 0.72,
      )
      vig.addColorStop(0, 'rgba(0,0,0,0)')
      vig.addColorStop(1, theme.variant ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.72)')
      ctx.fillStyle = vig
      ctx.fillRect(0, 0, w, h)

      commit(scene, key)
    }
  }

  scene.add.image(0, 0, key).setOrigin(0).setDepth(0)
}

/** Yolun parmak izi — doku önbelleğinde iki farklı yolu ayırt etmeye yeter. */
function pathHash(points: Vec2[]): string {
  let acc = points.length
  for (let i = 0; i < points.length; i += 7) {
    acc = (acc * 31 + Math.round(points[i].x * 3 + points[i].y * 7)) % 0x7fffffff
  }
  return acc.toString(36)
}

/**
 * Oyulmuş taş kanal. Graphics ile üst üste çizgi çekmek yerine canvas 2D'ye
 * çiziliyor: gerçek gölge (shadowBlur), taş deseni ve iç gölge kullanılabiliyor.
 * Aradaki kalite farkı büyük.
 */
export function drawTrackTexture(
  scene: Phaser.Scene,
  points: Vec2[],
  channelWidth: number,
  w: number,
  h: number,
  theme: Theme = DEFAULT_THEME,
): string {
  // Anahtar temayı ve yolun kimliğini taşımalı: aynı ölçüdeki iki bölümün
  // yolu farklı, aynı yolun teması farklı olabiliyor. Yol için ucuz bir
  // parmak izi yeterli — birkaç örnek noktanın toplamı.
  const size = `${Math.round(w)}x${Math.round(h)}_${Math.round(channelWidth)}`
  const key = `track_${theme.id}_${size}_${pathHash(points)}`
  const ctx = canvas(scene, key, w, h)
  if (!ctx) return key

  // Height-map lit stone groove (see track3d.ts).
  paintTrack3D(ctx, points, channelWidth, w, h, { ...theme.track, air: theme.nebula[0] ?? theme.track.stone })
  commit(scene, key)
  return key
}

/**
 * Güç topu simgeleri. Topun üzerine binen küçük beyaz semboller —
 * Zuma'daki gibi: bomba (yuvarlak leke), yavaşlatma (duraklat), geri (üçgen),
 * nişan (artı nişangâh).
 */
function drawPowerIcons(scene: Phaser.Scene): void {
  const S = 64
  const draw = (kind: string, paint: (ctx: CanvasRenderingContext2D) => void): void => {
    const ctx = canvas(scene, TEX.power(kind), S, S)
    if (!ctx) return
    // Koyu disk: simge her renkli topun üstünde okunur kalsın.
    ctx.fillStyle = 'rgba(8, 10, 16, 0.62)'
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S * 0.42, 0, TAU)
    ctx.fill()

    ctx.strokeStyle = '#ffffff'
    ctx.fillStyle = '#ffffff'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    paint(ctx)
    commit(scene, TEX.power(kind))
  }

  const c = S / 2

  draw('bomb', (ctx) => {
    ctx.beginPath()
    ctx.arc(c, c + 3, 13, 0, TAU)
    ctx.fill()
    // Fitil.
    ctx.beginPath()
    ctx.moveTo(c + 9, c - 8)
    ctx.quadraticCurveTo(c + 17, c - 18, c + 8, c - 22)
    ctx.stroke()
  })

  draw('slow', (ctx) => {
    ctx.fillRect(c - 12, c - 13, 8, 26)
    ctx.fillRect(c + 4, c - 13, 8, 26)
  })

  draw('backwards', (ctx) => {
    ctx.beginPath()
    ctx.moveTo(c - 13, c)
    ctx.lineTo(c + 9, c - 14)
    ctx.lineTo(c + 9, c + 14)
    ctx.closePath()
    ctx.fill()
  })

  draw('lightning', (ctx) => {
    ctx.beginPath()
    ctx.moveTo(c + 5, c - 22)
    ctx.lineTo(c - 10, c + 3)
    ctx.lineTo(c - 1, c + 3)
    ctx.lineTo(c - 6, c + 22)
    ctx.lineTo(c + 11, c - 5)
    ctx.lineTo(c + 2, c - 5)
    ctx.closePath()
    ctx.fill()
  })

  draw('accuracy', (ctx) => {
    ctx.beginPath()
    ctx.arc(c, c, 12, 0, TAU)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(c, c - 20)
    ctx.lineTo(c, c - 6)
    ctx.moveTo(c, c + 6)
    ctx.lineTo(c, c + 20)
    ctx.moveTo(c - 20, c)
    ctx.lineTo(c - 6, c)
    ctx.moveTo(c + 6, c)
    ctx.lineTo(c + 20, c)
    ctx.stroke()
  })
}

/** Madeni para — zincirin ötesinde belirir, vurulursa bonus puan. */
function drawCoin(scene: Phaser.Scene): void {
  const S = 96
  const ctx = canvas(scene, TEX.coin, S, S)
  if (!ctx) return
  const c = S / 2

  const disc = ctx.createRadialGradient(c - 10, c - 12, 4, c, c, c - 6)
  disc.addColorStop(0, '#fff4b8')
  disc.addColorStop(0.45, '#f5c531')
  disc.addColorStop(0.82, '#c98a12')
  disc.addColorStop(1, '#7d5209')
  ctx.fillStyle = disc
  ctx.beginPath()
  ctx.arc(c, c, c - 6, 0, TAU)
  ctx.fill()

  ctx.strokeStyle = 'rgba(90, 60, 8, 0.85)'
  ctx.lineWidth = 4
  ctx.stroke()

  // İç halka ve kabartma.
  ctx.strokeStyle = 'rgba(255, 240, 180, 0.7)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(c, c, c * 0.6, 0, TAU)
  ctx.stroke()

  ctx.fillStyle = 'rgba(120, 78, 10, 0.8)'
  ctx.font = 'bold 34px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('$', c, c + 2)

  commit(scene, TEX.coin)
}

/**
 * Varsayılan kurbağa (`TEX.frog`) tema ne olursa olsun üretiliyor: HUD'daki
 * can simgeleri ve isim/profil ekranları onu bekliyor. Temanın kurbağası
 * varsa ek olarak çiziliyor; renk aynıysa `canvas()` zaten ikinci kez üretmez.
 */
/** Premium frog texture (idempotent). */
export function createPremiumFrog(scene: Phaser.Scene, id: FrogStyleId): string {
  drawFrog(scene, FROG_STYLES[id].base, FROG_STYLES[id])
  return TEX.premiumFrog(id)
}

/** 💎 Gem icon: a brilliant-cut diamond, top view tilted, cyan→violet. */
function drawGemIcon(scene: Phaser.Scene): void {
  const S = 128
  const ctx = canvas(scene, TEX.gem, S, S)
  if (!ctx) return
  const c = S / 2
  const top = S * 0.22
  const girdle = S * 0.42
  const bottom = S * 0.9
  const w = S * 0.42
  ctx.save()
  ctx.shadowColor = 'rgba(120,220,255,0.9)'
  ctx.shadowBlur = 14
  // Crown (upper part).
  const crown: Array<[number, number, number, number, number, number, string]> = [
    [c - w, girdle, c - w * 0.55, top, c - w * 0.15, girdle, '#7ae6ff'],
    [c - w * 0.55, top, c + w * 0.55, top, c, girdle, '#c9f6ff'],
    [c - w * 0.55, top, c - w * 0.15, girdle, c, girdle, '#a5eeff'],
    [c + w * 0.55, top, c, girdle, c + w * 0.15, girdle, '#8fd8ff'],
    [c + w, girdle, c + w * 0.55, top, c + w * 0.15, girdle, '#5fb6ff'],
  ]
  // Pavilion (lower part).
  const pav: Array<[number, number, number, number, number, number, string]> = [
    [c - w, girdle, c - w * 0.15, girdle, c, bottom, '#4f9dff'],
    [c - w * 0.15, girdle, c + w * 0.15, girdle, c, bottom, '#7f7cff'],
    [c + w * 0.15, girdle, c + w, girdle, c, bottom, '#5a3fd6'],
  ]
  for (const [x1, y1, x2, y2, x3, y3, col] of [...crown, ...pav]) {
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.lineTo(x3, y3)
    ctx.closePath()
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(20,30,80,0.8)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(c - w, girdle)
  ctx.lineTo(c - w * 0.55, top)
  ctx.lineTo(c + w * 0.55, top)
  ctx.lineTo(c + w, girdle)
  ctx.lineTo(c, bottom)
  ctx.closePath()
  ctx.stroke()
  // Sparkle.
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  const sx = c - w * 0.3
  const sy = top + 8
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    const r = i % 2 ? 3 : 13
    ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  commit(scene, TEX.gem)
}

/** Shop preview: three marbles of one premium set in a row. */
export function createMarbleSetPreview(scene: Phaser.Scene, style: string): string {
  const key = `shop_marbles_${style}`
  const size = 96
  const ctx = canvas(scene, key, size * 3, size)
  if (!ctx) return key
  const colors = [BALANCE.colors[0], BALANCE.colors[1], BALANCE.colors[3]]
  colors.forEach((color, i) => {
    ctx.save()
    ctx.translate(i * size, 0)
    if (style === 'classic') paintStaticMarble3D(ctx, size, color, 'none')
    else paintStyledMarble(ctx, size, color, 'none', style as Exclude<MarbleStyleId, 'classic'>)
    ctx.restore()
  })
  commit(scene, key)
  return key
}

export function createAllTextures(scene: Phaser.Scene, theme?: Theme): void {
  createMarble3D(scene)
  for (const color of BALANCE.colors) drawMarble(scene, color)
  drawGlow(scene)
  drawSpark(scene)
  drawRing(scene)
  drawHole(scene)
  drawFrog(scene)
  drawCursor(scene)
  if (theme) {
    drawFrog(scene, theme.frog)
    drawCursor(scene, theme.frog)
  }
  drawPowerIcons(scene)
  drawCoin(scene)
  drawGemIcon(scene)
}
