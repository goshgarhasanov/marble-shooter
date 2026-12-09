import Phaser from 'phaser'
import { BALANCE, LEVEL_COUNT, LEVELS_PER_PAGE, levelSpec, type ThemeId } from '../core'
import { t } from '../i18n'
import { getLevelReached, getLevelStars } from '../profile'
import { layoutOf, onResize, type Layout } from './layout'
import { createAllTextures, drawBackground, frogCursorCss, TEX } from './textures'
import { themeOf } from './theme'
import {
  appear,
  fadeInScene,
  FONT,
  makeButton,
  nebula,
  panelTexture,
  PALETTE,
  reducedMotion,
  transitionTo,
  twinkles,
} from './ui'

/**
 * Bölüm haritası.
 *
 * "Oyna" düğmesi oyuncuyu doğrudan sıradaki bölüme atıyordu; nerede olduğunu,
 * kaç bölüm kaldığını, hangi bölümden kaç yıldız aldığını hiçbir yerde
 * göremiyordu. Portalın kalite şartnamesi de bölüm yapısının GÖRÜNÜR olmasını
 * istiyor: ilerleme kaydediliyor ama gösterilmiyorsa yarım iş.
 *
 * The game has 100 levels (`src/core/levels.ts`), shown ten per page with
 * arrows to move between pages.
 */

/** Kutucuklar arası boşluk (ölçeklenmemiş). */
const TILE_GAP = 12
/** Yıldız satırının kutucuk içindeki payı. */
const STAR_SIZE = 15

const THEME_KEY: Record<ThemeId, Parameters<typeof t>[0]> = {
  temple: 'themeTemple',
  jungle: 'themeJungle',
  ice: 'themeIce',
  volcano: 'themeVolcano',
  dusk: 'themeDusk',
  abyss: 'themeAbyss',
}

/**
 * Yıldız dokusu. Metin karakteri (★) yazı tipine göre bazen kutu olarak
 * çıkıyordu; oyunun geri kalanı gibi bu da çalışma anında çiziliyor.
 */
function starTexture(scene: Phaser.Scene, key: string, size: number, fill: string): void {
  if (scene.textures.exists(key)) return
  const tex = scene.textures.createCanvas(key, size, size)
  if (!tex) return

  const ctx = tex.getContext()
  const c = size / 2
  const outer = size * 0.46
  const inner = outer * 0.46

  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    const x = c + Math.cos(angle) * radius
    const y = c + Math.sin(angle) * radius
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()

  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = 'rgba(6,10,20,0.85)'
  ctx.lineWidth = Math.max(1, size * 0.07)
  ctx.stroke()

  tex.refresh()
}

/** Asma kilit. Kilitli kutucukta rakam yerine bu duruyor. */
function lockTexture(scene: Phaser.Scene, key: string, size: number): void {
  if (scene.textures.exists(key)) return
  const tex = scene.textures.createCanvas(key, size, size)
  if (!tex) return

  const ctx = tex.getContext()
  const w = size * 0.62
  const h = size * 0.5
  const x = (size - w) / 2
  const y = size * 0.44

  // Kanca: gövdenin üstünden çıkan yarım halka.
  ctx.strokeStyle = '#9aa8c4'
  ctx.lineWidth = size * 0.11
  ctx.beginPath()
  ctx.arc(size / 2, y, w * 0.3, Math.PI, 0)
  ctx.stroke()

  ctx.fillStyle = '#c3cee4'
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, size * 0.09)
  ctx.fill()

  // Anahtar deliği — kilidi bir bakışta okunur yapan detay.
  ctx.fillStyle = '#2a3450'
  ctx.beginPath()
  ctx.arc(size / 2, y + h * 0.4, size * 0.07, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillRect(size / 2 - size * 0.03, y + h * 0.4, size * 0.06, h * 0.34)

  tex.refresh()
}

export class LevelSelectScene extends Phaser.Scene {
  /** Görüntülenen tur (0 tabanlı). Turlar arası gezinmede korunur. */
  private lap = 0
  /** Kilitli kutucuğa basınca çıkan açıklama. */
  private hint?: Phaser.GameObjects.Text
  private hintTimer?: Phaser.Time.TimerEvent

