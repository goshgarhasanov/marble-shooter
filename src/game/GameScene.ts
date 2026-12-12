/**
 * GameScene (scene key `game`): one level, from the intro to the result panel.
 *
 * Architecture:  core/sim/LevelSim (pure, deterministic)  ->  GameScene
 * (draws it, records input, plays effects and sound)  ->  net/server.ts
 * (online: opens a run ticket, sends the input log)  ->  server replay
 * (server/replay, pays the rewards). The scene must NEVER change the
 * outcome of a run: everything that decides a result lives in LevelSim and
 * every player action becomes a logged `SimInput` via the `Recorder`.
 *
 * Collaborators: ChainView / Shooter / BossView / heroView (views), Hud and
 * PauseOverlay (UI), Fx and juice/ (feel), runFlow.ts and runModes.ts
 * (campaign vs Daily Tomb / duel / event parameters), clips/ (highlight
 * recording). Gotchas: draw from interpolated state only; textures keyed
 * per level may be evicted between levels (textureBudget.ts).
 */
import Phaser from 'phaser'
import { ads, gameplay, interstitials } from '../ads'
import { Audio } from '../audio'
import {
  BALANCE,
  GOLDEN_BONUS,
  chapterLevels,
  chapterOf,
  hasGoldenMarble,
  nextWinStreak,
  nearMiss,
  LEVEL_COUNT,
  isLastLevel,
  levelSpec,
  type LevelSpec,
  type PowerUp,
  type Vec2,
} from '../core'
import { CATALOG, itemById } from '../core/shop'
import {
  AIM_MAX,
  AIM_UNIT,
  Recorder,
  TICK_HZ,
  defaultParams,
  type SimEvent,
  type SimParams,
} from '../core/sim'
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
import { BossView } from './BossView'
import { GoalHud } from './GoalHud'
import { LockView } from './LockView'
import { showMechanicCard, unseenMechanics } from './MechanicCard'
import { NextTeaser } from './NextTeaser'
import { chapterName, chapterWhisper, mechanicName, tv } from '../i18n/variety'
import { tt } from '../i18n/tomb'
import { showStory } from './StoryPanels'
import { noteLevelPlayed } from './sessionHook'
import { Shooter } from './Shooter'
import { HeroView } from './heroView'
import { bankActive, bankPath, canCast, targetPoint, TUNING } from '../core/powers'
import { createAllTextures, drawTrackTexture, frogCursorCss, TEX } from './textures'
import { evictStaleTextures } from './textureBudget'
import { levelTheme, themeOf, type Theme } from './theme'
import { FONT } from './ui'
import { buildScenery, sceneryTrack } from './scenery'
import { fitBoard, screenTrack, toScreen, toSim, type ViewXf } from './simView'
import { RunExtras, type ModeResult, type RunMode } from './runModes'
import { againTarget, endButtonSlots, isRankedMode, modeWithoutTicket } from './runFlow'
import { tombLevel } from '../core/tomb'
import { EPIC_SCORE, HighlightTracker, makeMoment, type Moment } from '../core/clips'
import { rememberMoment } from './clips/share'
import { eventById, stageLevel } from '../core/events'
import { worldName } from '../i18n/events'

/**
 * Hidden assist after repeated failures on the same level (dynamic
 * difficulty). Kept moderate and invisible: each failure slows the chain by
 * 6%, never more than 18%, and the first win resets it. The simulation
 * applies it (`SimParams.assistFails`); this module only remembers the
 * failures between runs of the session. Ranked modes never get it.
 */
const assist = { level: 0, fails: 0 }

/** Stable per-player number for deterministic surprises (golden marble). */
function playerSalt(): number {
  const key = getProfile().createdAt
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return h >>> 0
}

/** The equipped character (its power rides in the run), or null for frog skins. */
function equippedHero(): string | null {
  const id = getEquippedSkin()
  return id?.startsWith('char_') ? id.slice(5) : null
}

function assistFails(level: number): number {
  return assist.level === level ? assist.fails : 0
}

/**
 * Win streak (this session). From the third won level the next level starts
 * with a free bomb on the chain (the simulation attaches it). A loss steps
 * it back by one instead of wiping it: nothing earned is taken away.
 */
let winStreak = 0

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

/** Fixed simulation step in ms, and the most steps one frame may catch up. */
const TICK_MS = 1000 / TICK_HZ
const MAX_STEPS_PER_FRAME = 8
/** A frame delta above this is a stall (tab switch), not play time. */
const MAX_FRAME_MS = 250

type BuildReason = 'new' | 'attempt' | 'resize'

/** A flying marble as the shooter draws it (see `projectileViews`). */
type ProjectileView = Parameters<Shooter['renderProjectiles']>[0][number] & { at: Vec2; seen: number }

/** What the level-end panel shows (rebuilt as is after a rotation). */
type Ending =
  /** Campaign result panel. */
  | { panel: 'campaign'; kind: 'win' | 'lose'; isRecord: boolean; offerContinue: boolean; moment: Moment | null }
  /** Tomb practice / duel practice / event: the continue offer, the run not yet sent. */
  | { panel: 'offer' }
  /** Tomb / duel / event result card (the run already sent). */
  | { panel: 'card'; won: boolean; result: ModeResult; moment: Moment | null }

/**
 * The level screen: a RENDERER and INPUT RECORDER for the deterministic
 * simulation (`src/core/sim/LevelSim.ts`).
 *
 * Every frame, Phaser's delta feeds an accumulator that runs fixed 1/60 s
 * simulation ticks (at most 8 per frame: a device that cannot keep up
 * plays in slow motion, which the server can measure). Pointer and key
 * input become logged simulation inputs applied between ticks. The scene
 * then draws the state — interpolated between the last two ticks — and
 * turns the simulation's events into effects, sound and HUD changes.
 *
 * A rotation or resize rebuilds only the picture: the simulation object
 * survives `scene.restart`, so nothing about the run changes.
 */
export class GameScene extends Phaser.Scene {
  /** The run being played; survives restarts for a new attempt or a resize. */
  private rec: Recorder | null = null
  private ticket: net.RunTicket | null = null
  private mode: RunMode = { kind: 'campaign' }
  private keepReason: BuildReason = 'new'
  private extras: RunExtras | null = null
  /** Bumped on every create(): async work from an older create() is dropped. */
  private generation = 0

  private xf!: ViewXf
  private views: ChainView[] = []
  private lockViews: LockView[] = []
  private screenPaths: Array<{ points: Vec2[]; geometry: import('../core').Polyline }> = []
  private bossView: BossView | null = null
  private goalHud!: GoalHud
  private teaser!: NextTeaser
  private fx!: Fx
  private hud!: Hud
  private shooter!: Shooter
  /** Hero power badge and visuals (the rules run in the simulation). */
  private heroView: HeroView | null = null
  /** Last aim (integer vector from the frog): power casts go where the frog aims. */
  private lastAim = { ax: 0, ay: -800 }
  private pause!: PauseOverlay
  private audio!: Audio
  private layout!: Layout
  private coinSprites = new Map<number, Phaser.GameObjects.Image>()
  private boardReady = false
  private acc = 0

  /** The level-end panel is up (won, or lost with or without a continue offer). */
  private finished = false
  private recorded = false
  private continueRequested = false
  private doubleRequested = false
  private coinsDoubled = false
  private adBombRequested = false
  private lastStars: 0 | 1 | 2 | 3 = 0
  private lastCoinsEarned = 0
  private lastResult: 'lose' | 'win' | null = null
  /** Held still: pause panel or a mechanic card (the simulation does not tick). */
  private paused = false
  private pausedAt = 0
  private dangerActive = false
  private lastDangerBeep = 0
  private theme: Theme = themeOf('temple')

