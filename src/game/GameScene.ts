import Phaser from 'phaser'
import { ads, gameplay, interstitials } from '../ads'
import { Audio } from '../audio'
import {
  type Ball,
  BALANCE,
  Boss,
  Chain,
  ChainSet,
  RULES,
  GOLDEN_BONUS,
  chapterLevels,
  chapterOf,
  hasGoldenMarble,
  mulberry32,
  nextWinStreak,
  nearMiss,
  planMarbles,
  shotsLeft,
  splitPlan,
  timeLeft,
  type ChainEvents,
  type Rng,
  LEVEL_COUNT,
  isLastLevel,
  levelSpec,
  type LevelSpec,
  type Segment,
  POWER_UPS,
  POWER_CONFIG,
  scaledConfig,
  type GameConfig,
  type Polyline,
  type PowerUp,
  type Vec2,
} from '../core'
import { CATALOG, itemById } from '../core/shop'
import { shooterLook } from './characters/shooterTextures'
import { applyCosmetics } from './cosmetics'
import { animateMarbles } from './marbles/animate'
import { sceneName, t } from '../i18n'
import { levelScene } from '../core/scenes'
import {
  consumeItem,
  getBestScore,
  getLevelReached,
  getEquippedSkin,
  getItemCount,
  getProfile,
  recordGame,
  setLevelReached,
} from '../profile'
import { addCoins } from '../wallet'
import * as net from '../net/server'
import { recordMissionRun } from '../missions'
import { checkAchievements } from '../achievements'
import { ChainView } from './ChainView'
import { Juice } from './juice/Juice'
import { emitJuice } from './juice/events'
import { Fx, reducedMotion } from './Fx'
import { Hud } from './Hud'
import { layoutOf, onResize, type Layout } from './layout'
import { LevelIntro } from './LevelIntro'
import { PauseOverlay } from './PauseOverlay'
import { buildLevelPath, buildTwinPaths, type LevelPath } from './levelPath'
import { BossView } from './BossView'
import { GoalHud } from './GoalHud'
import { LockView } from './LockView'
import { showMechanicCard, unseenMechanics } from './MechanicCard'
import { NextTeaser } from './NextTeaser'
import { chapterName, chapterWhisper, mechanicName, tv } from '../i18n/variety'
import { showStory } from './StoryPanels'
import { noteLevelPlayed } from './sessionHook'
import { Shooter } from './Shooter'
import { HeroPowers } from './heroPowers'
import type { PowerRuntime } from '../core/powers'
import {
  createAllTextures,
  drawTrackTexture,
  frogCursorCss,
  TEX,
} from './textures'
import { levelTheme, themeOf, type Theme } from './theme'
import { FONT } from './ui'
import { buildScenery, sceneryTrack } from './scenery'


/**
 * Yön değişiminde taşınan oyun durumu.
 *
 * Yeniden boyutlanma sahneyi BAŞTAN kuruyor (yol, toplar, HUD hepsi yeni
 * ekrana göre ölçekleniyor); bu nesne aradaki köprü. Konumlar piksel değil
 * ORAN olarak taşınıyor: yeni yolun uzunluğu farklı, ama zincirin yolun
 * neresinde olduğu — yani oyuncunun ne kadar hayatta kaldığı — aynı kalmalı.
 */
/**
 * Hidden assist after repeated failures on the same level (dynamic
 * difficulty). Kept moderate and invisible: each failure slows the chain by
 * 6%, never more than 18%, and the first win resets it. Research on DDA
 * warns that a visible or large rubber-band feels unfair.
 */
const assist = { level: 0, fails: 0 }
const ASSIST_STEP = 0.06
const ASSIST_MAX = 0.18

/** After this many failures on one level the aim line is given for free. */
const FREE_HELP_AFTER = 3

function freeHelp(level: number): boolean {
  return assist.level === level && assist.fails >= FREE_HELP_AFTER
}

/** Stable per-player number for deterministic surprises (golden marble). */
function playerSalt(): number {
  const key = getProfile().createdAt
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return h >>> 0
}

function assistFactor(level: number): number {
  if (assist.level !== level) return 1
  return 1 - Math.min(ASSIST_MAX, assist.fails * ASSIST_STEP)
}

/**
 * Win streak (this session). From the third won level the next level starts
 * with a free bomb on the chain — the win-streak hook of modern puzzle
 * games, kept small and free. A loss steps it back by one instead of
 * wiping it: nothing earned is taken away.
 */
let winStreak = 0
const STREAK_BOMB_FROM = 2

function noteResult(level: number, won: boolean): void {
  winStreak = nextWinStreak(winStreak, won)
  if (won) {
    assist.level = 0
    assist.fails = 0
    return
  }
  if (assist.level !== level) {
    assist.level = level
    assist.fails = 0
  }
  assist.fails++
}

interface RunStats {
  ballsPopped: number
  longestCombo: number
  longestStreak: number
  powerUpsUsed: number
  coinsCollected: number
  gapShots: number
  startedAt: number
}

interface CarrySegments {
  segments: Array<{
    /** Öndeki topun yol üzerindeki oransal konumu (0..1). */
    leadT: number
    balls: Array<{ color: number; power?: PowerUp; lock?: number; wasStone?: boolean; chameleon?: boolean }>
    retreating: boolean
  }>
  feeding: boolean
}

interface Carry {
  /** One entry per track. */
  tracks: CarrySegments[]
  /** Seconds of play before the rebuild (the clock of timed levels). */
  elapsed: number
  bossHp: number
  rng: Rng
  levelScore: number
  streak: number
  /** Bölüm sonu bonusu için son ölçüm — o da oransal. */
  lastDistanceT: number
  shots: number
  loadedColor: number
  nextColor: number
  aimLine: boolean
  continueUsed: boolean
  /** Duraklatma paneli açıktı: yeni sahnede de açık gelmeli. */
  paused: boolean
  run: RunStats
  /** Hero power meter, timers and armed shots. */
  powers: { rt: PowerRuntime; tick: number }
}

export class GameScene extends Phaser.Scene {
  /** Track of the first chain (all tracks: `paths`). */
  private path!: Polyline
  private paths: Polyline[] = []
  /** Every chain of the level as one (twin tracks have two). */
  private chain!: ChainSet
  private views: ChainView[] = []
  private lockViews: LockView[] = []
  /** Seeded gameplay randomness of this attempt (replayable). */
  private rng: Rng = mulberry32(1)
  private boss: Boss | null = null
  private bossView: BossView | null = null
  private goalHud!: GoalHud
  private teaser!: NextTeaser
  /** Play time carried over a rebuild (timed levels). */
  private elapsedBefore = 0
  /** Set once the shot limit is reached; the level is lost if nothing is left to pop. */
  private outOfShotsAt = 0
  /** 1 after a rewarded continue: extra shots/seconds (mirrored on the server). */
  private continueBonus = 0
  private fx!: Fx
  private hud!: Hud
  private shooter!: Shooter
  /** The equipped hero's power (meter, cast, effects). */
  private heroPowers!: HeroPowers
  /** Last aim point (world): hero powers aim where the shooter aims. */
  private aimPoint: Vec2 = { x: 0, y: 0 }
  private pause!: PauseOverlay
  private audio!: Audio
  private cfg!: GameConfig
  private layout!: Layout

  private score = 0
  /** Bu bölümde kullanılan renkler — bölüm ilerledikçe genişler. */
  private finished = false
  /** Bu bölüm profile yazıldı mı? Ödüllü devam, kaydı sona erteliyor. */
  private recorded = false
  /** Ödüllü "devam et" bu bölümde kullanıldı mı? Bölüm başına bir kez. */
  private continueUsed = false
  /**
   * Ödüllü reklam isteği havada mı?
   *
   * `continueUsed`'dan AYRI olmak zorunda: hak ancak reklam GERÇEKTEN
   * izlendiğinde yanar. Bu bayrak yalnızca çift dokunuşu engeller.
   */
  private continueRequested = false
  /** "Coin'i ikiye katla" isteği havada mı / kullanıldı mı? */
  private doubleRequested = false
  private coinsDoubled = false
  /** "Bombayla başla" ödüllü reklamı bu bölümde kullanıldı mı? */
  private adBombRequested = false
  /** Son kaydın sonuçları — oyun sonu paneli bunları gösteriyor. */
  private lastStars: 0 | 1 | 2 | 3 = 0
  private lastCoinsEarned = 0
  private lastResult: 'lose' | 'win' | null = null
  /** Duraklatma paneli açıkken zincir yürümez, atış yapılmaz. */
  private paused = false
  private dangerActive = false
  private lastDangerBeep = 0
  /** Bu bölümün görsel teması — zemin, taş kanal ve kurbağa rengi. */
  private theme: Theme = themeOf('temple')

  /** Kaçıncı bölümdeyiz (1'den başlar). */
  private levelNumber = 1
  private spec: LevelSpec = levelSpec(1)

  /** Bölümler arasında korunan durum. */
  private lives: number = BALANCE.startingLives
  private nextExtraLifeAt: number = BALANCE.extraLifeEvery

