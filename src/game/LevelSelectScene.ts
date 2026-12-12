import Phaser from 'phaser'
import {
  CHAPTER_COUNT,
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
import { Audio } from '../audio'
import { MECHANIC_COLOR, mechanicIcon } from './mechanicArt'
import { layoutOf, onResize, type Layout } from './layout'
import { createAllTextures, frogCursorCss, TEX } from './textures'
import { FONT, makeButton, panelTexture, PALETTE, reducedMotion, transitionTo, fadeInScene, appear } from './ui'
import { ANCIENT_FONT, GLYPH_FONT, GLYPHS } from './egyptMenu'
import { applyGoldFill, gildTitle, tombBackdrop } from './tombUi'
import { equippedShooterKey } from './characters/equipped'
import { paintLevelScene } from './scenery'
import {
  paintChest,
  paintMapFrame,
  paintMedallion,
  paintPanorama,
  paintSeal,
  paintStar,
  paintTablet,
  type ChestState,
  type NodeState,
} from './worldMap/art'
import { isPortraitMap, mapStops, nodeSize, settlePage, smoothPath, type MapRect, type Pt } from './worldMap/layout'

/**
 * World map: ten chapters of the tomb, one page each, swiped sideways.
 *
 * Each page is a painted mural framed in gold: the chapter's ten level
 * scenes (the real level backdrops, `scenery/`) dissolve into one another
 * along a sandstone road. Levels sit on the road as carved medallions
 * (lapis = cleared, turquoise = current, carnelian = boss, basalt =
 * locked) with their stars below; the equipped hero stands on the current
 * one; the chapter chest waits at the end. Locked chapters show as dark
 * silhouettes under a clay seal. Above: the chapter title, its stars, the
 * tablet of fragments (one per cleared level) and a strip of all chapters.
 *
 * Pages are painted lazily (current first, neighbours when idle) and cached
 * per screen size; only three pages live at once.
 */

const PAGE_COUNT = Math.min(CHAPTER_COUNT, Math.ceil(LEVEL_COUNT / LEVELS_PER_PAGE))

type Part = Phaser.GameObjects.GameObject & { x: number; y: number; setAlpha(v: number): unknown }

function canvasTex(scene: Phaser.Scene, key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): string {
  if (scene.textures.exists(key)) return key
  const tex = scene.textures.createCanvas(key, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
  if (!tex) return key
  paint(tex.getContext())
  tex.refresh()
  return key
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w))
  canvas.height = Math.max(1, Math.round(h))
  return { canvas, ctx: canvas.getContext('2d') as CanvasRenderingContext2D }
}

export class LevelSelectScene extends Phaser.Scene {
  /** Shown chapter page (0-based). Kept across visits. */
  private lap = 0
  private hint?: Phaser.GameObjects.Text
  private hintTimer?: Phaser.Time.TimerEvent
  private l!: Layout
  private rect!: MapRect
  private headerTop = 0
  private pagesRoot!: Phaser.GameObjects.Container
  private readonly pages = new Map<number, Phaser.GameObjects.Container>()
  private header: Phaser.GameObjects.GameObject[] = []
  private drag: { x0: number; root0: number; moved: number; lastX: number; lastT: number; vx: number } | null = null
  /** Px the pointer travelled in the current press (taps under ~12 px only). */
  private pressTravel = 0
  private wheelLock = 0

  constructor() {
    super('levels')
  }

  init(data: { lap?: number } = {}): void {
    this.lap = Phaser.Math.Clamp(data.lap ?? this.defaultLap(), 0, PAGE_COUNT - 1)
    this.pages.clear()
    this.header = []
    this.drag = null
  }

  create(): void {
    const l = (this.l = layoutOf(this))
    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, l.ui)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const cx = l.w / 2
    const back = makeButton(
      this,
      cx,
      l.h - l.safeBottom - 38 * l.ui,
      Math.min(l.w * 0.5, 230 * l.ui),
      50 * l.ui,
      t('back'),
      () => transitionTo(this, 'menu'),
      { fontSize: Math.round(20 * l.ui) },
    )
    back.container.setDepth(20)

    // Header block height is fixed per layout so the map never jumps when
    // the page (and its tablet line) changes.
    this.headerTop = l.safeTop + l.h * 0.02
    const headerH = 204 * l.ui
    const top = this.headerTop + headerH
    const bottom = back.container.y - 36 * l.ui
    const side = Math.max(l.safeLeft, l.safeRight, l.w * 0.025)
    this.rect = { x: side, y: top, w: l.w - side * 2, h: Math.max(140 * l.ui, bottom - top) }

