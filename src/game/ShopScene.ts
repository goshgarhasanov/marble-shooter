import Phaser from 'phaser'
import { Audio } from '../audio'
import { BALANCE } from '../core'
import { CATALOG, FULL_CATALOG, isPremium, type ItemKind, type ShopItem } from '../core/shop'
import { getLocale, t } from '../i18n'
import {
  addItem,
  debitGems,
  equipMarbleSet,
  equipSkin,
  getEquippedMarbleSet,
  getEquippedSkin,
  getGems,
  getItemCount,
  grantItem,
  isOwned,
} from '../profile'
import { coins, onCoinsChanged, spendCoins } from '../wallet'
import * as net from '../net/server'
import { layoutOf, onResize, type Layout } from './layout'
import type { FrogStyleId } from './frogStyles'
import {
  createAllTextures,
  createMarbleSetPreview,
  createPremiumFrog,
  drawBackground,
  frogCursorCss,
  TEX,
} from './textures'
import { DEFAULT_THEME } from './theme'
import {
  appear,
  countUp,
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
 * Mağaza.
 *
 * Sekme sırası bilinçli: **güçlendirmeler önce**. Portal oyunlarında mağazası
 * olanların hemen hepsi coin'i tüketilebilir güçlendirmeye harcatıyor;
 * kozmetik tek başına para birimini anlamlı kılmıyor çünkü bir kez alınıp
 * bitiyor. Deriler ikinci sekmede: hedef olarak dururlar, ama açılış ekranı
 * oyuncuya "coin ne işe yarar" sorusunun oynanışa dokunan cevabını verir.
 *
 * Katalog ve fiyatlar burada DEĞİL (`src/core/shop.ts`, `src/core/balance.ts`);
 * bu dosya yalnızca gösterim ve satın alma akışı.
 */

/** Kart ölçüleri (ölçeklenmemiş). */
const BOOSTER_ROW_H = 120
const CARD_GAP = 12
/** Collection cards per page (frogs / marbles). */
const PER_PAGE = 6
/** Pseudo item: going back to the classic glass marbles. */
const CLASSIC_MARBLES: ShopItem = {
  id: 'marbles_classic',
  kind: 'marbleSet',
  price: 0,
  nameKey: 'classicMarbles',
  marbleStyle: 'classic',
}
const PREMIUM_TINT = 0xb56cff

/** Booster açıklamaları — anahtarlar katalog kimlikleriyle aynı. */
const BOOSTER_DESC: Record<string, Parameters<typeof t>[0]> = {
  aimLine: 'boosterAimLineDesc',
  startBomb: 'boosterStartBombDesc',
  extraLife: 'boosterExtraLifeDesc',
}

/**
 * Booster simgesi. Güç toplarının ikonları zaten üretiliyor; ekstra can için
 * HUD'daki can simgesinin aynısı (kurbağa) kullanılıyor — oyuncu simgeyi
 * oyunun içinden tanıyor.
 */
function boosterIcon(item: ShopItem): string {
  if (item.effect === 'startBomb') return TEX.power('bomb')
  if (item.effect === 'aimLine') return TEX.power('accuracy')
  return TEX.frog
}

export class ShopScene extends Phaser.Scene {
  /** Açık sekme. Varsayılan booster — bkz. dosya başı. */
  private tab: ItemKind = 'booster'
  private ui = 1
  private panelW = 0
  private contentTop = 0
  private contentBottom = 0

  /** Sekme içeriği; sekme değişince tek parça hâlinde yenilenir. */
  private content?: Phaser.GameObjects.Container
  /** Kart durumlarını (fiyat yeterliliği, sahiplik) tazeleyen geri çağrılar. */
  private refreshers: Array<() => void> = []

  private coinText?: Phaser.GameObjects.Text
  private gemText?: Phaser.GameObjects.Text
  /** Open page per collection tab. */
  private pages: Partial<Record<ItemKind, number>> = {}
  private tabs: Array<{ kind: ItemKind; setActive(value: boolean): void }> = []

  constructor() {
    super('shop')
  }

  create(): void {
    const l = layoutOf(this)
    this.ui = l.ui
    this.refreshers = []
    this.tabs = []

    createAllTextures(this)
    // Derilerin gerçek görüntüsü kutucukta duruyor: adı "Menekşe" olan bir
    // ürünü rengini görmeden almak, satın almayı kumara çeviriyordu.
    for (const item of CATALOG) {
      if (item.kind === 'frogSkin' && item.color !== undefined) {
        createAllTextures(this, { ...DEFAULT_THEME, frog: item.color })
      }
    }

    drawBackground(this, l.w, l.h)
    nebula(this, l.w, l.h, BALANCE.colors)
    twinkles(this, l.w, l.h, l.isPortrait ? 14 : 20)
    this.input.setDefaultCursor(frogCursorCss(this))
    fadeInScene(this)

    const cx = l.w / 2
    this.panelW = Math.min(l.w * 0.94, 660 * l.ui)
    const left = cx - this.panelW / 2
    const right = cx + this.panelW / 2

    const back = makeButton(
      this,
      cx,
      l.h - 44 * l.ui,
      Math.min(l.w * 0.5, 230 * l.ui),
      50 * l.ui,
      t('back'),
      () => transitionTo(this, 'menu'),
      { fontSize: Math.round(20 * l.ui), accent: PALETTE.borderInt },
    )
    back.container.setDepth(10)

    // --- Başlık ve canlı bakiye ---
    const headY = l.h * 0.045 + 22 * l.ui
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

    const balance = this.buildCoinBadge(right, headY, l.ui)
    const gemBadge = this.buildGemBadge(right - balance.getBounds().width - 10 * l.ui, headY, l.ui)

    // Bakiye cüzdanı dinliyor: satın alma, ödüllü reklam ya da başka bir
    // sahnenin yazdığı coin anında burada görünür.
    const off = onCoinsChanged((value) => {
      this.coinText?.setText(value.toLocaleString(getLocale()))
      this.gemText?.setText(getGems().toLocaleString(getLocale()))
      this.bump(balance)
      this.refreshAll()
    })
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off)

    // --- Sekmeler ---
    const tabsY = headY + 44 * l.ui
    const tabW = (this.panelW - 20 * l.ui) / 3
    const tabH = 42 * l.ui

    const tabDefs: Array<[ItemKind, string]> = [
      ['booster', t('boosters')],
      ['frogSkin', t('frogsTab')],
      ['marbleSet', t('marblesTab')],
    ]
    const tabParts = tabDefs.map(([kind, label], i) => {
      const tab = this.makeTab(
        left + tabW / 2 + i * (tabW + 10 * l.ui),
        tabsY,
        tabW,
        tabH,
        label,
        kind === this.tab,
        () => this.showTab(kind),
      )
      this.tabs.push({ kind, setActive: tab.setActive })
      return tab.container
    })

    this.contentTop = tabsY + tabH / 2 + 16 * l.ui
    this.contentBottom = back.container.y - 40 * l.ui

    this.showTab(this.tab)

    appear(this, [title, gemBadge, balance], { delay: 0, step: 50, dy: -16 })
    appear(this, tabParts, { delay: 120, step: 60, dy: 14 })
    appear(this, [back.container], { delay: 420, dy: 18 })

    onResize(this, () => this.scene.restart())
  }

  /** Coin rozeti: simge + sayı. Sayı ilk açılışta sayarak dolar. */
  private buildCoinBadge(right: number, y: number, ui: number): Phaser.GameObjects.Container {
    const value = coins()
    const text = this.add
      .text(0, 0, value.toLocaleString(getLocale()), {
        fontFamily: FONT,
        fontSize: `${Math.round(22 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
      })
      .setOrigin(0, 0.5)
    this.coinText = text

    const iconSize = 24 * ui
    const padX = 14 * ui
    // Rozet genişliği en az dört haneye göre: bakiye 9'dan 10'a çıkınca
    // rozetin büyüyüp yerinden oynaması ucuz görünüyordu.
    const w = Math.round(Math.max(text.width, 46 * ui) + iconSize + padX * 2)
    const h = Math.round(38 * ui)

    const key = `shop_coin_${w}x${h}`
    panelTexture(this, key, w, h, PALETTE.goldInt, { radius: Math.round(10 * ui) })

    const bg = this.add.image(0, 0, key)
    const icon = this.add
      .image(-w / 2 + padX + iconSize / 2, 0, TEX.coin)
      .setDisplaySize(iconSize, iconSize)
    text.setPosition(-w / 2 + padX + iconSize + 6 * ui, 0)

    const container = this.add.container(right - w / 2, y, [bg, icon, text]).setDepth(10)
    countUp(this, text, value, (v) => v.toLocaleString(getLocale()), { delay: 180, duration: 700 })
    return container
  }

  /** 💎 balance, right-aligned at `right`. */
  private buildGemBadge(right: number, y: number, ui: number): Phaser.GameObjects.Container {
    const value = getGems()
    const text = this.add
      .text(0, 0, value.toLocaleString(getLocale()), {
        fontFamily: FONT,
        fontSize: `${Math.round(22 * ui)}px`,
        fontStyle: 'bold',
        color: '#bfe9ff',
      })
      .setOrigin(0, 0.5)
    this.gemText = text
    const iconSize = 26 * ui
    const padX = 12 * ui
    const w = Math.round(Math.max(text.width, 30 * ui) + iconSize + padX * 2)
    const h = Math.round(38 * ui)
    const key = `shop_gem_${w}x${h}`
    panelTexture(this, key, w, h, PREMIUM_TINT, { radius: Math.round(10 * ui) })
    const bg = this.add.image(0, 0, key)
    const icon = this.add.image(-w / 2 + padX + iconSize / 2, 0, TEX.gem).setDisplaySize(iconSize, iconSize)
    text.setPosition(-w / 2 + padX + iconSize + 6 * ui, 0)
    return this.add.container(right - w / 2, y, [bg, icon, text]).setDepth(10)
  }

  /**
   * Sekme başlığı.
   *
   * `makeButton` kullanılmadı: seçili sekme ile seçilmemiş sekme arasındaki
   * fark DOLGUDAN okunmalı (altın dolu / boş çerçeve) ve düğme bileşeni
   * aksanını sonradan değiştirmeye izin vermiyor.
   */
  private makeTab(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    active: boolean,
    onClick: () => void,
  ): { container: Phaser.GameObjects.Container; setActive(value: boolean): void } {
    const onKey = `shop_tab_on_${Math.round(w)}x${Math.round(h)}`
    const offKey = `shop_tab_off_${Math.round(w)}x${Math.round(h)}`
    panelTexture(this, onKey, w, h, PALETTE.goldInt, { radius: 12 })
    panelTexture(this, offKey, w, h, PALETTE.borderInt, { radius: 12 })

    const bg = this.add.image(0, 0, active ? onKey : offKey)
    const glow = this.add
      .image(0, 0, onKey)
      .setTint(PALETTE.goldInt)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(active ? 0.28 : 0)

    const text = this.add
      .text(0, 0, label, {
        fontFamily: FONT,
        fontSize: `${Math.round(17 * this.ui)}px`,
        fontStyle: 'bold',
        color: active ? PALETTE.gold : PALETTE.muted,
        stroke: '#0a0f1c',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
    // Uzun çeviriler ("GÜÇLENDİRMELER", "СКИНЫ ЛЯГУШКИ") sekmeye sığmıyordu.
    if (text.width > w - 16) text.setScale((w - 16) / text.width)

    const zone = this.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true })
    const container = this.add.container(x, y, [bg, glow, text, zone]).setDepth(10)

    let on = active
    zone.on('pointerover', () => {
      if (on) return
      Audio.get().sfx.uiHover()
      text.setColor(PALETTE.text)
    })
    zone.on('pointerout', () => {
      if (on) return
      text.setColor(PALETTE.muted)
    })
    zone.on('pointerdown', () => {
      if (on) return
      Audio.get().unlock()
      Audio.get().sfx.uiClick()
      onClick()
    })

    return {
      container,
      setActive: (value) => {
        on = value
        bg.setTexture(value ? onKey : offKey)
        glow.setAlpha(value ? 0.28 : 0)
        text.setColor(value ? PALETTE.gold : PALETTE.muted)
      },
    }
  }

  /** Sekmeyi değiştirir ve içeriği baştan kurar. */
  private showTab(kind: ItemKind): void {
    this.tab = kind
    for (const tab of this.tabs) tab.setActive(tab.kind === kind)

    // Eski kartların tween'leri önce durduruluyor: yok edilmiş bir hedefe
    // devam eden giriş animasyonu bir sonraki sekmede hata veriyordu.
    if (this.content) {
      this.tweens.killTweensOf(this.content.list)
      this.content.destroy(true)
    }
    this.refreshers = []

    const l = layoutOf(this)
    const content = this.add.container(0, 0).setDepth(10)
    this.content = content

    const cards =
      kind === 'booster' ? this.buildBoosterList(l, content) : this.buildCollectionGrid(l, content, kind)

    appear(this, cards, { delay: 40, step: 55, dy: 18, duration: 280 })
    this.refreshAll()
  }

  /** Güçlendirmeler: tam genişlik satırlar — açıklamaya yer kalsın. */
  private buildBoosterList(
    l: Layout,
    parent: Phaser.GameObjects.Container,
  ): Phaser.GameObjects.Container[] {
    const items = CATALOG.filter((item) => item.kind === 'booster')
    const gap = CARD_GAP * l.ui
    const avail = this.contentBottom - this.contentTop

    // Kartlar alanı bölüşüyor: ölçek yalnızca `l.ui`ye bağlı kalınca dikey
    // telefonda üç kart ekranın üçte birine sıkışıp altta 400 px'lik ölü bir
    // bant bırakıyordu. Taban 0,86 (okunurluk), tavan 1,25 (yazılar kartın
    // sabit genişliğini zorlamasın).
    const u = Phaser.Math.Clamp(
      (avail - gap * (items.length - 1)) / (BOOSTER_ROW_H * items.length),
      Math.max(l.ui, 0.86),
      1.25,
    )

    const rowH = BOOSTER_ROW_H * u
    const totalH = rowH * items.length + gap * (items.length - 1)
    // Artan boşluk ORTALANMIYOR, tavanlanıyor: uzun telefonda kartlar ekranın
    // ortasına düşüp sekmelerle aralarında 100 px'lik ölü bant bırakıyordu.
    // Liste sekmelerin hemen altından başlamalı — okuma sırası öyle.
    const slack = Math.min(Math.max(0, (avail - totalH) / 2), 24 * l.ui)
    const startY = this.contentTop + slack + rowH / 2

    return items.map((item, i) => {
      const card = this.boosterCard(item, l.w / 2, startY + i * (rowH + gap), this.panelW, rowH, u)
      parent.add(card)
      return card
    })
  }

  /**
   * Tek booster satırı.
   *
   * Yerleşim İKİ KATLI: üstte simge + ad + açıklama, altta fiyat ve satın alma.
   * Fiyatı düğmeyle birlikte sağa yığmak geniş ekranda çalışıyordu ama dikey
   * telefonda (366 px kart) açıklama düğmenin altına giriyordu — kartın
   * genişliği sabit, yazılar ise ölçekle büyüyor.
   */
  private boosterCard(
    item: ShopItem,
    x: number,
    y: number,
    w: number,
    h: number,
    u: number,
  ): Phaser.GameObjects.Container {
    const key = `shop_row_${Math.round(w)}x${Math.round(h)}`
    panelTexture(this, key, w, h, PALETTE.borderInt, { radius: 14 })

    const left = -w / 2
    const iconSize = Math.min(58 * u, h * 0.42)
    const icon = this.add.image(left + 44 * u, -h * 0.06, boosterIcon(item)).setDisplaySize(iconSize, iconSize)

    // Envanterdeki adet simgenin köşesinde: klasik envanter işareti, hem yer
    // kaplamıyor hem de "bu üründen bende var" bilgisi ürüne yapışık kalıyor.
    const count = this.add
      .text(icon.x + iconSize * 0.42, icon.y + iconSize * 0.42, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * u)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#0a0f1c',
        strokeThickness: 4,
      })
      .setOrigin(0.5)

    const textX = left + 84 * u
    const btnW = Math.min(150 * u, w * 0.4)
    const btnX = w / 2 - btnW / 2 - 16 * u

    const name = this.add
      .text(textX, -h * 0.3, t(item.nameKey as Parameters<typeof t>[0]), {
        fontFamily: FONT,
        fontSize: `${Math.round(20 * u)}px`,
        fontStyle: 'bold',
        color: PALETTE.text,
      })
      .setOrigin(0, 0.5)

    const desc = this.add
      .text(textX, -h * 0.06, t(BOOSTER_DESC[item.id] ?? 'boosterAimLineDesc'), {
        fontFamily: FONT,
        fontSize: `${Math.round(13 * u)}px`,
        color: PALETTE.muted,
        wordWrap: { width: w / 2 + btnX - btnW / 2 - textX - 14 * u },
      })
      .setOrigin(0, 0.5)

    const price = this.priceTagLeft(textX, h * 0.22, item.price, u)

    const button = makeButton(
      this,
      btnX,
      h * 0.24,
      btnW,
      34 * u,
      t('buy'),
      () => this.buyBooster(item, count),
      { fontSize: Math.round(16 * u) },
    )

    // Devre dışı düğmenin SEBEBİ görünür olmalı: sönük bir düğme tek başına
    // "bozuk mu, pahalı mı" ayrımını yapmıyordu.
    const reason = this.add
      .text(textX, h * 0.41, t('notEnoughCoins'), {
        fontFamily: FONT,
        fontSize: `${Math.round(11.5 * u)}px`,
        color: PALETTE.red,
      })
      .setOrigin(0, 0.5)
      .setVisible(false)

    const card = this.add.container(x, y, [
      this.add.image(0, 0, key),
      icon,
      count,
      name,
      desc,
      price.container,
      button.container,
      reason,
    ])

    this.refreshers.push(() => {
      const owned = getItemCount(item.id)
      count.setText(owned > 0 ? `×${owned}` : '')
      const affordable = coins() >= item.price
      button.setEnabled(affordable)
      reason.setVisible(!affordable)
    })

    return card
  }

  /**
   * Frogs / marble sets: a paged card grid. Coin items first, premium (gem)
   * items after them — the cheap shelf at eye level, the treasure further in.
   */
  private buildCollectionGrid(
    l: Layout,
    parent: Phaser.GameObjects.Container,
    kind: ItemKind,
  ): Phaser.GameObjects.Container[] {
    const all = [
      ...(kind === 'marbleSet' ? [CLASSIC_MARBLES] : []),
      ...FULL_CATALOG.filter((item) => item.kind === kind),
    ]
    const pageCount = Math.max(1, Math.ceil(all.length / PER_PAGE))
    const page = Phaser.Math.Clamp(this.pages[kind] ?? 0, 0, pageCount - 1)
    this.pages[kind] = page
    const items = all.slice(page * PER_PAGE, (page + 1) * PER_PAGE)

    const cols = l.isPortrait || l.w < 720 ? 2 : 3
    const rows = Math.ceil(PER_PAGE / cols)
    const gap = CARD_GAP * l.ui
    const navH = pageCount > 1 ? 44 * l.ui : 0

    const avail = this.contentBottom - this.contentTop - navH
    const cw = (this.panelW - gap * (cols - 1)) / cols
    const ch = Math.min((avail - gap * (rows - 1)) / rows, cw * 1.15)

    const gridH = ch * rows + gap * (rows - 1)
    const startX = l.w / 2 - this.panelW / 2 + cw / 2
    const startY = this.contentTop + ch / 2

    const cards = items.map((item, i) => {
      const card = this.collectionCard(
        item,
        startX + (i % cols) * (cw + gap),
        startY + Math.floor(i / cols) * (ch + gap),
        cw,
        ch,
      )
      parent.add(card)
      return card
    })

    if (pageCount > 1) {
      const y = this.contentTop + gridH + navH / 2 + 4 * l.ui
      const label = this.add
        .text(l.w / 2, y, `${page + 1} / ${pageCount}`, {
          fontFamily: FONT,
          fontSize: `${Math.round(18 * l.ui)}px`,
          fontStyle: 'bold',
          color: PALETTE.text,
        })
        .setOrigin(0.5)
      const go = (d: number) => () => {
        this.pages[kind] = (page + d + pageCount) % pageCount
        this.showTab(kind)
      }
      const bw = 64 * l.ui
      const prev = makeButton(this, l.w / 2 - 90 * l.ui, y, bw, 36 * l.ui, '◀', go(-1), {
        fontSize: Math.round(18 * l.ui),
      })
      const next = makeButton(this, l.w / 2 + 90 * l.ui, y, bw, 36 * l.ui, '▶', go(1), {
        fontSize: Math.round(18 * l.ui),
      })
      parent.add([label, prev.container, next.container])
      cards.push(prev.container, next.container)
    }
    return cards
  }

  /** One collection card: preview, name, price (coins or gems) and a state button. */
  private collectionCard(
    item: ShopItem,
    x: number,
    y: number,
    w: number,
    h: number,
  ): Phaser.GameObjects.Container {
    // Yazı ölçeği ekranın değil KARTIN boyutundan geliyor: dikey telefonda
    // `l.ui` 0,62'ye düşüyor ve koca kartın içindeki ad 10 px kalıyordu.
    const ui = Phaser.Math.Clamp(h / 175, 0.78, 1.3)
    const premium = isPremium(item)
    const color = item.color ?? (premium ? PREMIUM_TINT : DEFAULT_THEME.frog)
    const key = `shop_card_${premium ? 'p' : 'n'}_${Math.round(w)}x${Math.round(h)}`
    panelTexture(this, key, w, h, premium ? PREMIUM_TINT : PALETTE.borderInt, { radius: 14 })

    const bg = this.add.image(0, 0, key)

    // Derinin rengi kartın zemininde de yansıyor: beş gri kutu içinde beş
    // küçük kurbağa aramak yerine renk uzaktan seçiliyor.
    const halo = this.add
      .image(0, -h * 0.26, TEX.glow)
      .setDisplaySize(w * 0.8, h * 0.56)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(premium ? 0.3 : 0.14)
    if (premium && !reducedMotion()) {
      this.tweens.add({ targets: halo, alpha: 0.12, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    }

    const isMarbles = item.kind === 'marbleSet'
    const frogSize = Math.min(w * 0.56, h * 0.44)
    const previewKey = isMarbles
      ? createMarbleSetPreview(this, item.marbleStyle ?? 'classic')
      : item.frogStyle
        ? createPremiumFrog(this, item.frogStyle as FrogStyleId)
        : TEX.frogOf(color)
    const frog = this.add.image(0, -h * 0.25, previewKey)
    if (isMarbles) frog.setDisplaySize(Math.min(w * 0.8, h * 0.75), Math.min(w * 0.8, h * 0.75) / 3)
    else frog.setDisplaySize(frogSize, frogSize)
    // Zıplama animasyonunun geri döneceği ölçek; bkz. `bump`.
    const frogBase = frog.scale

    const name = this.add
      .text(0, h * 0.02, t(item.nameKey as Parameters<typeof t>[0]), {
        fontFamily: FONT,
        fontSize: `${Math.round(17 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.text,
      })
      .setOrigin(0.5)
    if (name.width > w - 16) name.setScale((w - 16) / name.width)

    const price = this.priceTag(0, h * 0.14, item.price, ui, premium ? TEX.gem : TEX.coin)
    const ribbon = this.add
      .text(-w / 2 + 10 * ui, -h / 2 + 8 * ui, `★ ${t('premium')}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(11 * ui)}px`,
        fontStyle: 'bold',
        color: '#ffe9ff',
        backgroundColor: '#7a2fc2',
        padding: { x: 5, y: 2 },
      })
      .setVisible(premium)

    const button = makeButton(
      this,
      0,
      h * 0.37,
      w - 22 * ui,
      Math.min(32 * ui, h * 0.2),
      t('buy'),
      () => this.buyCollectible(item, frog, frogBase),
      { fontSize: Math.round(15 * ui) },
    )

    // Uyarı fiyatın DEĞİL, düğmenin üstünde: iki satır aynı yere yazılınca
    // üst üste biniyorlardı.
    const reason = this.add
      .text(0, h * 0.245, premium ? t('notEnoughGems') : t('notEnoughCoins'), {
        fontFamily: FONT,
        fontSize: `${Math.round(12 * ui)}px`,
        color: PALETTE.red,
      })
      .setOrigin(0.5)
      .setVisible(false)

    const card = this.add.container(x, y, [
      bg,
      halo,
      frog,
      name,
      price.container,
      reason,
      button.container,
      ribbon,
    ])

    this.refreshers.push(() => {
      const owned = item.price === 0 || isOwned(item.id)
      const equipped = isMarbles
        ? (getEquippedMarbleSet() ?? CLASSIC_MARBLES.id) === item.id
        : getEquippedSkin() === item.id
      const affordable = (premium ? getGems() : coins()) >= item.price

      button.setLabel(equipped ? t('equipped') : owned ? t('equip') : t('buy'))
      button.setEnabled(!equipped && (owned || affordable))

      // Sahip olunan derinin fiyatı artık bilgi değil gürültü.
      price.container.setVisible(!owned)
      reason.setVisible(!owned && !affordable)
      bg.setTint(equipped ? PALETTE.goldInt : 0xffffff)
      if (!equipped) bg.clearTint()
    })

    return card
  }

  /** Coin simgesi + fiyat, verilen noktadan SAĞA doğru. */
  private priceTagLeft(
    x: number,
    y: number,
    value: number,
    ui: number,
  ): { container: Phaser.GameObjects.Container } {
    const size = 18 * ui
    const text = this.add
      .text(size + 5 * ui, 0, `${value}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(17 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
      })
      .setOrigin(0, 0.5)
    const icon = this.add.image(size / 2, 0, TEX.coin).setDisplaySize(size, size)
    return { container: this.add.container(x, y, [icon, text]) }
  }

  /** Coin simgesi + fiyat, verilen noktaya ORTALI. */
  private priceTag(
    x: number,
    y: number,
    value: number,
    ui: number,
    iconKey: string = TEX.coin,
  ): { container: Phaser.GameObjects.Container } {
    const size = 18 * ui
    const text = this.add
      .text(0, 0, `${value}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(17 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
      })
      .setOrigin(0, 0.5)

    const total = size + 5 * ui + text.width
    const startX = -total / 2
    const icon = this.add.image(startX + size / 2, 0, iconKey).setDisplaySize(size, size)
    text.setPosition(startX + size + 5 * ui, 0)

    return { container: this.add.container(x, y, [icon, text]) }
  }

  private buyBooster(item: ShopItem, count: Phaser.GameObjects.Text): void {
    if (!spendCoins(item.price)) return
    addItem(item.id)
    net.buy(item.id)
    Audio.get().sfx.match(3, 4)
    this.bump(count)
    this.refreshAll()
  }

  private buyCollectible(item: ShopItem, frog: Phaser.GameObjects.Image, frogBase: number): void {
    const equip = (): void => {
      if (item.kind === 'marbleSet') {
        const id = item.id === CLASSIC_MARBLES.id ? undefined : item.id
        equipMarbleSet(id)
        net.equipMarbles(id)
      } else {
        equipSkin(item.id)
        net.equip(item.id)
      }
    }
    if (item.price === 0 || isOwned(item.id)) {
      equip()
      this.bump(frog, frogBase)
      this.refreshAll()
      return
    }

    const paid = isPremium(item) ? debitGems(item.price) : spendCoins(item.price)
    if (!paid) return
    grantItem(item.id)
    net.buy(item.id)
    // Bought = worn at once: the reward must show the moment you pay.
    equip()
    Audio.get().sfx.win()
    if (isPremium(item)) this.cameras.main.flash(260, 200, 140, 255)
    this.bump(frog, frogBase)
    this.refreshAll()
  }

  private refreshAll(): void {
    for (const refresh of this.refreshers) refresh()
  }

  /**
   * Değişen öğeyi kısaca zıplatır — "az önce burada bir şey oldu".
   *
   * `base` şart: `setDisplaySize` ile boyutlanan bir görüntünün ölçeği 1 DEĞİL
   * (kurbağa dokusu 256 px, kart içindeki hâli 60 px). Ölçeği 1'e yazmak
   * kurbağayı doku boyutuna şişiriyor ve kartın dışına taşıyordu.
   */
  private bump(target: Phaser.GameObjects.GameObject & { scale: number }, base = 1): void {
    if (reducedMotion()) return
    this.tweens.killTweensOf(target)
    target.scale = base
    this.tweens.add({
      targets: target,
      scale: base * 1.22,
      duration: 130,
      yoyo: true,
      ease: 'Back.easeOut',
      onComplete: () => {
        target.scale = base
      },
    })
  }
}
