import Phaser from 'phaser'
import { BALANCE, POWER_CONFIG, type Ball, type GameConfig, type HitResult, type Polyline, type ShotTarget, type Vec2 } from '../core'
import { bankPath, bounce, vSpread, type ShotMod } from '../core/powers'
import { reducedMotion, type Fx } from './Fx'
import { emitJuice } from './juice/events'
import { frogRig, TEX } from './textures'

interface Projectile {
  sprite: Phaser.GameObjects.Image
  x: number
  y: number
  vx: number
  vy: number
  color: number
  alive: boolean
  /**
   * Mermi, yolun üzerinden hiçbir topa değmeden kaç kez geçti?
   * Zuma'nın "boşluktan atış" bonusu bunu ödüllendirir.
   */
  gapsCrossed: number
  overTrack: boolean
  /** Rayı geçerken yakınında top var mıydı? (gerçek boşluk mu, boş ray mı) */
  crossedNearBalls: boolean
  /** Hero power riding on this shot (see ShooterPowers). */
  mod: ShotMod | null
  /** Pounce: marbles still to leap through, and the ones already passed. */
  pierce: number
  skip: Set<number>
  /** Lock-on: the marble this shot homes in on. */
  lock: { track: number; id: number } | null
  /** Bank shot: walls left to bounce off. */
  bounces: number
  speed: number
  /** Per-frame visual of a power shot (glow, flame); cleaned up with the shot. */
  decor: ((x: number, y: number) => void) | null
  extras: Phaser.GameObjects.GameObject[]
}

/**
 * Hero powers as the shooter sees them (implemented by HeroPowers). All
 * optional: without it the shooter behaves exactly as before.
 */
export interface ShooterPowers {
  /** Modifier carried by the shot being fired now (consumes it). */
  takeMod(): ShotMod | null
  reloadScale(): number
  speedScale(): number
  /** Bank shot: walls a new shot may bounce off (0 = none). */
  bounces(): number
  lockOn(color: number): { track: number; id: number } | null
  targetPoint(track: number, id: number): Vec2 | null
  /** Marble a hit refers to. */
  ballOf(hit: HitResult): Ball | undefined
  /** A venom / bomb / fire / wild shot struck: insert colour, or null when consumed. */
  impact(mod: ShotMod, hit: HitResult, color: number): number | null
  /** Dresses a power shot; returns a per-frame painter. */
  decorate?(
    mod: ShotMod,
    sprite: Phaser.GameObjects.Image,
    extras: Phaser.GameObjects.GameObject[],
    target: () => Vec2 | null,
  ): ((x: number, y: number) => void) | null
  /** A pounce shot leapt through a marble. */
  onPierce?(x: number, y: number): void
}

/**
 * Nişancı ve mermiler. Çarpışma testini kendisi yapmaz — çekirdeğe (`Chain`)
 * sorar. Böylece fizik motoru gerekmez ve davranış deterministik kalır.
 */
export class Shooter {
  private readonly frog: Phaser.GameObjects.Image