  /**
   * Bu BÖLÜMDE kazanılan puan. Zuma çubuğu buna bakar.
   * `score` toplam puandır ve can kaybında korunur; çubuğu ona bağlamak
   * ikinci bölümü anında "besleme kesildi" durumuna düşürüyordu.
   */
  private levelScore = 0

  /** Zincir boşalmadan önceki son mesafe — bölüm sonu bonusu için. */
  private lastDistanceToEnd = 0

  /** Ardışık isabetli atış sayısı — Zuma'nın "seri" bonusu. */
  private streak = 0
  private nextPowerAt = 0
  private nextCoinAt = 0
  private coins: Array<{ sprite: Phaser.GameObjects.Image; x: number; y: number }> = []

  /** Bu turun istatistikleri; bölüm bitince profile tek seferde yazılır. */
  private run: RunStats = {
    ballsPopped: 0,
    longestCombo: 0,
    longestStreak: 0,
    powerUpsUsed: 0,
    coinsCollected: 0,
    gapShots: 0,
    startedAt: 0,
  }

  /** `prefers-reduced-motion` açık mı? Sarsıntı ve sonsuz döngüler kısılır. */
  private reduced = false

  /**
   * Booster'ların tüketildiği bölüm. Can kaybında sahne yeniden kuruluyor;
   * envanteri her denemede yeniden harcamak booster'ı üç kat pahalı yapardı.
   */
  private boosterLevel = 0
  private boosters = { startBomb: false, extraLife: false, aimLine: false }

  /** Bölüm girişi bitince gösterilecek booster bildirimleri. */
  private boosterBanners: string[] = []

  /** Yön değişiminden taşınan durum — `create()` bunu okuyup temizler. */
  private carry: Carry | null = null
  /**
   * Panel/oyun sonu ekranı açıkken gelen yeniden boyutlanma. Sahneyi o anda
   * kurmak oyuncunun önündeki paneli siler; güvenli ana erteleniyor.
   */
  private pendingResize = false
  /** Duraklatmanın başladığı an — zamanlayıcıları ileri kaydırmak için. */
  private pausedAt = 0

  constructor() {
    super('game')
  }

  /**
   * `fresh` yalnızca menüden gelirken true olur. Can kaybedip bölümü
   * yeniden başlatırken can ve toplam puan korunmalı.
   */
  init(data?: { fresh?: boolean; level?: number }): void {
    if (data?.fresh !== false) {
      this.lives = BALANCE.startingLives
      this.nextExtraLifeAt = BALANCE.extraLifeEvery
      this.score = 0
      this.levelNumber = 1
    }
    // Bölüm kazanıldığında bir sonrakine geçiliyor; can kaybında aynı bölüm
    // yeniden kuruluyor, o yüzden `level` yalnızca ilerlerken gönderiliyor.
    if (data?.level !== undefined) this.levelNumber = Phaser.Math.Clamp(data.level, 1, LEVEL_COUNT)

    this.spec = levelSpec(this.levelNumber)
  }

