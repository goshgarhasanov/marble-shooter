import Phaser from 'phaser'
import {
  BALANCE,
  LEVEL_COUNT,
  LEVELS_PER_PAGE,
  chapterComplete,
  chapterLevels,
  fragmentsOf,
  GREAT_TABLET,
  greatTabletPieces,
  itemById,
  levelSpec,
  upcomingNovelties,
} from '../core'
import { t } from '../i18n'
import { chapterName, chapterSecret, mechanicName, tv } from '../i18n/variety'
import { showStory } from './StoryPanels'
import * as net from '../net/server'
import { getLevelReached, getLevelStars, isChestOpened, openChapterChest } from '../profile'
import { MECHANIC_COLOR, chestTexture, mechanicIcon } from './mechanicArt'
import { layoutOf, onResize, type Layout } from './layout'
import { createAllTextures, drawBackground, frogCursorCss, TEX } from './textures'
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
 * World map: ten chapters of the tomb, one per page.
 *
 * Each page is a winding trail of ten level nodes ending at the chapter
 * chest. Nodes show their mechanic (icon), boss levels are larger, cleared
 * nodes carry their stars and the trail is gilded up to the player. Above
 * the trail: the chapter's name, its star count and the hieroglyph tablet,
 * one fragment per cleared level — a complete tablet reveals its line and
 * unseals the chest (rewards mirrored on the server).
 *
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