  /**
   * Premium frog presence: a pulsing aura under the frog, a soft glow on its
   * outline (WebGL) and the odd sparkle drifting up. Purely cosmetic.
   */
  addAura(color: number): void {
    const scene = this.frog.scene
    const size = this.frog.displayWidth * 1.9
    const aura = scene.add
      .image(this.frog.x, this.frog.y, TEX.glow)
      .setDisplaySize(size, size)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(this.frog.depth - 1)
      .setAlpha(0.35)
    scene.tweens.add({
      targets: aura,
      alpha: { from: 0.22, to: 0.55 },
      scale: { from: aura.scale * 0.92, to: aura.scale * 1.08 },
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    this.frog.preFX?.addGlow(color, 3, 0, false, 0.1, 10)
    scene.time.addEvent({
      delay: 380,
      loop: true,
      callback: () => {
        const a = Math.random() * Math.PI * 2
        const d = this.frog.displayWidth * (0.25 + Math.random() * 0.3)
        const spark = scene.add
          .image(this.frog.x + Math.cos(a) * d, this.frog.y + Math.sin(a) * d, TEX.spark)
          .setTint(color)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(this.frog.depth + 1)
          .setScale(0.15 + Math.random() * 0.2)
        scene.tweens.add({
          targets: spark,
          y: spark.y - this.frog.displayWidth * 0.35,
          alpha: 0,
          scale: 0,
          duration: 900 + Math.random() * 500,
          onComplete: () => spark.destroy(),
        })
      },
    })
  }
  /**
   * Idle blink: swaps to the eyes-closed frame for a moment every few
   * seconds (frame painted by characters/shooterTextures.ts).
   */
  setBlink(blinkKey: string | undefined): void {
    // The living frog rig blinks with its own lids.
    if (!blinkKey || this.reduced || this.rig) return
    const scene = this.frog.scene
    const open = this.frog.texture.key
    const schedule = (): void => {
      scene.time.delayedCall(2200 + Math.random() * 3200, () => {
        if (!this.frog.active) return
        this.frog.setTexture(blinkKey)
        scene.time.delayedCall(Math.random() < 0.2 ? 90 : 130, () => {
          if (!this.frog.active) return
          this.frog.setTexture(open)
          schedule()
        })
      })
    }
    schedule()
  }

  /** Hero powers (null: plain shooter). */
  powers: ShooterPowers | null = null
  /** Shooter colours come from here when set (seeded queue: foresight, replay). */
  colorSource: ((active: number[]) => number) | null = null

  /** Cosmetic hooks (shop trails / aim-line styles), see cosmetics.ts. */
  trailHook?: (x: number, y: number, color: number) => void
  sightHook?: (g: Phaser.GameObjects.Graphics, x0: number, y0: number, x1: number, y1: number) => void

  private readonly loaded: Phaser.GameObjects.Image
  /** Live frog parts (eyes that look and blink, tongue). Null for visor styles. */
  private readonly rig: {
    eyes: Phaser.GameObjects.Image[]
    pupils: Phaser.GameObjects.Image[]
    glints: Phaser.GameObjects.Image[]
    lids: Phaser.GameObjects.Image[]
    tongue: Phaser.GameObjects.Image
  } | null = null
  /** Frog canvas unit → world. */
  private readonly unit: number
  private readonly baseScale: number
  /** Where the eyes think we're aiming: lags the real aim, so they lead turns. */
  private eyeAngle = -Math.PI / 2
  private look = { x: 0, y: 0.6 }
  private lookTarget = { x: 0, y: 0.6 }
  private lastAimChange = 0
  private nextWander = 0
  private nextBlink = 0
  private blinkStart = -1
  private blinkCount = 1
  private tongueOut = 0
  private readonly nextPreview: Phaser.GameObjects.Image
  /** Topun kurbağanın ağzında durduğu, merkeze olan uzaklık. */
  private readonly mouthOffset: number
  /** Sıradaki topun kurbağanın sırtında durduğu, merkeze olan uzaklık. */
  private readonly backOffset: number

  private readonly projectiles: Projectile[] = []
  private angle = -Math.PI / 2

  currentColor: number
  nextColor: number

  /** Nişan gücünün bitiş zamanı (sahne saati, ms). */
  private accuracyUntil = 0
  private lastShotAt = -Infinity
  private readonly sight: Phaser.GameObjects.Graphics

  /**
   * Nişan çizgisi booster'ı: bölüm boyunca açık kalır.
   *
   * Bilerek `accuracyUntil`'den AYRI: o güç atış hızını da üçe katlıyor,
   * bölüm boyunca sürseydi booster oyunu tek başına çözerdi. Booster sadece
   * görüşü verir, tempoyu değil.
   */
  private aimLineAlways = false

  /** Bu bölümde yapılan atış sayısı — yıldız ölçütü buna bakıyor. */
  private shotCount = 0

  /** Kurbağaya dokunulduğunda çağrılır; sahne takası orada yönetir. */
  private swapHandler: (() => void) | null = null

  /** Kurbağanın dokunma yarıçapı (dünya birimi) — bkz. `hitsSwapZone`. */
  private readonly tapRadius: number

  /** Hareket azaltma açıkken geri tepme gibi süslemeler atlanır. */
  private readonly reduced = reducedMotion()

  /** Zincir boşsa kullanılacak yedek palet. */
  private readonly fallbackColors = [...BALANCE.colors]

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly chain: ShotTarget,
    // Kept for the call signature; tracks are reached through `chain` (twin tracks).
    _path: Polyline,
    private readonly fx: Fx,
    readonly x: number,
    readonly y: number,
    private readonly cfg: GameConfig,
    /** Bölümün kurbağa dokusu. Tema her bölümde rengi değiştiriyor. */
    private readonly frogTexture: string = TEX.frog,
  ) {
    this.currentColor = this.pickColor()
    this.nextColor = this.pickColor()

    // Kurbağa yukarı bakacak şekilde çizildi; nişan alırken döndürülür.
    const frogSize = cfg.spacing * 3.4
    this.mouthOffset = frogSize * 0.34
    this.backOffset = frogSize * 0.19
    this.frog = scene.add
      .image(x, y, this.frogTexture)
      .setDisplaySize(frogSize, frogSize)
      .setDepth(18)
    this.unit = frogSize / 220
    this.baseScale = this.frog.scaleX

    // The living frog: eyes on top of the marble it holds, so it really
    // sits in the mouth between them.
    const parts = frogRig(scene, this.frogTexture)
    if (parts) {
      this.frog.setTexture(parts.body)
      const u = this.unit
      const mk = (key: string, size: number, depth: number) =>
        scene.add.image(x, y, key).setDisplaySize(size * u, size * u).setDepth(depth)
      this.rig = {
        eyes: [mk(parts.eye, 46, 21), mk(parts.eye, 46, 21)],
        pupils: [mk(parts.pupil, 32, 21.1), mk(parts.pupil, 32, 21.1)],
        glints: [mk(parts.glint, 32, 21.2), mk(parts.glint, 32, 21.2)],
        lids: [mk(parts.lid, 46, 21.3).setOrigin(0.5, 0), mk(parts.lid, 46, 21.3).setOrigin(0.5, 0)],
        tongue: scene.add
          .image(x, y, parts.tongue)
          .setDisplaySize(40 * u, 120 * u)
          .setOrigin(0.5, 1)
          .setDepth(19)
          .setVisible(false),
      }
      for (const lid of this.rig.lids) lid.setVisible(false)
      this.nextBlink = scene.time.now + 1500
    }

    // Kurbağanın kendisi TAKAS düğmesi. Takas türün temel mekaniğiydi ama
    // yalnızca sağ tık ve SPACE'e bağlıydı: dokunmatikte hiç erişilemiyordu.
    // Daire, dönen gövdeden bağımsız olduğu için nişan alırken kaymıyor.
    this.tapRadius = frogSize * 0.55
    this.frog.setInteractive({
      hitArea: new Phaser.Geom.Circle(
        this.frog.width / 2,
        this.frog.height / 2,
        this.frog.width * 0.55,
      ),
      hitAreaCallback: Phaser.Geom.Circle.Contains,
      useHandCursor: true,
    })
    this.frog.on('pointerdown', () => this.swapHandler?.())

    // Alive: a slow breath across the body (scaleX only — the firing recoil
    // squashes scaleY, so the two never fight).
    const baseX = this.frog.scaleX
    scene.tweens.add({
      targets: this.frog,
      scaleX: { from: baseX * 0.985, to: baseX * 1.025 },
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })

    this.loaded = scene.add
      .image(x, y, TEX.marble(this.currentColor))
      .setDisplaySize(this.cfg.spacing, this.cfg.spacing)
      .setDepth(20)

    this.sight = scene.add.graphics().setDepth(17)

    this.nextPreview = scene.add
      .image(x, y, TEX.marble(this.nextColor))
      .setDisplaySize(this.cfg.spacing * 0.62, this.cfg.spacing * 0.62)
      .setAlpha(0.9)
      .setDepth(20)

    this.placeCarried()
  }

  /**
   * Taşınan iki topu kurbağaya göre yerleştirir: yüklü top ağızda, sıradaki
   * top sırtında. İkisi de nişan yönüne göre döner.
   *
   * Sıradaki top eskiden sabit bir noktaya (kurbağanın altına) konuluyordu ve
   * dönüşle birlikte güncellenmiyordu; kurbağa nişan aldıkça top gövdeden
   * kopup havada kalıyordu.
   */
  private placeCarried(): void {
    const cos = Math.cos(this.angle)
    const sin = Math.sin(this.angle)

    this.loaded.setPosition(this.x + cos * this.mouthOffset, this.y + sin * this.mouthOffset)
    this.nextPreview.setPosition(this.x - cos * this.backOffset, this.y - sin * this.backOffset)
  }

  /** Zincirde bulunmayan rengi vermemek oyuncunun en sık şikayetini önler. */
  private pickColor(): number {
    const active = this.chain.activeColors()
    const pool = active.length > 0 ? active : this.fallbackColors
    if (this.colorSource) return this.colorSource(pool)
    return pool[Math.floor(Math.random() * pool.length)]
  }

  /** Hero powers: the marble in the mouth becomes `color`. */
  setLoaded(color: number): void {
    this.currentColor = color
    this.loaded.setTexture(TEX.marble(color))
    this.popIn(this.loaded, this.cfg.spacing)
  }

  /** Hero powers: the marble on the back becomes `color`. */
  setNext(color: number): void {
    this.nextColor = color
    this.nextPreview.setTexture(TEX.marble(color))
    this.popIn(this.nextPreview, this.cfg.spacing * 0.62)
  }

  /** Hero powers: draws the next marble now (the stash took the loaded one). */
  advance(): void {
    this.reload()
  }

  /** Where the mouth is now (world), for effects that leave the hero. */
  get mouth(): Vec2 {
    return { x: this.x + Math.cos(this.angle) * this.mouthOffset, y: this.y + Math.sin(this.angle) * this.mouthOffset }
  }

  /** The hero sprite (cast animations). */
  get body(): Phaser.GameObjects.Image {
    return this.frog
  }

  get aimAngle(): number {
    return this.angle
  }

  private popIn(img: Phaser.GameObjects.Image, size: number): void {
    img.setScale(0)
    this.scene.tweens.add({
      targets: img,
      scaleX: size / img.width,
      scaleY: size / img.height,
      duration: 220,
      ease: 'Back.easeOut',
    })
  }

  aimAt(px: number, py: number): void {
    const a = Math.atan2(py - this.y, px - this.x)
    if (Math.abs(Phaser.Math.Angle.Wrap(a - this.angle)) > 0.002) this.lastAimChange = this.scene.time.now
    this.angle = a
    this.frog.setRotation(this.angle + Math.PI / 2)
    this.placeCarried()
  }

  /** Nişan gücü: daha hızlı ateş + lazer nişangâh. */
  activateAccuracy(): void {
    this.accuracyUntil = this.scene.time.now + POWER_CONFIG.accuracySeconds * 1000
  }

  /** `aimLine` booster'ı: nişangâh bölüm boyunca açık kalır. */
  enableAimLine(): void {
    this.aimLineAlways = true
  }

  get hasAccuracy(): boolean {
    return this.scene.time.now < this.accuracyUntil
  }

  /** Bu bölümde kaç atış yapıldı. Yıldız hesabı bunu kullanır. */
  get shots(): number {
    return this.shotCount
  }

  /**
   * Kurbağaya dokunma geri çağrısı. Sahne bunu "takas" olarak yorumlar;
   * duraklatma/oyun sonu kontrolü orada, çünkü nişancı oyun durumunu bilmez.
   */
  setSwapHandler(handler: () => void): void {
    this.swapHandler = handler
  }

  /**
   * Nokta kurbağanın dokunma alanında mı? Sahne bunu iki şey için sorar:
   * takas dokunuşu ATIŞ SAYILMASIN ve o dokunuşla nişan açısı sıçramasın.
   */
  hitsSwapZone(px: number, py: number): boolean {
    return Phaser.Math.Distance.Between(px, py, this.x, this.y) <= this.tapRadius
  }

  /**
   * Zamanlayıcıları ileri kaydırır. Duraklatma sırasında sahne saati akmaya
   * devam ediyor; panelden çıkınca nişan gücünün süresi yenmiş olmamalı.
   */
  deferTimers(ms: number): void {
    if (this.accuracyUntil > 0) this.accuracyUntil += ms
    if (Number.isFinite(this.lastShotAt)) this.lastShotAt += ms
  }

  /** Yön değişiminde sahne yeniden kuruluyor; taşınan iki top geri yazılır. */
  restoreColors(current: number, next: number, shots: number): void {
    this.currentColor = current
    this.nextColor = next
    this.shotCount = shots
    this.loaded.setTexture(TEX.marble(current))
    this.nextPreview.setTexture(TEX.marble(next))
  }

  /** Atışlar arası en az süre (ms). Nişan gücü bunu belirgin şekilde kısaltır. */
  private get fireInterval(): number {
    return (this.hasAccuracy ? 110 : 300) * (this.powers?.reloadScale() ?? 1)
  }

  get canFire(): boolean {
    return this.scene.time.now - this.lastShotAt >= this.fireInterval
  }

  fire(): void {
    if (!this.canFire) return
    this.lastShotAt = this.scene.time.now
    this.shotCount++

    const mx = this.x + Math.cos(this.angle) * this.mouthOffset
    const my = this.y + Math.sin(this.angle) * this.mouthOffset
    const dir = { x: Math.cos(this.angle), y: Math.sin(this.angle) }
    const mod = this.powers?.takeMod() ?? null

    if (mod === 'double') {
      // Octopus: the loaded and the next marble leave together in a V.
      const [a, b] = vSpread(dir)
      this.launch(mx, my, a, this.currentColor, mod)
      this.launch(mx, my, b, this.nextColor, mod)
      this.reload()
    } else {
      this.launch(mx, my, dir, this.currentColor, mod)
    }

    // Tongue flick: out with the marble, straight back in.
    if (this.rig && !this.reduced) {
      this.tongueOut = 1
      this.scene.tweens.add({ targets: this, tongueOut: 0, duration: 190, ease: 'Quad.easeIn' })
    }

    // Kurbağa topu tükürürken hafifçe geri sarsılır. Hareket azaltma açıkken
    // atlanıyor: bilgi taşımıyor, sadece his katıyor.
    if (!this.reduced) {
      this.scene.tweens.add({
        targets: this.frog,
        scaleY: this.frog.scaleY * 0.88,
        duration: 70,
        yoyo: true,
        ease: 'Quad.easeOut',
      })
    }

    this.reload()
  }

  private launch(mx: number, my: number, dir: Vec2, color: number, mod: ShotMod | null): void {
    const sprite = this.scene.add
      .image(mx, my, TEX.marble(color))
      .setDisplaySize(this.cfg.spacing, this.cfg.spacing)
      .setDepth(16)
    const speed = this.cfg.projectileSpeed * (this.powers?.speedScale() ?? 1)
    emitJuice(this.scene, { type: 'shot', x: mx, y: my, angle: Math.atan2(dir.y, dir.x), color, sprite })
    const p: Projectile = {
      sprite,
      x: mx,
      y: my,
      vx: dir.x * speed,
      vy: dir.y * speed,
      color,
      alive: true,
      gapsCrossed: 0,
      overTrack: false,
      crossedNearBalls: false,
      mod,
      pierce: mod === 'pierce' ? 1 : 0,
      skip: new Set(),
      lock: mod === 'lock' ? (this.powers?.lockOn(color) ?? null) : null,
      bounces: this.powers?.bounces() ?? 0,
      speed,
      decor: null,
      extras: [],
    }
    if (mod && this.powers?.decorate) {
      const target = (): Vec2 | null => (p.lock ? (this.powers?.targetPoint(p.lock.track, p.lock.id) ?? null) : null)
      p.decor = this.powers.decorate(mod, sprite, p.extras, target)
    }
    this.projectiles.push(p)
  }

  private reload(): void {
    this.currentColor = this.nextColor
    this.nextColor = this.pickColor()
    this.loaded.setTexture(TEX.marble(this.currentColor)).setScale(0)
    this.nextPreview.setTexture(TEX.marble(this.nextColor))
    this.placeCarried()

    this.scene.tweens.add({
      targets: this.loaded,
      scaleX: this.cfg.spacing / this.loaded.width,
      scaleY: this.cfg.spacing / this.loaded.height,
      duration: 140,
      ease: 'Back.easeOut',
    })
  }

  /** Yüklü top ile sıradakini takas et — klasik Zuma özelliği. */
  swap(): void {
    const tmp = this.currentColor
    this.currentColor = this.nextColor
    this.nextColor = tmp
    this.loaded.setTexture(TEX.marble(this.currentColor))
    this.nextPreview.setTexture(TEX.marble(this.nextColor))
    this.fx.shockRing(this.x, this.y, this.currentColor, 0.5)
  }

  update(
    dt: number,
    width: number,
    height: number,
    onInsert: (x: number, y: number, color: number, ballId: number, gaps: number) => void,
    onCoin?: (x: number, y: number, radius: number) => boolean,
  ): void {
    const margin = 80
    this.drawSight()
    this.updateRig(dt)

    for (const p of this.projectiles) {
      if (!p.alive) continue

      // Lock-on: steer straight at the target's live position.
      if (p.lock) {
        const to = this.powers?.targetPoint(p.lock.track, p.lock.id) ?? null
        if (to) {
          const dx = to.x - p.x
          const dy = to.y - p.y
          const len = Math.hypot(dx, dy) || 1
          p.vx = (dx / len) * p.speed
          p.vy = (dy / len) * p.speed
        } else p.lock = this.powers?.lockOn(p.color) ?? null
      }

      p.x += p.vx * dt
      p.y += p.vy * dt
      p.sprite.setPosition(p.x, p.y)
      this.fx.trailAt(p.x, p.y, p.color)
      this.trailHook?.(p.x, p.y, p.color)
      p.decor?.(p.x, p.y)

      // Para vurmak mermiyi harcamaz ve seriyi bozmaz — Zuma'da da böyle.
      onCoin?.(p.x, p.y, this.cfg.ballRadius)

      const lock = p.lock
      const skip = lock ? (b: Ball) => b.id !== lock.id : p.skip.size > 0 ? (b: Ball) => p.skip.has(b.id) : undefined
      const hit = this.chain.hitTest({ x: p.x, y: p.y }, this.cfg.ballRadius * 0.72, skip)
      if (hit) {
        // Pounce: leap through the first marble, land behind it.
        if (p.pierce > 0) {
          const struck = this.powers?.ballOf(hit)
          if (struck) {
            p.pierce--
            p.skip.add(struck.id)
            this.powers?.onPierce?.(p.x, p.y)
            continue
          }
        }
        let color: number | null = p.color
        if (p.mod && p.mod !== 'pierce' && p.mod !== 'double' && p.mod !== 'lock' && this.powers) {
          color = this.powers.impact(p.mod, hit, p.color)
        }
        if (color !== null) {
          const ball = this.chain.insert(hit, color)
          if (ball) {
            const pos = this.chain.pointOf(ball)
            onInsert(pos.x, pos.y, color, ball.id, p.gapsCrossed)
          }
        }
        this.kill(p)
        continue
      }

      // Boşluktan geçiş: mermi rayın üzerinden hiçbir topa değmeden geçti VE
      // geçtiği yerde yakınlarda toplar vardı. İkinci koşul şart — yoksa
      // zincirin hiç uğramadığı boş ray kesitleri de bonus sayılırdı ve
      // merkezden atılan her atış "boşluktan geçti" olurdu.
      const here = { x: p.x, y: p.y }
      const nearTrack = this.chain.trackDistance(here) < this.cfg.spacing * 0.6
      if (nearTrack && !p.overTrack) {
        p.overTrack = true
        p.crossedNearBalls = this.chain.nearestBallDistance(here) < this.cfg.spacing * 2.6
      } else if (!nearTrack && p.overTrack) {
        p.overTrack = false
        if (p.crossedNearBalls) p.gapsCrossed++
      }

      // Bank shot: bounce off the screen edges.
      if (p.bounces > 0) {
        const b = bounce({ x: p.x, y: p.y }, { x: p.vx, y: p.vy }, { x0: 0, y0: 0, x1: width, y1: height })
        if (b) {
          p.bounces--
          p.x = b.p.x
          p.y = b.p.y
          p.vx = b.v.x
          p.vy = b.v.y
          this.fx.shockRing(p.x, p.y, 0x9fe7ff, 0.45)
        }
      }

      if (p.x < -margin || p.x > width + margin || p.y < -margin || p.y > height + margin) {
        this.kill(p)
      }
    }

    // Ölü mermileri listeden temizle.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (!this.projectiles[i].alive) this.projectiles.splice(i, 1)
    }
  }