  create(): void {
    // Yön değişimi sahneyi baştan kuruyor; taşınan durum burada tüketilir.
    const carry = this.carry
    this.carry = null

    // scene.restart() aynı örneği yeniden kullanır — durumu elle sıfırla.
    // (Puan ve can init() içinde yönetiliyor; burada sıfırlanmaz.)
    this.finished = false
    this.recorded = false
    this.continueUsed = carry?.continueUsed ?? false
    this.continueRequested = false
    this.doubleRequested = false
    this.coinsDoubled = false
    this.adBombRequested = false
    this.lastStars = 0
    this.lastCoinsEarned = 0
    this.pendingResize = false
    this.lastResult = null
    // The scene instance is reused across restarts: a hold left over from
    // the previous level must not freeze this one.
    this.paused = false
    this.pausedAt = 0
    this.streak = carry?.streak ?? 0
    this.levelScore = carry?.levelScore ?? 0
    this.lastDistanceToEnd = 0
    this.coins = []
    this.boosterBanners = []
    this.run = carry?.run ?? {
      ballsPopped: 0,
      longestCombo: 0,
      longestStreak: 0,
      powerUpsUsed: 0,
      coinsCollected: 0,
      gapShots: 0,
      // The scene clock still holds the previous level's last tick during
      // create(); the game loop's time is current (the clock follows it).
      startedAt: this.game.loop.time,
    }
    this.dangerActive = false
    this.lastDangerBeep = 0
    this.reduced = reducedMotion()

    const l = layoutOf(this)
    this.layout = l
    // Toplar ve hızlar ekran ölçeğiyle çarpılır: oynanış süresi her cihazda
    // aynı kalır, telefonda toplar devasa görünmez.
    this.cfg = scaledConfig(l.scale, this.spec.speed * assistFactor(this.levelNumber))

    this.audio = Audio.get()
    this.audio.unlock()
    this.audio.menuMusic.stop(1.8)
    if (!this.audio.music.isPlaying) this.audio.music.start()
    this.audio.music.setIntensity(0)
    // Every level has its own piece, in the style of its scene.
    this.audio.music.setLevel(this.levelNumber)
    this.events.once('shutdown', () => {
      // A restart or the next level starts this scene again right away;
      // only a real exit hands the music back to the ambient piece.
      window.setTimeout(() => {
        if (!this.scene.isActive()) this.audio.music.setLevel(null)
      }, 150)
    })

    // Tema bölümden geliyor: zemin, taş kanal ve kurbağa rengi birlikte
    // değişince aynı mekanik her bölümde yeni bir yer gibi hissettiriyor.
    // The track palette follows the scene (graveyard, reef, volcano...).
    this.theme = levelTheme(sceneryTrack(this.levelNumber), this.levelNumber)

    // Satın alınmış deri varsa kurbağanın rengini o belirler; yoksa tema.
    // Dokular tema nesnesi üzerinden üretildiği için rengi burada değiştirmek
    // hem kurbağayı hem fare imlecini tek yerden kapsıyor.
    const frogColor = this.frogColor()
    createAllTextures(this, { ...this.theme, frog: frogColor })
    const skinId = getEquippedSkin()
    const look = shooterLook(this, skinId ? itemById(skinId) : undefined, frogColor)
    const frogTexture = look.key
    buildScenery(this, l, this.levelNumber)

    // Gameplay randomness of this attempt comes from one seeded source
    // (the marble plan, power-up picks, coins, boss attacks): replayable.
    // TODO(replay): take the seed from the server's run ticket.
    this.rng = carry?.rng ?? mulberry32(Math.floor(Math.random() * 2 ** 31))
    this.elapsedBefore = carry?.elapsed ?? 0
    this.outOfShotsAt = 0
    this.continueBonus = carry?.continueUsed ? 1 : 0

    const pathOpts = {
      cx: l.play.cx,
      cy: l.play.cy,
      outer: l.play.outer,
      inner: l.play.inner,
      squash: l.play.squash,
      turns: l.play.turns,
    }
    const tracks: LevelPath[] = this.spec.rules.twin
      ? buildTwinPaths(pathOpts, this.cfg.spacing * 4.2)
      : [buildLevelPath(this.spec.path, pathOpts)]
    this.paths = tracks.map((t) => t.geometry)
    this.path = this.paths[0]
    for (const t of tracks) this.drawTrack(t.points)

    this.fx = new Fx(this, this.cfg.spacing)
    new Juice(this, this.cfg.spacing)

    // Per track: popped marbles are gone from the chain, so their screen
    // position is read from the track they were on.
    const eventsFor = (track: number): ChainEvents => ({
        onMatch: (e) => {
          const gain =
            e.balls.length * BALANCE.scorePerBall * e.combo +
            (e.combo >= 2 ? BALANCE.comboBonus * (e.combo - 1) : 0)
          this.addScore(gain)

          const positions = e.balls.map((b) => this.paths[track].pointAt(b.d))
          this.fx.matchExplosion(positions, e.balls[0].color, e.combo)
          emitJuice(this, { type: 'match', x: e.at.x, y: e.at.y, color: e.balls[0].color, combo: e.combo, count: e.balls.length })
          this.fx.popup(e.at.x, e.at.y, `+${gain}`, e.balls[0].color, (28 + e.combo * 4) * l.ui)
          this.hud.showCombo(e.combo)
          this.heroPowers?.charge(e.balls.length, e.combo)
          this.run.ballsPopped += e.balls.length
          this.run.longestCombo = Math.max(this.run.longestCombo, e.combo)
          this.hurtBoss(e.balls.length)

          this.audio.matchFeedback(e.combo, e.balls.length)
        },
        onPower: (power, at) => this.onPowerActivated(power, at),
        onBomb: (balls, at) => {
          this.heroPowers?.charge(balls.length, 2)
          this.run.ballsPopped += balls.length
          const gain = balls.length * BALANCE.scorePerBall * 2
          this.addScore(gain)
          this.fx.matchExplosion(
            balls.map((b) => this.paths[track].pointAt(b.d)),
            balls[0].color,
            3,
          )
          this.fx.popup(at.x, at.y, `+${gain}`, 0xffffff, 30 * l.ui)
          emitJuice(this, { type: 'match', x: at.x, y: at.y, color: balls[0].color, combo: 3, count: balls.length })
          this.hurtBoss(balls.length)
        },
        onLightning: (balls, at) => {
          this.heroPowers?.charge(balls.length, 2)
          this.run.ballsPopped += balls.length
          const gain = balls.length * BALANCE.scorePerBall * 2
          this.addScore(gain)
          const points = balls.map((b) => this.paths[track].pointAt(b.d))
          this.fx.lightning(at, points, balls[0].color)
          this.fx.popup(at.x, at.y, `+${gain}`, 0xffffff, 30 * l.ui)
          this.hurtBoss(balls.length)
        },
        onInsert: (_ball, matched) => {
          // Seri: ardışık her isabetli atış sayılır, ıskalayınca sıfırlanır.
          this.streak = matched ? this.streak + 1 : 0
          this.run.longestStreak = Math.max(this.run.longestStreak, this.streak)
          if (matched && this.streak >= BALANCE.chainBonusFrom) {
            const bonus = this.streak * BALANCE.chainScorePerShot
            this.addScore(bonus)
            this.hud.showBanner(`${t('streak')} x${this.streak}  +${bonus}`)
          }
        },
        onGolden: (_ball, at) => {
          this.addScore(GOLDEN_BONUS)
          this.fx.shockRing(at.x, at.y, 0xf5c531, 2.2)
          this.fx.popup(at.x, at.y - this.cfg.spacing, `${tv('goldenMarble')} +${GOLDEN_BONUS}`, 0xf5c531, 32 * l.ui)
          this.audio.sfx.stinger(4)
          this.audio.voice.say('Golden', 1)
        },
        onCrack: (ball, at) => {
          this.fx.impactSparks(at.x, at.y, ball.lock ? 0xbfb8ae : 0xdff6ff)
          if (!ball.lock) this.fx.shockRing(at.x, at.y, ball.color, 0.5)
        },
        onLose: () => this.loseLife(),
        onClear: () => this.finish('win'),
    })
    const palette = BALANCE.colors.slice(0, this.spec.colors)
    const chains = tracks.map(
      (t, i) =>
        new Chain(t.geometry, ChainSet.events(() => this.chain, eventsFor(i)), this.cfg, {
          tide: this.spec.rules.tide,
          rng: this.rng,
          palette,
          firstId: i * 1_000_000 + 1,
        }),
    )
    this.chain = new ChainSet(chains, this.rng)
    this.views = chains.map((c, i) => new ChainView(this, c, this.cfg.spacing, tracks[i].geometry))
    this.lockViews = chains.map((c) => new LockView(this, c, this.cfg.spacing))

    for (const t of tracks) this.buildEndpoints(t.points)
    this.buildIdols(l)

    // The level's marbles, planned up front from the seeded source, queue in
    // the hole and leave it in order. Twin tracks split the plan in halves.
    const golden = hasGoldenMarble(this.levelNumber, playerSalt())
    const plan = splitPlan(planMarbles(this.spec, this.rng, { golden }), chains.length)
    chains.forEach((c, i) => {
      for (const m of plan[i]) c.spawn(m.color, { lock: m.lock, chameleon: m.chameleon, golden: m.golden })
    })
    if (carry) this.restoreChain(carry)
    else for (const c of chains) c.preFill(Math.round(this.spec.preFill / chains.length))

    this.boss = null
    this.bossView = null
    if (this.spec.rules.bossHp > 0) {
      this.boss = new Boss(this.spec.rules.bossHp, this.rng)
      if (carry) this.boss.restore(carry.bossHp, 0)
      const size = this.cfg.spacing * 3
      const bx = this.spec.rules.twin ? l.play.cx : l.w - l.safeRight - size * 1.1
      const by = l.hudTop + size * 0.85
      this.bossView = new BossView(this, bx, by, size, l.ui)
      this.bossView.setHp(this.boss.hp / this.boss.maxHp)
    }

    this.nextPowerAt = this.game.loop.time + POWER_CONFIG.spawnInterval * 1000
    this.nextCoinAt = this.game.loop.time + 6500

    this.shooter = new Shooter(
      this,
      this.chain,
      this.path,
      this.fx,
      l.shooter.x,
      l.shooter.y,
      this.cfg,
      frogTexture,
    )
    if (look.aura !== undefined) this.shooter.addAura(look.aura)
    this.shooter.setBlink(look.blinkKey)
    applyCosmetics(this, this.shooter)
    animateMarbles(this)
    // Kurbağaya dokunmak = takas. Mobilde takasın TEK erişilebilir yolu buydu;
    // HUD'daki takas düğmesi de aynı kapıdan geçiyor (bkz. `swapBall`).
    this.shooter.setSwapHandler(() => this.swapBall())
    if (carry) this.shooter.restoreColors(carry.loadedColor, carry.nextColor, carry.shots)
    this.aimPoint = { x: l.shooter.x, y: l.shooter.y - 100 }

    this.hud = new Hud(this, l, {
      onRetry: () => void this.playAgain(),
      // Oyun sürerken ☰ menüye ATMAZ, duraklatır: tek dokunuşla bölümü
      // kaybetmek en sinir bozucu mobil hatalarından biri.
      onMenu: () => (this.finished ? this.leaveToMenu() : this.openPause()),
      onContinue: () => void this.watchAdAndContinue(),
      // Kurbağaya dokunma ile aynı kapı: HUD düğmesi büyük ve her zaman aynı
      // yerde, kurbağa ise küçük ekranda küçük kalıyor. İkisi de gerekli.
      onSwap: () => this.swapBall(),
      onDoubleCoins: () => void this.watchAdAndDoubleCoins(),
      onAdBomb: () => void this.watchAdForBomb(),
    })
    this.hud.setLevel(this.levelNumber)
    this.heroPowers = new HeroPowers(
      {
        scene: this,
        chain: this.chain,
        paths: this.paths,
        cfg: this.cfg,
        layout: l,
        shooter: this.shooter,
        fx: this.fx,
        audio: this.audio,
        rng: this.rng,
        reduced: this.reduced,
        levelBalls: this.spec.balls,
        aim: () => this.aimPoint,
        live: () => !this.finished && !this.paused && !this.pause?.isOpen,
        onPowerPop: (balls, at, by) => this.onPowerPop(balls, at, by),
        grabCoins: () => this.grabAllCoins(),
        banner: (text) => this.hud.showBanner(text),
      },
      skinId ? itemById(skinId) : undefined,
      frogTexture,
      carry?.powers,
    )
    this.onTutorialShot = null
    if (this.levelNumber === 1 && getProfile().stats.levelsCleared === 0) this.showTutorial(l)

    this.pause = new PauseOverlay(this, l, {
      onResume: () => this.closePause(),
      onRestart: () => {
        this.closePause()
        this.scene.restart({ fresh: false })
      },
      onMenu: () => {
        this.closePause()
        this.leaveToMenu()
      },
    })
    // Booster'lar HUD'dan ÖNCE değil sonra uygulanıyor: `extraLife` can
    // sayısını değiştiriyor ve göstergenin ilk değeri doğru olmalı.
    this.applyBoosters(carry)

    this.hud.setScore(this.score)
    this.hud.setLives(this.lives)
    this.hud.setMeter(this.meterFraction())
    this.goalHud = new GoalHud(this, l, this.spec)
    this.teaser = new NextTeaser(this, l)
    // Kalan top ve tehlike şeridi normalde `update()` içinde tazeleniyor;
    // duraklatılmış halde yeniden kurulan sahnede update erken döndüğü için
    // ikisi de sıfırda kalıyordu.
    this.hud.setBallsLeft(this.chain.ballCount)
    this.hud.setDanger(this.chain.progress)

    // Fare imleci kurbağa kafası olur; düğmelerin üzerinde Phaser otomatik
    // olarak "pointer"a geçer.
    this.input.setDefaultCursor(frogCursorCss(this, frogColor))

    this.bindInput()

    // Menü, ESC, can kaybı sonrası yeniden başlatma — hepsi sahneyi kapatır.
    // Tek yerden kapatmak, her çıkış yoluna ayrı ayrı stop koymaktan güvenli.
    this.events.once('shutdown', () => gameplay().stop())

    this.cameras.main.fadeIn(carry ? 120 : 280, 0, 0, 0)

    if (carry) {
      // Yön değişiminden geliyoruz: bölüm girişi tekrar oynamamalı, aynı
      // bölümü ikinci kez tanıtmak kesinti gibi hissettiriyor.
      this.flushBoosterBanners()
      // Panel açıkken döndürüldüyse panel açık kalır: oyuncu duraklattığı
      // yerden devam etmeli, ekranı çevirmek oyuna geri atmamalı.
      if (carry.paused) this.openPause()
    } else {
      // Bölüm girişi: oyuncu hangi bölümde olduğunu ve ortamın değiştiğini
      // görsün. Girdiyi yakalamıyor — ilk dokunuş introyu atlayıp oyuna geçer.
      // Bitiş geri çağrısı booster bildirimlerini taşıyor: ikisi aynı anda
      // ekranda olursa hangisinin ne olduğu okunmuyor.
      // Win streak: a free bomb on the chain from the third won level on.
      if (winStreak >= STREAK_BOMB_FROM && this.chain.attachPower('bomb')) {
        this.boosterBanners.push(`🔥 ${tv('winStreak', { n: winStreak })} — ${tv('streakBomb')}`)
      }
      if (freeHelp(this.levelNumber) && !this.boosters.aimLine) {
        this.boosters.aimLine = true
        this.shooter.enableAimLine()
        this.boosterBanners.push(tv('freeHelp'))
      }
      // Mid-chapter whisper: one line of the story half-way through.
      if (this.levelNumber % 10 === 5) this.boosterBanners.push(chapterWhisper(chapterOf(this.levelNumber)))
      const notes: string[] = []
      // A chapter's first level announces the chapter.
      if (this.levelNumber % 10 === 1) notes.push(chapterName(chapterOf(this.levelNumber)).toUpperCase())
      if (this.spec.mechanics.length > 0) {
        const names = this.spec.mechanics.map((m) => mechanicName(m).toUpperCase()).join(' + ')
        notes.push(this.spec.intro ? `${tv('newMechanic')} ${names}` : names)
      }
      if (this.levelNumber > 1 && this.spec.colors > levelSpec(this.levelNumber - 1).colors) notes.push(t('newColor'))
      LevelIntro.play(
        this,
        l,
        {
          number: this.levelNumber,
          // The scene's own name (100 unique scenes); chapter and mechanics in the note.
          title: sceneName(levelScene(this.levelNumber).archetype),
          note: notes.length ? notes.join('  ·  ') : undefined,
        },
        () => {
          this.flushBoosterBanners()
          this.introduceMechanics(l)
        },
      )
    }

    onResize(this, (next) => this.refit(next))
  }

