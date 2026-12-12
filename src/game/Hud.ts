import Phaser from 'phaser'
import { ads } from '../ads'
import { Audio } from '../audio'
import { getLocale, t } from '../i18n'
import { getBestScore } from '../profile'
import { coins, onCoinsChanged } from '../wallet'
import { equippedShooterKey } from './characters/equipped'
import { reducedMotion } from './Fx'
import { TEX } from './textures'
import type { Layout } from './layout'
import { FONT, makeButton, panelTexture, PALETTE, type ButtonHandle } from './ui'

/** Ekranda gösterilecek en fazla kurbağa simgesi; fazlası "+N" olur. */
const LIFE_ICON_SLOTS = 5

/**
 * Kombo basamakları. Renk TEK başına yeterli değil (renk körlüğü), o yüzden
 * her basamakta ölçek ve titreşim de artıyor — kombo seviyesi hareketten de
 * okunuyor.
 */
const COMBO_TIERS = [
  { color: '#ffffff', scale: 1.0, shake: 3 },
  { color: '#ffe680', scale: 1.14, shake: 5 },
  { color: '#ffb020', scale: 1.28, shake: 7 },
  { color: '#ff6a2a', scale: 1.42, shake: 9 },
  { color: '#ff3355', scale: 1.56, shake: 12 },
] as const

/** Kutlama konfetisi renkleri — oyunun altın/mücevher paletiyle uyumlu. */
const CONFETTI = [0xf5d90a, 0xff6a2a, 0x30a46c, 0x7ad6ff, 0xe5484d, 0xffffff]

/** Kenar vinyeti dokusu: beyaz üretilir, kullanan taraf tint'ler. */
const VIGNETTE_KEY = 'hud_vignette'

/**
 * Ekranın kenarlarından içeri sızan yumuşak halka. Ortası tamamen saydam
 * kalıyor — tehlike uyarısı oynanışın ÜSTÜNÜ kapatmamalı, çerçevelemeli.
 */
function vignetteTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(VIGNETTE_KEY)) return
  const size = 256
  const tex = scene.textures.createCanvas(VIGNETTE_KEY, size, size)
  if (!tex) return

  const ctx = tex.getContext()
  const r = size / 2
  const g = ctx.createRadialGradient(r, r, 0, r, r, r)
  g.addColorStop(0.0, 'rgba(255,255,255,0)')
  g.addColorStop(0.62, 'rgba(255,255,255,0)')
  g.addColorStop(0.86, 'rgba(255,255,255,0.28)')
  g.addColorStop(1.0, 'rgba(255,255,255,1)')
  ctx.fillStyle = g
  // Yarıçapın dışı son durağın rengiyle dolar; köşeler böylece boş kalmaz.
  ctx.fillRect(0, 0, size, size)

  tex.refresh()
}

export interface HudCallbacks {
  /** False in ranked runs: no ad offers there (see src/platform/adPolicy.ts). */
  rewardedAllowed?: () => boolean
  onRetry(): void
  onMenu(): void
  /** Ödüllü reklamı izleyip bölüme devam etme isteği. */
  onContinue(): void
  /**
   * Elde tutulan topla sıradakini takas et.
   *
   * Sağ tık ve SPACE masaüstünde çalışıyor ama mobilde ikisi de yok: takas
   * dokunmatikte TAMAMEN erişilemezdi. HUD'daki düğme bunun tek yolu.
   */
  onSwap(): void
  /**
   * Bölüm kazanıldıktan sonra: reklam izleyip toplanan coin'i ikiye katlama
   * isteği. Tamamen isteğe bağlı — basılmazsa oyuncu coin'ini normal alır.
   */
  onDoubleCoins(): void
  /** Bölüm başı: reklam izleyip bombayla başlama isteği. İsteğe bağlı. */
  onAdBomb(): void
}

/**
 * Oyun içi arayüz. Tüm konumlar `Layout`'tan türetilir — sabit koordinat yok,
 * böylece dikey telefonda da geniş masaüstünde de kenarlara doğru oturur.
 *
 * Yerleşim üç bölgeye ayrılmış durumda ve bölgeler ASLA çakışmıyor:
 *
 *   ─ ekranın en üst kenarı: tehlike şeridi (tam genişlik, ince)
 *   ─ üst sıra: puan (sol) · bölüm rozeti (orta) · kalan top (sağ)
 *   ─ alt sıra: ses/menü (sol) · Zuma çubuğu (orta)
 *
 * Tehlike çubuğunu panellerin ARASINA sıkıştırmak 390 px genişlikte onu
 * okunamaz hale getiriyordu; tam genişlikte üst kenara alınca hem her ekranda
 * sığıyor hem de "zincir soldan sağa ilerliyor" okuması bedavaya geliyor.
 */
export class Hud {
  private readonly scoreValue: Phaser.GameObjects.Text
  private readonly ballsValue: Phaser.GameObjects.Text
  private readonly comboText: Phaser.GameObjects.Text
  private readonly comboRing: Phaser.GameObjects.Image
  private readonly dangerLabel: Phaser.GameObjects.Text
  private readonly barFill: Phaser.GameObjects.Rectangle
  private readonly barHead: Phaser.GameObjects.Rectangle
  private readonly barWidth: number
  private readonly muteButton: Phaser.GameObjects.Text
  private readonly musicButton: Phaser.GameObjects.Text
  /** Red slash drawn over the 🎵 button while music is off. */
  private readonly musicSlash: Phaser.GameObjects.Graphics

  /** Coin bakiyesi (sağ üst) — cüzdan değişince `setCoins` ile tazelenir. */
  private readonly coinValue: Phaser.GameObjects.Text
  private coins = 0

  private readonly levelValue: Phaser.GameObjects.Text
  private readonly levelChip: Phaser.GameObjects.Image
  private readonly levelBanner: Phaser.GameObjects.Text
  private readonly levelRules: Phaser.GameObjects.Rectangle[]

  private readonly vignette: Phaser.GameObjects.Image
  private readonly pulseVignette: Phaser.GameObjects.Image

  private readonly overlay: Phaser.GameObjects.Container
  private readonly overlayTitle: Phaser.GameObjects.Text
  private readonly overlayScore: Phaser.GameObjects.Text
  private readonly overlayRecord: Phaser.GameObjects.Text

  /** Ödüllü reklam düğmesi ve altındaki düğme sırası — bkz. showOverlay. */
  private readonly continueButton: ButtonHandle
  /** Etiketi bölüm kazanıldığında "SONRAKİ BÖLÜM"e döner. */
  private readonly retryButton: ButtonHandle
  private readonly actionRow: Phaser.GameObjects.Container[]
  /** Reklam düğmesi yokken düğme sırasının yeri (paneli ortalar). */
  private readonly actionRowY: number
  /** Reklam düğmesi varken: sıra aşağı iner ama panelin içinde kalır. */
  private readonly actionRowOfferY: number