  constructor() {
    super('levels')
  }

  init(data: { lap?: number } = {}): void {
    const maxLap = Math.ceil(LEVEL_COUNT / LEVELS_PER_PAGE) - 1
    // Ekrana ilk girişte oyuncunun BULUNDUĞU tur açılır; ok tuşlarıyla
    // gezinirken sahne yeniden kurulduğunda seçilen tur korunur.
    this.lap = Phaser.Math.Clamp(data.lap ?? this.maxLap(), 0, maxLap)
  }

  create(): void {
    const l = layoutOf(this)

    createAllTextures(this)
    drawBackground(this, l.w, l.h)
    nebula(this, l.w, l.h, BALANCE.colors)
    twinkles(this, l.w, l.h, l.isPortrait ? 14 : 20)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const cx = l.w / 2

    const back = makeButton(
      this,
      cx,
      l.h - 46 * l.ui,
      Math.min(l.w * 0.5, 230 * l.ui),
      52 * l.ui,
      t('back'),
      () => transitionTo(this, 'menu'),
      { fontSize: Math.round(20 * l.ui), accent: PALETTE.borderInt },
    )
    back.container.setDepth(10)

    const header = this.buildHeader(l, cx)
    const tiles = this.buildGrid(l, header.bottom, back.container.y - 74 * l.ui)

    // Kilitli kutucuk açıklaması: sabit bir yer tutar, boşken görünmez.
    this.hint = this.add
      .text(cx, back.container.y - 46 * l.ui, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(16 * l.ui)}px`,
        color: PALETTE.muted,
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(10)

    appear(this, header.parts, { delay: 0, step: 50, dy: -18 })
    // Kutucuklar hızlı ve kısa adımlarla düşer: on iki öğe için 70 ms'lik
    // menü temposu ekranı bir saniye boyunca kurulur hâlde bırakıyordu.
    appear(this, tiles, { delay: 140, step: 22, dy: 16, duration: 260 })
    appear(this, [back.container], { delay: 460, dy: 18 })

    onResize(this, () => this.scene.restart({ lap: this.lap }))
  }

  /** Oyuncunun ulaştığı en yüksek tur (0 tabanlı). */
  private maxLap(): number {
    return Math.floor((Math.min(this.reached(), LEVEL_COUNT) - 1) / LEVELS_PER_PAGE)
  }

  /** Açık olan en yüksek bölüm. Profil boşsa 1. bölüm. */
  private reached(): number {
    return Math.max(1, getLevelReached())
  }

  private starsOf(level: number): number {
    return Phaser.Math.Clamp(getLevelStars(level), 0, 3)
  }

  /** Başlık + ilerleme rozetleri + tur okları. Alt kenarını da döndürür. */
  private buildHeader(
    l: Layout,
    cx: number,
  ): { parts: Array<Phaser.GameObjects.Text | Phaser.GameObjects.Container>; bottom: number } {
    const top = l.h * 0.045
    const parts: Array<Phaser.GameObjects.Text | Phaser.GameObjects.Container> = []

    const title = this.add
      .text(cx, top + 22 * l.ui, t('levels'), {
        fontFamily: FONT,
        fontSize: `${Math.round(38 * l.ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#1a1206',
        strokeThickness: 7 * l.ui,
      })
      .setOrigin(0.5)
      .setDepth(10)
    parts.push(title)

    // --- İlerleme özeti ---
    // "Kaç bölüm açıldı" ve "kaç yıldız toplandı" ayrı iki rozet: tek satırda
    // birleştirilince hangi sayının neyi saydığı okunmuyordu.
    // Badges count the whole game: levels cleared out of 100, stars out of 300.
    const cleared = Phaser.Math.Clamp(this.reached() - 1, 0, LEVEL_COUNT)
    let stars = 0
    for (let i = 1; i <= LEVEL_COUNT; i++) stars += this.starsOf(i)

    const rowY = top + 62 * l.ui
    const starKey = `lvl_star_on_${Math.round(20 * l.ui)}`
    starTexture(this, starKey, Math.round(20 * l.ui), PALETTE.gold)

    const levelBadge = this.summaryBadge(
      0,
      0,
      `${cleared}/${LEVEL_COUNT}`,
      null,
      l.ui,
    )
    const starBadge = this.summaryBadge(
      0,
      0,
      `${stars}/${LEVEL_COUNT * 3}`,
      starKey,
      l.ui,
    )

    const gap = 12 * l.ui
    const totalW = levelBadge.width + starBadge.width + gap
    levelBadge.container.setPosition(cx - totalW / 2 + levelBadge.width / 2, rowY)
    starBadge.container.setPosition(cx + totalW / 2 - starBadge.width / 2, rowY)
    parts.push(levelBadge.container, starBadge.container)

    // --- Page navigation ---
    // Every page can be browsed, locked ones included, so the player can see
    // how far the hundred levels go.
    const maxLap = Math.ceil(LEVEL_COUNT / LEVELS_PER_PAGE) - 1
    {
      const first = this.lap * LEVELS_PER_PAGE + 1
      const last = Math.min(first + LEVELS_PER_PAGE - 1, LEVEL_COUNT)
      const badge = this.add
        .text(cx, rowY + 34 * l.ui, `${first} – ${last}`, {
          fontFamily: FONT,
          fontSize: `${Math.round(17 * l.ui)}px`,
          fontStyle: 'bold',
          color: PALETTE.text,
        })
        .setOrigin(0.5)
        .setDepth(10)
      parts.push(badge)

      const arrowX = Math.min(badge.width / 2 + 28 * l.ui, l.w * 0.3)
      parts.push(
        this.lapArrow(cx - arrowX, badge.y, '<', l.ui, this.lap > 0, () =>
          this.scene.restart({ lap: this.lap - 1 }),
        ),
        this.lapArrow(cx + arrowX, badge.y, '>', l.ui, this.lap < maxLap, () =>
          this.scene.restart({ lap: this.lap + 1 }),
        ),
      )

      return { parts, bottom: badge.y + 22 * l.ui }
    }
  }