  /**
   * Yeniden boyutlanma / yön değişimi.
   *
   * Eskiden burada yalnızca kamera zoom'u küçültülüyordu: 390x844'ten
   * 844x390'a dönünce zoom 0.46'ya düşüyor, oyun ekranın ortasında dev siyah
   * bantlarla kalıyordu. Doğrusu sahneyi YENİ ekrana göre baştan kurmak;
   * zincirin yol üzerindeki oransal konumu `Carry` ile taşındığı için
   * ilerleme kaybolmuyor.
   */
  private refit(next: Layout): void {
    // Yalnızca DPI/adres çubuğu kıpırdaması: yeniden kurmaya değmez.
    if (Math.abs(next.w - this.layout.w) < 2 && Math.abs(next.h - this.layout.h) < 2) return

    // Oyun sonu ekranı açıkken sahneyi kurmak oyuncunun önündeki paneli siler
    // (ödüllü "devam et" teklifi dahil) ve o panelin durumu — yıldız, coin,
    // rekor — yeniden üretilemez. Orada oyun ZATEN durmuş durumda: geçici
    // olarak sığdırıp yeniden kurmayı oyuncu paneli kapatana kadar
    // erteliyoruz. Duraklatma panelinin böyle bir sorunu yok, o taşınabiliyor.
    if (this.finished) {
      this.pendingResize = true
      const zoom = Math.min(next.w / this.layout.w, next.h / this.layout.h)
      this.cameras.main.setZoom(zoom)
      this.cameras.main.centerOn(this.layout.w / 2, this.layout.h / 2)
      return
    }

    this.rebuildForResize()
  }

  /** Sahneyi yeni ekran ölçüsüyle baştan kurar, oyun durumunu taşıyarak. */
  private rebuildForResize(): void {
    this.pendingResize = false
    this.carry = this.captureState()
    this.scene.restart({ fresh: false, level: this.levelNumber })
  }

  /** Yeniden kurulacak sahneye taşınacak her şey — konumlar ORAN olarak. */
  private captureState(): Carry {
    const len = this.path.length
    return {
      tracks: this.chain.chains.map((chain, t) => {
        const tl = this.paths[t].length
        return {
          segments: chain.segments.map((seg) => ({
            leadT: seg.balls[0].d / tl,
            balls: seg.balls.map((b) => ({
              color: b.color,
              power: b.power,
              lock: b.lock,
              wasStone: b.wasStone,
              chameleon: b.chameleon,
            })),
            retreating: seg.retreating,
          })),
          feeding: chain.isFeeding,
        }
      }),
      elapsed: this.elapsed(),
      bossHp: this.boss?.hp ?? 0,
      rng: this.rng,
      levelScore: this.levelScore,
      streak: this.streak,
      lastDistanceT: this.lastDistanceToEnd / len,
      shots: this.shooter.shots,
      loadedColor: this.shooter.currentColor,
      nextColor: this.shooter.nextColor,
      aimLine: this.boosters.aimLine,
      continueUsed: this.continueUsed,
      paused: this.pause.isOpen,
      run: this.run,
      powers: this.heroPowers.snapshot(),
    }
  }

  /**
   * Taşınan zinciri yeni yola yazar.
   *
   * Toplar yeni yolda yeni `spacing` ile diziliyor; korunan şey her parçanın
   * BAŞININ yol üzerindeki oranı. Böylece "zincir yolun %70'inde" durumu
   * ekran döndükten sonra da %70 kalıyor, parçalar arası boşluklar dahil.
   *
   * Kimlikler taze zincirin kendi toplarından alınıyor: ChainView'ın dalga
   * havuzu kimliğe göre çalışıyor, dışarıdan uydurulmuş kimlik çakışırdı.
   */
  private restoreChain(carry: Carry): void {
    const spacing = this.cfg.spacing
    this.chain.chains.forEach((chain, t) => {
      const saved = carry.tracks[t]
      if (!saved) return
      const len = this.paths[t].length
      const ids: number[] = []
      for (const seg of chain.segments) for (const b of seg.balls) ids.push(b.id)

      let taken = 0
      // Kuyruktakinden fazla top olabilir (oyuncunun zincire soktukları):
      // artanlara negatif kimlik veriyoruz, çekirdek asla üretmez.
      let spare = -t * 1_000_000
      const segments: Segment[] = saved.segments.map((seg) => {
        const lead = seg.leadT * len
        const balls: Ball[] = seg.balls.map((b, i) => ({
          id: ids[taken++] ?? --spare,
          color: b.color,
          d: lead - i * spacing,
          power: b.power,
          lock: b.lock,
          wasStone: b.wasStone,
          chameleon: b.chameleon,
          // Taze zincirin saati sıfırdan başlıyor; güçler yeniden süre alır.
          powerExpiresAt: b.power ? POWER_CONFIG.ttl : undefined,
        }))
        return { balls, speed: 0, retreating: seg.retreating }
      })

      chain.segments.length = 0
      chain.segments.push(...segments)
      // Zuma çubuğu dolmuşsa besleme yeniden kesilmeli, yoksa bölüm hiç bitmez.
      if (!saved.feeding) chain.stopFeeding()
    })

    this.lastDistanceToEnd = carry.lastDistanceT * this.path.length
  }

  /** Seconds of play in this attempt (pauses excluded; survives a rebuild). */
  private elapsed(): number {
    return this.elapsedBefore + this.chain.clock
  }

  /** Zuma meter, or the guardian's lost HP on a boss level. */
  private meterFraction(): number {
    if (this.boss) return 1 - this.boss.hp / this.boss.maxHp
    return Math.min(this.levelScore / this.spec.meterTarget, 1)
  }

  /**
   * One-time cards for mechanics the player has not seen yet. The game is
   * held still while a card is up, like the pause panel.
   */
  private introduceMechanics(l: Layout): void {
    const queue = unseenMechanics(this.spec.mechanics)
    const next = (): void => {
      const m = queue.shift()
      if (!m || this.finished) {
        if (this.paused && !this.pause.isOpen) this.resumeFromHold()
        return
      }
      this.holdStill()
      showMechanicCard(this, l, m, next)
    }
    next()
  }

  /** Freezes play (like the pause panel, without the panel). */
  private holdStill(): void {
    if (this.paused) return
    this.paused = true
    this.pausedAt = this.time.now
  }

  private resumeFromHold(): void {
    this.paused = false
    const stalled = this.time.now - this.pausedAt
    if (stalled > 0) {
      this.nextPowerAt += stalled
      this.nextCoinAt += stalled
      this.run.startedAt += stalled
      this.shooter.deferTimers(stalled)
    }
  }

  /** Boss takes `n` hits; on the killing blow every track shatters. */
  private hurtBoss(n: number): void {
    if (!this.boss || this.boss.dead) return
    const killed = this.boss.damage(n)
    this.bossView?.setHp(this.boss.hp / this.boss.maxHp)
    this.bossView?.hit()
    this.hud.setMeter(this.meterFraction())
    if (!killed) return

    this.bossView?.die()
    const shattered = this.chain.shatter()
    if (shattered.length > 0) {
      this.run.ballsPopped += shattered.length
      const gain = shattered.length * BALANCE.scorePerBall * 2
      this.addScore(gain)
      this.fx.matchExplosion(
        shattered.map((s) => s.at),
        shattered[0].ball.color,
        4,
      )
    }
    this.hud.showBanner(tv('bossDefeated'))
    this.time.delayedCall(1100, () => this.hud.showBanner(tv('guardianFragment')))
    this.audio.sfx.win()
    if (!this.reduced) this.cameras.main.shake(400, 0.012)
  }

