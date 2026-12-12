import Phaser from 'phaser'
import { Audio } from '../audio'
import { BALANCE, levelSpec } from '../core'
import { FROG_POWER, mysteryOdds, rollMystery, RARITY_COLOR, type Rarity } from '../core/catalog'
import { CATALOG, FULL_CATALOG, GEM_IN_COINS, isPremium, itemById, type ShopItem } from '../core/shop'
import { singleCurrency } from '../platform'
import { getLocale, t } from '../i18n'
import { shopT } from '../i18n/shop'
import * as net from '../net/server'
import {
  addItem,
  debitGems,
  equipCosmetic,
  equipMarbleSet,
  equipSkin,
  getEquippedCosmetic,
  getEquippedMarbleSet,
  getEquippedSkin,
  getGems,
  getItemCount,
  getLevelReached,
  getProfile,
  grantItem,
  isOwned,
} from '../profile'
import { coins, onCoinsChanged, spendCoins } from '../wallet'
import { shooterLook } from './characters/shooterTextures'
import { makeSight, makeTrail } from './cosmetics'
import { startPowerDemo } from './powerDemo'
import { chargeFor, isPowerId } from '../core/powers'
import { layoutOf, onResize, type Layout } from './layout'
import { isLivingSet } from './marbles/sets'
import { LIVING_LOOP_MS } from './marbles/animate'
import { createRollGlint, ROLL_GLINT } from './marbles/rollGlint'
import { cardTexture, chestTexture, previewMarble, repaintPreview, ribbonTexture, starIcon } from './shop/art'
import { createAllTextures, frogCursorCss, TEX } from './textures'
import { DEFAULT_THEME } from './theme'
import {
  appear,
  countUp,
  fadeInScene,
  FONT,
  makeButton,
  panelTexture,
  PALETTE,
  reducedMotion,
  transitionTo,
  type ButtonHandle,
} from './ui'
import { gildTitle, tombBackdrop } from './tombUi'

/**
 * The shop: a game-store shelf of six tabs.
 *
 * Boosters first (the coin sink that touches gameplay), then heroes, frogs,
 * marble sets, effects (shot trails + aim lines) and chests. Every
 * collectible card has a rarity frame, a LIVE preview (breathing, blinking
 * heroes; orbiting, living marbles; flying trails) and a TRY ON stage where
 * the item can be played with before it is bought.
 *
 * Prices and odds come from `src/core/catalog.ts` and are enforced by the
 * server; this file only shows them and runs the local (offline) flow.
 */

type Tab = 'booster' | 'character' | 'frogSkin' | 'marbleSet' | 'effects' | 'mystery'
type Sort = 'featured' | 'up' | 'down'

const TAB_ORDER: readonly Tab[] = ['booster', 'character', 'frogSkin', 'marbleSet', 'effects', 'mystery']
const SORTS: readonly Sort[] = ['featured', 'up', 'down']
/** Gem → coin rate used only to sort mixed-currency shelves by price. */
const CARD_GAP = 12
const GEM_TINT = 0xb56cff
const LIVING_FRAME_MS = 90

/** Pseudo items: going back to the defaults. */
const CLASSIC_MARBLES: ShopItem = {
  id: 'marbles_classic',
  kind: 'marbleSet',
  price: 0,
  nameKey: 'classicMarbles',
  marbleStyle: 'classic',
  rarity: 'common',
}
const CLASSIC_FROG: ShopItem = {
  id: 'frog_classic',
  kind: 'frogSkin',
  price: 0,
  nameKey: 'defaultFrog',
  rarity: 'common',
  power: FROG_POWER,
}

const BOOSTER_DESC: Record<string, Parameters<typeof t>[0]> = {
  aimLine: 'boosterAimLineDesc',
  startBomb: 'boosterStartBombDesc',
  extraLife: 'boosterExtraLifeDesc',
}

const RARITY_RANK: Record<Rarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3 }

function boosterIcon(id: string): string {
  if (id === 'startBomb') return TEX.power('bomb')
  if (id === 'aimLine') return TEX.power('accuracy')
  return TEX.frog
}