  /** "7/12" gibi tek bakışta okunan rozet; istenirse başında bir simge. */
  private summaryBadge(
    x: number,
    y: number,
    value: string,
    iconKey: string | null,
    ui: number,
  ): { container: Phaser.GameObjects.Container; width: number } {
    const text = this.add
      .text(0, 0, value, {
        fontFamily: FONT,
        fontSize: `${Math.round(20 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
      })
      .setOrigin(0, 0.5)

    const iconW = iconKey ? 24 * ui : 0
    const padX = 16 * ui
    const w = Math.round(text.width + iconW + padX * 2)
    const h = Math.round(34 * ui)

    const key = `lvl_sum_${w}x${h}`
    panelTexture(this, key, w, h, PALETTE.goldInt, { radius: Math.round(10 * ui), alpha: 0.9 })

    const bg = this.add.image(0, 0, key)
    const children: Phaser.GameObjects.GameObject[] = [bg]

    let cursor = -w / 2 + padX
    if (iconKey) {
      children.push(
        this.add.image(cursor + 10 * ui, 0, iconKey).setDisplaySize(19 * ui, 19 * ui),
      )
      cursor += iconW
    }
    text.setPosition(cursor, 0)
    children.push(text)

    return { container: this.add.container(x, y, children).setDepth(10), width: w }
  }

  /** Tur değiştirme oku. Sınırdaysa sönük ve tıklanamaz. */
  private lapArrow(
    x: number,
    y: number,
    glyph: string,
    ui: number,
    enabled: boolean,
    onClick: () => void,
  ): Phaser.GameObjects.Container {
    const size = Math.round(34 * ui)
    const key = `lvl_arrow_${size}`
    panelTexture(this, key, size, size, PALETTE.borderInt, { radius: Math.round(9 * ui) })

    const bg = this.add.image(0, 0, key)
    const text = this.add
      .text(0, -1, glyph, {
        fontFamily: FONT,
        fontSize: `${Math.round(20 * ui)}px`,
        fontStyle: 'bold',
        color: enabled ? PALETTE.text : PALETTE.dim,
      })
      .setOrigin(0.5)

    const container = this.add.container(x, y, [bg, text]).setDepth(10)
    container.setAlpha(enabled ? 1 : 0.4)
    if (!enabled) return container

    const zone = this.add.zone(0, 0, size + 10, size + 10).setInteractive({ useHandCursor: true })
    container.add(zone)
    zone.on('pointerover', () => text.setColor(PALETTE.gold))
    zone.on('pointerout', () => text.setColor(PALETTE.text))
    zone.on('pointerdown', () => onClick())

    return container
  }

  /** Lays out one page of level tiles. */
  private buildGrid(l: Layout, top: number, bottom: number): Phaser.GameObjects.Container[] {
    const cols = l.isPortrait || l.w < 720 ? 3 : 4
    const count = Math.min(LEVELS_PER_PAGE, LEVEL_COUNT - this.lap * LEVELS_PER_PAGE)
    const rows = Math.ceil(LEVELS_PER_PAGE / cols)

    const gap = TILE_GAP * l.ui
    const availW = Math.min(l.w * 0.94, 760 * l.ui)
    const availH = bottom - top

    // Kutucuk kare yerine hafif dikey: rakam, tema adı ve yıldız satırı alt
    // alta giriyor. Genişlik ve yükseklikten hangisi darsa o belirliyor.
    const tw = (availW - gap * (cols - 1)) / cols
    const th = Math.min((availH - gap * (rows - 1)) / rows, tw * 1.18)

    const gridW = tw * cols + gap * (cols - 1)
    const gridH = th * rows + gap * (rows - 1)
    const startX = l.w / 2 - gridW / 2 + tw / 2
    const startY = top + Math.max(0, (availH - gridH) / 2) + th / 2

    const tiles: Phaser.GameObjects.Container[] = []
    for (let i = 0; i < count; i++) {
      const col = i % cols
      const row = Math.floor(i / cols)
      tiles.push(
        this.buildTile(
          this.lap * LEVELS_PER_PAGE + i + 1,
          startX + col * (tw + gap),
          startY + row * (th + gap),
          tw,
          th,
          l.ui,
        ),
      )
    }
    return tiles
  }

  /** Tek bölüm kutucuğu: numara, tema, yıldızlar, kilit. */
  private buildTile(
    level: number,
    x: number,
    y: number,
    w: number,
    h: number,
    ui: number,
  ): Phaser.GameObjects.Container {
    const spec = levelSpec(level)
    const theme = themeOf(spec.theme)
    const locked = level > this.reached()
    const stars = locked ? 0 : this.starsOf(level)

    // Kilitli kutucuk temanın rengini almıyor: açık bölümler renkleriyle
    // birbirinden ayrılırken kilitliler tek tip gri bir duvar olarak okunmalı.
    const accent = locked ? PALETTE.borderInt : theme.accent
    const key = `lvl_tile_${Math.round(w)}x${Math.round(h)}_${accent.toString(16)}`
    panelTexture(this, key, w, h, accent, { radius: Math.round(14 * ui) })

    const bg = this.add.image(0, 0, key)
    // Kilitli zemin bir ton daha karanlık: on iki kutucuk arasında AÇIK
    // olanlar öne çıkmalı. (Container alfası KULLANILMIYOR — giriş animasyonu
    // alfayı 1'e çekiyor ve sönüklüğü geri alıyordu.)
    if (locked) bg.setTint(0x8f9ab2)
    const children: Phaser.GameObjects.GameObject[] = [bg]

    // Açık kutucukta temanın rengi zeminde de hissedilsin — sadece kenar
    // çizgisi renkliyse ızgara uzaktan tek renk görünüyordu.
    if (!locked) {
      children.push(
        this.add
          .image(0, -h * 0.06, TEX.glow)
          .setDisplaySize(w * 0.9, h * 0.7)
          .setTint(theme.accent)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(0.1),
      )
    }

    // Numara kilitli kutucukta da duruyor: "hangi bölüm kilitli" sorusunun
    // cevabı kilit simgesinde yok. Kilit, numaranın üstüne binmeyecek şekilde
    // köşede küçük bir rozet olarak oturuyor.
    children.push(
      this.add
        .text(0, -h * 0.14, `${level}`, {
          fontFamily: FONT,
          fontSize: `${Math.round(Math.min(w, h) * 0.4)}px`,
          fontStyle: 'bold',
          color: locked ? PALETTE.dim : PALETTE.text,
          stroke: '#0a0f1c',
          strokeThickness: 4,
        })
        .setOrigin(0.5),
    )

    if (locked) {
      const lockSize = Math.round(Math.min(w, h) * 0.26)
      const lockKey = `lvl_lock_${lockSize}`
      lockTexture(this, lockKey, lockSize)
      children.push(
        this.add.image(w / 2 - lockSize * 0.6, -h / 2 + lockSize * 0.62, lockKey).setAlpha(0.9),
      )
    }

    // Tema adı: bölümün numarası değil, NEREYE gidildiği merak uyandırır.
    const name = this.add
      .text(0, h * 0.16, t(THEME_KEY[spec.theme]), {
        fontFamily: FONT,
        fontSize: `${Math.round(Math.max(11, w * 0.11))}px`,
        color: locked ? PALETTE.dim : PALETTE.muted,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
    // Uzun çeviriler ("ALACAKARANLIK") kutucuktan taşıyordu; kırpmaktansa küçült.
    if (name.width > w - 12) name.setScale((w - 12) / name.width)
    children.push(name)

    // --- Yıldız satırı ---
    const ss = Math.max(11, Math.round(STAR_SIZE * ui))
    const onKey = `lvl_star_on_${ss}`
    const offKey = `lvl_star_off_${ss}`
    starTexture(this, onKey, ss, PALETTE.gold)
    starTexture(this, offKey, ss, 'rgba(255,255,255,0.16)')

    const starGap = ss * 1.15
    for (let i = 0; i < 3; i++) {
      const star = this.add
        .image((i - 1) * starGap, h * 0.35, i < stars ? onKey : offKey)
        .setDisplaySize(ss, ss)
      children.push(star)

      // Kazanılmış yıldızlar sırayla "basılır": ilerleme ödül gibi görünsün.
      if (i < stars && !reducedMotion()) {
        star.setScale(0)
        this.tweens.add({
          targets: star,
          scale: 1,
          duration: 260,
          delay: 320 + level * 18 + i * 90,
          ease: 'Back.easeOut',
        })
      }
    }

    const container = this.add.container(x, y, children).setDepth(10)

    // Girdi ayrı bir Zone'da: ölçeklenen container'ın isabet testi bozuluyor
    // (bkz. ui.ts/makeButton).
    const zone = this.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true })
    container.add(zone)

    const visual = children.filter(
      (c): c is Phaser.GameObjects.Image | Phaser.GameObjects.Text =>
        c instanceof Phaser.GameObjects.Image || c instanceof Phaser.GameObjects.Text,
    )

    zone.on('pointerover', () => {
      this.tweens.add({ targets: visual, scale: 1.05, duration: 130, ease: 'Back.easeOut' })
      if (!locked) bg.setTint(0xffffff)
    })
    zone.on('pointerout', () => {
      this.tweens.add({ targets: visual, scale: 1, duration: 140 })
      if (!locked) bg.clearTint()
    })
    zone.on('pointerdown', () => {
      if (locked) {
        this.rejectLocked(container)
        return
      }
      transitionTo(this, 'game', { fresh: true, level })
    })

    return container
  }

  /** Kilitli kutucuk: sarsıl ve NEDEN kilitli olduğunu söyle. */
  private rejectLocked(tile: Phaser.GameObjects.Container): void {
    const hint = this.hint
    if (hint) {
      hint.setText(t('levelLocked'))
      this.tweens.killTweensOf(hint)
      this.tweens.add({ targets: hint, alpha: 1, duration: 120 })
      this.hintTimer?.remove()
      this.hintTimer = this.time.delayedCall(2200, () => {
        this.tweens.add({ targets: hint, alpha: 0, duration: 260 })
      })
    }

    if (reducedMotion()) return
    const x0 = tile.x
    this.tweens.killTweensOf(tile)
    this.tweens.add({
      targets: tile,
      x: { from: x0 - 7, to: x0 + 7 },
      duration: 55,
      yoyo: true,
      repeat: 2,
      ease: 'Sine.easeInOut',
      onComplete: () => tile.setX(x0),
    })
  }
}