  private levelNumber = 1
  private spec: LevelSpec = levelSpec(1)

  /** Session state carried from level to level (the simulation starts from it). */
  private lives: number = BALANCE.startingLives
  private nextExtraLifeAt: number = BALANCE.extraLifeEvery
  private score = 0

  private reduced = false
  private boosterBanners: string[] = []
  private pendingResize = false
  /** Last values pushed to the HUD (it animates changes). */
  private shown = { score: -1, meter: -1, lives: -1, balls: -1 }

  constructor() {
    super('game')
  }

  /**
   * `fresh` is true only when coming from the menu. Restarting the level
   * after losing a life must keep the lives and total score.
   * `keep` rebuilds the picture around the SAME simulation (next attempt
   * after a lost life, or a resize).
   */
  init(data?: { fresh?: boolean; level?: number; keep?: BuildReason; mode?: RunMode }): void {
    if (data?.keep && this.rec) {
      this.keepReason = data.keep
      return
    }
    this.keepReason = 'new'
    this.rec = null
    this.ticket = null
    this.mode = data?.mode ?? { kind: 'campaign' }
    if (data?.fresh !== false) {
      this.lives = BALANCE.startingLives
      this.nextExtraLifeAt = BALANCE.extraLifeEvery
      this.score = 0
      this.levelNumber = 1
    }
    if (data?.level !== undefined) this.levelNumber = Phaser.Math.Clamp(data.level, 1, LEVEL_COUNT)
    // The tomb's chamber is the day's, whatever the caller passed.
    if (this.mode.kind === 'daily') this.levelNumber = tombLevel(this.mode.day)
    if (this.mode.kind === 'event') {
      const ev = eventById(this.mode.eventId)
      this.levelNumber = (ev && stageLevel(ev, this.mode.stage)) || this.levelNumber
    }
    this.spec = levelSpec(this.levelNumber)
  }

  create(): void {
    const generation = ++this.generation
    this.boardReady = false
    // A rotation while the level-end panel is up rebuilds the picture and
    // shows the panel again (it used to stay at the old size, zoomed down).
    const keepEnding = this.keepReason === 'resize' && this.rec !== null && this.ending !== null
    if (!keepEnding) {
      this.ending = null
      this.finished = false
      this.recorded = false
      this.continueRequested = false
      this.doubleRequested = false
      this.coinsDoubled = false
      this.lastStars = 0
      this.lastCoinsEarned = 0
      this.lastResult = null
      this.lastSent = null
    }
    this.adBombRequested = false
    this.pendingResize = false
    this.paused = false
    this.pausedAt = 0
    this.acc = 0
    this.coinSprites = new Map()
    this.boosterBanners = []
    this.dangerActive = false
    this.lastDangerBeep = 0
    this.shown = { score: -1, meter: -1, lives: -1, balls: -1 }
    this.reduced = reducedMotion()
    this.extras?.destroy()
    this.extras = null

    const l = layoutOf(this)
    this.layout = l

    this.audio = Audio.get()
    this.audio.unlock()
    this.audio.menuMusic.stop(1.8)
    if (!this.audio.music.isPlaying) this.audio.music.start()
    this.audio.music.setIntensity(0)
    this.audio.music.setLevel(this.levelNumber, this.world())
    this.events.once('shutdown', () => {
      // A restart or the next level starts this scene again right away;
      // only a real exit hands the music back to the ambient piece.
      window.setTimeout(() => {
        if (!this.scene.isActive()) this.audio.music.setLevel(null)
      }, 150)
    })

    // The track palette follows the scene (graveyard, reef, volcano...).
    this.theme = levelTheme(sceneryTrack(this.levelNumber, this.world()), this.levelNumber)
    createAllTextures(this, { ...this.theme, frog: this.frogColor() })
    buildScenery(this, l, this.levelNumber, this.world())

    // Menu, ESC, restart after a lost life: they all close the scene.
    this.events.once('shutdown', () => gameplay().stop())
    this.events.once('shutdown', () => this.extras?.destroy())
    const onHidden = (): void => {
      this.hiddenAt = performance.now()
    }
    const onVisible = (): void => {
      if (this.hiddenAt > 0) this.rec?.notePause(performance.now() - this.hiddenAt)
      this.hiddenAt = 0
    }
    this.game.events.on('hidden', onHidden)
    this.game.events.on('visible', onVisible)
    this.events.once('shutdown', () => {
      this.game.events.off('hidden', onHidden)
      this.game.events.off('visible', onVisible)
    })

    if (this.rec) {
      this.buildBoard(this.keepReason)
      return
    }
    void this.openRun(generation)
  }

  private hiddenAt = 0

  /** Ranked runs (the tomb's one try, a duel) carry no ads of any kind. */
  private rankedRun(): boolean {
    return isRankedMode(this.mode)
  }

  /** Event stages play in their regional world (scenery and music). */
  private world(): { id: import('../core/events').WorldId; variant: number } | undefined {
    if (this.mode.kind !== 'event') return undefined
    const ev = eventById(this.mode.eventId)
    return ev ? { id: ev.world, variant: ev.variant } : undefined
  }

  // ------------------------------------------------------------ run start

  /**
   * Opens the run: in server mode the ticket (seed + parameters) is awaited
   * before tick 0 — the seed must be the server's — with the scenery
   * already on screen. Offline builds (and a server that does not answer)
   * play from a local seed.
   */
  private async openRun(generation: number): Promise<void> {
    const local = this.localParams()
    let params = local
    const wait = this.waitingNote()
    const ticket = await net.openRun({
      level: this.levelNumber,
      boosters: this.consumeBoosters(),
      mode: this.mode,
      squash32: local.squash32,
      lives: local.lives,
      scoreBefore: local.scoreBefore,
      nextLifeAt: local.nextLifeAt,
      assistFails: local.assistFails,
      winStreak: local.winStreak,
    })
    wait?.destroy()
    // The player left (menu) or the scene restarted while we waited.
    if (generation !== this.generation || !this.sys.isActive()) return
    if (ticket) {
      this.ticket = ticket
      params = ticket.params
    } else {
      // A ranked ticket the server refused (already played, offline) is never
      // played as a local "ranked" run: it becomes practice, and says so.
      const mode = modeWithoutTicket(this.mode, net.SERVER_MODE)
      if (mode !== this.mode) {
        this.mode = mode
        this.boosterBanners.push(tt('rankedUnavailable'))
      }
      params = this.mode.kind === 'campaign' ? local : this.modeParams(local)
    }
    this.rec = new Recorder(params)
    this.tracker = new HighlightTracker().attach(this.rec.sim)
    this.buildBoard('new')
  }

  /** Parameters for a local (offline / unverified) run. */
  private localParams(): SimParams {
    const p = defaultParams(this.levelNumber, Math.floor(Math.random() * 2 ** 32))
    if (this.mode.kind !== 'campaign') return this.modeParams(p)
    p.lives = this.lives
    p.scoreBefore = this.score
    p.nextLifeAt = this.nextExtraLifeAt
    p.assistFails = assistFails(this.levelNumber)
    p.winStreak = winStreak
    p.golden = hasGoldenMarble(this.levelNumber, playerSalt())
    p.boosters = { ...this.pendingBoosters }
    p.hero = equippedHero()
    return p
  }