  /** A boss attack fell due. */
  private bossAttack(kind: 'petrify' | 'surge'): void {
    if (!this.bossView) return
    if (kind === 'petrify') {
      const hit = this.chain.petrify(RULES.bossPetrify)
      if (hit.length === 0) return
      this.bossView.strike(hit.map((b) => this.chain.pointOf(b)))
      this.hud.showBanner(tv('bossPetrify'))
    } else {
      this.chain.surge(RULES.bossSurgeSeconds)
      this.bossView.strike([], 0xe5484d)
      this.hud.showBanner(tv('bossSurge'))
    }
    this.audio.sfx.danger()
  }

  /** Giriş mağarası ve bitiş deliği. */
  private buildEndpoints(points: Vec2[]): void {
    const size = this.cfg.spacing * 2.8

    const start = points[0]
    this.add
      .image(start.x, start.y, TEX.hole)
      .setDepth(5)
      .setDisplaySize(size, size)
      .setTint(0x5a6a8a)
      .setAlpha(0.85)

    const end = points[points.length - 1]
    this.add.image(end.x, end.y, TEX.hole).setDepth(6).setDisplaySize(size, size)
    // Ember light breathing up out of the shaft (the hole itself stays put:
    // it is carved stone now, and stone does not pulse).
    const ember = this.add
      .image(end.x, end.y, TEX.glow)
      .setDisplaySize(size * 0.75, size * 0.75)
      .setTint(0xff6a2a)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.35)
      .setDepth(6)

    // Deliğin etrafında dönen tehdit halkası — sahneyi canlı tutar.
    const ring = this.add
      .image(end.x, end.y, TEX.ring)
      .setTint(0xff6a3c)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(size * 1.15, size * 1.15)
      .setAlpha(0.5)
      .setDepth(6)

    // Hareket azaltma: nabız, dönüş ve alfa döngüsü kapanır. Delik ve halka
    // yerinde ve tam görünür kalır — taşıdıkları bilgi "burası bitiş", o da
    // hareketten değil konumdan okunuyor.
    if (this.reduced) return