  /** Bölüm kazanınca çıkan "coin'i ikiye katla" ödüllü reklam düğmesi. */
  private readonly doubleButton: ButtonHandle
  /** Bölüm sonu panelindeki yıldızlar (0-3). Kazanılmayanlar sönük kalır. */
  private readonly starGlyphs: Phaser.GameObjects.Text[]
  /** Bölüm başı "reklam izle, bombayla başla" teklifi. */
  private readonly boosterButton: ButtonHandle
  /** Ranked modes pin `adBomb: false`: no rewarded-bomb offer there. */
  adBombAllowed = true

  /** Puan satırının sonundaki coin simgesi — metin genişliğine göre kayar. */
  private readonly overlayCoinIcon: Phaser.GameObjects.Image

  /** Panel metnini yeniden kurabilmek için son gösterilen değerler. */
  private overlayScoreValue = 0
  private overlayCoinsValue = 0

  private displayScore = 0
  private targetScore = 0
  private scoreTween: Phaser.Tweens.Tween | null = null
  private meterTween: Phaser.Tweens.Tween | null = null
  private readonly comboHomeY: number

  private readonly lifeIcons: Phaser.GameObjects.Image[] = []
  private readonly extraLivesLabel: Phaser.GameObjects.Text
  private readonly meterFill: Phaser.GameObjects.Rectangle
  private readonly meterStar: Phaser.GameObjects.Text
  private readonly meterWidth: number
  private readonly banner: Phaser.GameObjects.Text

  /** İlk setLives çağrısı "can kaybettin" sayılmasın diye -1'den başlıyor. */
  private lives = -1
  private lastBalls = -1
  private meterFull = false
  private dangerOn = false
  private readonly reduced: boolean
  private readonly ui: number
  private readonly w: number
  private readonly h: number