  /** Ranked / special modes pin the parameters (see runModes.ts). */
  private modeParams(base: SimParams): SimParams {
    return RunExtras.paramsFor(this.mode, base, equippedHero())
  }

  private pendingBoosters = { startBomb: false, extraLife: false, aimLine: false }

  /**
   * Boosters are consumed once per level run (not per attempt): a lost life
   * replays the level inside the same run. Ranked modes use none.
   */
  private consumeBoosters(): string[] {
    this.pendingBoosters = { startBomb: false, extraLife: false, aimLine: false }
    if (this.mode.kind !== 'campaign') return []
    const used: string[] = []
    for (const item of CATALOG) {
      if (item.kind !== 'booster' || !item.effect) continue
      if (getItemCount(item.id) <= 0) continue
      if (!consumeItem(item.id)) continue
      this.pendingBoosters[item.effect] = true
      used.push(item.id)
    }
    return used
  }

  /** A quiet "opening the tomb…" while the ticket is on its way. */
  private waitingNote(): Phaser.GameObjects.Text | null {
    if (!net.SERVER_MODE) return null
    const l = this.layout
    const text = this.add
      .text(l.w / 2, l.h / 2, tt('openingTomb'), {
        fontFamily: FONT,
        fontSize: `${Math.round(22 * l.ui)}px`,
        color: '#f3e2b3',
        stroke: '#000000',
        strokeThickness: 5 * l.ui,
      })
      .setOrigin(0.5)
      .setDepth(60)
      .setAlpha(0)
    this.tweens.add({ targets: text, alpha: 1, duration: 300, delay: 250 })
    return text
  }

  // ------------------------------------------------------------ board

  private get sim() {
    return (this.rec as Recorder).sim
  }