  /**
   * Eyes, lids and tongue follow the frog's rotation and breathing. The eyes
   * lead the turn while the aim swings (they lag the real angle and look
   * into the turn), wander when the player rests, and blink now and then.
   */
  private updateRig(dt: number): void {
    const rig = this.rig
    if (!rig) return
    const now = this.scene.time.now
    const diff = Phaser.Math.Angle.Wrap(this.angle - this.eyeAngle)
    this.eyeAngle += diff * Math.min(1, dt * 5)
    if (now - this.lastAimChange > 2500 && !this.reduced) {
      if (now > this.nextWander) {
        this.nextWander = now + 900 + Math.random() * 1400
        this.lookTarget = { x: (Math.random() * 2 - 1) * 0.8, y: Math.random() * 1.2 - 0.4 }
      }
    } else {
      this.lookTarget = { x: Phaser.Math.Clamp(diff * 3, -1, 1), y: 0.7 }
    }
    const k = Math.min(1, dt * 14)
    this.look.x += (this.lookTarget.x - this.look.x) * k
    this.look.y += (this.lookTarget.y - this.look.y) * k

    // Blinks: single or double, every 2-6 s.
    if (!this.reduced && now >= this.nextBlink && this.blinkStart < 0) {
      this.blinkStart = now
      this.blinkCount = Math.random() < 0.2 ? 2 : 1
    }
    let lidT = 0
    if (this.blinkStart >= 0) {
      const t = (now - this.blinkStart) / 150
      if (t >= this.blinkCount) {
        this.blinkStart = -1
        this.nextBlink = now + 2000 + Math.random() * 4000
      } else lidT = Math.sin((t % 1) * Math.PI)
    }

    const rot = this.angle + Math.PI / 2
    const cos = Math.cos(rot)
    const sin = Math.sin(rot)
    const sx = this.frog.scaleX / this.baseScale
    const sy = this.frog.scaleY / this.baseScale
    const u = this.unit
    const place = (obj: Phaser.GameObjects.Image, lx: number, ly: number): void => {
      const wx = lx * u * sx
      const wy = ly * u * sy
      obj.setPosition(this.x + wx * cos - wy * sin, this.y + wx * sin + wy * cos).setRotation(rot)
    }
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1
      const ex = side * 30
      const ey = 42 - 110
      place(rig.eyes[i], ex, ey)
      // Slight vergence: both pupils turn in a little when looking ahead.
      const px = ex + this.look.x * 3.6 - side * 0.8 * Math.max(0, this.look.y)
      const py = ey - this.look.y * 3
      place(rig.pupils[i], px, py)
      place(rig.glints[i], ex - 5, ey - 7)
      const lid = rig.lids[i]
      if (lidT > 0.02) {
        place(lid, ex, ey - 22)
        lid.setVisible(true).setScale(lid.scaleX, (46 * u * lidT) / lid.height)
      } else lid.setVisible(false)
    }
    if (this.tongueOut > 0.01) {
      place(rig.tongue, 0, 36 - 110 + 8)
      rig.tongue.setVisible(true).setScale(rig.tongue.scaleX, ((120 * u) / rig.tongue.height) * this.tongueOut)
    } else rig.tongue.setVisible(false)
  }

  /** Nişan gücü ya da booster açıkken merminin yolunu gösteren lazer çizgisi. */
  private drawSight(): void {
    this.sight.clear()
    const bounces = this.powers?.bounces() ?? 0
    if (bounces > 0) {
      // Bank shot: the aim line with its bounces, icy blue.
      const w = this.scene.scale.width
      const h = this.scene.scale.height
      const from = this.mouth
      const pts = bankPath(from, { x: Math.cos(this.angle), y: Math.sin(this.angle) }, { x0: 0, y0: 0, x1: w, y1: h }, bounces, Math.max(w, h) * 2.2)
      for (const [width, color, alpha] of [[7, 0x3fb8ff, 0.18], [2.5, 0xd9f6ff, 0.85]] as const) {
        this.sight.lineStyle(width * (this.cfg.spacing / 34), color, alpha)
        this.sight.beginPath()
        this.sight.moveTo(pts[0].x, pts[0].y)
        for (const q of pts.slice(1)) this.sight.lineTo(q.x, q.y)
        this.sight.strokePath()
      }
      for (const q of pts.slice(1, -1)) {
        this.sight.fillStyle(0xd9f6ff, 0.9)
        this.sight.fillCircle(q.x, q.y, this.cfg.spacing * 0.16)
      }
      return
    }
    if (!this.hasAccuracy && !this.aimLineAlways) return

    const length = Math.max(this.scene.scale.width, this.scene.scale.height)
    const ex = this.x + Math.cos(this.angle) * length
    const ey = this.y + Math.sin(this.angle) * length

    const x0 = this.x + Math.cos(this.angle) * this.mouthOffset
    const y0 = this.y + Math.sin(this.angle) * this.mouthOffset
    if (this.sightHook) return this.sightHook(this.sight, x0, y0, ex, ey)
    this.sight.lineStyle(2, 0xff4d4d, 0.55)
    this.sight.beginPath()
    this.sight.moveTo(this.x + Math.cos(this.angle) * this.mouthOffset, this.y + Math.sin(this.angle) * this.mouthOffset)
    this.sight.lineTo(ex, ey)
    this.sight.strokePath()
  }

  private kill(p: Projectile): void {
    p.alive = false
    p.sprite.destroy()
    for (const e of p.extras) e.destroy()
  }
}