  constructor(
    private readonly scene: Phaser.Scene,
    l: Layout,
    callbacks: HudCallbacks,
  ) {
    const ui = l.ui
    this.ui = ui
    this.w = l.w
    this.h = l.h
    this.reduced = reducedMotion()
    vignetteTexture(scene)

    // Çentik / sistem çubuğu payları (Layout, env(safe-area-inset-*)'ten
    // okuyor). Alt köşe düğmeleri ve Zuma çubuğu bunlar kadar içeri çekilir:
    // çentikli telefonlarda ikisi de sistem çubuğunun altında kalıyordu.
    const { safeTop, safeBottom, safeLeft, safeRight } = l
    /** Alt kenara oturan her şeyin ortak tabanı. */
    const floor = l.h - safeBottom

    const statW = Math.min(210 * ui, l.w * 0.3)
    const statH = 74 * ui
    const statKey = `panel_stat_${Math.round(statW)}x${Math.round(statH)}`
    panelTexture(scene, statKey, statW, statH, PALETTE.goldInt)

    // --- Tehlike şeridi (ekranın en üst kenarı, tam genişlik) ---
    // Zincirin kafatasına yolculuğu soldan sağa dolar. Panellerin üstünde
    // değil, onların ÜZERİNDEKİ boş kenarda duruyor: hiçbir şeyi kapatmıyor.
    const stripH = Math.max(6, Math.round(7 * ui))
    this.barWidth = l.w
    scene.add.rectangle(0, safeTop, l.w, stripH, 0x05070d, 0.72).setOrigin(0, 0).setDepth(50)
    this.barFill = scene.add
      .rectangle(0, safeTop, 0, stripH, 0x30a46c)
      .setOrigin(0, 0)
      .setDepth(51)
    // Şeridin son diliminde kırmızı bölge: "buraya varırsan kaybediyorsun".
    scene.add
      .rectangle(l.w * 0.88, safeTop, l.w * 0.12, stripH, 0xe5484d, 0.3)
      .setOrigin(0, 0)
      .setDepth(51)
    // Dolgunun ucundaki parlak kama — konumu hareketten de okunsun diye.
    this.barHead = scene.add
      .rectangle(0, safeTop, Math.max(2, 3 * ui), stripH, 0xffffff, 0.95)
      .setOrigin(0.5, 0)
      .setDepth(52)

    // Dikey pay şeridin altından başlar; yatay paylar çentiğin yan
    // kulaklarını (yatay telefon) hesaba katar.
    const pad = safeTop + stripH + 10 * ui
    const padL = 10 * ui + safeLeft
    const padR = 10 * ui + safeRight

    // --- Puan paneli (sol üst) ---
    scene.add.image(padL, pad, statKey).setOrigin(0, 0).setDepth(50)
    scene.add
      .text(padL + 18 * ui, pad + 10 * ui, t('score'), {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
      })
      .setDepth(51)
    this.scoreValue = scene.add
      .text(padL + 18 * ui, pad + 29 * ui, '0', {
        fontFamily: FONT,
        fontSize: `${Math.round(30 * ui)}px`,
        color: '#ffffff',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setDepth(51)

    // --- Kalan top paneli (sağ üst) ---
    scene.add.image(l.w - padR, pad, statKey).setOrigin(1, 0).setDepth(50)
    scene.add
      .text(l.w - padR - 18 * ui, pad + 10 * ui, t('balls'), {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
      })
      .setOrigin(1, 0)
      .setDepth(51)
    this.ballsValue = scene.add
      .text(l.w - padR - 18 * ui, pad + 29 * ui, '0', {
        fontFamily: FONT,
        fontSize: `${Math.round(30 * ui)}px`,
        color: '#ffffff',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(1, 0)
      .setDepth(51)

    // --- Bölüm rozeti (üst orta) ---
    // Genişlik metinden ölçülüyor: "СЛЕДУЮЩИЙ"in uzun olduğu dilde rozet
    // panellere girmesin, kısa dilde de kocaman boş kutu durmasın.
    const levelStyle = {
      fontFamily: FONT,
      fontSize: `${Math.round(17 * ui)}px`,
      fontStyle: 'bold',
      color: PALETTE.gold,
    }
    const probe = scene.add.text(0, 0, `${t('level')} 99`, levelStyle).setVisible(false)
    const freeW = Math.max(l.w - statW * 2 - 26 * ui, 80 * ui)
    const chipW = Math.min(probe.width + 28 * ui, freeW)
    const chipH = 30 * ui
    probe.destroy()

    const chipKey = `panel_level_${Math.round(chipW)}x${Math.round(chipH)}`
    panelTexture(scene, chipKey, chipW, chipH, PALETTE.goldInt, { radius: 10 })
    this.levelChip = scene.add.image(l.w / 2, pad, chipKey).setOrigin(0.5, 0).setDepth(50)
    this.levelValue = scene.add
      .text(l.w / 2, pad + chipH / 2, `${t('level')} 1`, levelStyle)
      .setOrigin(0.5)
      .setDepth(51)

    // Tehlike uyarısı rozetin ALTINDA: üst sıradaki hiçbir şeyi örtmüyor.
    this.dangerLabel = scene.add
      .text(l.w / 2, pad + chipH + 5 * ui, `⚠ ${t('danger')}`, {
        fontFamily: FONT,
        fontSize: `${Math.round(15 * ui)}px`,
        color: '#ff5a3c',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0)
      .setDepth(52)
      .setVisible(false)

    // --- Tehlike vinyeti (ekran kenarı) ---
    // Oyun alanının ÜSTÜNDE ama HUD'ın ALTINDA; ortası saydam olduğu için
    // sarmalı kapatmıyor. Nabzı `setDanger` içinde elle sürülüyor: her karede
    // yeni tween kurmak pahalıya patlardı.
    this.vignette = scene.add
      .image(l.w / 2, l.h / 2, VIGNETTE_KEY)
      .setDisplaySize(l.w, l.h)
      .setTint(0xe5484d)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(45)

    // Can kaybı / kazanımı için ayrı bir vinyet: tehlike nabzıyla çakışmasın.
    this.pulseVignette = scene.add
      .image(l.w / 2, l.h / 2, VIGNETTE_KEY)
      .setDisplaySize(l.w, l.h)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(46)

    // --- Kombo göstergesi ---
    this.comboHomeY = l.hudTop + 40 * ui
    this.comboRing = scene.add
      .image(l.w / 2, this.comboHomeY, TEX.ring)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(54)
      .setAlpha(0)
    this.comboText = scene.add
      .text(l.w / 2, this.comboHomeY, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(42 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 7,
      })
      .setOrigin(0.5)
      .setDepth(55)
      .setAlpha(0)

    // --- Ses ve menü düğmeleri (sol alt) ---
    const iconY = floor - 42 * ui
    // Sound effects and music have separate switches. The pause menu's
    // master mute still silences everything; pressing either button while
    // muted lifts the master mute so the button does what it shows.
    const sfxGlyph = (): string => (Audio.get().muted || !Audio.get().sfxOn ? '🔇' : '🔊')
    this.muteButton = this.iconButton(18 * ui + safeLeft, iconY, sfxGlyph(), ui, () => {
      const audio = Audio.get()
      audio.unlock()
      if (audio.muted) {
        audio.setMuted(false)
        if (!audio.sfxOn) audio.toggleSfx()
      } else {
        audio.toggleSfx()
      }
      this.muteButton.setText(sfxGlyph())
      this.refreshMusicButton()
      if (audio.sfxOn) audio.sfx.uiClick()
    })
    this.iconButton(78 * ui + safeLeft, iconY, '☰', ui, () => {
      Audio.get().sfx.uiClick()
      callbacks.onMenu()
    })

    // Takas düğmesi: sağ tık ve SPACE mobilde YOK, dolayısıyla tür için
    // temel olan bu hamle dokunmatikte hiç erişilemiyordu.
    //
    // Sol köşedeki sıranın devamı DEĞİL, karşı köşe: 390 px genişlikte üçüncü
    // simge Zuma çubuğunun sol ucuna biniyordu. Sağ alt köşe hem boş hem de
    // başparmağın doğal yeri — takas bir sistem düğmesi değil, oynanış hamlesi.
    const swap = this.iconButton(0, iconY, '⇄', ui, () => {
      Audio.get().unlock()
      callbacks.onSwap()
    })
    swap.setX(l.w - padR - swap.width)

    // Music switch, next to the swap button on the right: a third icon on
    // the left edge would run into the meter bar on narrow phones.
    this.musicButton = this.iconButton(0, iconY, '🎵', ui, () => {
      const audio = Audio.get()
      audio.unlock()
      if (audio.muted) {
        audio.setMuted(false)
        if (!audio.musicOn) audio.toggleMusic()
      } else {
        audio.toggleMusic()
      }
      if (audio.musicOn && !audio.music.isPlaying) audio.music.start()
      this.muteButton.setText(sfxGlyph())
      this.refreshMusicButton()
    })
    this.musicButton.setX(swap.x - 12 * ui - this.musicButton.width)
    this.musicSlash = scene.add.graphics().setDepth(56)
    this.refreshMusicButton()

    // --- Can göstergesi (puan panelinin altında, kurbağa kafaları) ---
    // Her 12.000 puanda ekstra can veriliyor; simge sayısını sabitleyip
    // fazlasını "+N" ile göstermek gerekiyor, yoksa HUD sessizce yanlış olur.
    const lifeY = pad + statH + 16 * ui
    const lifeKey = equippedShooterKey(scene)
    for (let i = 0; i < LIFE_ICON_SLOTS; i++) {
      const icon = scene.add
        .image(padL + 16 * ui + i * 27 * ui, lifeY, lifeKey)
        .setDisplaySize(25 * ui, 25 * ui)
        .setDepth(52)
        .setVisible(false)
      this.lifeIcons.push(icon)
    }
    this.extraLivesLabel = scene.add
      .text(padL + 16 * ui + LIFE_ICON_SLOTS * 27 * ui, lifeY, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(16 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0, 0.5)
      .setDepth(52)

    // --- Coin bakiyesi (sağ üst, can göstergesinin aynası) ---
    // Ekonominin görünür olması gerekiyor: coin'i harcanabilir bir şey olarak
    // görmeyen oyuncu onu ikiye katlamak için reklam da izlemez.
    scene.add
      .image(l.w - padR - 16 * ui, lifeY, TEX.coin)
      .setDisplaySize(23 * ui, 23 * ui)
      .setDepth(52)
    this.coinValue = scene.add
      .text(l.w - padR - 32 * ui, lifeY, '0', {
        fontFamily: FONT,
        fontSize: `${Math.round(18 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(1, 0.5)
      .setDepth(52)

    // --- Zuma çubuğu (alt orta): dolunca top beslemesi kesilir ---
    // Zuma çubuğu ortada durur ama alt köşelerdeki düğmelerin üstüne binmemeli:
    // metin ölçeği %150'ye çekilince (erişilebilirlik ayarı) simgeler büyüyor
    // ve 390 px genişlikte çubuğun uçlarıyla çakışıyorlardı. Çubuk, iki
    // taraftaki dar olan boşluğa göre SİMETRİK daralıyor — ortada kalsın.
    const menuRight = 78 * ui + safeLeft + 46 * ui
    const swapLeftEdge = swap.x - 16 * ui // ★ işaretine de pay bırak
    const halfRoom = Math.min(l.w / 2 - menuRight, swapLeftEdge - l.w / 2)
    this.meterWidth = Math.max(110 * ui, Math.min(360 * ui, l.w * 0.5, halfRoom * 2))
    const meterY = floor - 26 * ui
    const meterLeft = l.w / 2 - this.meterWidth / 2
    scene.add
      .rectangle(meterLeft, meterY, this.meterWidth, 13 * ui, 0x000000, 0.6)
      .setOrigin(0, 0.5)
      .setDepth(51)
      .setStrokeStyle(2, 0xf5d90a, 0.55)
    this.meterFill = scene.add
      .rectangle(meterLeft, meterY, 0, 13 * ui, 0xf5d90a)
      .setOrigin(0, 0.5)
      .setDepth(52)
    // Hedef işareti: çubuğun neyi ölçtüğü sözsüz anlaşılsın.
    this.meterStar = scene.add
      .text(meterLeft + this.meterWidth + 7 * ui, meterY, '★', {
        fontFamily: FONT,
        fontSize: `${Math.round(17 * ui)}px`,
        color: PALETTE.dim,
      })
      .setOrigin(0, 0.5)
      .setDepth(52)

    // --- Bildirim şeridi (bonus / güç / can) ---
    this.banner = scene.add
      .text(l.w / 2, l.h * 0.72, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(30 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#000000',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(56)
      .setAlpha(0)

    // --- Bölüm duyurusu (bölüm başında, kısa) ---
    const bannerY = l.h * 0.34
    this.levelRules = [-1, 1].map((side) =>
      scene.add
        // Genişlik `scaleX` ile açılıyor: Shape'in `width` alanını değiştirmek
        // çizim orijinini güncellemediği için çizgi ortadan kayıyordu.
        .rectangle(l.w / 2, bannerY + side * 34 * ui, 1, 3 * ui, PALETTE.goldInt)
        .setDepth(57)
        .setAlpha(0),
    )
    this.levelBanner = scene.add
      .text(l.w / 2, bannerY, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(44 * ui)}px`,
        fontStyle: 'bold',
        color: PALETTE.gold,
        stroke: '#000000',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(57)
      .setAlpha(0)

    // --- Oyun sonu katmanı ---
    const panelW = Math.min(l.w * 0.9, 560 * ui)
    const panelH = Math.min(l.h * 0.62, 330 * ui)
    const resultKey = `panel_result_${Math.round(panelW)}x${Math.round(panelH)}`
    panelTexture(scene, resultKey, panelW, panelH, PALETTE.goldInt, { radius: 22 })

    const oy = l.h / 2
    const dim = scene.add.rectangle(0, 0, l.w, l.h, 0x05070d, 0.78).setOrigin(0)
    const panel = scene.add.image(l.w / 2, oy, resultKey)

    // Yıldızlar başlığın ÜSTÜNDE: panelin üst kenarı ile başlık arasındaki
    // bant zaten boştu, dolayısıyla puan/rekor satırlarının yerini
    // değiştirmeden sığıyorlar (dar ekranda da panelin içinde kalıyorlar).
    const starSize = Math.round(24 * ui)
    this.starGlyphs = [-1, 0, 1].map((slot) =>
      scene.add
        .text(l.w / 2 + slot * starSize * 1.35, oy - panelH * 0.41, '★', {
          fontFamily: FONT,
          fontSize: `${starSize}px`,
          color: PALETTE.dim,
          stroke: '#000000',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setVisible(false),
    )

    this.overlayTitle = scene.add
      .text(l.w / 2, oy - panelH * 0.3, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(46 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 8,
      })
      .setOrigin(0.5)

    this.overlayScore = scene.add
      .text(l.w / 2, oy - panelH * 0.08, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(34 * ui)}px`,
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)

    // Coin simgesi metnin SONUNA yerleşiyor (konumu `renderScoreLine`
    // hesaplıyor): sağ üstteki bakiye simgesiyle aynı görsel dil, "+12" nin
    // neyin sayısı olduğu tarif gerektirmeden anlaşılıyor.
    this.overlayCoinIcon = scene.add
      .image(l.w / 2, oy - panelH * 0.08, TEX.coin)
      .setDisplaySize(26 * ui, 26 * ui)
      .setVisible(false)

    this.overlayRecord = scene.add
      .text(l.w / 2, oy + panelH * 0.06, '', {
        fontFamily: FONT,
        fontSize: `${Math.round(21 * ui)}px`,
        color: PALETTE.gold,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)

    const btnW = Math.min(panelW * 0.44, 200 * ui)
    const btnY = oy + panelH * 0.3

    // Ödüllü reklam düğmesi. Diğer ikisinin ÜSTÜNDE ve daha geniş: en değerli
    // seçenek o, ama tamamen isteğe bağlı — basılmazsa hiç reklam görünmez.
    // Reklam gösterilemiyorsa (envanter yok, sağlayıcı yok) hiç çizilmez.
    //
    // İki sıra da panelin İÇİNDE kalmalı: düğmelerin panel kenarından taşması
    // ucuz durur ve dar ekranda tıklama alanını kırpar.
    const continueY = oy + panelH * 0.2
    this.continueButton = makeButton(
      scene,
      l.w / 2,
      continueY,
      Math.min(panelW * 0.82, 380 * ui),
      54 * ui,
      t('watchAdContinue'),
      callbacks.onContinue,
      { fontSize: Math.round(17 * ui), accent: 0x30a46c },
    )
    this.continueButton.container.setVisible(false)

    // Bölüm KAZANILDIKTAN sonraki ödüllü reklam: ekonominin musluğu buradan
    // geçiyor. Kaybetme ekranındaki "devam et" ile aynı yuvayı kullanıyor —
    // ikisi asla aynı anda görünmüyor, panel de büyümek zorunda kalmıyor.
    this.doubleButton = makeButton(
      scene,
      l.w / 2,
      continueY,
      Math.min(panelW * 0.82, 380 * ui),
      54 * ui,
      t('doubleCoins'),
      () => {
        // Düğme basılır basılmaz kilitleniyor: reklam açılırken ikinci kez
        // basmak iki ödül talebi demek olurdu.
        this.doubleButton.setEnabled(false)
        callbacks.onDoubleCoins()
      },
      { fontSize: Math.round(17 * ui), accent: 0xf5d90a },
    )
    this.doubleButton.container.setVisible(false)

    this.retryButton = makeButton(
      scene,
      l.w / 2 - btnW * 0.56,
      btnY,
      btnW,
      54 * ui,
      t('retry'),
      callbacks.onRetry,
      { fontSize: Math.round(17 * ui) },
    )
    const menu = makeButton(
      scene,
      l.w / 2 + btnW * 0.56,
      btnY,
      btnW,
      54 * ui,
      t('menu'),
      callbacks.onMenu,
      { fontSize: Math.round(17 * ui), accent: 0x8b97ad },
    )

    this.actionRow = [this.retryButton.container, menu.container]
    this.actionRowY = btnY
    this.actionRowOfferY = continueY + 56 * ui

    // --- Bölüm başı booster teklifi ---
    // Bölüm ENGELLENMİYOR: teklif birkaç saniye durur, basılmazsa kaybolur
    // ve oyun hiç değişmemiş gibi sürer. Ödüllü reklamı ilerleme kapısı
    // yapmak portal kurallarında doğrudan ret sebebi.
    //
    // KONUM ekranın oranına göre seçiliyor, sabit değil. Sarmalın dış sınırı
    // `play.outer` (dikey) ve `play.outer * play.squash` (yatay); teklif bu
    // sınırın dışında kalmak ZORUNDA. Yatay telefonda (844x390) sarmal
    // neredeyse Zuma çubuğuna kadar iniyor ve alt ortadaki düğme doğrudan
    // bitiş deliğinin üstüne biniyordu — orada oyunun en kritik pikselleri
    // duruyor. O ekranlarda sarmalın YANINDAKİ boş sütun kullanılıyor;
    // yatay oranda orası zaten bomboş.
    const boosterH = 36 * ui
    const playBottom = l.play.cy + l.play.outer
    const meterTop = meterY - 8 * ui

    let boosterW = Math.min(l.w * 0.62, 340 * ui)
    let boosterX = l.w / 2
    let boosterY = meterY - 44 * ui

    if (meterTop - playBottom < boosterH + 8 * ui) {
      const sideRoom = l.play.cx - l.play.outer * l.play.squash - safeLeft
      const sideW = Math.min(sideRoom - 16 * ui, 240 * ui)
      // Yan sütun da darsa (ne altta ne yanda yer var) alt ortada kalıyor:
      // eksi genişlikli bir düğme üretmektense bindirmeyi kabul etmek yeğdir.
      if (sideW >= 90 * ui) {
        boosterW = sideW
        boosterX = safeLeft + 8 * ui + sideW / 2
        boosterY = l.play.cy
      }
    }

    this.boosterButton = makeButton(
      scene,
      boosterX,
      boosterY,
      boosterW,
      boosterH,
      t('adBomb'),
      () => {
        this.hideBoosterOffer()
        callbacks.onAdBomb()
      },
      { fontSize: Math.round(13 * ui), accent: 0x30a46c },
    )
    this.boosterButton.container.setVisible(false).setDepth(58)

    this.overlay = scene.add
      .container(0, 0, [
        dim,
        panel,
        this.overlayTitle,
        this.overlayScore,
        this.overlayCoinIcon,
        this.overlayRecord,
        ...this.starGlyphs,
        this.continueButton.container,
        this.doubleButton.container,
        this.retryButton.container,
        menu.container,
      ])
      .setDepth(60)
      .setVisible(false)

    // Bakiyeyi HUD kendisi dinliyor: sahnenin araya girip her değişimi
    // iletmesi gerekseydi bir yerde unutulur ve HUD sessizce eskirdi.
    this.setCoins(coins())
    const unsubscribe = onCoinsChanged((balance) => this.setCoins(balance))
    scene.events.once('shutdown', unsubscribe)

    // Teklif bölüm duyurusu geçtikten sonra çıkar ve kendiliğinden kaybolur;
    // oyuncu bir şey yapmak zorunda kalmıyor.
    if (ads().rewardedAvailable() && callbacks.rewardedAllowed?.() !== false) {
      scene.time.delayedCall(1500, () => this.showBoosterOffer())
    }
  }

  /**
   * Bölüm başı ödüllü reklam teklifi. Kendiliğinden açılır; ilk atışta
   * GameScene `hideBoosterOffer` ile kapatabilir.
   */
  showBoosterOffer(): void {
    if (this.overlay.visible || !this.adBombAllowed) return
    const c = this.boosterButton.container
    if (c.visible) return

    c.setVisible(true).setAlpha(0)
    this.scene.tweens.add({ targets: c, alpha: 1, duration: 220 })
    // Süre dolunca sessizce çekilir: ekranda kalıcı bir reklam düğmesi
    // oynanışın parçası gibi görünürdü.
    this.scene.time.delayedCall(9000, () => this.hideBoosterOffer())
  }

  hideBoosterOffer(): void {
    const c = this.boosterButton.container
    if (!c.visible) return
    this.scene.tweens.killTweensOf(c)
    this.scene.tweens.add({
      targets: c,
      alpha: 0,
      duration: 180,
      onComplete: () => c.setVisible(false),
    })
  }

  /** Cüzdan bakiyesi. Kaynağı `wallet` — HUD aboneliği kendi kuruyor. */
  setCoins(value: number): void {
    const gain = value - this.coins
    this.coins = value
    this.coinValue.setText(value.toLocaleString(getLocale()))
    if (gain <= 0 || this.reduced) return

    this.scene.tweens.killTweensOf(this.coinValue)
    this.coinValue.setScale(1)
    this.scene.tweens.add({
      targets: this.coinValue,
      scale: 1.3,
      duration: 130,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => this.coinValue.setScale(1),
    })
  }

  private refreshMusicButton(): void {
    const audio = Audio.get()
    const on = audio.musicOn && !audio.muted
    const b = this.musicButton
    b.setAlpha(on ? 1 : 0.55)
    this.musicSlash.clear()
    if (on) return
    const pad = b.height * 0.22
    this.musicSlash.lineStyle(Math.max(2, b.height * 0.09), 0xe5484d, 1)
    this.musicSlash.lineBetween(b.x + pad, b.y + b.height - pad, b.x + b.width - pad, b.y + pad)
  }

  private iconButton(
    x: number,
    y: number,
    glyph: string,
    ui: number,
    onClick: () => void,
  ): Phaser.GameObjects.Text {
    const btn = this.scene.add
      .text(x, y, glyph, {
        fontFamily: FONT,
        fontSize: `${Math.round(24 * ui)}px`,
        backgroundColor: 'rgba(14,19,30,0.8)',
        padding: { x: 10 * ui, y: 6 * ui },
      })
      .setDepth(55)
      .setInteractive({ useHandCursor: true })

    btn.on('pointerover', () => {
      Audio.get().sfx.uiHover()
      this.scene.tweens.add({ targets: btn, scale: 1.15, duration: 120, ease: 'Back.easeOut' })
    })
    btn.on('pointerout', () => {
      this.scene.tweens.add({ targets: btn, scale: 1, duration: 130 })
    })
    btn.on('pointerdown', onClick)
    return btn
  }

  /** Kenarlardan kısa bir renk dalgası — can kaybı/kazancı gibi anlar için. */
  private flashVignette(color: number, peak: number, duration: number): void {
    this.scene.tweens.killTweensOf(this.pulseVignette)
    this.pulseVignette.setTint(color).setAlpha(0)
    this.scene.tweens.add({
      targets: this.pulseVignette,
      alpha: peak,
      duration: duration * 0.25,
      yoyo: true,
      hold: duration * 0.15,
      ease: 'Quad.easeOut',
    })
  }

  /**
   * Puanı doğrudan yazmak yerine sayarak yükseltir. Küçük ayrıntı ama
   * kazancın büyüklüğünü hissettiren şey bu. Büyük artışta sayı daha sert
   * "pop" yapar: kaç puan geldiği rakamı okumadan önce hissedilir.
   */
  setScore(value: number, instant = false): void {
    const gain = value - this.targetScore
    this.targetScore = value

    // Üst üste gelen artışlarda eski sayaç tween'i yeniyle yarışıyordu.
    this.scoreTween?.remove()
    this.scoreTween = null

    const write = (n: number): void => {
      this.displayScore = n
      this.scoreValue.setText(n.toLocaleString(getLocale()))
    }

    if (this.reduced || instant) {
      write(value)
    } else {
      this.scoreTween = this.scene.tweens.addCounter({
        from: this.displayScore,
        to: value,
        duration: Phaser.Math.Clamp(240 + gain * 0.12, 240, 620),
        ease: 'Cubic.easeOut',
        onUpdate: (tween) => write(Math.round(tween.getValue() ?? 0)),
        onComplete: () => {
          this.scoreTween = null
          write(this.targetScore)
        },
      })
    }

    if (gain <= 0) return

    // Ölçek kazançla büyür ama tavanı var: HUD zıplayıp okunmaz olmasın.
    const pop = 1 + Phaser.Math.Clamp(gain / 2400, 0.06, 0.42)
    this.scene.tweens.killTweensOf(this.scoreValue)
    this.scoreValue.setScale(1)
    this.scene.tweens.add({
      targets: this.scoreValue,
      scale: this.reduced ? 1.06 : pop,
      duration: this.reduced ? 90 : 120,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => this.scoreValue.setScale(1),
    })

    // Büyük kazançta rakam bir an altına döner — renk körü için de parlaklık
    // farkı olduğundan sinyal renge bağlı kalmıyor.
    if (gain >= 900) {
      this.scoreValue.setColor(PALETTE.gold)
      this.scene.time.delayedCall(260, () => this.scoreValue.setColor('#ffffff'))
    }
  }

  /** HUD'daki bölüm numarası. */
  setLevel(n: number): void {
    this.levelValue.setText(`${t('level')} ${n}`)
    if (this.reduced) return

    this.scene.tweens.killTweensOf([this.levelValue, this.levelChip])
    this.levelValue.setScale(1)
    this.levelChip.setScale(1)
    this.scene.tweens.add({
      targets: [this.levelValue, this.levelChip],
      scale: 1.12,
      duration: 150,
      yoyo: true,
      ease: 'Back.easeOut',
    })
  }

  /**
   * Bölüm başındaki büyük duyuru. Kısa: 1,6 saniye sonra tamamen kaybolur,
   * çünkü zincir bu sırada zaten yürümeye başlıyor — ekranı uzun süre kapatan
   * bir duyuru oyuncudan tur çalar.
   */
  showLevelBanner(text: string): void {
    const rules = this.levelRules
    this.scene.tweens.killTweensOf([this.levelBanner, ...rules])

    this.levelBanner.setText(text).setAlpha(0).setScale(this.reduced ? 1 : 0.7)
    for (const rule of rules) rule.setAlpha(0).setScale(0, 1)

    this.scene.tweens.add({
      targets: this.levelBanner,
      alpha: 1,
      scale: 1,
      duration: this.reduced ? 160 : 300,
      ease: 'Back.easeOut',
    })
    this.scene.tweens.add({
      targets: rules,
      alpha: 0.9,
      scaleX: this.levelBanner.width + 60 * this.ui,
      duration: this.reduced ? 160 : 340,
      ease: 'Cubic.easeOut',
    })

    this.scene.tweens.add({
      targets: [this.levelBanner, ...rules],
      alpha: 0,
      duration: 380,
      delay: 1200,
    })
  }

  setLives(value: number): void {
    const previous = this.lives
    this.lives = value

    const shown = Math.min(value, LIFE_ICON_SLOTS)
    this.lifeIcons.forEach((icon, i) => icon.setVisible(i < shown))
    this.extraLivesLabel.setText(value > LIFE_ICON_SLOTS ? `+${value - LIFE_ICON_SLOTS}` : '')

    if (previous < 0 || previous === value) return

    const slot = Phaser.Math.Clamp(
      (value > previous ? value : previous) - 1,
      0,
      LIFE_ICON_SLOTS - 1,
    )
    const anchor = this.lifeIcons[slot]

    if (value < previous) {
      this.flashVignette(0xe5484d, 0.85, 520)
      // Kaybolan canın hayaleti: nereden eksildiği görünsün.
      const ghost = this.scene.add
        .image(anchor.x, anchor.y, anchor.texture.key)
        .setDisplaySize(anchor.displayWidth, anchor.displayHeight)
        .setTint(0xff4d4d)
        .setDepth(53)
      this.scene.tweens.add({
        targets: ghost,
        scale: ghost.scale * (this.reduced ? 1.2 : 2.1),
        angle: this.reduced ? 0 : 40,
        alpha: 0,
        duration: 460,
        ease: 'Quad.easeOut',
        onComplete: () => ghost.destroy(),
      })
      return
    }

    this.flashVignette(0xf5d90a, 0.7, 520)
    this.ring(anchor.x, anchor.y, 0xf5d90a, 1.1)
    if (this.reduced) return
    this.scene.tweens.add({
      targets: anchor,
      scale: { from: anchor.scale * 0.2, to: anchor.scale },
      duration: 320,
      ease: 'Back.easeOut',
    })
  }

  /** Zuma çubuğu: 0..1. Dolunca yeni top gelmez. */
  setMeter(fraction: number): void {
    this.meterTween?.remove()
    this.meterTween = this.scene.tweens.add({
      targets: this.meterFill,
      width: this.meterWidth * fraction,
      duration: this.reduced ? 80 : 260,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.meterTween = null
      },
    })

    const full = fraction >= 1
    if (full === this.meterFull) return
    this.meterFull = full
    this.meterStar.setColor(full ? PALETTE.gold : PALETTE.dim)
    if (!full || this.reduced) return

    this.scene.tweens.add({
      targets: this.meterStar,
      scale: 1.7,
      duration: 220,
      yoyo: true,
      repeat: 2,
      ease: 'Quad.easeOut',
    })
    this.ring(this.meterStar.x, this.meterStar.y, 0xf5d90a, 0.8)
  }

  /** Kısa bildirim: bonus, güç adı, can kaybı. */
  showBanner(text: string): void {
    this.banner.setText(text).setAlpha(1).setScale(this.reduced ? 1 : 0.6)
    this.scene.tweens.killTweensOf(this.banner)
    if (!this.reduced) {
      this.scene.tweens.add({ targets: this.banner, scale: 1, duration: 220, ease: 'Back.easeOut' })
    }
    this.scene.tweens.add({ targets: this.banner, alpha: 0, duration: 420, delay: 900 })
  }

  setBallsLeft(value: number): void {
    // Her karede çağrılıyor: değişmediyse tek bir iş bile yapma.
    if (value === this.lastBalls) return
    const previous = this.lastBalls
    this.lastBalls = value

    this.ballsValue.setText(String(value))

    // Son toplar kırmızıya döner; sayı hem RENK hem de bir "pop" ile uyarır.
    const low = value > 0 && value <= 10
    this.ballsValue.setColor(low ? '#ff8a6a' : '#ffffff')
    if (previous < 0 || value >= previous || this.reduced) return

    this.scene.tweens.killTweensOf(this.ballsValue)
    this.ballsValue.setScale(1)
    this.scene.tweens.add({
      targets: this.ballsValue,
      scale: low ? 1.24 : 1.1,
      duration: 100,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => this.ballsValue.setScale(1),
    })
  }

  /**
   * `progress` 0..1 — zincirin yolu ne kadar tamamladığı.
   *
   * Her karede çağrılıyor, o yüzden burada TEK BİR tween bile kurulmuyor:
   * nabız `scene.time.now` üzerinden elle hesaplanıyor. Tween kurmak kare
   * başına çöp üretirdi.
   */
  setDanger(progress: number): void {
    this.barFill.width = this.barWidth * progress
    this.barHead.x = this.barWidth * progress

    const from = progress < 0.5 ? 0x30a46c : 0xf5d90a
    const to = progress < 0.5 ? 0xf5d90a : 0xe5484d
    const local = progress < 0.5 ? progress / 0.5 : (progress - 0.5) / 0.5
    const blend = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.IntegerToColor(from),
      Phaser.Display.Color.IntegerToColor(to),
      100,
      Math.round(local * 100),
    )
    this.barFill.fillColor = Phaser.Display.Color.GetColor(blend.r, blend.g, blend.b)

    // Vinyet 0.72'den itibaren sızmaya başlar ve giderek güçlenir. Tavanı
    // 0.34: kenarları boyar, oyun alanını boyamaz.
    const heat = Phaser.Math.Clamp((progress - 0.72) / 0.28, 0, 1)
    const pulse = this.reduced ? 0.75 : 0.58 + 0.42 * Math.sin(this.scene.time.now / 160)
    this.vignette.setAlpha(heat * 0.34 * pulse)
    this.barHead.setAlpha(progress > 0.02 ? 0.55 + 0.45 * pulse : 0)

    const danger = progress > 0.78
    if (danger !== this.dangerOn) {
      this.dangerOn = danger
      this.dangerLabel.setVisible(danger).setAlpha(1)
    }
    if (danger && !this.reduced) this.dangerLabel.setAlpha(0.35 + 0.65 * pulse)
  }

  /**
   * Kombo anonsu. Basamak yükseldikçe renk ISINIR, yazı BÜYÜR ve daha çok
   * TİTRER — üç kanal birden, biri kaybolsa da mesaj geçiyor.
   */
  showCombo(combo: number): void {
    if (combo < 2) return

    const tier = COMBO_TIERS[Phaser.Math.Clamp(combo - 2, 0, COMBO_TIERS.length - 1)]
    const scale = this.reduced ? 1 : tier.scale

    this.scene.tweens.killTweensOf([this.comboText, this.comboRing])

    this.comboText
      .setText(`${t('combo')} x${combo}`)
      .setColor(tier.color)
      .setAlpha(1)
      .setScale(scale * 0.5)
      .setAngle(this.reduced ? 0 : -tier.shake * 0.6)
      .setY(this.comboHomeY)

    this.scene.tweens.add({
      targets: this.comboText,
      scale,
      angle: 0,
      duration: 240,
      ease: 'Back.easeOut',
    })

    // Yazının arkasından geçen halka: kombonun "vurduğu" an gözden kaçmasın.
    this.comboRing
      .setPosition(this.comboText.x, this.comboHomeY)
      .setTint(Phaser.Display.Color.HexStringToColor(tier.color).color)
      .setScale(0.4)
      .setAlpha(0.85)
    this.scene.tweens.add({
      targets: this.comboRing,
      scale: 1.1 + combo * 0.22,
      alpha: 0,
      duration: this.reduced ? 260 : 520,
      ease: 'Cubic.easeOut',
    })

    this.scene.tweens.add({
      targets: this.comboText,
      alpha: 0,
      y: this.comboHomeY - (this.reduced ? 10 : 30),
      duration: 520,
      delay: 620,
    })
  }

  /**
   * @param offerContinue Ödüllü reklamla devam etme seçeneği sunulsun mu?
   *   true ise düğme sırası aşağı kayar ve üstte reklam düğmesi belirir;
   *   yerleşim başka hiçbir şeyin üstünü kapatmaz.
   * @param stars Bölümden kazanılan yıldız (0-3). Yalnızca kazanılan bölümde
   *   gösterilir; parametreler varsayılanlı, eski çağrılar aynen çalışır.
   * @param coinsEarned Bu turda toplanan coin. 0'dan büyükse hem panelde
   *   yazılır hem de "ikiye katla" ödüllü reklam düğmesini açar.
   */
  showOverlay(
    kind: 'lose' | 'win',
    score: number,
    isRecord: boolean,
    offerContinue = false,
    stars = 0,
    coinsEarned = 0,
    opts: { campaign?: boolean; noDouble?: boolean } = {},
  ): void {
    this.hideBoosterOffer()
    this.overlayScoreValue = score
    this.overlayCoinsValue = coinsEarned
    const campaign = opts.campaign !== false

    // "Coin'i ikiye katla" yalnızca KAZANILAN bölümde ve gerçekten coin
    // varken anlamlı. Kaybetme ekranındaki "devam et" ile aynı yuvayı
    // paylaşıyorlar; ikisi asla birlikte çıkmıyor.
    // Online the offer waits for the server's payout (`offerDouble`).
    const offerDouble = kind === 'win' && coinsEarned > 0 && !opts.noDouble && ads().rewardedAvailable()
    this.continueButton.container.setVisible(offerContinue)
    this.doubleButton.container.setVisible(offerDouble)
    this.doubleButton.setEnabled(true)
    if (offerDouble) this.doubleButton.setLabel(`${t('doubleCoins')}  +${coinsEarned}`)

    const rowY = offerContinue || offerDouble ? this.actionRowOfferY : this.actionRowY
    for (const c of this.actionRow) c.setY(rowY)

    // Ödüllü "devam et" teklifi varken kayıt ERTELENİYOR ve yıldız/coin 0
    // geliyor. Sıfır yıldızı üç sönük yıldız olarak çizmek "hiçbirini
    // kazanamadın" derdi — oysa bölüm daha bitmedi. O yüzden satır hiç
    // gösterilmiyor.
    this.showStars(stars, kind === 'win' && stars > 0)

    // Bölüm kazanıldıysa aynı düğme "sonraki bölüm" olur: geri çağrı aynı,
    // değişen sadece oyuncuya vaat edilen şey.
    this.retryButton.setLabel(kind === 'win' ? t('nextLevel') : t('retry'))
    // After a win "Next" is the default move: bigger, with a slow pulse.
    const next = this.retryButton.container
    this.scene.tweens.killTweensOf(next)
    next.setScale(kind === 'win' ? 1.12 : 1)
    if (kind === 'win' && !this.reduced) {
      this.scene.tweens.add({ targets: next, scale: 1.18, duration: 700, delay: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    }

    this.overlayTitle.setText(kind === 'lose' ? t('gameOver') : t('levelClear'))
    this.overlayTitle.setColor(kind === 'lose' ? PALETTE.red : PALETTE.gold)
    this.renderScoreLine()
    // Event / practice runs have no campaign record line.
    this.overlayRecord.setText(
      !campaign ? '' : isRecord ? t('newRecord') : `${t('best')}: ${getBestScore().toLocaleString(getLocale())}`,
    )

    this.vignette.setAlpha(0)
    this.overlay.setVisible(true).setAlpha(0)
    this.scene.tweens.add({ targets: this.overlay, alpha: 1, duration: 280 })

    if (kind === 'win') {
      this.overlayTitle.setScale(this.reduced ? 1 : 0.6)
      this.scene.tweens.add({
        targets: this.overlayTitle,
        scale: 1,
        duration: 420,
        delay: 160,
        ease: 'Back.easeOut',
      })
      this.confetti(this.reduced ? 10 : 34)
    }

    if (isRecord) {
      this.scene.tweens.add({
        targets: this.overlayRecord,
        scale: { from: 0.7, to: this.reduced ? 1 : 1.12 },
        duration: 420,
        yoyo: !this.reduced,
        repeat: this.reduced ? 0 : -1,
        ease: 'Sine.easeInOut',
      })
    }
  }

  /**
   * Puan satırı. Toplanan coin ayrı bir satır değil, aynı satırın devamı:
   * panel zaten dolu ve yeni bir satır dar ekranda düğmelere biniyordu.
   */
  private renderScoreLine(): void {
    const score = `${t('score')}: ${this.overlayScoreValue.toLocaleString(getLocale())}`
    const coins = this.overlayCoinsValue

    this.overlayScore.setText(coins > 0 ? `${score}   +${coins}` : score)
    this.overlayCoinIcon.setVisible(coins > 0)
    if (coins <= 0) return

    // Metin ortalanmış: simge ancak yazıldıktan SONRA ölçülen genişlikle
    // doğru yere konabilir.
    this.overlayCoinIcon.setX(this.overlayScore.x + this.overlayScore.width / 2 + 18 * this.ui)
  }

  /** Kazanılan yıldızlar dolu ve altın, kazanılmayanlar sönük çizilir. */
  private showStars(stars: number, visible: boolean): void {
    this.starGlyphs.forEach((glyph, i) => {
      const earned = i < stars
      glyph
        .setVisible(visible)
        .setText(earned ? '★' : '☆')
        .setColor(earned ? PALETTE.gold : PALETTE.dim)
        .setScale(1)
      if (!visible || !earned || this.reduced) return

      // Yıldızlar sırayla "damgalanır": kaç tane kazanıldığı sayıyı okumadan
      // önce hareketten anlaşılır.
      this.scene.tweens.killTweensOf(glyph)
      glyph.setScale(0.2)
      this.scene.tweens.add({
        targets: glyph,
        scale: 1,
        duration: 320,
        delay: 260 + i * 180,
        ease: 'Back.easeOut',
      })
    })
  }

  /**
   * "Coin'i ikiye katla" reklamının sonucu.
   *
   * @param total Ödül verildiyse oyuncunun bu turdan aldığı YENİ toplam.
   *   Reklam izlenmediyse `null` geç: düğme geri açılır, oyuncu tekrar
   *   deneyebilir (hiçbir şey kaybetmez).
   */
  /** Online: the server verified the run and paid `coins` for it — now "×2" is offered. */
  offerDouble(coins: number): void {
    if (!this.overlay.visible || coins <= 0 || !ads().rewardedAvailable()) return
    this.overlayCoinsValue = coins
    this.renderScoreLine()
    this.doubleButton.setLabel(`${t('doubleCoins')}  +${coins}`)
    this.doubleButton.setEnabled(true)
    this.doubleButton.container.setVisible(true)
    if (!this.continueButton.container.visible) for (const c of this.actionRow) c.setY(this.actionRowOfferY)
  }

  resolveDoubleCoins(total: number | null): void {
    if (total === null) {
      this.doubleButton.setEnabled(true)
      return
    }

    this.overlayCoinsValue = total
    this.renderScoreLine()
    this.doubleButton.container.setVisible(false)
    // Reklam düğmesi kaybolunca sıra tekrar ortaya dönmeli, yoksa panelin
    // altında boşluk kalır.
    if (!this.continueButton.container.visible) {
      for (const c of this.actionRow) c.setY(this.actionRowY)
    }
    this.showBanner(t('coinsDoubled'))
  }

  /** Ödüllü reklamdan sonra oyuna dönerken paneli kaldırır. */
  hideOverlay(): void {
    this.scene.tweens.killTweensOf(this.overlayRecord)
    this.overlayRecord.setScale(1)
    this.overlay.setVisible(false)
  }

  // ------------------------------------------------------------ küçük efektler

  /** Tek kullanımlık genişleyen halka — HUD içi kutlamalar için. */
  private ring(x: number, y: number, color: number, scale: number): void {
    const ring = this.scene.add
      .image(x, y, TEX.ring)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.15)
      .setDepth(53)

    this.scene.tweens.add({
      targets: ring,
      scale,
      alpha: 0,
      duration: this.reduced ? 240 : 440,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    })
  }

  /**
   * Bölüm kutlaması. Doku değil `Rectangle` kullanılıyor: konfeti için ayrı
   * bir doku üretmek gereksiz, dikdörtgen zaten motorun ucuz ilkel biçimi.
   */
  private confetti(count: number): void {
    const ui = this.ui
    for (let i = 0; i < count; i++) {
      const piece = this.scene.add
        .rectangle(
          Phaser.Math.Between(0, this.w),
          -20 * ui,
          Phaser.Math.Between(5, 11) * ui,
          Phaser.Math.Between(9, 18) * ui,
          CONFETTI[i % CONFETTI.length],
        )
        .setDepth(62)
        .setAngle(Phaser.Math.Between(0, 360))

      this.scene.tweens.add({
        targets: piece,
        y: this.h + 40 * ui,
        x: piece.x + Phaser.Math.Between(-90, 90) * ui,
        angle: piece.angle + (this.reduced ? 0 : Phaser.Math.Between(-540, 540)),
        duration: Phaser.Math.Between(1400, 2600),
        delay: Phaser.Math.Between(0, 900),
        ease: 'Sine.easeIn',
        onComplete: () => piece.destroy(),
      })
    }
  }
}