    this.tweens.add({
      targets: ember,
      alpha: 0.7,
      scale: ember.scale * 1.12,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    this.tweens.add({ targets: ring, angle: 360, duration: 9000, repeat: -1 })
    this.tweens.add({
      targets: ring,
      alpha: 0.16,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
  }

  /**
   * Oyun alanının köşelerinde duran taş kurbağa heykelleri — Zuma'nın tapınak
   * atmosferini veren dekor. Oynanışa karışmaz, sadece zeminin üstünde durur.
   */
  private buildIdols(l: Layout): void {
    const size = this.cfg.spacing * 2.6
    const inset = size * 0.75
    const spots: Array<[number, number, number]> = [
      [inset, l.hudTop + inset, 0.7],
      [l.w - inset, l.hudTop + inset, -0.7],
      [inset, l.h - l.hudBottom - inset, 2.4],
      [l.w - inset, l.h - l.hudBottom - inset, -2.4],
    ]

    for (const [x, y, rot] of spots) {
      const idol = this.add
        .image(x, y, TEX.frog)
        .setDisplaySize(size, size)
        .setRotation(rot)
        // Tint çarpımsal: açık gri kullanınca yeşil kalıyordu. Taş hissi için
        // çok koyu bir renkle çarpıp doygunluğu tamamen düşürüyoruz.
        .setTint(0x27303f)
        .setAlpha(0.5)
        .setDepth(3)

      // Çok hafif nefes: taş heykeller bile tamamen ölü durmasın.
      // Hareket azaltmada sabit kalırlar; sadece dekorlar, bilgi taşımıyorlar.
      if (this.reduced) continue
      this.tweens.add({
        targets: idol,
        alpha: 0.62,
        duration: Phaser.Math.Between(2400, 3800),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    }
  }

  /** Kuşanılmış derinin rengi; deri yoksa bölümün tema kurbağası. */
  private frogColor(): number {
    const id = getEquippedSkin()
    const skin = id ? itemById(id) : undefined
    return skin?.color ?? this.theme.frog
  }

  /**
   * Bölüm başında booster'ları uygular.
   *
   * Envanterden düşme BÖLÜM BAŞINA bir kez: can kaybedince sahne yeniden
   * kuruluyor ve her denemede tüketmek booster'ı üç kat pahalı yapardı.
   * Etkiler ise her denemede yeniden kurulur (nişan çizgisi, bomba), çünkü
   * yeni sahnenin nişancısı ve zinciri sıfırdan yaratılıyor. `extraLife`
   * bunun istisnası: can init() üzerinden zaten taşınıyor, ikinci kez
   * eklemek bedava can basmak olurdu.
   */
  private applyBoosters(carry: Carry | null): void {
    const fresh = this.boosterLevel !== this.levelNumber

    const used: string[] = []
    if (fresh) {
      this.boosterLevel = this.levelNumber
      this.boosters = { startBomb: false, extraLife: false, aimLine: false }

      for (const item of CATALOG) {
        if (item.kind !== 'booster' || !item.effect) continue
        if (getItemCount(item.id) <= 0) continue
        if (!consumeItem(item.id)) continue
        this.boosters[item.effect] = true
        used.push(item.id)
      }
    }
    // Server mode: open the attempt's ticket (no-op while one is open for this level).
    net.startRun(this.levelNumber, used)

    // Yön değişimi sahneyi yeniden kuruyor ama bölüm aynı: taşınan bayrak
    // kazanır, yoksa envanterden düşmüş bir booster sessizce kaybolurdu.
    if (carry?.aimLine) this.boosters.aimLine = true

    if (this.boosters.aimLine) {
      this.shooter.enableAimLine()
      if (fresh) this.boosterBanners.push(t('powerAccuracy'))
    }
    if (this.boosters.startBomb) {
      // Zincire hazır bir bomba iliştirmek "ilk mermi bomba" seçeneğinden
      // iyi: oyuncu onu ne zaman patlatacağına kendi karar veriyor.
      if (this.chain.attachPower('bomb') && fresh) this.boosterBanners.push(t('powerBomb'))
    }
    if (this.boosters.extraLife && fresh) {
      this.lives++
      this.boosterBanners.push(t('extraLife'))
    }
  }

  /** Booster bildirimlerini sırayla gösterir — bölüm girişi bittikten sonra. */
  private flushBoosterBanners(): void {
    const messages = this.boosterBanners
    this.boosterBanners = []
    messages.forEach((message, i) => {
      this.time.delayedCall(i * 900, () => {
        if (!this.finished) this.hud.showBanner(message)
      })
    })
  }

  /** Puan ekler, Zuma çubuğunu ve ekstra can eşiğini yönetir. */
  private addScore(amount: number): void {
    this.score += amount
    this.levelScore += amount
    this.hud.setScore(this.score)
    this.hud.setMeter(this.meterFraction())

    while (this.score >= this.nextExtraLifeAt) {
      this.lives++
      this.nextExtraLifeAt += BALANCE.extraLifeEvery
      this.hud.setLives(this.lives)
      this.hud.showBanner(t('extraLife'))
      this.audio.sfx.win()
    }

    // Zuma çubuğu dolunca yeni top gelmez; kalanları temizlemek yeter.
    // Boss levels have no meter: the feed stops only when the guardian falls.
    if (!this.boss && this.chain.isFeeding && this.levelScore >= this.spec.meterTarget) {
      this.chain.stopFeeding()
      this.hud.showBanner(t('lastBalls'))
      this.audio.voice.say('Last balls', 1)
    }
  }

  /** Güç topu patlatıldı. Bomba/yavaşlatma/geri çekirdekte; nişan burada. */
  /** First-shot coaching, cleared once the player has fired. */
  private onTutorialShot: (() => void) | null = null

  /**
   * Two-step coaching on the very first level: how to shoot, then how to
   * swap. Learn-by-doing: the hint sits under the frog and goes away as soon
   * as the player does the thing, it never blocks play.
   */
  private showTutorial(l: Layout): void {
    const make = (text: string): Phaser.GameObjects.Text =>
      this.add
        .text(l.shooter.x, l.shooter.y + 96 * l.ui, text, {
          fontFamily: FONT,
          fontSize: `${Math.round(22 * l.ui)}px`,
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#000000',
          strokeThickness: 6 * l.ui,
          align: 'center',
          wordWrap: { width: Math.min(l.w * 0.8, 520 * l.ui) },
        })
        .setOrigin(0.5)
        .setDepth(57)
        .setAlpha(0)
    const shoot = make(t('tutShoot'))
    this.tweens.add({ targets: shoot, alpha: 1, duration: 400, delay: 2600 })
    this.tweens.add({ targets: shoot, scale: 1.06, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })

    let shots = 0
    this.onTutorialShot = () => {
      shots++
      if (shots === 1) {
        this.tweens.killTweensOf(shoot)
        this.tweens.add({ targets: shoot, alpha: 0, duration: 250, onComplete: () => shoot.destroy() })
        const swap = make(t('tutSwap'))
        this.tweens.add({ targets: swap, alpha: 1, duration: 300, delay: 600, hold: 3500, yoyo: true, onComplete: () => swap.destroy() })
        this.onTutorialShot = null
      }
    }
  }

  private onPowerActivated(power: PowerUp, at: Vec2): void {
    this.run.powerUpsUsed++
    if (power === 'accuracy') this.shooter.activateAccuracy()

    const label: Record<PowerUp, string> = {
      bomb: t('powerBomb'),
      slow: t('powerSlow'),
      backwards: t('powerBackwards'),
      accuracy: t('powerAccuracy'),
      lightning: t('powerLightning'),
    }
    this.fx.shockRing(at.x, at.y, 0xffffff, 1.6)
    this.hud.showBanner(label[power])
    this.audio.sfx.stinger(3)
  }

  /** Can kaybı: canlar bitmediyse bölüm baştan, bittiyse oyun sonu. */
  private loseLife(): void {
    if (this.finished) return
    this.lives--
    this.hud.setLives(this.lives)

    if (this.lives <= 0) {
      this.finish('lose')
      return
    }

    this.finished = true
    noteResult(this.levelNumber, false)
    // Sarsıntı hareket azaltmada atlanır; kaybı zaten banner, ses ve can
    // göstergesi anlatıyor, bilgi kaybolmuyor.
    if (!this.reduced) this.cameras.main.shake(420, 0.018)
    this.audio.sfx.lose()
    const miss = this.currentNearMiss()
    this.hud.showBanner(
      miss?.kind === 'balls'
        ? tv('nearBalls', { n: miss.left })
        : miss?.kind === 'meter'
          ? tv('nearMeter', { n: miss.percent })
          : miss?.kind === 'boss'
            ? tv('nearBoss', { n: miss.percent })
            : t('lifeLost'),
    )
    this.time.delayedCall(1500, () => this.scene.restart({ fresh: false }))
  }

  /** Zincirin ötesinde beliren madeni para. */
  private spawnCoin(): void {
    if (this.coins.length >= 2) return

    // Yolun ilerisinde, zincirin ötesinde bir nokta seç.
    const leadD = this.chain.progress * this.path.length
    const d = leadD + this.cfg.spacing * (4 + Math.floor(this.rng() * 9))
    if (d >= this.path.length) return

    const on = this.path.pointAt(d)
    const tangent = this.path.tangentAt(d)
    // Yolun dışına, normal yönünde kaydır: zincirin "öbür tarafı".
    const off = this.cfg.spacing * 1.5
    const x = on.x - tangent.y * off
    const y = on.y + tangent.x * off

    const sprite = this.add
      .image(x, y, TEX.coin)
      .setDisplaySize(this.cfg.spacing * 1.1, this.cfg.spacing * 1.1)
      .setDepth(15)

    // Paranın dönüşü onu fon dokusundan ayıran şey; hareket azaltmada
    // dönmüyor ama tam boy duruyor, yani görülebilirliği azalmıyor.
    if (!this.reduced) {
      this.tweens.add({
        targets: sprite,
        scaleX: sprite.scaleX * 0.25,
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    }
    // Sönme HAREKET DEĞİL BİLGİ: "bu para birazdan kaybolacak". Kalıyor.
    this.tweens.add({ targets: sprite, alpha: 0, duration: 400, delay: 9000 })

    const coin = { sprite, x, y }
    this.coins.push(coin)
    this.time.delayedCall(9400, () => this.removeCoin(coin))
  }

  private removeCoin(coin: { sprite: Phaser.GameObjects.Image }): void {
    const i = this.coins.findIndex((c) => c.sprite === coin.sprite)
    if (i >= 0) this.coins.splice(i, 1)
    coin.sprite.destroy()
  }

  /** Pickpocket: every path coin on the board is collected at once. */
  private grabAllCoins(): Vec2[] {
    const out: Vec2[] = []
    for (const coin of [...this.coins]) {
      out.push({ x: coin.x, y: coin.y })
      this.collectCoin(coin.x, coin.y, 0)
    }
    return out
  }

  /** Marbles removed by a hero power: scored like a bomb, never charge the meter. */
  private onPowerPop(balls: Ball[], at: Vec2[], _by: string): void {
    this.run.ballsPopped += balls.length
    const gain = balls.length * BALANCE.scorePerBall * 2
    this.addScore(gain)
    const mid = at[Math.floor(at.length / 2)]
    if (mid) this.fx.popup(mid.x, mid.y, `+${gain}`, 0xffffff, 30 * this.layout.ui)
    this.audio.matchFeedback(2, balls.length)
    this.hurtBoss(balls.length)
  }

  /** Mermi paraya değdi mi? Değdiyse toplanır ama mermi yoluna devam eder. */
  private collectCoin(x: number, y: number, radius: number): boolean {
    for (const coin of this.coins) {
      const limit = radius + this.cfg.spacing * 0.55
      if (Phaser.Math.Distance.Between(x, y, coin.x, coin.y) > limit) continue

      // Skora +500 (juice) burada; CÜZDANA yazım bölüm sonunda `recordGame`
      // içinde, `coinsCollected` sayacı üzerinden. İkisi ayrı para birimi:
      // skor turun performansı, coin turlar arası kalıcı kazanç.
      this.run.coinsCollected++
      this.addScore(BALANCE.coinValue)
      this.fx.popup(coin.x, coin.y, `+${BALANCE.coinValue}`, 0xf5c531, 30 * this.layout.ui)
      this.fx.shockRing(coin.x, coin.y, 0xf5c531, 0.8)
      emitJuice(this, { type: 'coin', x: coin.x, y: coin.y })
      this.removeCoin(coin)
      return true
    }
    return false
  }

  private finish(kind: 'lose' | 'win'): void {
    if (this.finished) return
    this.finished = true
    noteLevelPlayed(kind === 'lose')
    this.lastResult = kind
    noteResult(this.levelNumber, kind === 'win')

    gameplay().stop()
    this.audio.music.setIntensity(0)

    if (kind === 'lose') {
      emitJuice(this, { type: 'lose', x: this.layout.play.cx, y: this.layout.play.cy })
      this.audio.sfx.lose()
    } else {
      // Zuma'daki bölüm bonusu: kafatası ile SON TOP arasında kalan mesafe.
      // Zincir bittiğinde `distanceToEnd` yolun tamamını döndürür, o yüzden
      // boşalmadan önceki son ölçüm kullanılıyor — yoksa bonus hep tavan olur.
      const distanceBonus = Math.round(this.lastDistanceToEnd / this.cfg.spacing) * 25
      this.score += distanceBonus
      // Bonus BÖLÜM puanına da yazılıyor: profil `levelScore`'u topluyor,
      // sadece koşu toplamına eklemek bonusu istatistiklerden düşürürdü.
      this.levelScore += distanceBonus
      this.hud.setScore(this.score)
      this.hud.showBanner(`${t('levelBonus')} +${distanceBonus}`)
      emitJuice(this, { type: 'win', x: this.layout.play.cx, y: this.layout.play.cy })
      this.audio.sfx.win()
    }

    // Bölüm kazanıldı: bir sonrakinin kilidi açılır. `recordGame` bunu zaten
    // yapıyor ama kayıt ödüllü reklam teklifi yüzünden ERTELENEBİLİYOR;
    // ilerleme, oyuncunun reklam düğmesine basıp basmamasına bağlı olmamalı.
    if (kind === 'win') setLevelReached(this.levelNumber + 1)

    // Rekor kontrolü KAYITTAN ÖNCE: recordGame en yüksek skoru günceller,
    // sonra sorarsak sonuç her zaman "rekor değil" olurdu.
    const isRecord = this.score > getBestScore()

    // Ödüllü "devam et" sunulacaksa kayıt ERTELENİR: yoksa aynı bölüm profile
    // iki kez yazılırdı — bir kez burada, bir kez devamdan sonraki bitişte.
    const offerContinue = kind === 'lose' && !this.continueUsed && ads().rewardedAvailable()
    if (!offerContinue) this.recordRun(kind === 'win')

    if (isRecord && kind === 'win') this.audio.voice.say('New record', 1)

    // Yıldız ve coin ancak KAYIT yapıldıysa biliniyor; ödüllü devam teklifi
    // varken kayıt erteleniyor, o durumda panel ikisini de göstermez —
    // oyuncu devam ederse bölüm zaten henüz bitmemiş demektir.
    const present = (): void => {
      this.hud.showOverlay(kind, this.score, isRecord, offerContinue, this.lastStars, this.lastCoinsEarned)
      if (kind === 'win') this.teaser.showWin(this.levelNumber, getLevelReached())
      else this.teaser.showNearMiss(this.currentNearMiss(), this.progressFraction())
    }
    // Chapter cleared: the guardian's story beat first, then the result.
    if (kind === 'win' && this.levelNumber === chapterLevels(chapterOf(this.levelNumber)).last) {
      this.time.delayedCall(900, () => showStory(this, this.layout, chapterOf(this.levelNumber), present))
    } else present()
  }

  /** How far the level got (0..1) for the "almost!" bar on a loss. */
  private progressFraction(): number {
    if (this.boss) return 1 - this.boss.hp / this.boss.maxHp
    const meter = Math.min(1, this.levelScore / this.spec.meterTarget)
    if (meter < 1) return meter * 0.8
    const total = Math.max(1, this.spec.balls)
    return 0.8 + 0.2 * Math.max(0, 1 - this.chain.ballCount / total)
  }

  /** How close the player was, for the "so close" line (null when not close). */
  private currentNearMiss(): ReturnType<typeof nearMiss> {
    return nearMiss(this.spec, {
      ballsLeft: this.chain.ballCount,
      levelScore: this.levelScore,
      bossHp: this.boss?.hp,
    })
  }

  /**
   * Bölüm istatistiklerini profile yazar — bölüm başına en fazla bir kez.
   * Bonus EKLENDİKTEN sonra çağrılmalı, yoksa bölüm bonusu ne en yüksek
   * skora ne de toplam puana yansır.
   */
  private recordRun(cleared: boolean): void {
    if (this.recorded) return
    this.recorded = true

    interstitials.levelFinished()
    // Yıldız, ilerleme kilidi ve cüzdan ödülü buradan yazılıyor: `recordGame`
    // atış sayısına bakıp yıldızı hesaplıyor, `levelReached`'i ilerletiyor ve
    // toplanan paralarla bölüm bitirme ödülünü cüzdana yazıyor. Bu yüzden
    // para toplarken AYRICA `addCoins` çağırmıyoruz — iki kat ödeme olurdu.
    const result = recordGame({
      levelScore: this.levelScore,
      score: this.score,
      cleared,
      level: this.levelNumber,
      shotsFired: this.shooter.shots,
      ballsPopped: this.run.ballsPopped,
      longestCombo: this.run.longestCombo,
      longestStreak: this.run.longestStreak,
      powerUpsUsed: this.run.powerUpsUsed,
      coinsCollected: this.run.coinsCollected,
      seconds: (this.time.now - this.run.startedAt) / 1000,
      heroPowerId: this.heroPowers.rt.id,
      heroPowers: this.heroPowers.uses,
    })

    this.lastStars = result.stars
    this.lastCoinsEarned = result.coinsEarned
    net.finishRun({
      cleared,
      levelScore: this.levelScore,
      shots: this.shooter.shots,
      ballsPopped: this.run.ballsPopped,
      longestCombo: this.run.longestCombo,
      longestStreak: this.run.longestStreak,
      powerUpsUsed: this.run.powerUpsUsed,
      coinsCollected: this.run.coinsCollected,
      gapShots: this.run.gapShots,
      heroPowers: this.heroPowers.uses,
      durationMs: this.time.now - this.run.startedAt,
    })

    // Daily missions: celebrate any that this level completed.
    const completed = recordMissionRun({
      ballsPopped: this.run.ballsPopped,
      longestCombo: this.run.longestCombo,
      cleared,
      stars: result.stars,
      coinsCollected: this.run.coinsCollected,
      powerUpsUsed: this.run.powerUpsUsed,
      gapShots: this.run.gapShots,
      longestStreak: this.run.longestStreak,
    })
    if (completed.length > 0) {
      this.time.delayedCall(900, () => this.hud.showBanner(`${t('missionDone')} ✓`))
    }
    const unlocked = checkAchievements()
    if (unlocked.length > 0) {
      const coins = unlocked.reduce((sum, a) => sum + a.reward, 0)
      this.time.delayedCall(completed.length > 0 ? 2400 : 900, () =>
        this.hud.showBanner(`🏆 ${t('achievementUnlocked')} +${coins}`),
      )
    }
  }

  /**
   * Oyun sonu ekranındaki "TEKRAR OYNA".
   *
   * Geçiş reklamı SADECE burada ve sadece bölüm kazanıldıysa çıkabilir:
   * oyuncunun keyfi yerinde, zaten bir geçiş bekliyor ve oyun durmuş durumda.
   * Kaybettikten sonra reklam göstermek oyunu kapattıran şeydir.
   */
  private async playAgain(): Promise<void> {
    if (this.finished) this.recordRun(this.lastResult === 'win')

    if (this.lastResult === 'win' && interstitials.shouldShow(Date.now())) {
      interstitials.markShown(Date.now())
      this.audio.duck(true)
      await ads().interstitial('level-end')
      this.audio.duck(false)
    }

    // Kazandıysa bir SONRAKİ bölüm (puan ve canlar korunur).
    //
    // Kaybettiyse AYNI bölüm baştan: puan ve canlar sıfırlanır ama bölüm
    // korunur. Eskiden 1. bölüme düşülüyordu — 9. bölümde kaybedip başa
    // dönmek oyunu bıraktıran şeydi. `fresh: true` puanı/canı sıfırlar,
    // `level` de bölümü yerinde tutar.
    if (this.lastResult === 'win' && isLastLevel(this.levelNumber)) {
      // All levels done: there is no next level, back to the menu.
      this.audio.voice.stop()
      this.scene.start('levels')
    } else if (this.lastResult === 'win') {
      this.scene.restart({ fresh: false, level: this.levelNumber + 1 })
    } else {
      this.scene.restart({ fresh: true, level: this.levelNumber })
    }
  }

  /**
   * Duraklat. Portal SDK'sına da bildiriliyor: oynanışın kesildiği her an
   * `gameplayStop` gitmeli, yoksa portal oyun süresini yanlış ölçer.
   */
  private openPause(): void {
    // A mechanic card holds the game still; the pause panel waits for it.
    if (this.finished || this.pause.isOpen || this.paused) return

    this.paused = true
    this.pausedAt = this.time.now
    gameplay().stop()
    this.audio.voice.stop()
    this.audio.music.setIntensity(0)
    this.pause.show()
  }

  private closePause(): void {
    if (!this.pause.isOpen) return

    this.pause.hide()
    this.paused = false

    // Sahne saati duraklamada da akıyor (update() sadece erken dönüyor).
    // Zamanlayıcıları geçen süre kadar ileri itmezsek panelden çıkar çıkmaz
    // güç ve para aynı karede beliriyor, nişan gücü de duraklamada eriyordu.
    const stalled = this.time.now - this.pausedAt
    if (stalled > 0) {
      this.nextPowerAt += stalled
      this.nextCoinAt += stalled
      this.run.startedAt += stalled
      this.shooter.deferTimers(stalled)
    }

    // `gameplayStart` burada değil ilk atışta gidiyor; oyuncu paneli kapatıp
    // düşünmeye devam edebilir.

    // Panel açıkken ertelenen yön değişimi artık güvenli.
    if (this.pendingResize) this.rebuildForResize()
  }

  private leaveToMenu(): void {
    // ☰ düğmesi oyun sırasında da var; yarım kalmış bölüm profile yazılmaz.
    if (this.finished) this.recordRun(this.lastResult === 'win')
    this.audio.voice.stop()
    this.scene.start('menu')
  }

  /**
   * Ödüllü reklam → bölüme devam. Tamamen isteğe bağlı: oyuncu düğmeye
   * basmazsa hiç reklam görmez. Reklam yarıda kesilirse hiçbir şey değişmez,
   * oyun sonu ekranı olduğu gibi kalır.
   */
  private async watchAdAndContinue(): Promise<void> {
    // Hak `await`'ten ÖNCE yakılıyordu: reklam gelmezse (envanter boş, ağ
    // hatası) oyuncu hakkını hiç kullanmadan kaybediyor, düğme de ölü
    // kalıyordu. Çift dokunuşu AYRI bir bayrak engelliyor; hak yalnızca
    // reklam gerçekten izlendiğinde yanıyor.
    if (this.continueUsed || this.continueRequested) return
    this.continueRequested = true

    this.audio.duck(true)
    let watched = false
    try {
      watched = await ads().rewarded('continue')
    } finally {
      this.audio.duck(false)
      this.continueRequested = false
    }

    if (!watched) return
    this.continueUsed = true
    this.reviveRun()
  }

  /**
   * Bölüm sonu: reklam izleyip bu turda kazanılan coin'i ikiye katlama.
   *
   * `continueUsed` gibi burada da hak reklam GERÇEKTEN izlenince yanıyor;
   * reklam gelmezse HUD düğmeyi geri açıyor ve oyuncu hiçbir şey kaybetmiyor.
   */
  private async watchAdAndDoubleCoins(): Promise<void> {
    if (this.doubleRequested || this.coinsDoubled || this.lastCoinsEarned <= 0) return
    this.doubleRequested = true

    this.audio.duck(true)
    let watched = false
    try {
      watched = await ads().rewarded('double-coins')
    } finally {
      this.audio.duck(false)
      this.doubleRequested = false
    }

    if (!watched) {
      this.hud.resolveDoubleCoins(null)
      return
    }

    this.coinsDoubled = true
    const total = this.lastCoinsEarned * BALANCE.economy.rewardedMultiplier
    // Ödül FARK kadar yazılıyor: kazanç zaten `recordGame` içinde cüzdana
    // girdi, toplamı bir kez daha eklemek üç kat ödeme olurdu.
    addCoins(total - this.lastCoinsEarned)
    net.doubleLastRun()
    this.hud.resolveDoubleCoins(total)
  }

  /** Bölüm başı: reklam izleyip zincire bir bomba iliştirme. İsteğe bağlı. */
  private async watchAdForBomb(): Promise<void> {
    if (this.adBombRequested || this.finished) return
    this.adBombRequested = true

    this.audio.duck(true)
    let watched = false
    try {
      watched = await ads().rewarded('level-booster')
    } finally {
      this.audio.duck(false)
    }

    // İzlenmediyse hak yanmasın: teklif kendiliğinden kapanana kadar durur.
    if (!watched) {
      this.adBombRequested = false
      return
    }

    this.hud.hideBoosterOffer()
    if (this.chain.attachPower('bomb')) this.hud.showBanner(t('powerBomb'))
  }

  /** Reklam izlendi: zincir geri itilir, bir can verilir, bölüm devam eder. */
  private reviveRun(): void {
    this.chain.revive(
      this.cfg.spacing * BALANCE.ads.continuePullbackBalls,
      BALANCE.ads.continuePauseSeconds,
    )

    this.lives = Math.max(this.lives, 1)
    this.hud.setLives(this.lives)
    this.hud.hideOverlay()
    this.teaser.hide()
    // A continue on a timed or shot-limited level also gives a little room,
    // otherwise the level would be lost again the next frame.
    this.continueBonus = 1
    this.outOfShotsAt = 0
    this.hud.showBanner(t('extraLife'))

    this.dangerActive = false
    this.finished = false
    gameplay().start()

    // Oyun sonu ekranı açıkken ertelenen yön değişimi şimdi güvenli.
    if (this.pendingResize) this.rebuildForResize()
  }

  /**
   * Top takasının TEK kapısı: kurbağaya dokunma, sağ tık, SPACE ve HUD'daki
   * takas düğmesi hep buraya bağlanıyor. Durum kontrolü tek yerde olmalı,
   * yoksa duraklatmadayken takas yapan bir yol her zaman açık kalıyor.
   */
  private swapBall(): void {
    if (this.finished || this.pause.isOpen) return
    this.shooter.swap()
    this.audio.sfx.swap()
  }

  private bindInput(): void {
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.finished) return
      // Over the power badge the hero keeps its aim: the cast goes where it was pointing.
      if (this.heroPowers.hitsBadge(p.worldX, p.worldY)) return
      this.aimPoint = { x: p.worldX, y: p.worldY }
      // Takas alanının üstünde nişan alma: kurbağanın merkezine nişan almak
      // açıyı sıçratıyor, dokunarak takas edende bu gözle görülür.
      if (this.shooter.hitsSwapZone(p.worldX, p.worldY)) return
      this.shooter.aimAt(p.worldX, p.worldY)
    })

    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        this.audio.unlock()
        if (this.finished || this.pause.isOpen) return

        // Tıklanabilir bir nesnenin (ses/☰ düğmeleri, HUD'daki takas düğmesi,
        // kurbağa) üzerine basıldıysa atış yok. Eskiden burada elle yazılmış
        // 150x70'lik bir koordinat kutusu vardı: düğmelerden büyüktü, ölü
        // tıklama alanı bırakıyordu ve yeni bir düğme eklendiğinde sessizce
        // yanlış oluyordu. Phaser zaten hangi nesnenin altında olduğumuzu
        // biliyor — kutuyu tahmin etmek yerine ona soruyoruz.
        if (over.length > 0) return

        if (p.rightButtonDown()) {
          this.swapBall()
          return
        }
        // Portal SDK'sı oynanışın ilk girdide başladığını görmeli.
        // Oturum nesnesi tekrarları yutuyor, her atışta çağırmak zararsız.
        gameplay().start()

        this.aimPoint = { x: p.worldX, y: p.worldY }
        this.shooter.aimAt(p.worldX, p.worldY)
        // Shot-limited level: the frog stays silent at the limit.
        if (shotsLeft(this.spec, this.shooter.shots - this.continueBonus * RULES.continueShots) <= 0) return
        this.shooter.fire()
        this.onTutorialShot?.()
        this.audio.sfx.shoot()
        // Oyuncu oynamaya başladı: bölüm başı reklam teklifi ekrandan çekilir.
        this.hud.hideBoosterOffer()
      },
    )

    this.input.mouse?.disableContextMenu()
    this.input.keyboard?.on('keydown-SPACE', () => this.swapBall())
    // Hero power: E (or Q) casts where the hero is aiming.
    this.input.keyboard?.on('keydown-E', () => this.heroPowers.cast())
    this.input.keyboard?.on('keydown-Q', () => this.heroPowers.cast())
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.finished) return
      if (this.pause.isOpen) this.closePause()
      else this.openPause()
    })
  }

  override update(_time: number, delta: number): void {
    // Sekme arka plana alınıp geri gelince delta patlar; zinciri ışınlamasın.
    const dt = Math.min(delta / 1000, 0.05)

    if (this.finished || this.paused) {
      this.renderChains()
      return
    }

    this.heroPowers.update(dt)
    this.chain.update(dt)
    this.chain.markCleared()
    if (this.finished) {
      this.renderChains()
      return
    }

    // Level rules: the clock, the shot limit and the guardian.
    const elapsed = this.elapsed()
    const secondsLeft = timeLeft(this.spec, elapsed - this.continueBonus * RULES.continueSeconds)
    const shotsRemaining = shotsLeft(this.spec, this.shooter.shots - this.continueBonus * RULES.continueShots)
    this.goalHud.update(this.shooter.shots, shotsRemaining, secondsLeft)
    if (secondsLeft <= 0) {
      this.hud.showBanner(tv('timesUp'))
      this.loseLife()
      return
    }
    if (shotsRemaining <= 0 && this.chain.ballCount > 0) {
      // The last shot may still be flying or start a chain reaction.
      if (this.outOfShotsAt === 0) {
        this.outOfShotsAt = this.time.now
        this.hud.showBanner(tv('outOfShots'))
      } else if (this.time.now - this.outOfShotsAt > 2200 && !this.chain.isRecoiling) {
        this.loseLife()
        return
      }
    }
    if (this.boss) {
      const attack = this.boss.update(this.chain.clock)
      if (attack) this.bossAttack(attack)
    }

    this.shooter.update(
      dt,
      this.layout.w,
      this.layout.h,
      (x, y, color, ballId, gaps) => {
        this.views[0].popAt(x, y, color)
        this.fx.impactSparks(x, y, color)
        emitJuice(this, { type: 'hit', x, y, color, fromX: this.layout.shooter.x, fromY: this.layout.shooter.y })
        const ids = this.chain.neighborIds(ballId, 3)
        for (const v of this.views) v.ripple(ids)
        this.audio.sfx.impact()

        // Boşluktan geçerek vurmak Zuma'nın en tatmin edici bonusu.
        if (gaps > 0) {
          this.run.gapShots++
          const bonus = BALANCE.gapBonus * gaps
          this.addScore(bonus)
          this.fx.popup(x, y - this.cfg.spacing, `${t('gapShot')} +${bonus}`, 0x7ad6ff, 26 * this.layout.ui)
          this.audio.sfx.stinger(2)
        }
      },
      (x, y, r) => this.collectCoin(x, y, r),
    )

    // Güç topu ve para üretimi.
    if (this.time.now >= this.nextPowerAt) {
      const power = POWER_UPS[Math.floor(this.rng() * POWER_UPS.length)]
      if (this.chain.attachPower(power)) {
        this.nextPowerAt = this.time.now + POWER_CONFIG.spawnInterval * 1000
      } else {
        this.nextPowerAt = this.time.now + 1500
      }
    }
    if (this.time.now >= this.nextCoinAt) {
      this.spawnCoin()
      this.nextCoinAt = this.time.now + 9000 + Math.floor(this.rng() * 6000)
    }

    this.renderChains()

    if (this.chain.ballCount > 0) this.lastDistanceToEnd = this.chain.distanceToEnd

    const progress = this.chain.progress
    this.hud.setDanger(progress)
    this.hud.setBallsLeft(this.chain.ballCount)

    this.audio.music.setIntensity(Math.max(0, (progress - 0.35) / 0.65))
    this.updateDangerCue(progress)
  }

  /** Tehlike bölgesinde ritmik alçak uyarı sesi. */
  private updateDangerCue(progress: number): void {
    const danger = progress > 0.78
    if (danger && !this.dangerActive) this.audio.sfx.danger()
    this.dangerActive = danger

    if (!danger) return
    const now = this.time.now
    if (now - this.lastDangerBeep > 1400) {
      this.audio.sfx.danger()
      this.lastDangerBeep = now
    }
  }

  private renderChains(): void {
    for (const v of this.views) v.render()
    for (const v of this.lockViews) v.render()
  }

  /** Oyulmuş taş kanalı tek bir dokuya çizip yerleştirir. */
  private drawTrack(points: Vec2[]): void {
    const key = drawTrackTexture(
      this,
      points,
      this.cfg.spacing,
      this.layout.w,
      this.layout.h,
      this.theme,
    )
    this.add.image(0, 0, key).setOrigin(0).setDepth(4)
  }
}