    this.pagesRoot = this.add.container(-this.lap * l.w, 0).setDepth(5)
    this.ensurePage(this.lap)
    const header = this.buildHeader()
    appear(this, header, { delay: 0, step: 35, dy: -14 })
    const page = this.pages.get(this.lap)
    if (page && !reducedMotion()) {
      page.setAlpha(0)
      this.tweens.add({ targets: page, alpha: 1, duration: 320, ease: 'Quad.easeOut' })
    }
    appear(this, [back.container], { delay: 200, dy: 18 })

    this.hint = this.add
      .text(cx, back.container.y - 42 * l.ui, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(16 * l.ui)}px`,
        fontStyle: 'bold',
        color: '#ffe7a8',
        stroke: '#1a0c02',
        strokeThickness: 4 * l.ui,
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(30)

    this.installSwipe()
    // Paint the neighbours once the first frame is on screen.
    this.time.delayedCall(250, () => this.ensureNeighbours())

    onResize(this, () => this.scene.restart({ lap: this.lap }))
  }

  // ------------------------------------------------------------ progress

  /** The chapter to open on: an unopened chest first, else where the player is. */
  private defaultLap(): number {
    const reached = this.reached()
    for (let c = 1; c <= PAGE_COUNT; c++) if (chapterComplete(c, reached) && !isChestOpened(c)) return c - 1
    return this.playerLap()
  }

  private playerLap(): number {
    return Math.floor((Math.min(this.reached(), LEVEL_COUNT) - 1) / LEVELS_PER_PAGE)
  }

  private reached(): number {
    return Math.max(1, getLevelReached())
  }

  private starsOf(level: number): number {
    return Phaser.Math.Clamp(getLevelStars(level), 0, 3)
  }

  private chapterUnlocked(chapter: number): boolean {
    return this.reached() >= chapterLevels(chapter).first
  }

  // ------------------------------------------------------------ swipe

  private installSwipe(): void {
    const inMap = (p: Phaser.Input.Pointer): boolean => p.y >= this.rect.y - 20 && p.y <= this.rect.y + this.rect.h + 20
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.pressTravel = 0
      if (!inMap(p)) return
      this.tweens.killTweensOf(this.pagesRoot)
      this.drag = { x0: p.x, root0: this.pagesRoot.x, moved: 0, lastX: p.x, lastT: this.time.now, vx: 0 }
    })
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const d = this.drag
      if (!d || !p.isDown) return
      const dx = p.x - d.x0
      this.pressTravel = Math.max(this.pressTravel, Math.abs(dx), Math.abs(p.y - p.downY))
      const now = this.time.now
      const dt = Math.max(1, now - d.lastT)
      d.vx = d.vx * 0.6 + ((p.x - d.lastX) / dt) * 0.4
      d.lastX = p.x
      d.lastT = now
      d.moved = dx
      if (Math.abs(dx) < 8) return
      // Rubber band past the first and last page.
      const target = d.root0 + dx
      const min = -(PAGE_COUNT - 1) * this.l.w
      const over = target > 0 ? target : target < min ? target - min : 0
      this.pagesRoot.x = target - over * 0.65
      // Paint the page coming into view before it shows.
      this.ensurePage(this.lap + (dx < 0 ? 1 : -1))
    })
    const release = (): void => {
      const d = this.drag
      this.drag = null
      if (!d || Math.abs(d.moved) < 8) {
        if (d) this.pagesRoot.x = d.root0
        return
      }
      this.goTo(settlePage(this.lap, d.moved, d.vx, this.l.w, PAGE_COUNT), true)
    }
    this.input.on('pointerup', release)
    this.input.on('pointerupoutside', release)
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, dx: number, dy: number) => {
      const now = this.time.now
      if (now < this.wheelLock) return
      const v = Math.abs(dx) > Math.abs(dy) ? dx : dy
      if (Math.abs(v) < 20) return
      this.wheelLock = now + 420
      this.goTo(this.lap + Math.sign(v))
    })
    this.input.keyboard?.on('keydown-LEFT', () => this.goTo(this.lap - 1))
    this.input.keyboard?.on('keydown-RIGHT', () => this.goTo(this.lap + 1))
  }

  /** Slides to chapter page `lap` (always re-settles after a drag). */
  private goTo(lap: number, fromDrag = false): void {
    const next = Phaser.Math.Clamp(lap, 0, PAGE_COUNT - 1)
    const changed = next !== this.lap
    if (!changed && !fromDrag) {
      this.nudge(lap < this.lap ? 1 : -1)
      return
    }
    this.lap = next
    this.ensurePage(next)
    const x = -next * this.l.w
    this.tweens.killTweensOf(this.pagesRoot)
    if (reducedMotion()) this.pagesRoot.x = x
    else this.tweens.add({ targets: this.pagesRoot, x, duration: 420, ease: 'Cubic.easeOut' })
    if (changed) {
      Audio.get().sfx.uiHover()
      this.rebuildHeader()
      this.time.delayedCall(450, () => this.ensureNeighbours())
    }
  }

  /** Bump at the first/last page: there is nothing further. */
  private nudge(dir: number): void {
    if (reducedMotion()) return
    const x = -this.lap * this.l.w
    this.tweens.killTweensOf(this.pagesRoot)
    this.tweens.chain({
      targets: this.pagesRoot,
      tweens: [
        { x: x + dir * 36 * this.l.ui, duration: 90, ease: 'Quad.easeOut' },
        { x, duration: 260, ease: 'Back.easeOut' },
      ],
    })
  }

  private ensureNeighbours(): void {
    if (!this.sys.isActive()) return
    for (const lap of [this.lap + 1, this.lap - 1]) this.ensurePage(lap)
    // Keep at most the current page and its neighbours.
    for (const [lap, page] of this.pages) {
      if (Math.abs(lap - this.lap) > 1) {
        page.destroy()
        this.pages.delete(lap)
      }
    }
    for (const key of this.textures.getTextureKeys()) {
      const m = /^wm_pano_(\d+)_/.exec(key)
      if (m && Math.abs(Number(m[1]) - 1 - this.lap) > 2) this.textures.remove(key)
    }
  }

  // ------------------------------------------------------------ page

  private ensurePage(lap: number): void {
    if (lap < 0 || lap >= PAGE_COUNT || this.pages.has(lap)) return
    const page = this.add.container(lap * this.l.w, 0)
    this.pagesRoot.add(page)
    this.pages.set(lap, page)
    this.buildPage(page, lap + 1)
  }

  private buildPage(page: Phaser.GameObjects.Container, chapter: number): void {
    const l = this.l
    const ui = l.ui
    const r = this.rect
    const unlocked = this.chapterUnlocked(chapter)
    const { first, last } = chapterLevels(chapter)
    const levels: number[] = []
    for (let i = first; i <= last; i++) levels.push(i)

    // Stops in map-local coordinates (the panorama canvas space).
    const local = mapStops({ x: r.w * 0.02, y: r.h * 0.06, w: r.w * 0.96, h: r.h * 0.84 }, levels.length + 1, chapter)
    const road = smoothPath(local, 14)
    const node = nodeSize(local, ui)
    const W = Math.round(r.w)
    const H = Math.round(r.h)
    const panoKey = `wm_pano_${chapter}_${unlocked ? 'o' : 'x'}_${W}x${H}`
    canvasTex(this, panoKey, W, H, (ctx) =>
      paintPanorama(ctx, {
        w: W,
        h: H,
        levels,
        centers: local.slice(0, levels.length),
        portrait: isPortraitMap(r),
        locked: !unlocked,
        road,
        roadWidth: node * 0.42,
        paintScene: paintLevelScene,
        makeCanvas,
      }),
    )
    page.add(this.add.image(r.x, r.y, panoKey).setOrigin(0))
    const inset = Math.max(6, 10 * ui)
    const frameKey = canvasTex(this, `wm_frame_${W}x${H}`, W + inset * 2, H + inset * 2, (ctx) => paintMapFrame(ctx, W + inset * 2, H + inset * 2, inset))
    page.add(this.add.image(r.x - inset, r.y - inset, frameKey).setOrigin(0))

    const stops: Pt[] = local.map((p) => ({ x: p.x + r.x, y: p.y + r.y }))

    // Gold inlay along the road as far as the player has come.
    const reached = this.reached()
    const doneTo = Phaser.Math.Clamp(reached - first, 0, levels.length)
    if (unlocked && doneTo > 0) {
      const per = 14
      const upto = Math.min(road.length - 1, doneTo * per)
      const g = this.add.graphics()
      for (const [width, color, alpha, dy] of [
        [Math.max(3, node * 0.08), 0x2a1404, 0.7, 1.5],
        [Math.max(2, node * 0.05), 0xf5c531, 1, 0],
      ] as const) {
        g.lineStyle(width, color, alpha)
        g.beginPath()
        g.moveTo(road[0].x + r.x, road[0].y + r.y + dy)
        for (let i = 1; i <= upto; i++) g.lineTo(road[i].x + r.x, road[i].y + r.y + dy)
        g.strokePath()
      }
      page.add(g)
    }

    levels.forEach((level, i) => page.add(this.buildNode(level, stops[i].x, stops[i].y, node, ui)))
    page.add(this.buildChest(chapter, stops[levels.length].x, stops[levels.length].y, node * 1.35, ui))

    // The equipped hero stands on the current level.
    const cur = Math.min(reached, LEVEL_COUNT)
    if (unlocked && cur >= first && cur <= last) {
      const p = stops[cur - first]
      page.add(this.buildHero(p.x, p.y, node, ui))
    }

    if (!unlocked) {
      const size = Math.min(r.w, r.h) * 0.32
      const sealKey = canvasTex(this, `wm_seal_${Math.round(size)}`, size, size, (ctx) => paintSeal(ctx, size))
      // The seal goes where it covers the fewest stops.
      let best = { x: r.w / 2, y: r.h / 2, d: -1 }
      for (let gy = 0.3; gy <= 0.7; gy += 0.1) {
        for (let gx = 0.25; gx <= 0.75; gx += 0.05) {
          const px = r.w * gx
          const py = r.h * gy
          const dist = Math.min(...local.map((p) => Math.hypot(p.x - px, (p.y - py) * 1.4))) - Math.abs(gx - 0.5) * r.w * 0.15
          if (dist > best.d) best = { x: px, y: py, d: dist }
        }
      }
      const cx = r.x + best.x
      const cy = r.y + best.y
      const seal = this.add.image(cx, cy - size * 0.08, sealKey)
      const caption = this.add
        .text(cx, cy + size * 0.46, tv('breakSeal', { n: chapter - 1 }), {
          fontFamily: ANCIENT_FONT,
          fontSize: `${Math.round(20 * ui)}px`,
          fontStyle: '900',
          color: '#ffe7a8',
          stroke: '#1a0c02',
          strokeThickness: 5 * ui,
          align: 'center',
          wordWrap: { width: r.w * 0.8 },
        })
        .setOrigin(0.5, 0)
      page.add([seal, caption])
      if (!reducedMotion()) this.tweens.add({ targets: seal, scale: 1.04, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    }
  }

  private medallionKey(state: NodeState, boss: boolean, accent: number, size: number): string {
    const s = Math.round(size)
    return canvasTex(this, `wm_med_${state}_${boss ? 'b' : 'n'}_${accent.toString(16)}_${s}`, s, s, (ctx) => paintMedallion(ctx, s, state, boss, accent))
  }

  private starKey(on: boolean, size: number): string {
    const s = Math.max(8, Math.round(size))
    return canvasTex(this, `wm_star_${on ? 1 : 0}_${s}`, s, s, (ctx) => paintStar(ctx, s, on))
  }

  /** One level medallion: number, mechanic badge, stars, lock teaser. */
  private buildNode(level: number, x: number, y: number, size: number, ui: number): Phaser.GameObjects.Container {
    const spec = levelSpec(level)
    const reached = this.reached()
    const locked = level > reached
    const current = level === Math.min(reached, LEVEL_COUNT)
    const boss = spec.rules.bossHp > 0
    const d = boss ? size * 1.2 : size
    const stars = locked ? 0 : this.starsOf(level)
    const main = spec.mechanics[0]
    const accent = boss ? 0xe5484d : main ? MECHANIC_COLOR[main] : 0xf5c531
    const state: NodeState = locked ? 'locked' : current ? 'current' : 'done'

    const children: Phaser.GameObjects.GameObject[] = []
    if (current && !reducedMotion()) {
      const halo = this.add.image(0, 0, TEX.glow).setDisplaySize(d * 2.4, d * 2.4).setTint(0x7affe0).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.45)
      children.push(halo)
      this.tweens.add({ targets: halo, alpha: 0.15, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    }
    const medal = this.add.image(0, 0, this.medallionKey(state, boss, accent, d * 1.12))
    children.push(medal)
    const label = this.add
      .text(0, 0, `${level}`, {
        fontFamily: ANCIENT_FONT,
        fontSize: `${Math.round(d * 0.34)}px`,
        fontStyle: '900',
        color: locked ? '#7c7a80' : '#ffe9a8',
        stroke: '#1a0c02',
        strokeThickness: Math.max(2, d * 0.05),
        padding: { x: 2, y: 2 },
      })
      .setOrigin(0.5)
    if (!locked) applyGoldFill(label)
    children.push(label)

    const teased = locked && upcomingNovelties(reached, 2).includes(level)
    if (teased) {
      children.push(this.add.circle(d * 0.38, -d * 0.38, d * 0.2, 0xf5d90a).setStrokeStyle(2, 0x1a0c02, 0.9))
      children.push(
        this.add.text(d * 0.38, -d * 0.38, '?', { fontFamily: ANCIENT_FONT, fontSize: `${Math.round(d * 0.28)}px`, fontStyle: '900', color: '#1a0c02' }).setOrigin(0.5),
      )
    }
    if (main && !locked) {
      const iconD = d * (boss ? 0.46 : 0.42)
      children.push(this.add.image(d * 0.4, -d * 0.38, mechanicIcon(this, boss ? 'boss' : main, 64)).setDisplaySize(iconD, iconD))
      if (spec.intro) {
        children.push(
          this.add
            .text(-d * 0.42, -d * 0.5, tv('newMechanic'), {
              fontFamily: FONT,
              fontSize: `${Math.round(11 * ui)}px`,
              fontStyle: 'bold',
              color: '#1a0c02',
              backgroundColor: '#f5d90a',
              padding: { x: 3, y: 1 },
            })
            .setOrigin(0.5),
        )
      }
    }

    if (!locked) {
      const ss = Math.max(11, d * 0.26)
      for (let i = 0; i < 3; i++) {
        const star = this.add.image((i - 1) * ss * 1.02, d * 0.56 + (i === 1 ? ss * 0.18 : 0), this.starKey(i < stars, ss))
        children.push(star)
        if (i < stars && !reducedMotion()) {
          star.setScale(0)
          this.tweens.add({ targets: star, scale: 1, duration: 260, delay: 220 + (level % 10) * 35 + i * 70, ease: 'Back.easeOut' })
        }
      }
    }

    const container = this.add.container(x, y, children)
    const zone = this.add.zone(0, 0, d * 1.15, d * 1.15).setInteractive({ useHandCursor: true })
    container.add(zone)
    zone.on('pointerover', () => {
      this.tweens.add({ targets: container, scale: 1.08, duration: 120, ease: 'Back.easeOut' })
      if (!locked && spec.mechanics.length) this.say(spec.mechanics.map(mechanicName).join(' + '))
      else if (teased) this.say(tv('somethingNew'))
    })
    zone.on('pointerout', () => this.tweens.add({ targets: container, scale: 1, duration: 130 }))
    zone.on('pointerup', () => {
      if (this.pressTravel > 12) return
      if (locked) {
        this.rejectLocked(container, t('levelLocked'))
        return
      }
      Audio.get().sfx.uiClick()
      transitionTo(this, 'game', { fresh: true, level })
    })
    return container
  }

  /** The equipped character waiting on the current node. */
  private buildHero(x: number, y: number, node: number, ui: number): Phaser.GameObjects.Container {
    const size = node * 1.15
    const shadow = this.add.ellipse(-node * 0.12, -node * 0.42, size * 0.6, size * 0.16, 0x000000, 0.45)
    const hero = this.add.image(-node * 0.12, -node * 0.92, equippedShooterKey(this)).setDisplaySize(size, size)
    const c = this.add.container(x, y, [shadow, hero])
    if (!reducedMotion()) {
      this.tweens.add({ targets: hero, y: hero.y - 7 * ui, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
      this.tweens.add({ targets: shadow, scaleX: 0.82, alpha: 0.25, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    }
    return c
  }

  /** The chapter chest: sealed, ready (rocks, glows, OPEN), or opened. */
  private buildChest(chapter: number, x: number, y: number, size: number, ui: number): Phaser.GameObjects.Container {
    const ready = chapterComplete(chapter, this.reached())
    const opened = isChestOpened(chapter)
    const state: ChestState = opened ? 'opened' : ready ? 'ready' : 'sealed'
    const s = Math.round(size)
    const key = canvasTex(this, `wm_chest_${state}_${s}`, s, s, (ctx) => paintChest(ctx, s, s, state))
    const children: Phaser.GameObjects.GameObject[] = []
    if (state !== 'sealed') {
      const glow = this.add
        .image(0, 0, TEX.glow)
        .setDisplaySize(size * 2.2, size * 2.2)
        .setTint(0xf5c531)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(state === 'ready' ? 0.55 : 0.25)
      children.push(glow)
      if (state === 'ready' && !reducedMotion()) this.tweens.add({ targets: glow, alpha: 0.2, duration: 700, yoyo: true, repeat: -1 })
    }
    const img = this.add.image(0, 0, key)
    if (state === 'sealed') img.setTint(0xb0a8a0)
    children.push(img)
    if (state === 'ready') {
      children.push(
        this.add
          .text(0, size * 0.5, tv('openChest'), {
            fontFamily: ANCIENT_FONT,
            fontSize: `${Math.round(17 * ui)}px`,
            fontStyle: '900',
            color: '#1a0c02',
            backgroundColor: '#f5d90a',
            padding: { x: 8, y: 3 },
          })
          .setOrigin(0.5, 0),
      )
    }
    const container = this.add.container(x, y, children)
    if (state === 'ready' && !reducedMotion()) {
      this.tweens.add({ targets: img, angle: { from: -6, to: 6 }, duration: 140, yoyo: true, repeat: -1, repeatDelay: 1100 })
    }
    const zone = this.add.zone(0, 0, size * 1.1, size * 1.1).setInteractive({ useHandCursor: true })
    container.add(zone)
    zone.on('pointerup', () => {
      if (this.pressTravel > 12) return
      if (state === 'sealed') return this.rejectLocked(container, tv('chestSealed'))
      if (opened) return this.say(tv('chestOpened'))
      const got = openChapterChest(chapter)
      if (!got) return
      net.claimChest(chapter)
      this.showTreasure(got)
    })
    return container
  }

  // ------------------------------------------------------------ header

  private rebuildHeader(): void {
    for (const o of this.header) o.destroy()
    this.header = []
    const parts = this.buildHeader()
    if (!reducedMotion()) {
      for (const p of parts) {
        p.setAlpha(0)
        this.tweens.add({ targets: p, alpha: 1, duration: 220 })
      }
    }
  }

  /** Chapter title, star badges, page arrows, tablet and the chapter strip. */
  private buildHeader(): Part[] {
    const l = this.l
    const ui = l.ui
    const cx = l.w / 2
    const top = this.headerTop
    const chapter = this.lap + 1
    const parts: Part[] = []
    const reached = this.reached()
    const unlocked = this.chapterUnlocked(chapter)
    const playerChapter = this.playerLap() + 1
    const isNext = !unlocked && chapter === playerChapter + 1

    const kicker = this.add
      .text(cx, top + 8 * ui, tv('chapterN', { n: chapter }), {
        fontFamily: ANCIENT_FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        fontStyle: '700',
        color: '#d9c08a',
        stroke: '#1a0c02',
        strokeThickness: 4 * ui,
      })
      .setOrigin(0.5)
    const title = this.add
      .text(cx, top + 46 * ui, unlocked || isNext ? chapterName(chapter).toUpperCase() : tv('lockedChapter').toUpperCase(), {
        fontFamily: FONT,
        fontSize: `${Math.round(34 * ui)}px`,
      })
      .setOrigin(0.5)
    gildTitle(title)
    if (!unlocked) title.setTint(0x8a90a8)
    if (title.width > l.w * 0.62) title.setScale((l.w * 0.62) / title.width)
    parts.push(kicker, title)

    const arrowX = Math.min(l.w * 0.44, Math.max(title.displayWidth / 2 + 46 * ui, 170 * ui))
    parts.push(this.lapArrow(cx - arrowX, title.y, -1, ui, this.lap > 0), this.lapArrow(cx + arrowX, title.y, 1, ui, this.lap < PAGE_COUNT - 1))

    // Badges: this chapter's stars, and the whole game's progress.
    const { first, last } = chapterLevels(chapter)
    let chapterStars = 0
    for (let i = first; i <= last; i++) chapterStars += this.starsOf(i)
    let stars = 0
    for (let i = 1; i <= LEVEL_COUNT; i++) stars += this.starsOf(i)
    const cleared = Phaser.Math.Clamp(reached - 1, 0, LEVEL_COUNT)
    const rowY = top + 90 * ui
    const starIcon = this.starKey(true, 20 * ui)
    const b1 = this.summaryBadge(`${chapterStars}/${(last - first + 1) * 3}`, starIcon, ui)
    const b2 = this.summaryBadge(`${cleared}/${LEVEL_COUNT}  ·  ${stars}/${LEVEL_COUNT * 3}`, starIcon, ui)

    // Tablet of fragments, between the two badges.
    const found = fragmentsOf(chapter, reached)
    const tabW = Math.round(Math.min(l.w * 0.42, 380 * ui))
    const tabH = Math.round(tabW / 9)
    const tabKey = canvasTex(this, `wm_tab_${chapter}_${found}_${tabW}`, tabW, tabH, (ctx) => paintTablet(ctx, tabW, tabH, found, GLYPH_FONT, GLYPHS, chapter))
    const tablet = this.add.image(cx, rowY, tabKey)
    const gap = 14 * ui
    const totalW = b1.width + tabW + b2.width + gap * 2
    if (totalW > l.w * 0.96) {
      b1.container.setPosition(cx - b1.width / 2 - gap / 2, rowY)
      b2.container.setPosition(cx + b2.width / 2 + gap / 2, rowY)
      tablet.setY(rowY + 34 * ui)
    } else {
      b1.container.setPosition(cx - tabW / 2 - gap - b1.width / 2, rowY)
      b2.container.setPosition(cx + tabW / 2 + gap + b2.width / 2, rowY)
    }
    parts.push(b1.container, tablet, b2.container)

    const lineY = tablet.y + tabH / 2 + 8 * ui
    const line = this.add
      .text(cx, lineY, found >= 10 ? `“${chapterSecret(chapter)}”` : unlocked ? `${tv('fragment', { n: found })}  ·  ???` : tv('breakSeal', { n: chapter - 1 }), {
        fontFamily: FONT,
        fontSize: `${Math.round(14 * ui)}px`,
        fontStyle: found >= 10 ? 'italic' : 'bold',
        color: found >= 10 ? '#ffe7a8' : '#d9c08a',
        stroke: '#1a0c02',
        strokeThickness: 3 * ui,
      })
      .setOrigin(0.5, 0)
    if (line.width > l.w * 0.8) line.setScale((l.w * 0.8) / line.width)
    parts.push(line)

    if (found >= 10) {
      const story = this.add
        .text(cx + line.displayWidth / 2 + 46 * ui, line.y + line.displayHeight / 2, `📜 ${tv('story')}`, {
          fontFamily: FONT,
          fontSize: `${Math.round(14 * ui)}px`,
          fontStyle: 'bold',
          color: '#2b1a08',
          backgroundColor: '#e8d5a3',
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
      story.on('pointerdown', () => showStory(this, l, chapter, () => undefined))
      parts.push(story)
    }

    // Chapter strip: every chapter as a mini medallion. Done = lapis,
    // current = turquoise, ahead = basalt; the shown one is bigger.
    const stripY = lineY + 36 * ui
    const r = 11 * ui
    const stripGap = 7 * ui
    const stripW = PAGE_COUNT * r * 2 + (PAGE_COUNT - 1) * stripGap
    for (let c = 1; c <= PAGE_COUNT; c++) {
      const done = chapterComplete(c, reached)
      const cur = c === playerChapter && !done
      const state: NodeState = done ? 'done' : cur ? 'current' : 'locked'
      const x = cx - stripW / 2 + r + (c - 1) * (r * 2 + stripGap)
      const big = c === chapter
      const d = (big ? 2.9 : 2.3) * r
      const dot = this.add.image(x, stripY, this.medallionKey(state, false, done ? 0xf5c531 : cur ? 0x30d0b0 : 0x50586a, d))
      dot.setInteractive({ useHandCursor: true })
      dot.on('pointerup', () => {
        if (this.pressTravel <= 12) this.goTo(c - 1)
      })
      parts.push(dot)
      if (big) {
        parts.push(
          this.add
            .text(x, stripY, `${c}`, { fontFamily: ANCIENT_FONT, fontSize: `${Math.round(r * 1.1)}px`, fontStyle: '900', color: '#ffe9a8', stroke: '#1a0c02', strokeThickness: 3 })
            .setOrigin(0.5),
        )
      }
    }
    const great = this.add
      .text(cx + stripW / 2 + 16 * ui, stripY, tv('greatTablet', { n: greatTabletPieces(reached), m: GREAT_TABLET }), {
        fontFamily: FONT,
        fontSize: `${Math.round(13 * ui)}px`,
        fontStyle: 'bold',
        color: '#ffd27a',
        stroke: '#1a0c02',
        strokeThickness: 3 * ui,
      })
      .setOrigin(0, 0.5)
    if (great.x + great.width > l.w - 6) great.setVisible(false)
    parts.push(great)

    for (const p of parts) (p as unknown as Phaser.GameObjects.Components.Depth).setDepth(12)
    this.header = parts
    return parts
  }

  private summaryBadge(value: string, iconKey: string | null, ui: number): { container: Phaser.GameObjects.Container; width: number } {
    const text = this.add.text(0, 0, value, { fontFamily: FONT, fontSize: `${Math.round(17 * ui)}px`, fontStyle: 'bold', color: PALETTE.gold }).setOrigin(0, 0.5)
    const iconW = iconKey ? 24 * ui : 0
    const padX = 14 * ui
    const w = Math.round(text.width + iconW + padX * 2)
    const h = Math.round(34 * ui)
    const key = `lvl_sum_${w}x${h}`
    panelTexture(this, key, w, h, PALETTE.goldInt, { radius: Math.round(10 * ui), alpha: 0.92 })
    const children: Phaser.GameObjects.GameObject[] = [this.add.image(0, 0, key)]
    let cursor = -w / 2 + padX
    if (iconKey) {
      children.push(this.add.image(cursor + 10 * ui, 0, iconKey).setDisplaySize(20 * ui, 20 * ui))
      cursor += iconW
    }
    text.setPosition(cursor, 0)
    children.push(text)
    return { container: this.add.container(0, 0, children), width: w }
  }

  /** Page arrow: a small gold medallion with a chevron. Dim at the ends. */
  private lapArrow(x: number, y: number, dir: number, ui: number, enabled: boolean): Phaser.GameObjects.Container {
    const size = Math.round(46 * ui)
    const medal = this.add.image(0, 0, this.medallionKey(enabled ? 'done' : 'locked', false, 0xf5c531, size))
    const chev = this.add
      .text(dir * 1.5 * ui, -2 * ui, dir < 0 ? '‹' : '›', {
        fontFamily: ANCIENT_FONT,
        fontSize: `${Math.round(32 * ui)}px`,
        fontStyle: '900',
        color: '#ffe9a8',
        stroke: '#1a0c02',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
    if (enabled) applyGoldFill(chev)
    const inner = this.add.container(0, 0, [medal, chev])
    const c = this.add.container(x, y, [inner]).setAlpha(enabled ? 1 : 0.45)
    if (!enabled) return c
    const zone = this.add.zone(0, 0, size + 14, size + 14).setInteractive({ useHandCursor: true })
    c.add(zone)
    zone.on('pointerover', () => this.tweens.add({ targets: inner, scale: 1.1, duration: 110, ease: 'Back.easeOut' }))
    zone.on('pointerout', () => this.tweens.add({ targets: inner, scale: 1, duration: 110 }))
    zone.on('pointerdown', () => {
      Audio.get().sfx.uiClick()
      this.goTo(this.lap + dir)
    })
    return c
  }

  // ------------------------------------------------------------ chest reward

  /** Reward reveal: the chest's hidden contents, then the page refreshes. */
  private showTreasure(got: { coins: number; gems: number; itemGranted?: string }): void {
    const l = this.l
    const ui = l.ui
    const cx = l.w / 2
    const cy = l.h / 2
    const w = Math.min(l.w * 0.8, 440 * ui)
    const h = 270 * ui
    const key = `treasure_${Math.round(w)}x${Math.round(h)}`
    panelTexture(this, key, w, h, 0xf5c531, { radius: Math.round(20 * ui) })
    const dim = this.add.rectangle(0, 0, l.w, l.h, 0x05070d, 0.75).setOrigin(0).setInteractive()
    const rays = this.add.image(cx, cy - h * 0.22, TEX.glow).setDisplaySize(w * 1.4, w * 1.4).setTint(0xffd060).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6)
    const panel = this.add.image(cx, cy, key)
    const cs = Math.round(110 * ui)
    const chestKey = canvasTex(this, `wm_chest_opened_${cs}`, cs, cs, (ctx) => paintChest(ctx, cs, cs, 'opened'))
    const chest = this.add.image(cx, cy - h * 0.2, chestKey)
    const title = this.add.text(cx, cy + h * 0.06, tv('treasure'), { fontFamily: FONT, fontSize: `${Math.round(30 * ui)}px` }).setOrigin(0.5)
    gildTitle(title)
    const item = got.itemGranted ? itemById(got.itemGranted) : undefined
    const lines = [`+${got.coins} 🪙`, `+${got.gems} 💎`]
    if (item) lines.push(`★ ${t(item.nameKey as Parameters<typeof t>[0]) ?? item.id}`)
    const body = this.add
      .text(cx, cy + h * 0.28, lines.join('    '), {
        fontFamily: FONT,
        fontSize: `${Math.round(20 * ui)}px`,
        fontStyle: 'bold',
        color: '#ffffff',
        align: 'center',
        wordWrap: { width: w * 0.9 },
      })
      .setOrigin(0.5)
    const root = this.add.container(0, 0, [dim, rays, panel, chest, title, body]).setDepth(40)
    Audio.get().sfx.win()
    if (!reducedMotion()) {
      chest.setScale(0.2)
      this.tweens.add({ targets: chest, scale: 1, duration: 520, ease: 'Back.easeOut' })
      title.setScale(0.5)
      this.tweens.add({ targets: title, scale: 1, duration: 420, delay: 200, ease: 'Back.easeOut' })
      this.tweens.add({ targets: rays, angle: 360, duration: 9000, repeat: -1 })
      this.add
        .particles(cx, cy - h * 0.2, TEX.spark, {
          speed: { min: 120 * ui, max: 380 * ui },
          angle: { min: 200, max: 340 },
          gravityY: 500 * ui,
          scale: { start: 0.5 * ui, end: 0 },
          tint: [0xffe27a, 0xfff6cc, 0xffb02e],
          lifespan: 1100,
          blendMode: Phaser.BlendModes.ADD,
          emitting: false,
        })
        .setDepth(41)
        .explode(60)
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

  /** Locked node: shake and say WHY it is locked. */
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