function hex(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`
}

const nameOf = (item: ShopItem): string => shopT(item.nameKey)
const isFree = (item: ShopItem): boolean => item.price === 0
const priceInCoins = (item: ShopItem): number => item.price * (isPremium(item) ? GEM_IN_COINS : 1)
const tryable = (item: ShopItem): boolean => ['character', 'frogSkin', 'marbleSet', 'trail', 'aimStyle'].includes(item.kind)

/** The power a shooter item brings (frog skins share the classic frog's). */
function powerOf(item: ShopItem): ShopItem['power'] {
  if (item.kind === 'character') return item.power
  if (item.kind === 'frogSkin') return FROG_POWER
  return undefined
}

function isEquipped(item: ShopItem): boolean {
  switch (item.kind) {
    case 'frogSkin':
    case 'character':
      return item.id === CLASSIC_FROG.id ? !getEquippedSkin() : getEquippedSkin() === item.id
    case 'marbleSet':
      return (getEquippedMarbleSet() ?? CLASSIC_MARBLES.id) === item.id
    case 'trail':
      return getEquippedCosmetic('trail') === item.id
    case 'aimStyle':
      return getEquippedCosmetic('aimStyle') === item.id
  }
  return false
}

const ownedOrFree = (item: ShopItem): boolean => isFree(item) || isOwned(item.id)

function equippedSetStyle(): string {
  const id = getEquippedMarbleSet()
  return (id && itemById(id)?.marbleStyle) || 'classic'
}

type Animator = (time: number) => void

export class ShopScene extends Phaser.Scene {
  private tab: Tab = 'booster'
  private sort: Sort = 'featured'
  private pages: Partial<Record<Tab, number>> = {}
  private ui = 1
  private panelW = 0
  private contentTop = 0
  private contentBottom = 0

  private content?: Phaser.GameObjects.Container
  private overlay?: Phaser.GameObjects.Container
  private refreshers: Array<() => void> = []
  private overlayRefreshers: Array<() => void> = []
  private animators: Animator[] = []
  private overlayAnimators: Animator[] = []
  /** Living marble sets on screen: their preview textures are repainted. */
  private living = new Set<string>()
  private lastLiving = 0

  private coinText?: Phaser.GameObjects.Text
  private gemText?: Phaser.GameObjects.Text
  private tabs: Array<{ tab: Tab; setActive(value: boolean): void }> = []
  private sortButton?: ButtonHandle
  private pageLabel?: Phaser.GameObjects.Text
  private pageNav: Phaser.GameObjects.Container[] = []

  constructor() {
    super('shop')
  }

  create(): void {
    const l = layoutOf(this)
    this.ui = l.ui
    this.refreshers = []
    this.overlayRefreshers = []
    this.animators = []
    this.overlayAnimators = []
    this.living = new Set()
    this.tabs = []
    this.overlay = undefined

    createAllTextures(this)
    tombBackdrop(this, l.w, l.h, l.ui)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const cx = l.w / 2
    this.panelW = Math.min(l.w * 0.95, 980 * l.ui)
    const left = cx - this.panelW / 2
    const right = cx + this.panelW / 2

    const back = makeButton(
      this,
      cx,
      l.h - 38 * l.ui,
      Math.min(l.w * 0.5, 230 * l.ui),
      44 * l.ui,
      t('back'),
      () => transitionTo(this, 'menu'),
      { fontSize: Math.round(20 * l.ui), accent: PALETTE.borderInt },
    )
    back.container.setDepth(10)

    // --- Title and balances ---
    const headY = l.h * 0.03 + 22 * l.ui
    const title = this.add
      .text(left, headY, t('shop'), {
        fontFamily: FONT,
        fontSize: `${Math.round(34 * l.ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#1a1206',
        strokeThickness: 6 * l.ui,
      })
      .setOrigin(0, 0.5)
      .setDepth(10)
    gildTitle(title)
    const balance = this.badge(right, headY, TEX.coin, coins(), PALETTE.goldInt, PALETTE.gold, (x) => (this.coinText = x))
    const gemBadge = this.badge(right - balance.getBounds().width - 10 * l.ui, headY, TEX.gem, getGems(), GEM_TINT, '#d8f2ff', (x) => (this.gemText = x))
    if (singleCurrency()) gemBadge.setVisible(false)
    const off = onCoinsChanged((value) => {
      this.coinText?.setText(value.toLocaleString(getLocale()))
      this.gemText?.setText(getGems().toLocaleString(getLocale()))
      this.refreshAll()
    })
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off)

    // --- Tabs ---
    const tabsY = headY + 48 * l.ui
    const tabH = 48 * l.ui
    const tabGap = 6 * l.ui
    const tabW = (this.panelW - tabGap * (TAB_ORDER.length - 1)) / TAB_ORDER.length
    const tabParts = TAB_ORDER.map((tab, i) => {
      const part = this.makeTab(left + tabW / 2 + i * (tabW + tabGap), tabsY, tabW, tabH, tab, tab === this.tab)
      this.tabs.push({ tab, setActive: part.setActive })
      return part.container
    })

    // --- Toolbar: sort + pages ---
    const barY = tabsY + tabH / 2 + 24 * l.ui
    this.sortButton = makeButton(
      this,
      left + 95 * l.ui,
      barY,
      190 * l.ui,
      32 * l.ui,
      this.sortLabel(),
      () => {
        this.sort = SORTS[(SORTS.indexOf(this.sort) + 1) % SORTS.length]
        this.sortButton?.setLabel(this.sortLabel())
        this.pages[this.tab] = 0
        this.showTab(this.tab)
      },
      { fontSize: Math.round(14 * l.ui), accent: PALETTE.borderInt },
    )
    this.sortButton.container.setDepth(10)
    this.pageLabel = this.add
      .text(right - 70 * l.ui, barY, '', { fontFamily: FONT, fontSize: `${Math.round(16 * l.ui)}px`, fontStyle: 'bold', color: PALETTE.text })
      .setOrigin(0.5)
      .setDepth(10)
    const nav = (dx: number, label: string, d: number): Phaser.GameObjects.Container => {
      const b = makeButton(this, right - 70 * l.ui + dx, barY, 40 * l.ui, 32 * l.ui, label, () => this.flip(d), {
        fontSize: Math.round(15 * l.ui),
      })
      b.container.setDepth(10)
      return b.container
    }
    this.pageNav = [nav(-52 * l.ui, '◀', -1), nav(52 * l.ui, '▶', 1)]

    this.contentTop = barY + 24 * l.ui
    this.contentBottom = back.container.y - 32 * l.ui
    this.showTab(this.tab)

    appear(this, [title, gemBadge, balance], { delay: 0, step: 50, dy: -16 })
    appear(this, tabParts, { delay: 100, step: 40, dy: 14 })
    appear(this, [back.container], { delay: 380, dy: 18 })

    // Swipe left/right flips pages on touch screens.
    let downX = 0
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => (downX = p.x))
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.overlay) return
      const dx = p.x - downX
      if (Math.abs(dx) > 90 * l.ui && p.y > this.contentTop && p.y < this.contentBottom) this.flip(dx < 0 ? 1 : -1)
    })

    onResize(this, () => this.scene.restart())
  }

  override update(time: number): void {
    for (const a of this.animators) a(time)
    for (const a of this.overlayAnimators) a(time)
    if (this.living.size && time - this.lastLiving >= LIVING_FRAME_MS && !reducedMotion()) {
      this.lastLiving = time
      const tt = (time % LIVING_LOOP_MS) / LIVING_LOOP_MS
      for (const style of this.living) for (let i = 0; i < BALANCE.colors.length; i++) repaintPreview(this, style, i, tt)
    }
  }

  // ------------------------------------------------------------ chrome

  private sortLabel(): string {
    return shopT(this.sort === 'featured' ? 'sortDefault' : this.sort === 'up' ? 'sortPriceUp' : 'sortPriceDown')
  }

  private badge(
    right: number,
    y: number,
    icon: string,
    value: number,
    tint: number,
    color: string,
    keep: (t: Phaser.GameObjects.Text) => void,
  ): Phaser.GameObjects.Container {
    const ui = this.ui
    const text = this.add
      .text(0, 0, value.toLocaleString(getLocale()), { fontFamily: FONT, fontSize: `${Math.round(22 * ui)}px`, fontStyle: 'bold', color })
      .setOrigin(0, 0.5)
    keep(text)
    const iconSize = 24 * ui
    const padX = 12 * ui
    const w = Math.round(Math.max(text.width, 56 * ui) + iconSize + padX * 2)
    const h = Math.round(38 * ui)
    const key = `shop_badge_${tint.toString(16)}_${w}x${h}`
    panelTexture(this, key, w, h, tint, { radius: Math.round(10 * ui) })
    const bg = this.add.image(0, 0, key)
    const img = this.add.image(-w / 2 + padX + iconSize / 2, 0, icon).setDisplaySize(iconSize, iconSize)
    text.setPosition(-w / 2 + padX + iconSize + 6 * ui, 0)
    countUp(this, text, value, (v) => v.toLocaleString(getLocale()), { delay: 180, duration: 700 })
    return this.add.container(right - w / 2, y, [bg, img, text]).setDepth(10)
  }

  private tabLabel(tab: Tab): string {
    switch (tab) {
      case 'booster':
        return t('boosters')
      case 'character':
        return shopT('tabHeroes')
      case 'frogSkin':
        return t('frogsTab')
      case 'marbleSet':
        return t('marblesTab')
      case 'effects':
        return shopT('tabEffects')
      case 'mystery':
        return shopT('tabChests')
    }
  }

  private tabIcon(tab: Tab): string {
    switch (tab) {
      case 'booster':
        return TEX.power('bomb')
      case 'character':
        return shooterLook(this, itemById('char_fox'), DEFAULT_THEME.frog).key
      case 'frogSkin':
        return TEX.frog
      case 'marbleSet':
        return previewMarble(this, 'gem', 1)
      case 'effects':
        return starIcon(this)
      case 'mystery':
        return chestTexture(this, 'scarab')
    }
  }

  private makeTab(
    x: number,
    y: number,
    w: number,
    h: number,
    tab: Tab,
    active: boolean,
  ): { container: Phaser.GameObjects.Container; setActive(value: boolean): void } {
    const onKey = `shop_tab_on_${Math.round(w)}x${Math.round(h)}`
    const offKey = `shop_tab_off_${Math.round(w)}x${Math.round(h)}`
    panelTexture(this, onKey, w, h, PALETTE.goldInt, { radius: 12 })
    panelTexture(this, offKey, w, h, PALETTE.borderInt, { radius: 12 })
    const bg = this.add.image(0, 0, active ? onKey : offKey)
    const glow = this.add.image(0, 0, onKey).setTint(PALETTE.goldInt).setBlendMode(Phaser.BlendModes.ADD).setAlpha(active ? 0.3 : 0)
    const narrow = w < 130 * this.ui
    const iconSize = narrow ? h * 0.5 : h * 0.66
    const icon = this.add
      .image(narrow ? 0 : -w / 2 + iconSize * 0.72, narrow ? -h * 0.14 : 0, this.tabIcon(tab))
      .setDisplaySize(iconSize, iconSize)
    const text = this.add
      .text(narrow ? 0 : -w / 2 + iconSize * 1.4, narrow ? h * 0.29 : 0, this.tabLabel(tab), {
        fontFamily: FONT,
        fontSize: `${Math.round((narrow ? 10.5 : 14) * this.ui)}px`,
        fontStyle: 'bold',
        color: active ? PALETTE.gold : PALETTE.muted,
        stroke: '#0a0f1c',
        strokeThickness: 3,
      })
      .setOrigin(narrow ? 0.5 : 0, 0.5)
    const room = narrow ? w - 8 : w - iconSize * 1.45 - 6
    if (text.width > room) text.setScale(room / text.width)
    const zone = this.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true })
    const container = this.add.container(x, y, [bg, glow, icon, text, zone]).setDepth(10)
    let on = active
    zone.on('pointerover', () => {
      if (on) return
      Audio.get().sfx.uiHover()
      text.setColor(PALETTE.text)
    })
    zone.on('pointerout', () => !on && text.setColor(PALETTE.muted))
    zone.on('pointerdown', () => {
      if (on || this.overlay) return
      Audio.get().unlock()
      Audio.get().sfx.uiClick()
      this.showTab(tab)
    })
    return {
      container,
      setActive: (value) => {
        on = value
        bg.setTexture(value ? onKey : offKey)
        glow.setAlpha(value ? 0.3 : 0)
        text.setColor(value ? PALETTE.gold : PALETTE.muted)
      },
    }
  }

  // ------------------------------------------------------------ shelf

  private itemsFor(tab: Tab): ShopItem[] {
    const of = (...kinds: string[]) => FULL_CATALOG.filter((i) => kinds.includes(i.kind))
    let items: ShopItem[]
    switch (tab) {
      case 'booster':
        items = [...CATALOG.filter((i) => i.kind === 'booster'), ...of('bundle')]
        break
      case 'character':
        items = of('character')
        break
      case 'frogSkin':
        items = [CLASSIC_FROG, ...of('frogSkin')]
        break
      case 'marbleSet':
        items = [CLASSIC_MARBLES, ...of('marbleSet')]
        break
      case 'effects':
        items = of('trail', 'aimStyle')
        break
      case 'mystery':
        items = of('mystery')
        break
    }
    if (this.sort === 'featured') {
      if (tab === 'booster' || tab === 'effects' || tab === 'mystery') return items
      // Defaults first, then rarity, then price.
      const r = (i: ShopItem) => (isFree(i) ? -1 : RARITY_RANK[i.rarity ?? 'common'])
      return [...items].sort((a, b) => r(a) - r(b) || priceInCoins(a) - priceInCoins(b))
    }
    const dir = this.sort === 'up' ? 1 : -1
    return [...items].sort((a, b) => dir * (priceInCoins(a) - priceInCoins(b)))
  }

  private grid(l: Layout, tab: Tab): { cols: number; rows: number } {
    if (tab === 'mystery') return { cols: 2, rows: 1 }
    if (l.isPortrait) return { cols: 2, rows: 3 }
    return { cols: l.w >= 1000 * l.ui ? 4 : 3, rows: 2 }
  }

  private flip(d: number): void {
    if (this.overlay) return
    const { cols, rows } = this.grid(layoutOf(this), this.tab)
    const count = Math.max(1, Math.ceil(this.itemsFor(this.tab).length / (cols * rows)))
    if (count <= 1) return
    this.pages[this.tab] = ((this.pages[this.tab] ?? 0) + d + count) % count
    Audio.get().sfx.uiClick()
    this.showTab(this.tab, d)
  }

  private showTab(tab: Tab, dir = 0): void {
    this.tab = tab
    for (const tb of this.tabs) tb.setActive(tb.tab === tab)
    if (this.content) {
      this.tweens.killTweensOf(this.content.list)
      this.content.destroy(true)
    }
    this.refreshers = []
    this.animators = []
    this.living.clear()

    const l = layoutOf(this)
    const content = this.add.container(0, 0).setDepth(10)
    this.content = content
    const all = this.itemsFor(tab)
    const { cols, rows } = this.grid(l, tab)
    const per = cols * rows
    const pageCount = Math.max(1, Math.ceil(all.length / per))
    const page = Phaser.Math.Clamp(this.pages[tab] ?? 0, 0, pageCount - 1)
    this.pages[tab] = page
    const items = all.slice(page * per, (page + 1) * per)
    this.pageLabel?.setText(pageCount > 1 ? `${page + 1} / ${pageCount}` : '')
    for (const n of this.pageNav) n.setVisible(pageCount > 1)
    this.sortButton?.container.setVisible(tab !== 'mystery')

    const gap = CARD_GAP * l.ui
    const avail = this.contentBottom - this.contentTop
    const cw = (this.panelW - gap * (cols - 1)) / cols
    const ch = Math.min((avail - gap * (rows - 1)) / rows, cw * (tab === 'mystery' ? 1.2 : 1.35))
    const startX = l.w / 2 - this.panelW / 2 + cw / 2
    const startY = this.contentTop + ch / 2

    const cards = items.map((item, i) => {
      const x = startX + (i % cols) * (cw + gap)
      const y = startY + Math.floor(i / cols) * (ch + gap)
      const card = tab === 'mystery' ? this.chestCard(item, x, y, cw, ch) : this.card(item, x, y, cw, ch)
      content.add(card)
      return card
    })
    if (dir !== 0 && !reducedMotion()) {
      for (const c of cards) {
        const toX = c.x
        c.x += dir * 60 * l.ui
        c.setAlpha(0)
        this.tweens.add({ targets: c, x: toX, alpha: 1, duration: 260, ease: 'Cubic.easeOut' })
      }
    } else {
      appear(this, cards, { delay: 30, step: 40, dy: 18, duration: 280 })
    }
    this.refreshAll()
  }

  // ------------------------------------------------------------ cards

  private label(x: number, y: number, s: string, size: number, color: string, bold = true): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, s, {
        fontFamily: FONT,
        fontSize: `${Math.round(size)}px`,
        fontStyle: bold ? 'bold' : 'normal',
        color,
        stroke: '#05070c',
        strokeThickness: Math.max(2, size * 0.18),
      })
      .setOrigin(0.5)
  }

  private fit(text: Phaser.GameObjects.Text, w: number): Phaser.GameObjects.Text {
    if (text.width > w) text.setScale(w / text.width)
    return text
  }

  /** One collectible / booster card. */
  private card(item: ShopItem, x: number, y: number, w: number, h: number): Phaser.GameObjects.Container {
    const ui = Phaser.Math.Clamp(h / 230, 0.7, 1.35)
    const rarity = item.rarity ?? 'common'
    const rc = RARITY_COLOR[rarity]
    const card = this.add.container(x, y)
    const bg = this.add.image(0, 0, cardTexture(this, w, h, rarity))
    card.add(bg)

    // Legendary frames breathe.
    if (rarity === 'legendary' && !reducedMotion()) {
      const halo = this.add.image(0, -h * 0.2, TEX.glow).setDisplaySize(w * 0.95, h * 0.62).setTint(rc).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.25)
      card.add(halo)
      this.tweens.add({ targets: halo, alpha: 0.08, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    }

    const pvY = -h * 0.19
    const pvSize = Math.min(w * 0.66, h * 0.5)
    const bump = this.preview(item, card, 0, pvY, pvSize, w)

    if (item.kind !== 'booster') {
      const tag = this.label(0, 0, shopT(`rarity_${rarity}`), 10.5 * ui, '#ffffff')
      const rw = tag.width + 16 * ui
      const rh = 18 * ui
      const rib = this.add.image(-w / 2 + 10 * ui + rw / 2, -h / 2 + 12 * ui + rh / 2, ribbonTexture(this, rw, rh, rarity))
      tag.setPosition(rib.x, rib.y)
      card.add([rib, tag])
      if (isLivingSet(item.marbleStyle)) {
        card.add(this.label(w / 2 - 12 * ui, -h / 2 + 12 * ui + rh / 2, shopT('livingSet'), 10 * ui, '#7dffb0').setOrigin(1, 0.5))
      }
    }

    card.add(this.fit(this.label(0, h * 0.09, nameOf(item), 17 * ui, PALETTE.text), w - 16))
    const sub = this.subline(item)
    if (sub) {
      const s = this.add
        .text(0, h * 0.185, sub.text, {
          fontFamily: FONT,
          fontSize: `${Math.round(12 * ui)}px`,
          fontStyle: sub.bold ? 'bold' : 'normal',
          color: sub.color,
          align: 'center',
          wordWrap: { width: w - 20 },
          stroke: '#05070c',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
      if (s.height > h * 0.12) s.setScale((h * 0.12) / s.height)
      card.add(s)
    }

    const price = this.priceTag(0, h * 0.285, item, ui)
    card.add(price)
    const btnW = tryable(item) ? (w - 30 * ui) * 0.6 : w - 24 * ui
    const btnH = Math.min(32 * ui, h * 0.14)
    const btnX = tryable(item) ? -w / 2 + 12 * ui + btnW / 2 : 0
    const button = makeButton(this, btnX, h * 0.4, btnW, btnH, t('buy'), () => this.act(item, bump), {
      fontSize: Math.round(14 * ui),
      accent: isPremium(item) ? GEM_TINT : PALETTE.goldInt,
    })
    card.add(button.container)
    if (tryable(item)) {
      const tw = w - 30 * ui - btnW
      const tryBtn = makeButton(this, w / 2 - 12 * ui - tw / 2, h * 0.4, tw, btnH, shopT('tryOn'), () => this.tryOn(item), {
        fontSize: Math.round(12 * ui),
        accent: rc,
      })
      card.add(tryBtn.container)
    }

    this.refreshers.push(() => {
      const consumable = item.kind === 'booster' || item.kind === 'bundle'
      const owned = !consumable && ownedOrFree(item)
      const equipped = !consumable && isEquipped(item)
      const affordable = (isPremium(item) ? getGems() : coins()) >= item.price
      const slot = item.kind === 'trail' || item.kind === 'aimStyle'
      button.setLabel(equipped ? (slot ? shopT('unequip') : t('equipped')) : owned ? t('equip') : t('buy'))
      button.setEnabled((equipped && slot) || (!equipped && (owned || affordable)))
      price.setVisible(!owned).setAlpha(owned || affordable ? 1 : 0.5)
      bg.setTexture(cardTexture(this, w, h, rarity, equipped ? 'equipped' : owned ? 'owned' : 'shop'))
    })
    return card
  }

  private subline(item: ShopItem): { text: string; color: string; bold?: boolean } | undefined {
    const power = powerOf(item)
    if (power) return { text: `${shopT('power')}: ${shopT(`power_${power.id}`)}`, color: '#ffe08a', bold: true }
    if (item.kind === 'booster') return { text: t(BOOSTER_DESC[item.id] ?? 'boosterAimLineDesc'), color: PALETTE.muted }
    if (item.kind === 'bundle' && item.bundle && !isPremium(item)) {
      const single = Object.entries(item.bundle).reduce((s, [id, n]) => s + (itemById(id)?.price ?? 0) * n, 0)
      const save = Math.round((1 - priceInCoins(item) / single) * 100)
      return save > 0 ? { text: shopT('save', save), color: '#7dffb0', bold: true } : undefined
    }
    if (item.kind === 'aimStyle') return { text: shopT('aimNote'), color: PALETTE.muted }
    if (item.kind === 'trail') return { text: shopT('trailsTitle'), color: PALETTE.muted }
    return undefined
  }

  private priceTag(x: number, y: number, item: ShopItem, ui: number): Phaser.GameObjects.Container {
    const size = 18 * ui
    const premium = isPremium(item)
    const text = this.add
      .text(0, 0, item.price.toLocaleString(getLocale()), {
        fontFamily: FONT,
        fontSize: `${Math.round(17 * ui)}px`,
        fontStyle: 'bold',
        color: premium ? '#e2c8ff' : PALETTE.gold,
        stroke: '#05070c',
        strokeThickness: 3,
      })
      .setOrigin(0, 0.5)
    const total = size + 5 * ui + text.width
    const icon = this.add.image(-total / 2 + size / 2, 0, premium ? TEX.gem : TEX.coin).setDisplaySize(size, size)
    text.setPosition(-total / 2 + size + 5 * ui, 0)
    return this.add.container(x, y, [icon, text])
  }

  /**
   * Live preview of `item` at (x, y) inside `parent`. Returns a "bump"
   * callback for purchase feedback.
   */
  private preview(
    item: ShopItem,
    parent: Phaser.GameObjects.Container,
    x: number,
    y: number,
    size: number,
    cardW: number,
    sink: Animator[] = this.animators,
  ): () => void {
    const add = (o: Phaser.GameObjects.GameObject) => parent.add(o)
    add(this.add.ellipse(x, y + size * 0.42, size * 0.7, size * 0.16, 0x000000, 0.35))
    const bumpOf = (target: Phaser.GameObjects.Image | Phaser.GameObjects.Container) => () => {
      if (reducedMotion()) return
      const sx = target.scaleX
      const sy = target.scaleY
      this.tweens.add({
        targets: target,
        scaleX: sx * 1.18,
        scaleY: sy * 1.18,
        duration: 120,
        yoyo: true,
        ease: 'Back.easeOut',
        onComplete: () => target.setScale(sx, sy),
      })
    }

    switch (item.kind) {
      case 'character':
      case 'frogSkin': {
        const look = shooterLook(this, item.id === CLASSIC_FROG.id ? undefined : item, DEFAULT_THEME.frog)
        if (look.aura !== undefined) {
          const halo = this.add.image(x, y, TEX.glow).setDisplaySize(size * 1.5, size * 1.5).setTint(look.aura).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.35)
          add(halo)
          if (!reducedMotion()) this.tweens.add({ targets: halo, alpha: 0.15, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
        }
        const img = this.add.image(x, y, look.key).setDisplaySize(size, size)
        add(img)
        this.alive(img, look.blinkKey)
        return bumpOf(img)
      }
      case 'marbleSet': {
        const style = item.marbleStyle ?? 'classic'
        if (isLivingSet(style)) this.living.add(style)
        const m = size * 0.42
        const n = 5
        const orbit: Phaser.GameObjects.Image[] = []
        const seams: Phaser.GameObjects.Image[] = []
        createRollGlint(this)
        for (let i = 0; i < n; i++) {
          const img = this.add.image(x, y, previewMarble(this, style, i)).setDisplaySize(m, m)
          add(img)
          orbit.push(img)
          // The marbles roll as they orbit (same seam overlay as in game).
          const seam = this.add.image(x, y, ROLL_GLINT, 0).setDisplaySize(m, m)
          add(seam)
          seams.push(seam)
        }
        const base = orbit[0].scale
        const phase = Math.random() * Math.PI * 2
        const step = (time: number) => {
          const a0 = reducedMotion() ? phase : phase + time / 2600
          orbit.forEach((img, i) => {
            const a = a0 + (i / n) * Math.PI * 2
            const depth = (Math.sin(a) + 1) / 2
            img.setPosition(x + Math.cos(a) * size * 0.42, y + Math.sin(a) * size * 0.16 + size * 0.02)
            img.setScale(base * (0.7 + depth * 0.45))
            img.setAlpha(0.65 + depth * 0.35)
            const seam = seams[i]
            const frame = Math.floor((a0 * 5 + i * 7) * 32 / (Math.PI * 2)) % 32
            seam.setPosition(img.x, img.y).setScale(img.scaleX, img.scaleY).setAlpha(img.alpha)
            seam.setFrame((frame + 32) % 32).setRotation(a + Math.PI / 2)
          })
          // Paint order follows depth: back marbles behind front ones.
          for (const i of [...orbit.keys()].sort((p, q) => orbit[p].y - orbit[q].y)) {
            parent.bringToTop(orbit[i])
            parent.bringToTop(seams[i])
          }
        }
        step(0)
        sink.push(step)
        return () => orbit.forEach((o) => bumpOf(o)())
      }
      case 'trail': {
        const ball = this.add.image(x, y, previewMarble(this, equippedSetStyle(), 1)).setDisplaySize(size * 0.26, size * 0.26)
        add(ball)
        const trail = makeTrail(this, item.trail, sink === this.animators ? 11 : 61)
        let last = 0
        sink.push((time) => {
          const a = time / 700
          ball.setPosition(x + Math.cos(a) * cardW * 0.32, y + Math.sin(a * 2) * size * 0.28)
          if (time - last > 16 && trail && parent.alpha > 0.9) {
            last = time
            const m = parent.getWorldTransformMatrix()
            trail(m.tx + ball.x * m.a, m.ty + ball.y * m.d, BALANCE.colors[1])
          }
        })
        return bumpOf(ball)
      }
      case 'aimStyle': {
        const g = this.add.graphics()
        add(g)
        const frog = this.add.image(x - cardW * 0.26, y + size * 0.3, TEX.frog).setDisplaySize(size * 0.42, size * 0.42)
        add(frog)
        const sight = makeSight(this, item.aimStyle)
        sink.push((time) => {
          const a = -0.75 + Math.sin(time / 900) * 0.3
          frog.setRotation(a + Math.PI / 2)
          g.clear()
          const x0 = frog.x + Math.cos(a) * size * 0.16
          const y0 = frog.y + Math.sin(a) * size * 0.16
          const reach = Math.min(cardW * 0.62, (size * 0.75) / Math.max(0.2, -Math.sin(a)))
          sight?.(g, x0, y0, x0 + Math.cos(a) * reach, y0 + Math.sin(a) * reach)
        })
        return bumpOf(frog)
      }
      case 'bundle': {
        const entries = Object.entries(item.bundle ?? {})
        const group = this.add.container(x, y)
        add(group)
        entries.forEach(([id, count], i) => {
          const ix = (i - (entries.length - 1) / 2) * size * 0.46
          const icon = this.add.image(ix, -size * 0.04, boosterIcon(id)).setDisplaySize(size * 0.4, size * 0.4)
          const n = this.label(ix + size * 0.12, size * 0.18, `×${count}`, size * 0.16, PALETTE.gold)
          group.add([icon, n])
          sink.push((time) => (icon.y = -size * 0.04 + Math.sin(time / 420 + i) * size * 0.03))
        })
        return bumpOf(group)
      }
      default: {
        // Booster: its icon plus the owned count.
        const icon = this.add.image(x, y, boosterIcon(item.id)).setDisplaySize(size * 0.62, size * 0.62)
        add(icon)
        const count = this.label(x + size * 0.32, y + size * 0.28, '', size * 0.17, PALETTE.gold)
        add(count)
        this.refreshers.push(() => {
          const n = getItemCount(item.id)
          count.setText(n > 0 ? `×${n}` : '')
        })
        sink.push((time) => icon.setAngle(Math.sin(time / 600) * 6))
        return bumpOf(icon)
      }
    }
  }

  /** Idle life on a shooter preview: breathing plus blinking. */
  private alive(img: Phaser.GameObjects.Image, blinkKey: string | undefined): void {
    if (reducedMotion()) return
    const sx = img.scaleX
    this.tweens.add({ targets: img, scaleX: { from: sx * 0.98, to: sx * 1.03 }, duration: 1500 + Math.random() * 300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    if (!blinkKey) return
    const open = img.texture.key
    const blink = (): void => {
      this.time.delayedCall(1800 + Math.random() * 3000, () => {
        if (!img.active) return
        img.setTexture(blinkKey)
        this.time.delayedCall(120, () => {
          if (!img.active) return
          img.setTexture(open)
          blink()
        })
      })
    }
    blink()
  }

  // ------------------------------------------------------------ chests

  private chestCard(item: ShopItem, x: number, y: number, w: number, h: number): Phaser.GameObjects.Container {
    const ui = Phaser.Math.Clamp(h / 320, 0.75, 1.4)
    const rarity = item.rarity ?? 'rare'
    const card = this.add.container(x, y)
    card.add(this.add.image(0, 0, cardTexture(this, w, h, rarity)))
    const kind = item.id === 'chest_pharaoh' ? 'pharaoh' : 'scarab'
    const size = Math.min(w * 0.5, h * 0.36)
    const chest = this.add.image(0, -h * 0.26, chestTexture(this, kind)).setDisplaySize(size, size)
    const halo = this.add.image(0, -h * 0.26, TEX.glow).setDisplaySize(size * 1.6, size * 1.4).setTint(RARITY_COLOR[rarity]).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.3)
    card.add([halo, chest])
    const base = chest.y
    this.animators.push((time) => {
      if (!chest.active) return
      if (!this.tweens.isTweening(chest)) chest.y = base + Math.sin(time / 600) * h * 0.012
      halo.setAlpha(0.22 + Math.sin(time / 500) * 0.1)
    })
    card.add(this.fit(this.label(0, -h * 0.065, nameOf(item), 21 * ui, PALETTE.text), w - 20))

    // Honest odds for THIS player right now.
    card.add(this.label(0, h * 0.0, shopT('odds'), 13 * ui, PALETTE.muted))
    const rows = this.add.container(0, 0)
    card.add(rows)
    const notes = this.add
      .text(0, h * 0.25, `${shopT('oddsNote')}\n${shopT('chestHeroesNote')}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(11.5 * ui)}px`,
        color: PALETTE.muted,
        align: 'center',
        wordWrap: { width: w - 24 },
      })
      .setOrigin(0.5)
    card.add(notes)
    card.add(this.priceTag(0, h * 0.335, item, ui * 1.1))
    const button = makeButton(this, 0, h * 0.415, w * 0.6, Math.min(38 * ui, h * 0.1), shopT('openChest'), () => void this.openChest(item, chest, button), {
      fontSize: Math.round(17 * ui),
    })
    card.add(button.container)

    this.refreshers.push(() => {
      rows.removeAll(true)
      const odds = mysteryOdds(item, FULL_CATALOG, getProfile().owned)
      odds.forEach((o, i) => {
        const yy = h * 0.055 + i * 19 * ui
        const c = hex(RARITY_COLOR[o.rarity])
        rows.add([
          this.label(-w * 0.26, yy, shopT(`rarity_${o.rarity}`), 13 * ui, c).setOrigin(0, 0.5),
          this.label(w * 0.08, yy, `${(o.chance * 100).toFixed(o.chance < 0.1 ? 1 : 0)}%`, 13 * ui, '#ffffff'),
          this.label(w * 0.26, yy, `(${o.left})`, 11 * ui, PALETTE.muted, false).setOrigin(1, 0.5),
        ])
      })
      const done = odds.length === 0
      if (done) rows.add(this.label(0, h * 0.1, shopT('collectionComplete'), 15 * ui, '#7dffb0'))
      button.setEnabled(!done && coins() >= item.price)
    })
    return card
  }

  /** A chest purchase in flight: a second tap must not buy a second chest. */
  private chestPending = false

  private async openChest(item: ShopItem, chest: Phaser.GameObjects.Image, button?: { setEnabled(on: boolean): void; container: Phaser.GameObjects.Container }): Promise<void> {
    if (this.overlay || this.chestPending) return
    let prizeId: string | undefined
    if (net.SERVER_MODE) {
      // The server rolls and pays; its answer replaces the local profile.
      this.chestPending = true
      button?.setEnabled(false)
      let res: Awaited<ReturnType<typeof net.openChest>>
      try {
        res = await net.openChest(item.id)
      } finally {
        this.chestPending = false
        if (button?.container.active) button.setEnabled(true)
      }
      if (!res) return
      prizeId = res.itemId
    } else {
      const prize = rollMystery(item, FULL_CATALOG, getProfile().owned, Math.random)
      if (!prize || !spendCoins(item.price)) return
      grantItem(prize.id)
      prizeId = prize.id
    }
    const prize = prizeId ? itemById(prizeId) : undefined
    if (!prize || !this.scene.isActive()) return
    Audio.get().sfx.uiClick()
    if (reducedMotion() || !chest.active) return this.reveal(prize)
    this.tweens.add({
      targets: chest,
      angle: { from: -9, to: 9 },
      duration: 70,
      yoyo: true,
      repeat: 5,
      onComplete: () => {
        chest.setAngle(0)
        this.reveal(prize)
      },
    })
  }

  private reveal(prize: ShopItem): void {
    const l = layoutOf(this)
    const rarity = prize.rarity ?? 'common'
    const rc = RARITY_COLOR[rarity]
    const o = this.openOverlay(l)
    this.cameras.main.flash(260, (rc >> 16) & 0xff, (rc >> 8) & 0xff, rc & 0xff)
    Audio.get().sfx.win()
    const cy = l.h * 0.44
    const R = Math.min(l.w, l.h) * 0.55
    const rays = this.add.graphics()
    rays.fillStyle(rc, 0.16)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      rays.fillTriangle(0, 0, Math.cos(a - 0.08) * R, Math.sin(a - 0.08) * R, Math.cos(a + 0.08) * R, Math.sin(a + 0.08) * R)
    }
    rays.setPosition(l.w / 2, cy).setBlendMode(Phaser.BlendModes.ADD)
    o.add(rays)
    this.overlayAnimators.push((time) => rays.setRotation(time / 4000))
    o.add(this.add.image(l.w / 2, cy, TEX.glow).setDisplaySize(R * 1.2, R * 1.2).setTint(rc).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.55))
    const holder = this.add.container(0, 0)
    o.add(holder)
    const size = Math.min(l.w, l.h) * 0.3
    this.preview(prize, holder, l.w / 2, cy, size, size * 1.6, this.overlayAnimators)
    o.add([
      this.label(l.w / 2, l.h * 0.13, shopT('youGot'), 36 * l.ui, PALETTE.gold),
      this.label(l.w / 2, cy + size * 0.72, nameOf(prize), 28 * l.ui, PALETTE.text),
      this.label(l.w / 2, cy + size * 0.72 + 32 * l.ui, shopT(`rarity_${rarity}`), 17 * l.ui, hex(rc)),
    ])
    const by = l.h * 0.86
    const eq = makeButton(this, l.w / 2 - 110 * l.ui, by, 200 * l.ui, 46 * l.ui, t('equip'), () => {
      this.equip(prize)
      this.closeOverlay()
    })
    const close = makeButton(this, l.w / 2 + 110 * l.ui, by, 200 * l.ui, 46 * l.ui, shopT('close'), () => this.closeOverlay(), {
      accent: PALETTE.borderInt,
    })
    o.add([eq.container, close.container])
    if (!reducedMotion()) {
      holder.setScale(0.2).setPosition(l.w / 2 * 0.8, cy * 0.8)
      this.tweens.add({ targets: holder, scale: 1, x: 0, y: 0, duration: 520, ease: 'Back.easeOut' })
    }
    this.refreshAll()
  }

  // ------------------------------------------------------------ try on

  private openOverlay(l: Layout): Phaser.GameObjects.Container {
    this.closeOverlay()
    const dim = this.add.rectangle(l.w / 2, l.h / 2, l.w, l.h, 0x02040a, 0.82).setInteractive()
    const o = this.add.container(0, 0, [dim]).setDepth(50)
    this.overlay = o
    if (!reducedMotion()) {
      o.setAlpha(0)
      this.tweens.add({ targets: o, alpha: 1, duration: 180 })
    }
    return o
  }

  private closeOverlay(): void {
    this.overlayAnimators = []
    this.overlayRefreshers = []
    if (this.overlay) {
      this.tweens.killTweensOf(this.overlay.list)
      this.overlay.destroy(true)
    }
    this.overlay = undefined
    // Living sets of the closed stage stop repainting; the shelf re-adds its own.
    if (this.content) this.showTab(this.tab)
  }

  /**
   * TRY ON: a small live arena. The shooter (the item itself, or the
   * equipped one) aims at the pointer and keeps firing marbles of the
   * previewed set with the previewed trail and aim line.
   */
  private tryOn(item: ShopItem): void {
    const l = layoutOf(this)
    const o = this.openOverlay(l)
    const rarity = item.rarity ?? 'common'
    const rc = RARITY_COLOR[rarity]
    const pw = Math.min(l.w * 0.94, 660 * l.ui)
    const ph = Math.min(l.h * 0.94, (l.isPortrait ? 900 : 620) * l.ui)
    const px = l.w / 2
    const py = l.h / 2
    const key = `tryon_${Math.round(pw)}x${Math.round(ph)}_${rarity}`
    panelTexture(this, key, pw, ph, rc, { radius: 18 })
    o.add(this.add.image(px, py, key))

    const top = py - ph / 2
    const sw = pw - 36 * l.ui
    const sh = ph * 0.56
    const sx = px - sw / 2
    const sy = top + 56 * l.ui
    o.add(this.add.rectangle(px, sy + sh / 2, sw, sh, 0x070b16, 0.92).setStrokeStyle(2, rc, 0.7))
    const spot = this.add.image(px, sy + sh * 0.7, TEX.glow).setDisplaySize(sw * 0.8, sh * 0.9).setTint(rc).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.18)
    o.add(spot)
    const title = this.fit(this.label(px, top + 28 * l.ui, nameOf(item), 24 * l.ui, PALETTE.text), pw - 180 * l.ui)
    const tag = this.label(0, 0, shopT(`rarity_${rarity}`), 11 * l.ui, '#ffffff')
    const rw = tag.width + 16 * l.ui
    const rib = this.add.image(px - pw / 2 + 18 * l.ui + rw / 2, top + 28 * l.ui, ribbonTexture(this, rw, 20 * l.ui, rarity))
    tag.setPosition(rib.x, rib.y)
    o.add([title, rib, tag])

    // What to show: the item itself where it is part of the look.
    const skinId = getEquippedSkin()
    const isShooter = item.kind === 'character' || item.kind === 'frogSkin'
    const shooterItem = isShooter ? (item.id === CLASSIC_FROG.id ? undefined : item) : skinId ? itemById(skinId) : undefined
    const setStyle = item.kind === 'marbleSet' ? (item.marbleStyle ?? 'classic') : equippedSetStyle()
    const trailId = item.kind === 'trail' ? item.trail : itemById(getEquippedCosmetic('trail') ?? '')?.trail
    const aimId = item.kind === 'aimStyle' ? item.aimStyle : itemById(getEquippedCosmetic('aimStyle') ?? '')?.aimStyle
    if (isLivingSet(setStyle)) this.living.add(setStyle)

    // A short sample chain rolling across the top of the stage.
    const m = Math.min(sh * 0.13, 40 * l.ui)
    const chain: Phaser.GameObjects.Image[] = []
    const seams: Phaser.GameObjects.Image[] = []
    const rollsOwn = setStyle === 'classic'
    if (!rollsOwn) createRollGlint(this)
    for (let i = 0; i < 12; i++) {
      const img = this.add.image(0, 0, previewMarble(this, setStyle, i % BALANCE.colors.length)).setDisplaySize(m, m)
      chain.push(img)
      o.add(img)
      if (!rollsOwn) {
        const seam = this.add.image(0, 0, ROLL_GLINT, 0).setDisplaySize(m, m)
        seams.push(seam)
        o.add(seam)
      }
    }
    const ax = px
    const ay = sy + sh * 0.7
    const size = Math.min(sh * 0.5, 210 * l.ui)
    const look = shooterLook(this, shooterItem, DEFAULT_THEME.frog)
    if (look.aura !== undefined) {
      o.add(this.add.image(ax, ay, TEX.glow).setDisplaySize(size * 1.8, size * 1.8).setTint(look.aura).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.35))
    }
    const g = this.add.graphics()
    o.add(g)
    const hero = this.add.image(ax, ay, look.key).setDisplaySize(size, size)
    o.add(hero)
    this.alive(hero, look.blinkKey)
    const ms = size / 3.4
    const loaded = this.add.image(ax, ay, previewMarble(this, setStyle, 0)).setDisplaySize(ms, ms)
    o.add(loaded)
    const sight = makeSight(this, aimId)
    const trail = makeTrail(this, trailId, 60)
    let angle = -Math.PI / 2
    let aimed = false
    // Power demo: a shove of the sample chain and a held aim while casting.
    const shove = { v: 0 }
    let demoAimUntil = 0
    const onMove = (p: Phaser.Input.Pointer): void => {
      if (p.x > sx && p.x < sx + sw && p.y > sy && p.y < sy + sh) {
        angle = Math.atan2(p.y - ay, p.x - ax)
        aimed = true
      }
    }
    this.input.on('pointermove', onMove)
    o.once(Phaser.GameObjects.Events.DESTROY, () => this.input.off('pointermove', onMove))
    const shots: Array<{ img: Phaser.GameObjects.Image; vx: number; vy: number; color: number }> = []
    let colorIndex = 0
    let lastShot = 0
    let lastT = 0
    this.overlayAnimators.push((time) => {
      const dt = lastT ? Math.min(0.05, (time - lastT) / 1000) : 0
      lastT = time
      if (!aimed && time > demoAimUntil) angle = -Math.PI / 2 + Math.sin(time / 1100) * 0.9
      hero.setRotation(angle + Math.PI / 2)
      const mo = size * 0.34
      const x0 = ax + Math.cos(angle) * mo
      const y0 = ay + Math.sin(angle) * mo
      loaded.setPosition(x0, y0)
      chain.forEach((img, i) => {
        const f = (((i / chain.length + time / 9000 + shove.v) % 1) + 1) % 1
        img.setPosition(sx + m + f * (sw - m * 2), sy + m * 0.9 + Math.sin(f * Math.PI) * sh * 0.12)
        const seam = seams[i]
        if (seam) {
          const travelled = (f * (sw - m * 2)) / (Math.PI * m)
          seam.setPosition(img.x, img.y).setFrame(((Math.floor(travelled * 32) % 32) + 32) % 32)
        }
      })
      g.clear()
      const len = Math.max(sw, sh)
      if (sight) sight(g, x0, y0, x0 + Math.cos(angle) * len, y0 + Math.sin(angle) * len)
      if (time - lastShot > 650) {
        lastShot = time
        const img = this.add.image(x0, y0, loaded.texture.key).setDisplaySize(ms, ms)
        o.add(img)
        o.bringToTop(hero)
        o.bringToTop(loaded)
        const speed = sh * 1.6
        shots.push({ img, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, color: BALANCE.colors[colorIndex] })
        colorIndex = (colorIndex + 1) % BALANCE.colors.length
        loaded.setTexture(previewMarble(this, setStyle, colorIndex))
        if (!reducedMotion()) {
          const s = hero.scaleY
          this.tweens.add({ targets: hero, scaleY: s * 0.9, duration: 70, yoyo: true, onComplete: () => hero.setScale(hero.scaleX, s) })
        }
      }
      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i]
        s.img.x += s.vx * dt
        s.img.y += s.vy * dt
        trail?.(s.img.x, s.img.y, s.color)
        if (s.img.x < sx + ms / 2 || s.img.x > sx + sw - ms / 2 || s.img.y < sy + ms / 2 || s.img.y > sy + sh - ms / 2) {
          s.img.destroy()
          shots.splice(i, 1)
        }
      }
    })

    // The hero shows its power on the sample chain.
    const shown = powerOf(item)
    if (shown && isPowerId(shown.id)) {
      startPowerDemo(
        {
          scene: this,
          layer: o,
          x: sx,
          y: sy,
          w: sw,
          h: sh,
          hero,
          loaded,
          chain,
          reduced: reducedMotion(),
          nudge: (by) => {
            this.tweens.add({ targets: shove, v: shove.v + by, duration: 500, ease: 'Cubic.easeOut' })
          },
          aim: (p) => {
            angle = Math.atan2(p.y - ay, p.x - ax)
            demoAimUntil = this.time.now + 900
          },
        },
        shown.id,
      )
    }

    // Info lines.
    let infoY = sy + sh + 16 * l.ui
    const power = powerOf(item)
    const lines: Array<[string, string, number]> = []
    if (power) {
      lines.push([`${shopT('power')}: ${shopT(`power_${power.id}`)}`, '#ffe08a', 19])
      lines.push([shopT(`power_${power.id}_desc`), PALETTE.text, 15])
      // The meter scales with the level's size (chargeFor): show the number the
      // player will actually see, on the level they are at.
      const charge = chargeFor(power, levelSpec(getLevelReached()).balls)
      lines.push([`${shopT('chargeOnLevel', charge)} · ${shopT('powerHow')}`, PALETTE.muted, 12.5])
    } else if (item.kind === 'aimStyle') lines.push([shopT('aimNote'), PALETTE.muted, 14])
    else if (item.kind === 'marbleSet' && isLivingSet(setStyle)) lines.push([shopT('livingSet'), '#7dffb0', 15])
    for (const [s, c, f] of lines) {
      const tx = this.add
        .text(px, infoY, s, {
          fontFamily: FONT,
          fontSize: `${Math.round(f * l.ui)}px`,
          fontStyle: f > 16 ? 'bold' : 'normal',
          color: c,
          align: 'center',
          wordWrap: { width: pw - 40 },
        })
        .setOrigin(0.5, 0)
      o.add(tx)
      infoY += tx.height + 5 * l.ui
    }

    // Actions.
    const by = py + ph / 2 - 34 * l.ui
    const act = makeButton(this, px - 105 * l.ui, by, 190 * l.ui, 44 * l.ui, t('buy'), () => this.act(item, () => {}), {
      accent: isPremium(item) ? GEM_TINT : PALETTE.goldInt,
      fontSize: Math.round(17 * l.ui),
    })
    const close = makeButton(this, px + 105 * l.ui, by, 190 * l.ui, 44 * l.ui, shopT('close'), () => this.closeOverlay(), {
      accent: PALETTE.borderInt,
      fontSize: Math.round(17 * l.ui),
    })
    o.add([act.container, close.container])
    const price = this.priceTag(px - 105 * l.ui, by - 34 * l.ui, item, l.ui)
    o.add(price)
    this.overlayRefreshers.push(() => {
      const owned = ownedOrFree(item)
      const equipped = isEquipped(item)
      const affordable = (isPremium(item) ? getGems() : coins()) >= item.price
      act.setLabel(equipped ? t('equipped') : owned ? t('equip') : t('buy'))
      act.setEnabled(!equipped && (owned || affordable))
      price.setVisible(!owned)
    })
    this.refreshAll()
  }

  // ------------------------------------------------------------ actions

  private equip(item: ShopItem): void {
    switch (item.kind) {
      case 'frogSkin':
      case 'character': {
        const id = item.id === CLASSIC_FROG.id ? undefined : item.id
        equipSkin(id)
        net.equip(id)
        break
      }
      case 'marbleSet': {
        const id = item.id === CLASSIC_MARBLES.id ? undefined : item.id
        equipMarbleSet(id)
        net.equipMarbles(id)
        break
      }
      case 'trail':
      case 'aimStyle':
        equipCosmetic(item.kind, item.id)
        net.equipCosmetic(item.kind, item.id)
        break
    }
  }

  /** The card's main button: buy, equip, or (for trails/aims) unequip. */
  private act(item: ShopItem, bump: () => void): void {
    if (item.kind === 'booster' || item.kind === 'bundle') {
      const paid = isPremium(item) ? debitGems(item.price) : spendCoins(item.price)
      if (!paid) return
      if (item.kind === 'booster') addItem(item.id)
      else for (const [id, n] of Object.entries(item.bundle ?? {})) addItem(id, n)
      net.buy(item.id)
      Audio.get().sfx.match(3, 4)
      bump()
      this.refreshAll()
      return
    }
    if (isEquipped(item)) {
      if (item.kind === 'trail' || item.kind === 'aimStyle') {
        equipCosmetic(item.kind, undefined)
        net.equipCosmetic(item.kind, undefined)
        this.refreshAll()
      }
      return
    }
    if (ownedOrFree(item)) {
      this.equip(item)
      Audio.get().sfx.uiClick()
      bump()
      this.refreshAll()
      return
    }
    const paid = isPremium(item) ? debitGems(item.price) : spendCoins(item.price)
    if (!paid) return
    grantItem(item.id)
    net.buy(item.id)
    // Bought = worn at once: the reward must show the moment you pay.
    this.equip(item)
    Audio.get().sfx.win()
    const rc = RARITY_COLOR[item.rarity ?? 'common']
    if (item.rarity === 'epic' || item.rarity === 'legendary') this.cameras.main.flash(260, (rc >> 16) & 0xff, (rc >> 8) & 0xff, rc & 0xff)
    bump()
    this.refreshAll()
  }

  private refreshAll(): void {
    for (const refresh of this.refreshers) refresh()
    for (const refresh of this.overlayRefreshers) refresh()
  }
}