/** Star size under a map node (unscaled). */
const STAR_SIZE = 13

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
  /** Görüntülenen kısım (0 tabanlı). Kısımlar arası gezinmede korunur. */
  private lap = 0
  /** Kilitli kutucuğa basınca çıkan açıklama. */
  private hint?: Phaser.GameObjects.Text
  private hintTimer?: Phaser.Time.TimerEvent

  constructor() {
    super('levels')
  }

  init(data: { lap?: number } = {}): void {
    const maxLap = Math.ceil(LEVEL_COUNT / LEVELS_PER_PAGE) - 1
    // Ekrana ilk girişte oyuncunun BULUNDUĞU kısım açılır — ya da açılmayı
    // bekleyen bir sandık varsa onun kısmı.
    this.lap = Phaser.Math.Clamp(data.lap ?? this.defaultLap(), 0, maxLap)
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
      l.h - 40 * l.ui,
      Math.min(l.w * 0.5, 230 * l.ui),
      48 * l.ui,
      t('back'),
      () => transitionTo(this, 'menu'),
      { fontSize: Math.round(20 * l.ui), accent: PALETTE.borderInt },
    )
    back.container.setDepth(10)

    const header = this.buildHeader(l, cx)
    const nodes = this.buildMap(l, header.bottom, back.container.y - 40 * l.ui)

    this.hint = this.add
      .text(cx, back.container.y - 38 * l.ui, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(16 * l.ui)}px`,
        color: PALETTE.muted,
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(12)

    appear(this, header.parts, { delay: 0, step: 50, dy: -18 })
    appear(this, nodes, { delay: 140, step: 30, dy: 16, duration: 260 })
    appear(this, [back.container], { delay: 460, dy: 18 })

    onResize(this, () => this.scene.restart({ lap: this.lap }))
  }

  /** The chapter to open on: an unopened chest first, else where the player is. */
  private defaultLap(): number {
    const reached = this.reached()
    for (let c = 1; c <= 10; c++) if (chapterComplete(c, reached) && !isChestOpened(c)) return c - 1
    return this.maxLap()
  }

  /** Oyuncunun ulaştığı en yüksek kısım (0 tabanlı). */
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

  /** Chapter title, progress badges, page arrows and the tablet. */
  private buildHeader(
    l: Layout,
    cx: number,
  ): { parts: Array<Phaser.GameObjects.Text | Phaser.GameObjects.Container | Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle | Phaser.GameObjects.Arc>; bottom: number } {
    const top = l.h * 0.035
    const ui = l.ui
    const chapter = this.lap + 1
    const parts: Array<Phaser.GameObjects.Text | Phaser.GameObjects.Container | Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle | Phaser.GameObjects.Arc> = []
    const reached = this.reached()
    const unlocked = reached >= chapterLevels(chapter).first
    const playerChapter = Math.floor((Math.min(reached, LEVEL_COUNT) - 1) / LEVELS_PER_PAGE) + 1
    // The next chapter shows its name as a silhouette; beyond it, sealed stone.
    const isNext = !unlocked && chapter === playerChapter + 1

    const kicker = this.add
      .text(cx, top + 12 * ui, tv('chapterN', { n: chapter }), {
        fontFamily: FONT,
        fontSize: `${Math.round(16 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.muted,
      })
      .setOrigin(0.5)
      .setDepth(10)
    const title = this.add
      .text(cx, top + 40 * ui, unlocked || isNext ? chapterName(chapter).toUpperCase() : tv('lockedChapter').toUpperCase(), {
        fontFamily: FONT,
        fontSize: `${Math.round(30 * ui)}px`,
        fontStyle: 'bold',
        color: unlocked ? PALETTE.gold : isNext ? '#4a5470' : PALETTE.dim,
        stroke: '#1a1206',
        strokeThickness: 7 * ui,
      })
      .setOrigin(0.5)
      .setDepth(10)
    if (title.width > l.w * 0.7) title.setScale((l.w * 0.7) / title.width)
    parts.push(kicker, title)

    // Page arrows beside the title.
    const maxLap = Math.ceil(LEVEL_COUNT / LEVELS_PER_PAGE) - 1
    const arrowX = Math.min(l.w * 0.42, Math.max(title.displayWidth / 2 + 40 * ui, 150 * ui))
    parts.push(
      this.lapArrow(cx - arrowX, title.y, '<', ui, this.lap > 0, () => this.scene.restart({ lap: this.lap - 1 })),
      this.lapArrow(cx + arrowX, title.y, '>', ui, this.lap < maxLap, () => this.scene.restart({ lap: this.lap + 1 })),
    )

    // Badges: this chapter's stars, and the whole game's progress.
    const { first, last } = chapterLevels(chapter)
    let chapterStars = 0
    for (let i = first; i <= last; i++) chapterStars += this.starsOf(i)
    let stars = 0
    for (let i = 1; i <= LEVEL_COUNT; i++) stars += this.starsOf(i)
    const cleared = Phaser.Math.Clamp(reached - 1, 0, LEVEL_COUNT)

    const rowY = top + 74 * ui
    const starKey = `lvl_star_on_${Math.round(18 * ui)}`
    starTexture(this, starKey, Math.round(18 * ui), PALETTE.gold)
    const b1 = this.summaryBadge(0, 0, `${chapterStars}/30`, starKey, ui)
    const b2 = this.summaryBadge(0, 0, `${cleared}/${LEVEL_COUNT}  ·  ★ ${stars}/${LEVEL_COUNT * 3}`, null, ui)
    const gap = 10 * ui
    const totalW = b1.width + b2.width + gap
    b1.container.setPosition(cx - totalW / 2 + b1.width / 2, rowY)
    b2.container.setPosition(cx + totalW / 2 - b2.width / 2, rowY)
    parts.push(b1.container, b2.container)

    // Hieroglyph tablet: one fragment per cleared level of this chapter.
    const found = fragmentsOf(chapter, reached)
    const segW = Math.min(26 * ui, (l.w * 0.7) / 12)
    const segGap = 4 * ui
    const tabW = segW * 10 + segGap * 9
    const tabY = rowY + 32 * ui
    for (let i = 0; i < 10; i++) {
      const r = this.add
        .rectangle(cx - tabW / 2 + i * (segW + segGap), tabY, segW, 14 * ui, i < found ? 0xf5c531 : 0x2f3d59)
        .setOrigin(0, 0.5)
        .setStrokeStyle(1, 0x000000, 0.7)
        .setDepth(10)
      parts.push(r)
    }
    const line = this.add
      .text(
        cx,
        tabY + 14 * ui,
        found >= 10
          ? `“${chapterSecret(chapter)}”`
          : unlocked
            ? `${tv('fragment', { n: found })}  ·  ???`
            : tv('breakSeal', { n: chapter - 1 }),
        {
        fontFamily: FONT,
        fontSize: `${Math.round(14 * ui)}px`,
        fontStyle: found >= 10 ? 'italic' : 'bold',
        color: found >= 10 ? '#ffe7a8' : PALETTE.muted,
        align: 'center',
        wordWrap: { width: Math.min(l.w * 0.9, 640 * ui) },
      })
      .setOrigin(0.5, 0)
      .setDepth(10)
    parts.push(line)

    // Replay the chapter's story beat once its tablet is complete.
    if (found >= 10) {
      const story = this.add
        .text(cx + Math.min(l.w * 0.45, line.width / 2 + 50 * ui), line.y + line.height / 2, `📜 ${tv('story')}`, {
          fontFamily: FONT,
          fontSize: `${Math.round(14 * ui)}px`,
          fontStyle: 'bold',
          color: '#2b1a08',
          backgroundColor: '#e8d5a3',
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5)
        .setDepth(11)
        .setInteractive({ useHandCursor: true })
      story.on('pointerdown', () => showStory(this, l, chapter, () => undefined))
      parts.push(story)
    }

    // Chapter strip: all ten chapters at a glance. Done = gold, current =
    // lit, next = dark silhouette, beyond = sealed stone (no name).
    const stripY = line.y + line.height + 18 * ui
    const r = 9 * ui
    const stripW = 10 * r * 2 + 9 * 8 * ui
    for (let c = 1; c <= 10; c++) {
      const done = chapterComplete(c, reached)
      const cur = c === playerChapter && !done
      const next = c === playerChapter + 1
      const x = cx - stripW / 2 + r + (c - 1) * (r * 2 + 8 * ui)
      const dot = this.add
        .circle(x, stripY, c === chapter ? r * 1.25 : r, done ? 0xf5c531 : cur ? 0x30a46c : next ? 0x1c2233 : 0x3a3f4a)
        .setStrokeStyle(2, c === chapter ? 0xffffff : 0x000000, 0.8)
        .setDepth(10)
        .setInteractive({ useHandCursor: true })
      dot.on('pointerdown', () => this.scene.restart({ lap: c - 1 }))
      parts.push(dot)
    }
    const great = this.add
      .text(cx + stripW / 2 + 14 * ui, stripY, tv('greatTablet', { n: greatTabletPieces(reached), m: GREAT_TABLET }), {
        fontFamily: FONT,
        fontSize: `${Math.round(13 * ui)}px`,
        fontStyle: 'bold',
        color: '#ffd27a',
      })
      .setOrigin(0, 0.5)
      .setDepth(10)
    if (great.x + great.width > l.w - 6) great.setOrigin(0.5, 0).setPosition(cx, stripY + r + 4 * ui)
    parts.push(great)

    return { parts, bottom: Math.max(stripY + r, great.y + (great.originY === 0 ? great.height : great.height / 2)) + 8 * ui }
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
        fontSize: `${Math.round(17 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
      })
      .setOrigin(0, 0.5)

    const iconW = iconKey ? 22 * ui : 0
    const padX = 14 * ui
    const w = Math.round(text.width + iconW + padX * 2)
    const h = Math.round(30 * ui)

    const key = `lvl_sum_${w}x${h}`
    panelTexture(this, key, w, h, PALETTE.goldInt, { radius: Math.round(10 * ui), alpha: 0.9 })

    const bg = this.add.image(0, 0, key)
    const children: Phaser.GameObjects.GameObject[] = [bg]

    let cursor = -w / 2 + padX
    if (iconKey) {
      children.push(this.add.image(cursor + 9 * ui, 0, iconKey).setDisplaySize(17 * ui, 17 * ui))
      cursor += iconW
    }
    text.setPosition(cursor, 0)
    children.push(text)

    return { container: this.add.container(x, y, children).setDepth(10), width: w }
  }

  /** Kısım değiştirme oku. Sınırdaysa sönük ve tıklanamaz. */
  private lapArrow(
    x: number,
    y: number,
    glyph: string,
    ui: number,
    enabled: boolean,
    onClick: () => void,
  ): Phaser.GameObjects.Container {
    const size = Math.round(38 * ui)
    const key = `lvl_arrow_${size}`
    panelTexture(this, key, size, size, PALETTE.borderInt, { radius: Math.round(9 * ui) })

    const bg = this.add.image(0, 0, key)
    const text = this.add
      .text(0, -1, glyph, {
        fontFamily: FONT,
        fontSize: `${Math.round(22 * ui)}px`,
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

  /**
   * The chapter trail: ten nodes on a winding path, then the chest.
   * Landscape winds left→right, portrait top→bottom.
   */
  private buildMap(l: Layout, top: number, bottom: number): Array<Phaser.GameObjects.Container | Phaser.GameObjects.Graphics> {
    const ui = l.ui
    const chapter = this.lap + 1
    const { first } = chapterLevels(chapter)
    const reached = this.reached()
    const W = Math.min(l.w * 0.9, 980 * ui)
    const H = Math.max(120 * ui, bottom - top)
    const cx = l.w / 2
    const cy = top + H / 2
    const portrait = l.isPortrait || W < H

    // Node positions along a sine trail (11 stops: ten levels + the chest).
    const stops: Array<{ x: number; y: number }> = []
    for (let i = 0; i <= 10; i++) {
      const t = i / 10
      if (portrait) {
        const y = top + H * 0.06 + t * H * 0.86
        stops.push({ x: cx + Math.sin(t * Math.PI * 2.5) * W * 0.3, y })
      } else {
        const x = cx - W / 2 + W * 0.05 + t * W * 0.9
        stops.push({ x, y: cy + Math.sin(t * Math.PI * 2.5 + 0.4) * H * 0.3 })
      }
    }
    const step = Math.hypot(stops[1].x - stops[0].x, stops[1].y - stops[0].y)
    const node = Phaser.Math.Clamp(step * 0.62, 34 * ui, 78 * ui)

    // Trail: gold where the player has been, dotted grey ahead.
    const trail = this.add.graphics().setDepth(9)
    for (let i = 0; i < 10; i++) {
      const a = stops[i]
      const b = stops[i + 1]
      const done = first + i < reached
      const dots = Math.max(3, Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / (9 * ui)))
      trail.fillStyle(done ? 0xf5c531 : 0x6a7ea6, done ? 0.95 : 0.5)
      for (let k = 1; k < dots; k++) {
        const f = k / dots
        trail.fillCircle(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, (done ? 3.2 : 2.4) * ui)
      }
    }

    const out: Array<Phaser.GameObjects.Container | Phaser.GameObjects.Graphics> = [trail]
    for (let i = 0; i < 10; i++) out.push(this.buildNode(first + i, stops[i].x, stops[i].y, node, ui))
    out.push(this.buildChest(chapter, stops[10].x, stops[10].y, node * 1.25, ui))
    return out
  }

  /** One level node: number, mechanic badge, stars, lock, frog marker. */
  private buildNode(level: number, x: number, y: number, size: number, ui: number): Phaser.GameObjects.Container {
    const spec = levelSpec(level)
    const reached = this.reached()
    const locked = level > reached
    const current = level === Math.min(reached, LEVEL_COUNT)
    const boss = spec.rules.bossHp > 0
    const d = boss ? size * 1.22 : size
    const stars = locked ? 0 : this.starsOf(level)
    const main = spec.mechanics[0]
    const accent = locked ? PALETTE.borderInt : boss ? 0xe5484d : main ? MECHANIC_COLOR[main] : PALETTE.goldInt

    const children: Phaser.GameObjects.GameObject[] = []
    const disc = this.add.circle(0, 0, d / 2, locked ? 0x1c2436 : 0x162038, 0.95).setStrokeStyle(Math.max(2, 3 * ui), accent, locked ? 0.6 : 1)
    children.push(disc)
    if (!locked) {
      children.push(this.add.circle(0, 0, d * 0.38, accent, 0.16))
    }
    const label = this.add
      .text(0, 0, `${level}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(d * 0.36)}px`,
        fontStyle: 'bold',
        color: locked ? PALETTE.dim : PALETTE.text,
        stroke: '#0a0f1c',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
    children.push(label)

    // F2: ahead of the player only the next two novelties are marked, with
    // a "?" — something new waits there, not what. Played levels show
    // their mechanics openly.
    const teased = locked && upcomingNovelties(reached, 2).includes(level)
    if (teased) {
      children.push(this.add.circle(d * 0.36, -d * 0.36, d * 0.22, 0xf5d90a).setStrokeStyle(2, 0x000000, 0.8))
      children.push(
        this.add
          .text(d * 0.36, -d * 0.36, '?', { fontFamily: FONT, fontSize: `${Math.round(d * 0.3)}px`, fontStyle: 'bold', color: '#0b0f1a' })
          .setOrigin(0.5),
      )
    }
    if (main && !locked) {
      const iconD = d * (boss ? 0.5 : 0.44)
      const icon = this.add.image(d * 0.36, -d * 0.36, mechanicIcon(this, boss ? 'boss' : main, 64)).setDisplaySize(iconD, iconD)
      children.push(icon)
      if (spec.intro) {
        children.push(
          this.add
            .text(-d * 0.42, -d * 0.48, tv('newMechanic'), {
              fontFamily: FONT,
              fontSize: `${Math.round(11 * ui)}px`,
              fontStyle: 'bold',
              color: '#0b0f1a',
              backgroundColor: '#f5d90a',
              padding: { x: 3, y: 1 },
            })
            .setOrigin(0.5),
        )
      }
    }
    if (locked) {
      const lockSize = Math.round(d * 0.3)
      const lockKey = `lvl_lock_${lockSize}`
      lockTexture(this, lockKey, lockSize)
      children.push(this.add.image(-d * 0.34, d * 0.32, lockKey).setAlpha(0.85))
    }

    // Stars under the node.
    const ss = Math.max(10, Math.round(STAR_SIZE * ui))
    const onKey = `lvl_star_on_${ss}`
    const offKey = `lvl_star_off_${ss}`
    starTexture(this, onKey, ss, PALETTE.gold)
    starTexture(this, offKey, ss, 'rgba(255,255,255,0.16)')
    if (!locked) {
      for (let i = 0; i < 3; i++) {
        const star = this.add.image((i - 1) * ss * 1.1, d / 2 + ss * 0.55, i < stars ? onKey : offKey).setDisplaySize(ss, ss)
        children.push(star)
        if (i < stars && !reducedMotion()) {
          star.setScale(0)
          this.tweens.add({ targets: star, scale: ss / star.width, duration: 240, delay: 300 + (level % 10) * 40 + i * 80, ease: 'Back.easeOut' })
        }
      }
    }

    // The player's frog waits on the current node.
    if (current) {
      const marker = this.add.image(0, -d * 0.78, TEX.frog).setDisplaySize(d * 0.62, d * 0.62)
      children.push(marker)
      if (!reducedMotion()) {
        this.tweens.add({ targets: marker, y: marker.y - 6 * ui, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
        const ring = this.add.circle(0, 0, d / 2, accent, 0).setStrokeStyle(3 * ui, accent, 0.9)
        children.push(ring)
        this.tweens.add({ targets: ring, scale: 1.35, alpha: 0, duration: 1100, repeat: -1 })
      }
    }

    const container = this.add.container(x, y, children).setDepth(10)
    const zone = this.add.zone(0, 0, d * 1.1, d * 1.1).setInteractive({ useHandCursor: true })
    container.add(zone)
    zone.on('pointerover', () => {
      this.tweens.add({ targets: container, scale: 1.08, duration: 120, ease: 'Back.easeOut' })
      if (!locked && spec.mechanics.length) this.say(spec.mechanics.map(mechanicName).join(' + '))
      else if (teased) this.say(tv('somethingNew'))
    })
    zone.on('pointerout', () => this.tweens.add({ targets: container, scale: 1, duration: 130 }))
    zone.on('pointerdown', () => {
      if (locked) {
        this.rejectLocked(container, t('levelLocked'))
        return
      }
      transitionTo(this, 'game', { fresh: true, level })
    })
    return container
  }

  /** The chapter chest: sealed, ready (shakes, OPEN), or opened. */
  private buildChest(chapter: number, x: number, y: number, size: number, ui: number): Phaser.GameObjects.Container {
    const ready = chapterComplete(chapter, this.reached())
    const opened = isChestOpened(chapter)
    const img = this.add.image(0, 0, chestTexture(this, opened)).setDisplaySize(size, size)
    const children: Phaser.GameObjects.GameObject[] = []
    if (ready && !opened) {
      const glow = this.add.image(0, 0, TEX.glow).setDisplaySize(size * 2, size * 2).setTint(0xf5c531).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.5)
      children.push(glow)
      if (!reducedMotion()) this.tweens.add({ targets: glow, alpha: 0.2, duration: 700, yoyo: true, repeat: -1 })
    }
    children.push(img)
    if (!ready) img.setTint(0x6a6a7a)
    const caption = this.add
      .text(0, size * 0.62, ready ? (opened ? tv('chestOpened') : tv('openChest')) : '?', {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        fontStyle: 'bold',
        color: ready && !opened ? '#0b0f1a' : PALETTE.muted,
        backgroundColor: ready && !opened ? '#f5d90a' : undefined,
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5, 0)
    children.push(caption)
    const container = this.add.container(x, y, children).setDepth(10)
    if (ready && !opened && !reducedMotion()) {
      this.tweens.add({ targets: img, angle: { from: -7, to: 7 }, duration: 140, yoyo: true, repeat: -1, repeatDelay: 1100 })
    }
    const zone = this.add.zone(0, 0, size * 1.2, size * 1.4).setInteractive({ useHandCursor: true })
    container.add(zone)
    zone.on('pointerdown', () => {
      if (!ready) return this.rejectLocked(container, tv('chestSealed'))
      if (opened) return
      const got = openChapterChest(chapter)
      if (!got) return
      net.claimChest(chapter)
      this.showTreasure(got)
    })
    return container
  }

  /** Reward reveal: the chest's hidden contents, then the page refreshes. */
  private showTreasure(got: { coins: number; gems: number; itemGranted?: string }): void {
    const l = layoutOf(this)
    const ui = l.ui
    const cx = l.w / 2
    const cy = l.h / 2
    const w = Math.min(l.w * 0.8, 420 * ui)
    const h = 250 * ui
    const key = `treasure_${Math.round(w)}x${Math.round(h)}`
    panelTexture(this, key, w, h, 0xf5c531, { radius: Math.round(20 * ui) })
    const dim = this.add.rectangle(0, 0, l.w, l.h, 0x05070d, 0.75).setOrigin(0).setInteractive()
    const panel = this.add.image(cx, cy, key)
    const chest = this.add.image(cx, cy - h * 0.25, chestTexture(this, true)).setDisplaySize(90 * ui, 90 * ui)
    const title = this.add
      .text(cx, cy - h * 0.02, tv('treasure'), { fontFamily: FONT, fontSize: `${Math.round(30 * ui)}px`, fontStyle: 'bold', color: PALETTE.gold, stroke: '#000', strokeThickness: 6 })
      .setOrigin(0.5)
    const item = got.itemGranted ? itemById(got.itemGranted) : undefined
    const lines = [`+${got.coins} 🪙`, `+${got.gems} 💎`]
    if (item) lines.push(`★ ${t(item.nameKey as Parameters<typeof t>[0]) ?? item.id}`)
    const body = this.add
      .text(cx, cy + h * 0.16, lines.join('    '), { fontFamily: FONT, fontSize: `${Math.round(20 * ui)}px`, fontStyle: 'bold', color: '#ffffff', align: 'center', wordWrap: { width: w * 0.9 } })
      .setOrigin(0.5)
    const root = this.add.container(0, 0, [dim, panel, chest, title, body]).setDepth(40)
    if (!reducedMotion()) {
      chest.setScale(0.2)
      this.tweens.add({ targets: chest, scale: (90 * ui) / chest.width, duration: 520, ease: 'Back.easeOut' })
      title.setScale(0.5)
      this.tweens.add({ targets: title, scale: 1, duration: 420, delay: 200, ease: 'Back.easeOut' })
    }
    dim.once('pointerdown', () => {
      root.destroy()
      this.scene.restart({ lap: this.lap })
    })
  }

  private say(text: string): void {
    const hint = this.hint
    if (!hint) return
    hint.setText(text)
    this.tweens.killTweensOf(hint)
    this.tweens.add({ targets: hint, alpha: 1, duration: 120 })
    this.hintTimer?.remove()
    this.hintTimer = this.time.delayedCall(2200, () => {
      this.tweens.add({ targets: hint, alpha: 0, duration: 260 })
    })
  }

  /** Kilitli düğüm: sarsıl ve NEDEN kilitli olduğunu söyle. */
  private rejectLocked(tile: Phaser.GameObjects.Container, why: string): void {
    this.say(why)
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