  private buildBoard(reason: BuildReason): void {
    const l = this.layout
    const sim = this.sim
    this.spec = sim.spec
    this.xf = fitBoard(l)
    const s = this.xf.s
    const spacing = BALANCE.spacing * s

    this.screenPaths = sim.tracks.map((tr) => screenTrack(this.xf, tr.points))
    for (const tr of this.screenPaths) this.drawTrack(tr.points, spacing)

    this.fx = new Fx(this, spacing)
    // Visual only: hit-stop and slow motion touch tweens and particles, never the simulation.
    new Juice(this, spacing)
    this.views = sim.chain.chains.map((c, i) => new ChainView(this, c, spacing, this.screenPaths[i].geometry, s))
    this.lockViews = sim.chain.chains.map((c, i) => new LockView(this, c, spacing, this.screenPaths[i].geometry, s))
    for (const tr of this.screenPaths) this.buildEndpoints(tr.points, spacing)

    this.bossView = null
    if (sim.boss) {
      const size = spacing * 3
      const bx = this.spec.rules.twin ? l.play.cx : l.w - l.safeRight - size * 1.1
      const by = l.hudTop + size * 0.85
      this.bossView = new BossView(this, bx, by, size, l.ui)
      this.bossView.setHp(sim.boss.hp / sim.boss.maxHp)
    }

    const frogColor = this.frogColor()
    // The run's hero (the Hero of the Day in the tomb), else the equipped frog skin.
    const skinId = sim.params.hero ? `char_${sim.params.hero}` : getEquippedSkin()
    const look = shooterLook(this, skinId ? itemById(skinId) : undefined, frogColor)
    const frogAt = toScreen(this.xf, sim.frog)
    this.shooter = new Shooter(this, this.fx, frogAt.x, frogAt.y, spacing, { current: sim.currentColor, next: sim.nextColor }, look.key)
    if (look.aura !== undefined) this.shooter.addAura(look.aura)
    this.shooter.setBlink(look.blinkKey)
    applyCosmetics(this, this.shooter)
    animateMarbles(this)
    this.shooter.setSwapHandler(() => this.swapBall())
    for (const c of sim.coins) this.addCoinSprite(c.id, c.x, c.y)

    this.hud = new Hud(this, l, {
      rewardedAllowed: () => interstitials.rewardedAllowed('user', this.rankedRun()),
      onRetry: () => void this.playAgain(),
      // While the game runs the menu button does NOT leave; it pauses.
      onMenu: () => (this.finished ? this.leaveToMenu() : this.openPause()),
      onContinue: () => void this.watchAdAndContinue(),
      onSwap: () => this.swapBall(),
      onDoubleCoins: () => void this.watchAdAndDoubleCoins(),
      onAdBomb: () => void this.watchAdForBomb(),
    })
    this.hud.adBombAllowed = this.sim.params.adBomb
    this.hud.setLevel(this.levelNumber)
    this.heroView = new HeroView(
      {
        scene: this,
        layout: l,
        shooter: this.shooter,
        fx: this.fx,
        audio: this.audio,
        reduced: this.reduced,
        spacing,
        scale: this.xf.s,
        scr: (p) => this.scr(p),
        field: () => {
          const b = this.sim.bounds
          const a = this.scr({ x: b.x0, y: b.y0 })
          const c = this.scr({ x: b.x1, y: b.y1 })
          return { x0: Math.min(a.x, c.x), y0: Math.min(a.y, c.y), x1: Math.max(a.x, c.x), y1: Math.max(a.y, c.y) }
        },
        angleAt: (track, d) => {
          const p0 = this.scr(this.sim.paths[track].pointAt(d))
          const p1 = this.scr(this.sim.paths[track].pointAt(d + 1))
          return Math.atan2(p1.y - p0.y, p1.x - p0.x)
        },
        cast: () => this.castHero(),
        banner: (text) => this.hud.showBanner(text),
      },
      sim,
      look.key,
    )
    this.shooter.decorateShot = (mod, sprite, extras, target) => this.heroView?.decorate(mod, sprite, extras, target) ?? null
    this.onTutorialShot = null
    if (reason === 'new' && this.levelNumber === 1 && getProfile().stats.levelsCleared === 0 && this.mode.kind === 'campaign') {
      this.showTutorial(l)
    }

    this.pause = new PauseOverlay(this, l, {
      onResume: () => this.closePause(),
      onRestart: () => {
        // Ranked: "Give up" (confirmed in the panel) ends the run with the
        // score so far; a restart would burn the server's single ticket.
        if (this.rankedRun()) {
          this.forfeit()
          return
        }
        this.closePause()
        // A restart is a new run (a new ticket); the lives carry over.
        this.scene.restart({ fresh: false, level: this.levelNumber, mode: this.mode })
      },
      onMenu: () => {
        this.closePause()
        this.leaveToMenu()
      },
    }, { ranked: this.rankedRun() })

    // Aim line: the booster, or free help after repeated failures.
    if (sim.params.boosters.aimLine || sim.freeHelp) this.shooter.enableAimLine()
    if (reason === 'new') {
      if (sim.params.boosters.aimLine) this.boosterBanners.push(t('powerAccuracy'))
      if (sim.params.boosters.extraLife) this.boosterBanners.push(t('extraLife'))
    }
    if (reason !== 'resize' && sim.freeHelp && !sim.params.boosters.aimLine) this.boosterBanners.push(tv('freeHelp'))
    // Events from the attempt's set-up (booster bomb, win-streak bomb).
    this.handleEvents(sim.drainEvents())

    this.goalHud = new GoalHud(this, l, this.spec)
    this.teaser = new NextTeaser(this, l)
    this.syncHud()
    this.input.setDefaultCursor(frogCursorCss(this, frogColor))
    this.bindInput()
    this.extras = new RunExtras(this, l, this.mode, this.rec as Recorder)

    this.cameras.main.fadeIn(reason === 'resize' ? 120 : 280, 0, 0, 0)
    this.boardReady = true
    // Memory stays flat over a long session: drop other levels' tracks and
    // frogs, other screen sizes, the menu backdrop (all repainted on demand).
    // The current cursor frog is kept: the CSS cursor is read from it.
    evictStaleTextures(this, [TEX.cursorOf(frogColor), TEX.frogOf(frogColor), TEX.frogOf(this.theme.frog)])

    if (reason === 'resize' && this.ending) {
      this.presentEnding(this.ending)
    } else if (reason === 'resize') {
      this.flushBoosterBanners()
      if (this.resumePausedAfterResize) this.openPause()
      this.resumePausedAfterResize = false
    } else {
      if (this.levelNumber % 10 === 5 && this.mode.kind === 'campaign') {
        this.boosterBanners.push(chapterWhisper(chapterOf(this.levelNumber)))
      }
      const notes: string[] = []
      if (this.mode.kind !== 'campaign') notes.push(RunExtras.title(this.mode))
      else if (this.levelNumber % 10 === 1) notes.push(chapterName(chapterOf(this.levelNumber)).toUpperCase())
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
          title: this.world() ? worldName(this.world()!.id) : sceneName(levelScene(this.levelNumber).archetype),
          note: notes.length ? notes.join('  ·  ') : undefined,
        },
        () => {
          this.flushBoosterBanners()
          this.introduceMechanics(l)
        },
      )
    }

    onResize(this, (next) => this.refit(next))
    // A rotation while the ticket was awaited (no listener yet) would
    // otherwise leave the board fitted to the old screen until the next one.
    this.time.delayedCall(0, () => this.refit(layoutOf(this)))
  }

  private resumePausedAfterResize = false

  /**
   * Resize / rotation: the picture is rebuilt for the new screen around the
   * SAME simulation. While the level-end panel is up the rebuild waits
   * (the panel's state cannot be rebuilt); the camera fits meanwhile.
   */
  private refit(next: Layout): void {
    if (Math.abs(next.w - this.layout.w) < 2 && Math.abs(next.h - this.layout.h) < 2) return
    // The end panel is rebuilt at the new size, unless an ad is on its way.
    if (this.finished && this.boardReady && this.ending && !this.continueRequested && !this.doubleRequested) {
      this.rebuildForResize()
      return
    }
    if (this.finished || !this.boardReady) {
      this.pendingResize = true
      const zoom = Math.min(next.w / this.layout.w, next.h / this.layout.h)
      this.cameras.main.setZoom(zoom)
      this.cameras.main.centerOn(this.layout.w / 2, this.layout.h / 2)
      return
    }
    this.rebuildForResize()
  }

  private rebuildForResize(): void {
    this.pendingResize = false
    this.resumePausedAfterResize = !this.finished && this.pause.isOpen
    this.scene.restart({ keep: 'resize' })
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

  private holdStill(): void {
    if (this.paused) return
    this.paused = true
    this.pausedAt = performance.now()
  }

  private resumeFromHold(): void {
    this.paused = false
    this.rec?.notePause(performance.now() - this.pausedAt)
  }

  /** Entry cave and finish hole. */
  private buildEndpoints(points: Vec2[], spacing: number): void {
    const size = spacing * 2.8

    const start = points[0]
    this.add.image(start.x, start.y, TEX.hole).setDepth(5).setDisplaySize(size, size).setTint(0x5a6a8a).setAlpha(0.85)

    const end = points[points.length - 1]
    this.add.image(end.x, end.y, TEX.hole).setDepth(6).setDisplaySize(size, size)
    // Ember light breathing up out of the shaft.
    const ember = this.add
      .image(end.x, end.y, TEX.glow)
      .setDisplaySize(size * 0.75, size * 0.75)
      .setTint(0xff6a2a)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.35)
      .setDepth(6)

    // A threat ring circling the hole keeps the scene alive.
    const ring = this.add
      .image(end.x, end.y, TEX.ring)
      .setTint(0xff6a3c)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(size * 1.15, size * 1.15)
      .setAlpha(0.5)
      .setDepth(6)

    if (this.reduced) return

    this.tweens.add({ targets: ember, alpha: 0.7, scale: ember.scale * 1.12, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    this.tweens.add({ targets: ring, angle: 360, duration: 9000, repeat: -1 })
    this.tweens.add({ targets: ring, alpha: 0.16, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
  }

  /** Colour of the equipped skin; without one, the level theme's frog. */
  private frogColor(): number {
    const id = getEquippedSkin()
    const skin = id ? itemById(id) : undefined
    return skin?.color ?? this.theme.frog
  }

  /** Shows booster notices one by one, after the level intro has finished. */
  private flushBoosterBanners(): void {
    const messages = this.boosterBanners
    this.boosterBanners = []
    messages.forEach((message, i) => {
      this.time.delayedCall(i * 900, () => {
        if (!this.finished) this.hud.showBanner(message)
      })
    })
  }

  /** First-shot coaching, cleared once the player has fired. */
  private onTutorialShot: (() => void) | null = null

  private showTutorial(l: Layout): void {
    const make = (text: string): Phaser.GameObjects.Text =>
      this.add
        .text(this.shooter.x, this.shooter.y + 96 * l.ui, text, {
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

  // ------------------------------------------------------------ simulation events

  private scr(p: Vec2): Vec2 {
    return toScreen(this.xf, p)
  }

  private handleEvents(events: SimEvent[]): void {
    const ui = this.layout.ui
    const sim = this.sim
    for (const ev of events) {
      if (this.heroView?.handle(ev)) continue
      switch (ev.e) {
        case 'match': {
          const at = this.scr(ev.at)
          this.fx.matchExplosion(ev.points.map((p) => this.scr(p)), ev.color, ev.combo)
          this.fx.popup(at.x, at.y, `+${ev.gain}`, ev.color, (28 + ev.combo * 4) * ui)
          emitJuice(this, { type: 'match', x: at.x, y: at.y, color: ev.color, combo: ev.combo, count: ev.count })
          this.hud.showCombo(ev.combo)
          this.audio.matchFeedback(ev.combo, ev.count)
          break
        }
        case 'bomb': {
          const at = this.scr(ev.at)
          this.fx.matchExplosion(ev.points.map((p) => this.scr(p)), ev.color, 3)
          this.fx.popup(at.x, at.y, `+${ev.gain}`, 0xffffff, 30 * ui)
          emitJuice(this, { type: 'match', x: at.x, y: at.y, color: ev.color, combo: 3, count: ev.points.length })
          break
        }
        case 'lightning': {
          const at = this.scr(ev.at)
          this.fx.lightning(at, ev.points.map((p) => this.scr(p)), ev.color)
          this.fx.popup(at.x, at.y, `+${ev.gain}`, 0xffffff, 30 * ui)
          break
        }
        case 'golden': {
          const at = this.scr(ev.at)
          this.fx.shockRing(at.x, at.y, 0xf5c531, 2.2)
          this.fx.popup(at.x, at.y - BALANCE.spacing * this.xf.s, `${tv('goldenMarble')} +${GOLDEN_BONUS}`, 0xf5c531, 32 * ui)
          // The golden marble also pays coins (counted at the level end, server-mirrored).
          this.fx.popup(at.x, at.y + BALANCE.spacing * this.xf.s * 0.4, `+${BALANCE.economy.goldenCoins} ${t('coins')}`, 0xffe08a, 24 * ui)
          this.audio.sfx.stinger(4)
          this.audio.voice.say('Golden', 1)
          break
        }
        case 'crack': {
          const at = this.scr(ev.at)
          this.fx.impactSparks(at.x, at.y, ev.freed ? 0xdff6ff : 0xbfb8ae)
          if (ev.freed) this.fx.shockRing(at.x, at.y, ev.color, 0.5)
          break
        }
        case 'power':
          this.onPowerActivated(ev.power, this.scr(ev.at))
          break
        case 'streak':
          this.hud.showBanner(`${t('streak')} x${ev.streak}  +${ev.bonus}`)
          break
        case 'insert': {
          const at = this.scr(ev.at)
          this.views[0].popAt(at.x, at.y, ev.color)
          this.fx.impactSparks(at.x, at.y, ev.color)
          emitJuice(this, { type: 'hit', x: at.x, y: at.y, color: ev.color, fromX: this.shooter.x, fromY: this.shooter.y })
          const ids = sim.chain.neighborIds(ev.ballId, 3)
          for (const v of this.views) v.ripple(ids)
          this.audio.sfx.impact()
          if (ev.gaps > 0) {
            this.fx.popup(at.x, at.y - BALANCE.spacing * this.xf.s, `${t('gapShot')} +${ev.gapBonus}`, 0x7ad6ff, 26 * ui)
            this.audio.sfx.stinger(2)
          }
          break
        }
        case 'fire':
          this.shooter.fired(sim.currentColor, sim.nextColor)
          this.audio.sfx.shoot()
          break
        case 'swap':
          this.shooter.swapped(sim.currentColor, sim.nextColor)
          this.audio.sfx.swap()
          break
        case 'coinSpawn':
          this.addCoinSprite(ev.id, ev.x, ev.y)
          break
        case 'coinTaken': {
          const at = this.scr(ev)
          this.fx.popup(at.x, at.y, `+${ev.gain}`, 0xf5c531, 30 * ui)
          this.fx.shockRing(at.x, at.y, 0xf5c531, 0.8)
          emitJuice(this, { type: 'coin', x: at.x, y: at.y })
          this.removeCoinSprite(ev.id)
          break
        }
        case 'coinGone':
          this.removeCoinSprite(ev.id)
          break
        case 'extraLife':
          this.hud.showBanner(t('extraLife'))
          this.audio.sfx.win()
          break
        case 'lastBalls':
          this.hud.showBanner(t('lastBalls'))
          this.audio.voice.say('Last balls', 1)
          break
        case 'bossHit':
          this.bossView?.setHp(ev.hp / ev.max)
          this.bossView?.hit()
          break
        case 'bossDead':
          this.bossView?.die()
          if (ev.points.length > 0) this.fx.matchExplosion(ev.points.map((p) => this.scr(p)), ev.color, 4)
          this.hud.showBanner(tv('bossDefeated'))
          this.time.delayedCall(1100, () => this.hud.showBanner(tv('guardianFragment')))
          this.audio.sfx.win()
          if (!this.reduced) this.cameras.main.shake(400, 0.012)
          break
        case 'bossAttack':
          if (ev.kind === 'petrify') {
            this.bossView?.strike(ev.hits.map((p) => this.scr(p)))
            this.hud.showBanner(tv('bossPetrify'))
          } else {
            this.bossView?.strike([], 0xe5484d)
            this.hud.showBanner(tv('bossSurge'))
          }
          this.audio.sfx.danger()
          break
        case 'outOfShots':
          this.hud.showBanner(tv('outOfShots'))
          break
        case 'lifeLost':
          this.onLifeLost(ev.reason)
          break
        case 'attempt':
          // The next attempt of the same run: rebuild the picture around it.
          this.boardReady = false
          this.scene.restart({ keep: 'attempt' })
          return
        case 'win':
          this.finish('win', ev.bonus)
          break
        case 'gameOver':
          if (ev.reason === 'time') this.hud.showBanner(tv('timesUp'))
          this.finish('lose', 0)
          break
        case 'revive':
          break
        case 'powerAttached':
          if (ev.source === 'booster') this.boosterBanners.push(t('powerBomb'))
          else if (ev.source === 'streak') this.boosterBanners.push(`🔥 ${tv('winStreak', { n: winStreak })} — ${tv('streakBomb')}`)
          else this.hud.showBanner(t('powerBomb'))
          break
        case 'heroCast':
          if (ev.cast.paid) this.extras?.onHeroPower(ev.cast.id)
          break
      }
    }
  }

  private onPowerActivated(power: PowerUp, at: Vec2): void {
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

  /** A life is gone but the run goes on: the simulation starts the next attempt shortly. */
  private onLifeLost(reason: 'hole' | 'time' | 'shots'): void {
    noteResult(this.levelNumber, false)
    if (!this.reduced) this.cameras.main.shake(420, 0.018)
    this.audio.sfx.lose()
    if (reason === 'time') this.hud.showBanner(tv('timesUp'))
    const miss = this.currentNearMiss()
    this.time.delayedCall(reason === 'time' ? 700 : 0, () =>
      this.hud.showBanner(
        miss?.kind === 'balls'
          ? tv('nearBalls', { n: miss.left })
          : miss?.kind === 'meter'
            ? tv('nearMeter', { n: miss.percent })
            : miss?.kind === 'boss'
              ? tv('nearBoss', { n: miss.percent })
              : t('lifeLost'),
      ),
    )
  }

  private addCoinSprite(id: number, x: number, y: number): void {
    const at = this.scr({ x, y })
    const size = BALANCE.spacing * this.xf.s * 1.1
    const sprite = this.add.image(at.x, at.y, TEX.coin).setDisplaySize(size, size).setDepth(15)
    if (!this.reduced) {
      this.tweens.add({ targets: sprite, scaleX: sprite.scaleX * 0.25, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    }
    // The fade is information ("this coin is about to go"), so it stays.
    const coin = this.sim.coins.find((c) => c.id === id)
    const left = coin ? ((coin.expires - this.sim.tick) * 1000) / TICK_HZ : 9400
    this.tweens.add({ targets: sprite, alpha: 0, duration: 400, delay: Math.max(0, left - 400) })
    this.coinSprites.set(id, sprite)
  }

  private removeCoinSprite(id: number): void {
    this.coinSprites.get(id)?.destroy()
    this.coinSprites.delete(id)
  }

  // ------------------------------------------------------------ level end

  private finish(kind: 'lose' | 'win', bonus: number): void {
    if (this.finished) return
    this.finished = true
    noteLevelPlayed(kind === 'lose')
    this.lastResult = kind
    noteResult(this.levelNumber, kind === 'win')
    this.syncSession()

    gameplay().stop()
    this.audio.music.setIntensity(0)

    if (kind === 'lose') {
      emitJuice(this, { type: 'lose', x: this.layout.play.cx, y: this.layout.play.cy })
      this.audio.sfx.lose()
    } else {
      this.hud.showBanner(`${t('levelBonus')} +${bonus}`)
      emitJuice(this, { type: 'win', x: this.layout.play.cx, y: this.layout.play.cy })
      this.audio.sfx.win()
    }
    this.syncHud()

    if (this.mode.kind !== 'campaign') {
      // Daily Tomb / duel / event: their own result card, no campaign rewards.
      this.recorded = true
      const offer = kind === 'lose' && this.sim.canContinue && ads().rewardedAvailable() && interstitials.rewardedAllowed('user', this.rankedRun())
      if (offer) {
        // Declining (Play again / Menu) sends the run then: see closeModeRun.
        this.recorded = false
        this.ending = { panel: 'offer' }
        this.presentEnding(this.ending)
        return
      }
      if (this.extras) this.extras.moment = this.captureMoment(kind === 'win', this.ticket?.runId)
      const result = this.extras?.finish(kind === 'win', this.ticket, () => this.leaveToMenu(), () => this.replayMode()) ?? null
      this.ticket = null
      if (result) this.ending = { panel: 'card', won: kind === 'win', result, moment: this.extras?.moment ?? null }
      return
    }

    if (kind === 'win') setLevelReached(this.levelNumber + 1)
    // The record is the best single-level score, like the server's.
    const isRecord = this.sim.levelScore > getBestScore()
    const offerContinue = kind === 'lose' && this.sim.canContinue && ads().rewardedAvailable()
    if (!offerContinue) this.recordRun(kind === 'win')
    if (isRecord && kind === 'win') this.audio.voice.say('New record', 1)
    const moment = this.captureMoment(kind === 'win', this.lastSent?.runId)
    const ending: Ending = { panel: 'campaign', kind, isRecord, offerContinue, moment }
    this.ending = ending
    const present = (): void => {
      if (this.ending === ending) this.presentEnding(ending)
    }
    if (kind === 'win' && this.levelNumber === chapterLevels(chapterOf(this.levelNumber)).last) {
      this.time.delayedCall(900, () => showStory(this, this.layout, chapterOf(this.levelNumber), present))
    } else present()
  }

  /** The level-end panel's state, kept so a rotation can rebuild it. */
  private ending: Ending | null = null

  /** Shows the level-end panel (first time, or again after a resize rebuild). */
  private presentEnding(e: Ending): void {
    const l = this.layout
    if (e.panel === 'offer') {
      this.hud.showOverlay('lose', this.sim.levelScore, false, true, 0, 0, { campaign: false })
      return
    }
    if (e.panel === 'card') {
      if (!this.extras) return
      this.extras.moment = e.moment
      this.extras.showCard(e.won, e.result, () => this.leaveToMenu(), () => this.replayMode())
      return
    }
    const { kind, isRecord, offerContinue, moment } = e
    const won = kind === 'win'
    // Double coins: offline the device pays it; online only a run the server
    // verified and paid for (never for a run it paid 0, never another run).
    const doubled = this.coinsDoubled
    const offline = !net.SERVER_MODE
    const coins = doubled ? this.lastCoinsEarned * BALANCE.economy.rewardedMultiplier : this.lastCoinsEarned
    this.hud.showOverlay(kind, this.sim.levelScore, isRecord, offerContinue, this.lastStars, coins, { noDouble: doubled || !offline })
    if (won && !doubled && !offline && this.lastSent) {
      const hud = this.hud
      const sent = this.lastSent
      void sent.sent.then((res) => {
        if (this.hud !== hud || this.lastSent !== sent || this.coinsDoubled || !this.sys.isActive()) return
        if (!res?.accepted || !res.coinsEarned || res.coinsEarned <= 0) return
        this.lastCoinsEarned = res.coinsEarned
        hud.offerDouble(res.coinsEarned)
      })
    }
    if (won) this.teaser.showWin(this.levelNumber, getLevelReached())
    else this.teaser.showNearMiss(this.currentNearMiss(), this.progressFraction())
    if (!won) return
    const challenge = this.lastSent !== null && net.SERVER_MODE
    const slots = endButtonSlots(l, (challenge ? 1 : 0) + (moment ? 1 : 0))
    if (challenge) this.extras?.offerChallenge(this.lastSent, slots[0])
    if (moment) this.extras?.offerClip(moment, this.lastSent?.sent, slots[challenge ? 1 : 0])
  }

  /** Watches the run for clip-worthy moments (src/core/clips/highlights.ts). */
  private tracker: HighlightTracker | null = null

  /**
   * The run's best moment, ready for a clip. Epic ones are also kept in
   * "My best moments" (Profile); the id is per run and moment, so a
   * continued run does not store the same moment twice.
   */
  private captureMoment(cleared: boolean, runId?: string): Moment | null {
    if (!this.rec || !this.tracker) return null
    const best = this.tracker.top(1)[0]
    if (!best) return null
    try {
      const sim = this.sim
      const moment = makeMoment({
        params: sim.params,
        log: this.rec.log(),
        aim: this.rec.trace().aim,
        highlight: best,
        // Event stages are campaign levels with campaign rules: the clip replays as one.
        mode: this.mode.kind === 'event' ? 'campaign' : this.mode.kind,
        day: this.mode.kind === 'daily' ? this.mode.day : undefined,
        score: sim.levelScore,
        cleared,
        runId,
        duelId: this.mode.kind === 'duel' ? this.mode.duelId : undefined,
        now: Date.now(),
        id: `${sim.params.seed.toString(36)}-${best.tick.toString(36)}`,
      })
      if (best.score >= EPIC_SCORE) rememberMoment(moment)
      return moment
    } catch {
      return null
    }
  }

  /** The session carries lives and score from the simulation to the next level. */
  private syncSession(): void {
    if (this.mode.kind !== 'campaign') return
    this.lives = this.sim.lives
    this.score = this.sim.score
    this.nextExtraLifeAt = this.sim.nextLifeAt
  }

  private progressFraction(): number {
    const sim = this.sim
    if (sim.boss) return 1 - sim.boss.hp / sim.boss.maxHp
    const meter = Math.min(1, sim.levelScore / this.spec.meterTarget)
    if (meter < 1) return meter * 0.8
    const total = Math.max(1, this.spec.balls)
    return 0.8 + 0.2 * Math.max(0, 1 - sim.chain.ballCount / total)
  }

  private currentNearMiss(): ReturnType<typeof nearMiss> {
    const sim = this.sim
    return nearMiss(this.spec, { ballsLeft: sim.chain.ballCount, levelScore: sim.levelScore, bossHp: sim.boss?.hp })
  }

  /**
   * Writes the level to the profile and sends the run to the server — at
   * most once. The server REPLAYS the input log and pays from its own
   * result; the local numbers are the same simulation, for instant feedback.
   */
  private recordRun(cleared: boolean): void {
    if (this.recorded) return
    this.recorded = true
    const sim = this.sim
    const s = sim.summary()

    interstitials.levelFinished()
    const result = recordGame({
      levelScore: s.levelScore,
      score: s.score,
      cleared,
      level: this.levelNumber,
      shotsFired: s.shots,
      ballsPopped: s.ballsPopped,
      longestCombo: s.longestCombo,
      longestStreak: s.longestStreak,
      powerUpsUsed: s.powerUpsUsed,
      coinsCollected: s.coinsCollected,
      seconds: s.attemptTicks / TICK_HZ,
      heroPowerId: sim.hero.id,
      heroPowers: s.heroPowers,
      goldenPopped: s.goldenPopped,
    })
    this.lastStars = result.stars
    this.lastCoinsEarned = result.coinsEarned
    this.sendRun()

    const completed = recordMissionRun({
      ballsPopped: s.ballsPopped,
      longestCombo: s.longestCombo,
      cleared,
      stars: result.stars,
      coinsCollected: s.coinsCollected,
      powerUpsUsed: s.powerUpsUsed,
      gapShots: s.gapShots,
      longestStreak: s.longestStreak,
    })
    if (completed.length > 0) this.time.delayedCall(900, () => this.hud.showBanner(`${t('missionDone')} ✓`))
    const unlocked = checkAchievements()
    if (unlocked.length > 0) {
      const coins = unlocked.reduce((sum, a) => sum + a.reward, 0)
      this.time.delayedCall(completed.length > 0 ? 2400 : 900, () => this.hud.showBanner(`🏆 ${t('achievementUnlocked')} +${coins}`))
    }
  }

  /** Server mode: the log goes to the server, which replays it. */
  private sendRun(): Promise<net.FinishResult | null> {
    if (!this.ticket || !this.rec) return Promise.resolve(null)
    const ticket = this.ticket
    this.ticket = null
    const sent = net.finishRun(ticket, this.rec)
    this.lastSent = { runId: ticket.runId, sent }
    return sent
  }

  /** The last run sent to the server (a won one can become a duel link). */
  private lastSent: { runId: string; sent: Promise<net.FinishResult | null> } | null = null

  /** "TEKRAR OYNA" on the level-end panel. */
  private async playAgain(): Promise<void> {
    // Only a campaign run records campaign progress; any other mode keeps its mode.
    if (this.mode.kind === 'campaign') {
      if (this.finished) this.recordRun(this.lastResult === 'win')
    } else this.closeModeRun()

    if (interstitials.interstitialAllowed(Date.now(), { won: this.lastResult === 'win', ranked: this.rankedRun() })) {
      interstitials.interstitialShown(Date.now())
      this.audio.duck(true)
      await ads().interstitial('level-end')
      this.audio.duck(false)
    }

    const next = againTarget(this.mode, this.lastResult, this.levelNumber, isLastLevel(this.levelNumber))
    if (next.scene === 'levels') {
      this.audio.voice.stop()
      this.scene.start('levels')
    } else this.scene.restart(next.data)
  }

  /** Daily Tomb / duel / event: play the same mode again (practice when it was ranked). */
  private replayMode(): void {
    const next = againTarget(this.mode, this.lastResult, this.levelNumber, false)
    if (next.scene === 'game') this.scene.restart(next.data)
  }

  /**
   * A non-campaign run whose continue offer was declined: send it now
   * (tomb score, duel result, event tokens), silently. At most once.
   */
  private closeModeRun(): void {
    if (this.mode.kind === 'campaign' || !this.finished || this.recorded) return
    this.recorded = true
    this.extras?.finish(this.lastResult === 'win', this.ticket, () => undefined, () => undefined, true)
    this.ticket = null
  }

  /**
   * Ranked give-up (confirmed on the pause panel): the run ends here with
   * the score so far; the log goes to the server, which closes the ticket.
   */
  private forfeit(): void {
    if (!this.rec || this.finished || !this.boardReady) return
    this.pause.hide()
    this.paused = false
    this.rec.notePause(performance.now() - this.pausedAt)
    this.finish('lose', 0)
  }

  private openPause(): void {
    if (this.finished || !this.boardReady || this.pause.isOpen || this.paused) return
    this.paused = true
    this.pausedAt = performance.now()
    gameplay().stop()
    this.audio.voice.stop()
    this.audio.music.setIntensity(0)
    this.pause.show()
  }

  private closePause(): void {
    if (!this.pause.isOpen) return
    this.pause.hide()
    this.paused = false
    this.rec?.notePause(performance.now() - this.pausedAt)
    if (this.pendingResize) this.rebuildForResize()
  }

  private leaveToMenu(): void {
    if (this.finished && this.mode.kind === 'campaign') this.recordRun(this.lastResult === 'win')
    else if (this.mode.kind !== 'campaign') {
      // Leaving a ranked run (confirmed on the pause panel) ends it: the score
      // so far is sent, the server's ticket never stays open at 0.
      if (!this.finished && this.boardReady && this.rec && this.rankedRun()) {
        this.finished = true
        this.lastResult = 'lose'
      }
      this.closeModeRun()
    }
    this.audio.voice.stop()
    this.scene.start(this.mode.kind === 'daily' ? 'daily' : this.mode.kind === 'event' ? 'event' : 'menu')
  }

  /** Rewarded continue: the simulation revives the run (logged input). */
  private async watchAdAndContinue(): Promise<void> {
    if (!this.rec || !this.sim.canContinue || this.continueRequested) return
    this.continueRequested = true
    this.audio.duck(true)
    let watched = false
    try {
      watched = await ads().rewarded('continue')
      if (watched) interstitials.rewardedShown(Date.now())
    } finally {
      this.audio.duck(false)
      this.continueRequested = false
    }
    if (!watched || !this.rec.apply({ t: 'continue' })) return
    this.ending = null
    this.sim.drainEvents()
    this.hud.hideOverlay()
    this.teaser.hide()
    this.hud.showBanner(t('extraLife'))
    this.dangerActive = false
    this.finished = false
    this.lastResult = null
    gameplay().start()
    this.syncHud()
    if (this.pendingResize) this.rebuildForResize()
  }

  private async watchAdAndDoubleCoins(): Promise<void> {
    if (this.doubleRequested || this.coinsDoubled || this.lastCoinsEarned <= 0) return
    this.doubleRequested = true
    this.audio.duck(true)
    let watched = false
    try {
      watched = await ads().rewarded('double-coins')
      if (watched) interstitials.rewardedShown(Date.now())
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
    addCoins(total - this.lastCoinsEarned)
    // Always THIS run (verified by the server): never the previous one.
    if (this.lastSent) net.doubleLastRun(this.lastSent.runId)
    this.hud.resolveDoubleCoins(total)
    if (this.pendingResize) this.rebuildForResize()
  }

  /** Level start: watch an ad to attach a bomb to the chain (a logged input). */
  private async watchAdForBomb(): Promise<void> {
    if (this.adBombRequested || this.finished || !this.rec || !this.sim.params.adBomb) return
    if (!interstitials.rewardedAllowed('user', this.rankedRun())) return
    this.adBombRequested = true
    this.audio.duck(true)
    let watched = false
    try {
      watched = await ads().rewarded('level-booster')
      if (watched) interstitials.rewardedShown(Date.now())
    } finally {
      this.audio.duck(false)
    }
    if (!watched) {
      this.adBombRequested = false
      return
    }
    this.hud.hideBoosterOffer()
    if (this.sim.canAct) {
      this.rec.apply({ t: 'adBomb' })
      this.handleEvents(this.sim.drainEvents())
    }
  }

  // ------------------------------------------------------------ input

  private swapBall(): void {
    if (!this.rec || this.finished || this.paused || !this.sim.canAct) return
    this.rec.apply({ t: 'swap' })
    this.handleEvents(this.sim.drainEvents())
  }

  /** Bank shot aim line in simulation space, mapped to the screen. */
  private bankSight(): Vec2[] {
    const sim = this.sim
    const { ax, ay } = this.lastAim
    const len = Math.sqrt(ax * ax + ay * ay) || 1
    const dir = { x: ax / len, y: ay / len }
    const from = { x: sim.frog.x + dir.x * sim.mouthOffset, y: sim.frog.y + dir.y * sim.mouthOffset }
    const b = sim.bounds
    return bankPath(from, dir, b, TUNING.bankBounces, (b.x1 - b.x0 + b.y1 - b.y0) * 1.6).map((q) => this.scr(q))
  }

  /** Integer aim vector (1/8 simulation px) from the frog to a screen point. */
  private aimVector(px: number, py: number): { ax: number; ay: number } {
    const p = toSim(this.xf, px, py)
    const sim = this.sim
    let ax = Math.round((p.x - sim.frog.x) * AIM_UNIT)
    let ay = Math.round((p.y - sim.frog.y) * AIM_UNIT)
    const big = Math.max(Math.abs(ax), Math.abs(ay))
    if (big > AIM_MAX) {
      ax = Math.round((ax * AIM_MAX) / big)
      ay = Math.round((ay * AIM_MAX) / big)
    }
    return { ax, ay }
  }

  /** The POWER input, logged with the current aim. Only sent when the badge is ready. */
  private castHero(): boolean {
    if (!this.rec || this.finished || this.paused || this.pause.isOpen) return false
    const sim = this.sim
    if (!sim.canAct || !canCast(sim.hero)) return false
    this.rec.apply({ t: 'power', ...this.lastAim })
    this.handleEvents(sim.drainEvents())
    return true
  }

  private bindInput(): void {
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.finished || !this.boardReady) return
      // Over the power badge the hero keeps its aim: the cast goes where it was pointing.
      if (this.heroView?.hitsBadge(p.worldX, p.worldY)) return
      if (this.shooter.hitsSwapZone(p.worldX, p.worldY)) return
      this.shooter.aimAt(p.worldX, p.worldY)
      const v = this.aimVector(p.worldX, p.worldY)
      if (v.ax !== 0 || v.ay !== 0) this.lastAim = v
      this.rec?.noteAim(v.ax, v.ay)
    })

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      this.audio.unlock()
      if (this.finished || !this.boardReady || this.pause.isOpen || !this.rec) return
      if (over.length > 0) return
      if (p.rightButtonDown()) {
        this.swapBall()
        return
      }
      gameplay().start()
      this.shooter.aimAt(p.worldX, p.worldY)
      const sim = this.sim
      // Only inputs the rules accept are sent: an honest log has no illegal input.
      if (this.paused || !sim.canFire) return
      const v = this.aimVector(p.worldX, p.worldY)
      if (v.ax === 0 && v.ay === 0) return
      this.lastAim = v
      this.rec.noteAim(v.ax, v.ay)
      this.rec.apply({ t: 'fire', ...v })
      this.handleEvents(sim.drainEvents())
      this.onTutorialShot?.()
      this.hud.hideBoosterOffer()
    })

    this.input.mouse?.disableContextMenu()
    this.input.keyboard?.on('keydown-SPACE', () => this.swapBall())
    // Hero power: E (or Q) casts where the hero is aiming.
    this.input.keyboard?.on('keydown-E', () => this.heroView?.tap())
    this.input.keyboard?.on('keydown-Q', () => this.heroView?.tap())
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.finished) return
      if (this.pause.isOpen) this.closePause()
      else this.openPause()
    })
  }

  // ------------------------------------------------------------ frame

  override update(_time: number, delta: number): void {
    if (!this.rec || !this.boardReady) return
    const sim = this.sim
    const running = !this.finished && !this.paused && (sim.phase === 'play' || sim.phase === 'between')
    if (running) {
      this.acc += Math.min(delta, MAX_FRAME_MS)
      let steps = 0
      while (this.acc >= TICK_MS && steps < MAX_STEPS_PER_FRAME) {
        this.rec.step()
        this.tracker?.afterStep(sim)
        this.acc -= TICK_MS
        steps++
        this.handleEvents(sim.drainEvents())
        if (!this.boardReady || this.finished || (sim.phase !== 'play' && sim.phase !== 'between')) break
      }
      // Too slow to keep up: drop the backlog (honest slow motion).
      if (steps === MAX_STEPS_PER_FRAME) this.acc = Math.min(this.acc, TICK_MS)
      if (!this.boardReady) return
    }
    const alpha = running && sim.phase === 'play' ? Math.min(1, this.acc / TICK_MS) : 1
    this.render(alpha, delta / 1000)
  }

  private render(alpha: number, dt: number): void {
    const sim = this.sim
    for (const v of this.views) v.render(alpha)
    for (const v of this.lockViews) v.render(alpha)
    this.shooter.setAccuracy(sim.hasAccuracy)
    this.shooter.bankSight = bankActive(sim.hero, sim.tick) ? this.bankSight() : null
    this.shooter.update(Math.min(dt, 0.05))
    this.shooter.renderProjectiles(this.projectileViews(alpha))
    this.heroView?.update()
    this.syncHud()
    this.extras?.update()
    if (this.finished || sim.phase !== 'play') return
    this.goalHud.update(sim.shots, sim.shotsRemaining, sim.secondsLeft)
    const progress = sim.chain.progress
    this.hud.setDanger(progress)
    this.audio.music.setIntensity(Math.max(0, (progress - 0.35) / 0.65))
    this.updateDangerCue(progress)
  }

  /**
   * The flying marbles in screen space, interpolated. One view object per
   * projectile, kept while it flies and updated in place (this runs every
   * frame; it used to allocate several objects and a closure per shot).
   */
  private projectileViews(alpha: number): readonly ProjectileView[] {
    const sim = this.sim
    const list = this.shotViewList
    list.length = 0
    if (sim.projectiles.length === 0) {
      if (this.shotViews.size) this.shotViews.clear()
      return list
    }
    for (const p of sim.projectiles) {
      let v = this.shotViews.get(p.id)
      if (!v) {
        v = {
          id: p.id,
          color: p.color,
          at: { x: 0, y: 0 },
          mod: p.mod,
          target: () => {
            if (!p.lock) return null
            const to = targetPoint(sim.powerBoard(), p.lock.track, p.lock.id)
            return to ? this.scr(to) : null
          },
          seen: 0,
        }
        this.shotViews.set(p.id, v)
      }
      const at = this.scr({ x: p.px + (p.x - p.px) * alpha, y: p.py + (p.y - p.py) * alpha })
      v.at.x = at.x
      v.at.y = at.y
      v.seen = sim.tick
      list.push(v)
    }
    for (const [id, v] of this.shotViews) if (v.seen !== sim.tick) this.shotViews.delete(id)
    return list
  }
  private readonly shotViews = new Map<number, ProjectileView>()
  private readonly shotViewList: ProjectileView[] = []

  /** Pushes changed numbers to the HUD (it animates every change). */
  private syncHud(): void {
    const sim = this.sim
    const shown = this.shown
    // A fresh HUD (a rebuild after rotation) shows the score as it is: no
    // count-up from 0 that the end panel's frozen tweens would leave halfway.
    const fresh = shown.score < 0
    const score = sim.score
    const meter = sim.meter
    const lives = sim.lives
    const balls = sim.chain.ballCount
    if (score !== shown.score) this.hud.setScore(score, fresh && this.keepReason === 'resize')
    if (meter !== shown.meter) this.hud.setMeter(meter)
    if (lives !== shown.lives) this.hud.setLives(lives)
    if (balls !== shown.balls) this.hud.setBallsLeft(balls)
    if (fresh) this.hud.setDanger(sim.chain.progress)
    shown.score = score
    shown.meter = meter
    shown.lives = lives
    shown.balls = balls
  }

  /** Rhythmic low warning sound in the danger zone. */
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

  /** Draws the carved stone channel into one texture and places it. */
  private drawTrack(points: Vec2[], spacing: number): void {
    const key = drawTrackTexture(this, points, spacing, this.layout.w, this.layout.h, this.theme)
    this.add.image(0, 0, key).setOrigin(0).setDepth(4)
  }

  /** Test/bot hook: the live run (read-only use). */
  get debugRun(): { rec: Recorder | null; xf: ViewXf | null } {
    return { rec: this.rec, xf: this.boardReady ? this.xf : null }
  }
}
