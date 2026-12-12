import { BALANCE } from './balance'
import { DEFAULT_CONFIG, type GameConfig } from './config'
import { RULES } from './levels'
import { POWER_CONFIG, type PowerUp } from './powerups'
import { pick, type Rng } from './rng'
import type { PathGeometry, Vec2 } from './types'

/**
 * Bir top. Konumu 2B olarak DEĞİL, yol üzerindeki tek bir mesafe değeriyle (`d`)
 * tutulur. Ekran konumu her karede `path.pointAt(d)` ile türetilir.
 *
 * Bu, oyunun en önemli tasarım kararı: zincir mantığı (araya girme, geri
 * çekilme, patlama) tek boyutlu aritmetiğe indirgeniyor.
 */
export interface Ball {
  id: number
  color: number
  d: number
  /** İliştirilmiş güç topu. Patlatılırsa devreye girer. */
  power?: PowerUp
  /** Güç bu ana kadar vurulmazsa top normale döner (chain saati, sn). */
  powerExpiresAt?: number
  /**
   * Hits left on an ice (1) or stone (2) lock. A locked marble never
   * matches; a shot into it or a pop right next to it takes one hit off.
   */
  lock?: number
  /** A stone lock that has taken one hit (drawn cracked rather than as ice). */
  wasStone?: boolean
  /** Colour-changing marble (changes colour every few seconds). */
  chameleon?: boolean
  /** Rare golden marble: popping it strikes every marble of its colour. */
  golden?: boolean
  /** Render only: `d` one simulation tick ago (interpolation). Never read by the rules. */
  pd?: number
}

/** Per-level rules the chain itself runs. All optional. */
export interface ChainOptions {
  /** Waves: the chain surges forward, then rolls back. */
  tide?: boolean
  /** Seeded random source for gameplay (replayable). Defaults to Math.random. */
  rng?: Rng
  /** Colours chameleon marbles cycle through. */
  palette?: readonly number[]
  /** First marble id; several chains on one board need distinct ids. */
  firstId?: number
}

/** Birbirine temas eden, birlikte hareket eden ardışık top grubu. */
export interface Segment {
  /** Önden arkaya sıralı: balls[0] en öndeki (en büyük `d`). */
  balls: Ball[]
  speed: number
  /** Patlama sonrası boşluğu kapatmak için geriye kayıyor mu? */
  retreating: boolean
}

export interface HitResult {
  segIndex: number
  ballIndex: number
  /** Merminin çarptığı topun önüne mi arkasına mı gireceği. */
  side: 'front' | 'back'
  /** Track index when several chains share the board (see ChainSet). */
  track?: number
}

/** What the shooter needs from the board: one chain or several. */
export interface ShotTarget {
  /** `skip`: marbles the shot passes through (hero powers: pounce, lock-on). */
  hitTest(p: Vec2, radius: number, skip?: (b: Ball) => boolean): HitResult | null
  insert(hit: HitResult, color: number): Ball | null
  /** Screen position of a marble (after `insert`, even if it popped). */
  pointOf(ball: Ball): Vec2
  /** Distance from a point to the nearest track. */
  trackDistance(p: Vec2): number
  nearestBallDistance(p: Vec2): number
  activeColors(): number[]
}

export interface MatchEvent {
  balls: Ball[]
  /** 1 = normal patlama, 2+ = zincirleme combo. */
  combo: number
  at: Vec2
}

export interface ChainEvents {
  onMatch?(e: MatchEvent): void
  /** Bir güç topu patlatıldı. Bomba çekirdekte işlenir; diğerleri sahnede. */
  onPower?(power: PowerUp, at: Vec2): void
  /** Bomba yarıçapındaki topları yok etti. */
  onBomb?(balls: Ball[], at: Vec2): void
  /** Lightning removed every visible marble of one colour. */
  onLightning?(balls: Ball[], at: Vec2): void
  /** The golden marble was popped (lightning on its colour follows). */
  onGolden?(ball: Ball, at: Vec2): void
  /** A locked marble took a hit; `ball.lock` is what is left (0 = free). */
  onCrack?(ball: Ball, at: Vec2): void
  onSpawn?(ball: Ball): void
  onInsert?(ball: Ball, matched: boolean): void
  onLose?(): void
  onClear?(): void
}

const EPSILON = 0.001

export class Chain implements ShotTarget {
  /** Önden arkaya sıralı: segments[0] sona en yakın olan. */
  readonly segments: Segment[] = []

  private nextId = 1
  private time = 0
  private lastMatchTime = Number.NEGATIVE_INFINITY
  private combo = 0
  private lost = false
  private cleared = false

  /** Patlama sonrası geri savrulma: kalan mesafe (px). */
  private knockbackRemaining = 0
  /** Geri savrulmadan sonra zincirin durduğu süre (sn). */
  private pauseRemaining = 0
  /** Yavaşlatma ve geri gitme güçlerinin bitiş zamanları. */
  private slowUntil = 0
  private reverseUntil = 0
  /** Beslemesi kesildi mi (Zuma çubuğu doldu)? */
  private feeding = true
  /** Boss surge: the chain marches faster until then (chain clock). */
  private surgeUntil = 0
  private nextRecolor = 0
  private readonly rng: Rng
  /**
   * Hero powers (slowdown, dam, sandstorm): multiplies the march. Set by the
   * host every tick from `marchFactorAt` (src/core/powers).
   */
  marchScale = 1

  constructor(
    private readonly path: PathGeometry,
    private readonly events: ChainEvents = {},
    private readonly cfg: GameConfig = DEFAULT_CONFIG,
    private readonly opts: ChainOptions = {},
  ) {
    this.rng = opts.rng ?? Math.random
    this.nextId = opts.firstId ?? 1
    this.nextRecolor = RULES.chameleonEvery
  }

  /** Chain clock (seconds of unpaused play). */
  get clock(): number {
    return this.time
  }

  /** Screen position of a marble on this chain's track. */
  pointOf(ball: Ball): Vec2 {
    return this.path.pointAt(ball.d)
  }

  /** Distance from a point to this chain's track (Infinity if unknown). */
  trackDistance(p: Vec2): number {
    return this.path.distanceTo ? this.path.distanceTo(p, 6) : Number.POSITIVE_INFINITY
  }

  /** Whether the tide is rolling the chain back right now. */
  get isEbbing(): boolean {
    if (!this.opts.tide) return false
    const cycle = RULES.tideSurgeSeconds + RULES.tideBackSeconds
    return this.time % cycle >= RULES.tideSurgeSeconds
  }

  /** Boss attack: the chain marches faster for `seconds`. */
  surge(seconds: number): void {
    this.surgeUntil = Math.max(this.surgeUntil, this.time + seconds)
  }

  get isSurging(): boolean {
    return this.time < this.surgeUntil
  }

  /**
   * Boss attack: turns up to `count` visible free marbles to stone.
   * Returns the marbles hit (for the effect).
   */
  petrify(count: number): Ball[] {
    const free: Ball[] = []
    for (const seg of this.segments) for (const b of seg.balls) if (b.d >= 0 && !b.lock && !b.power) free.push(b)
    const out: Ball[] = []
    for (let i = 0; i < count && free.length > 0; i++) {
      const b = free.splice(pick(this.rng, free.length), 1)[0]
      b.lock = 2
      out.push(b)
    }
    return out
  }

  /**
   * Boss defeated: every marble on the track shatters and nothing more
   * comes out of the hole. Returns the marbles that were visible.
   */
  shatter(): Ball[] {
    this.feeding = false
    const removed = this.removeBalls(() => true)
    return removed.filter((b) => b.d >= 0)
  }

  get isLost(): boolean {
    return this.lost
  }

  get isCleared(): boolean {
    return this.cleared
  }

  get ballCount(): number {
    let n = 0
    for (const seg of this.segments) n += seg.balls.length
    return n
  }

  /** Öndeki topun yolu ne kadar tamamladığı (0..1). Tehlike çubuğu için. */
  get progress(): number {
    const leader = this.segments[0]?.balls[0]
    return leader ? Math.min(Math.max(leader.d / this.path.length, 0), 1) : 0
  }

  /**
   * Zincirin arkasına yeni top ekler.
   *
   * Yeni toplar NEGATİF `d` alabilir: yolun başlangıcından önce, yani "deliğin
   * içinde" beklerler ve zincir yürüdükçe ortaya çıkarlar. Gerçek Zuma da böyle
   * çalışır. Yer açılmasını beklemek zinciri asla yoğunlaştıramazdı.
   */
  spawn(color: number, extra: Pick<Ball, 'lock' | 'chameleon' | 'golden'> = {}): boolean {
    if (this.lost) return false

    const last = this.segments[this.segments.length - 1]
    if (!last) {
      const ball: Ball = { id: this.nextId++, color, d: 0, ...extra }
      this.segments.push({ balls: [ball], speed: 0, retreating: false })
      this.events.onSpawn?.(ball)
      return true
    }

    const backD = last.balls[last.balls.length - 1].d
    const ball: Ball = { id: this.nextId++, color, d: backD - this.cfg.spacing, ...extra }
    last.balls.push(ball)
    this.events.onSpawn?.(ball)
    return true
  }

  /**
   * Seviye başlarken zincirin bir kısmını hazır olarak yola çıkarır.
   *
   * Sıfırdan başlatınca ilk yarım dakika neredeyse boş geçiyor: ekranda birkaç
   * top olduğu için atış yapacak hedef yok ve üçlü patlatınca o renk ekrandan
   * tamamen kalkabiliyor. Zuma da bölümlere kısmen dolu zincirle başlar.
   */
  preFill(count: number): void {
    const seg = this.segments[0]
    if (!seg) return
    this.shift(seg, Math.min(count * this.cfg.spacing, this.path.length * 0.45))
  }

  update(dt: number): void {
    if (this.lost || this.cleared) return
    this.time += dt
    this.expirePowers()
    this.recolor()

    if (this.segments.length === 0) return

    // 1) Boşlukları ÖNDEKİ parçayı geri çekerek kapat.
    //
    //    Arkadaki parçayı öne yürütmek yanlıştı: zincir patlamadan sonra da
    //    deliğe doğru ilerlemeye devam ediyordu. Doğrusu bunun tersi —
    //    deliğe yakın olan parça geriye kayar, zincir delikten uzaklaşır.
    //    Arkadan öne doğru tara ki zincirleme geri çekilmeler aynı karede
    //    birbirine aktarılsın.
    for (let i = this.segments.length - 1; i >= 1; i--) {
      const behind = this.segments[i]
      const front = this.segments[i - 1]

      // Öndeki parçanın son topu, arkadakinin ilk topundan tam bir top boyu
      // ileride olmalı.
      const target = behind.balls[0].d + this.cfg.spacing
      const gap = front.balls[front.balls.length - 1].d - target

      if (gap <= 0) {
        front.speed = 0
        front.retreating = false
        continue
      }

      front.retreating = true
      front.speed = -this.cfg.pullbackSpeed
      this.shift(front, -Math.min(gap, this.cfg.pullbackSpeed * dt))
    }

    // 2) Zincirin bütününü etkileyen hareket.
    //
    //    Öncelik sırası: geri savrulma → duraklama → "geri" gücü → yürüyüş.
    //    Zuma'da patlamanın ödülü bu: zincir savrulur, durur, sonra devam eder.
    const lead = this.segments[0]

    if (this.knockbackRemaining > 0) {
      const step = Math.min(this.knockbackRemaining, this.cfg.knockbackSpeed * dt)
      this.shiftAll(-step)
      this.knockbackRemaining -= step
    } else if (this.pauseRemaining > 0) {
      this.pauseRemaining -= dt
    } else if (this.time < this.reverseUntil) {
      this.shiftAll(-this.cfg.marchSpeed * POWER_CONFIG.backwardsSpeedFactor * dt)
    } else if (this.isEbbing) {
      // Tide rolling back: the whole chain drifts away from the hole.
      this.shiftAll(-this.cfg.marchSpeed * RULES.tideBack * dt)
    } else if (!lead.retreating) {
      let factor = (this.time < this.slowUntil ? POWER_CONFIG.slowFactor : 1) * this.marchScale
      if (this.opts.tide) factor *= RULES.tideSurge
      if (this.time < this.surgeUntil) factor *= RULES.bossSurge
      this.shift(lead, this.cfg.marchSpeed * factor * dt)
      lead.speed = this.cfg.marchSpeed * factor
    }

    // 3) Temas eden segmentleri birleştir. Birleşme yeni bir patlama
    //    tetikleyebilir (combo), o da segment listesini değiştirir — bu yüzden
    //    her birleşmeden sonra baştan tara.
    let merged = true
    while (merged) {
      merged = false
      for (let i = 1; i < this.segments.length; i++) {
        const front = this.segments[i - 1]
        const behind = this.segments[i]
        const target = behind.balls[0].d + this.cfg.spacing
        if (front.balls[front.balls.length - 1].d <= target + EPSILON) {
          this.merge(i - 1, i)
          merged = true
          break
        }
      }
    }

    // 4) Bitiş koşulu.
    const leader = this.segments[0]?.balls[0]
    if (leader && leader.d >= this.path.length) {
      this.lost = true
      this.events.onLose?.()
    }
  }

  /**
   * Kaybedilen bölümü yeniden oynanır kılar — ödüllü reklamla "devam et".
   *
   * Zinciri geriye iter ve kısa bir duraklama verir: bunlar olmadan oyuncu
   * reklamı izleyip yarım saniye sonra aynı yerde tekrar kaybederdi.
   */
  revive(distance: number, pauseSeconds: number): void {
    if (!this.lost) return

    this.lost = false
    this.knockbackRemaining = 0
    this.shiftAll(-distance)
    this.pauseRemaining = Math.max(this.pauseRemaining, pauseSeconds)
  }

  /** Görünür rastgele bir topa güç iliştirir. Uygun top yoksa false döner. */
  attachPower(power: PowerUp): boolean {
    const candidates: Ball[] = []
    for (const seg of this.segments) {
      for (const ball of seg.balls) {
        if (ball.d >= 0 && !ball.power) candidates.push(ball)
      }
    }
    if (candidates.length === 0) return false

    const ball = candidates[pick(this.rng, candidates.length)]
    ball.power = power
    ball.powerExpiresAt = this.time + POWER_CONFIG.ttl
    return true
  }

  /**
   * Hero powers: removes the visible marbles with these ids (no score, no
   * match events; the host scores them). The gap closes as after any pop,
   * so the halves may meet and chain-react. Returns the removed marbles.
   */
  removeIds(ids: readonly number[]): Ball[] {
    if (ids.length === 0) return []
    const set = new Set(ids)
    return this.removeBalls((b) => b.d >= 0 && set.has(b.id))
  }

  /** Hero powers: shoves the chain `distance` px back and holds it still. */
  pushBack(distance: number, pauseSeconds: number): void {
    if (distance > 0) this.knockbackRemaining += distance
    this.pauseRemaining = Math.max(this.pauseRemaining, pauseSeconds)
  }

  /**
   * Zuma çubuğu doldu: artık yeni top gelmiyor. Kuyrukta bekleyen (henüz
   * yola çıkmamış) toplar silinir, oyuncu sadece ekrandakileri temizler.
   */
  stopFeeding(): void {
    if (!this.feeding) return
    this.feeding = false
    this.removeBalls((b) => b.d < 0)
  }

  get isFeeding(): boolean {
    return this.feeding
  }

  /** Zincir şu an duraklamış veya geri gidiyor mu? (HUD ipucu için) */
  get isRecoiling(): boolean {
    return this.knockbackRemaining > 0 || this.pauseRemaining > 0 || this.time < this.reverseUntil
  }

  get isSlowed(): boolean {
    return this.time < this.slowUntil
  }

  /** Öndeki topun kafatasına olan uzaklığı (px) — bölüm sonu bonusu için. */
  get distanceToEnd(): number {
    const leader = this.segments[0]?.balls[0]
    return leader ? Math.max(this.path.length - leader.d, 0) : this.path.length
  }

  /** Tüm toplar temizlendiyse bölüm kazanılır. */
  markCleared(): void {
    if (this.lost || this.cleared) return
    if (this.segments.length > 0) return
    this.cleared = true
    this.events.onClear?.()
  }

  /**
   * Mermi çarpışma testi. Zincirdeki top sayısı birkaç yüzü geçmediği için
   * doğrusal tarama yeterli ve fizik motorundan çok daha ucuz/deterministik.
   */
  hitTest(p: Vec2, radius: number, skip?: (b: Ball) => boolean): HitResult | null {
    const reach = radius + this.cfg.ballRadius
    const limit = reach * reach
    let best: HitResult | null = null
    let bestDist = Number.POSITIVE_INFINITY

    for (let s = 0; s < this.segments.length; s++) {
      const balls = this.segments[s].balls
      for (let i = 0; i < balls.length; i++) {
        // Henüz delikten çıkmamış toplar vurulamaz.
        if (balls[i].d < 0) continue
        if (skip?.(balls[i])) continue

        const pos = this.path.pointAt(balls[i].d)
        const dx = p.x - pos.x
        const dy = p.y - pos.y
        const dist = dx * dx + dy * dy
        if (dist >= limit || dist >= bestDist) continue

        const t = this.path.tangentAt(balls[i].d)
        best = { segIndex: s, ballIndex: i, side: dx * t.x + dy * t.y > 0 ? 'front' : 'back' }
        bestDist = dist
      }
    }
    return best
  }

  /**
   * Mermiyi zincire yerleştirir ve eşleşme kontrolü yapar.
   * Yer açmak için önündeki toplar ileri kaydırılır — kötü atışın bedeli budur.
   */
  insert(hit: HitResult, color: number): Ball | null {
    const seg = this.segments[hit.segIndex]
    if (!seg) return null

    const k = hit.side === 'front' ? hit.ballIndex : hit.ballIndex + 1
    const struck = seg.balls[hit.ballIndex]

    for (let i = 0; i < k; i++) seg.balls[i].d += this.cfg.spacing

    const d = k > 0 ? seg.balls[k - 1].d - this.cfg.spacing : seg.balls[0].d + this.cfg.spacing
    const ball: Ball = { id: this.nextId++, color, d }
    seg.balls.splice(k, 0, ball)

    let matched = this.resolveMatch(hit.segIndex, k)
    // A shot into a locked marble takes one hit off its lock.
    if (struck?.lock && this.crack(struck)) matched = this.matchAt(struck) || matched
    this.events.onInsert?.(ball, matched)
    return ball
  }

  /** Bir noktanın en yakın GÖRÜNÜR topa uzaklığı. Boşluk tespitinde kullanılır. */
  nearestBallDistance(p: Vec2): number {
    let best = Number.POSITIVE_INFINITY
    for (const seg of this.segments) {
      for (const ball of seg.balls) {
        if (ball.d < 0) continue
        const pos = this.path.pointAt(ball.d)
        const dx = p.x - pos.x
        const dy = p.y - pos.y
        const dist = Math.sqrt(dx * dx + dy * dy)
        if (dist < best) best = dist
      }
    }
    return best
  }

  /**
   * Verilen topun kendisi ve `radius` kadar komşusunun kimlikleri.
   * Araya girme dalgası animasyonu için kullanılır.
   */
  neighborIds(ballId: number, radius: number): number[] {
    for (const seg of this.segments) {
      const index = seg.balls.findIndex((b) => b.id === ballId)
      if (index < 0) continue

      const ids = [ballId]
      for (let r = 1; r <= radius; r++) {
        if (seg.balls[index - r]) ids.push(seg.balls[index - r].id)
        if (seg.balls[index + r]) ids.push(seg.balls[index + r].id)
      }
      return ids
    }
    return []
  }

  /**
   * Ekranda GÖRÜNEN topların renkleri — atıcının işe yaramaz renk vermemesi için.
   *
   * Kuyrukta bekleyen (d < 0) topları saymak, oyuncuya hiçbir yere atamayacağı
   * bir renk vermek demekti; oyunun başında neredeyse her atış boşa gidiyordu.
   */
  activeColors(): number[] {
    const set = new Set<number>()
    for (const seg of this.segments) {
      for (const b of seg.balls) {
        if (b.d >= 0) set.add(b.color)
      }
    }
    return [...set]
  }

  /**
   * Render katmanı için: görünür her topu ekran konumuyla birlikte gezer.
   * Negatif `d`'li (henüz delikten çıkmamış) toplar atlanır.
   */
  forEachBall(fn: (ball: Ball, pos: Vec2, segIndex: number, index: number) => void): void {
    for (let s = 0; s < this.segments.length; s++) {
      const balls = this.segments[s].balls
      for (let i = 0; i < balls.length; i++) {
        if (balls[i].d < 0) continue
        fn(balls[i], this.path.pointAt(balls[i].d), s, i)
      }
    }
  }

  // --- iç işler ---

  private shift(seg: Segment, delta: number): void {
    for (const ball of seg.balls) ball.d += delta
  }

  private merge(frontIdx: number, backIdx: number): void {
    const front = this.segments[frontIdx]
    const behind = this.segments[backIdx]

    // Öndeki parçayı tam temas edecek şekilde oturt.
    const target = behind.balls[0].d + this.cfg.spacing
    this.shift(front, target - front.balls[front.balls.length - 1].d)

    const junction = front.balls.length
    front.balls.push(...behind.balls)
    front.retreating = false
    this.segments.splice(backIdx, 1)

    // Birleşme noktasında yeni bir eşleşme doğmuş olabilir — combo kaynağı.
    this.resolveMatch(frontIdx, junction)
  }

  /**
   * `index` etrafındaki aynı renkli diziyi bulur, minMatch'i geçiyorsa patlatır.
   * Patlama segmenti ikiye böler; öndeki parça boşluğu kapatmak için geri
   * çekilir ve temas edince yeni bir eşleşme doğurabilir → zincirleme combo.
   */
  private resolveMatch(segIndex: number, index: number): boolean {
    const seg = this.segments[segIndex]
    if (!seg) return false

    const balls = seg.balls
    if (!balls[index] || balls[index].lock) return false
    const color = balls[index].color

    // Locked marbles never join a run: they wall it off.
    let lo = index
    let hi = index
    while (lo - 1 >= 0 && balls[lo - 1].color === color && !balls[lo - 1].lock) lo--
    while (hi + 1 < balls.length && balls[hi + 1].color === color && !balls[hi + 1].lock) hi++

    if (hi - lo + 1 < this.cfg.minMatch) return false
    const neighbours = [balls[lo - 1], balls[hi + 1]].filter((b): b is Ball => !!b && !!b.lock)

    const removed = balls.slice(lo, hi + 1)
    const frontPart = balls.slice(0, lo)
    const backPart = balls.slice(hi + 1)

    const replacement: Segment[] = []
    if (frontPart.length) replacement.push({ balls: frontPart, speed: 0, retreating: false })
    if (backPart.length) replacement.push({ balls: backPart, speed: 0, retreating: false })
    this.segments.splice(segIndex, 1, ...replacement)

    this.combo = this.time - this.lastMatchTime <= this.cfg.comboWindow ? this.combo + 1 : 1
    this.lastMatchTime = this.time

    const mid = removed[Math.floor(removed.length / 2)]
    const at = this.path.pointAt(mid.d)

    // Geri savrulma combo ile birlikte güçlenir; duraklama da öyle.
    this.knockbackRemaining += this.cfg.knockbackPerCombo * this.combo
    this.pauseRemaining = Math.max(this.pauseRemaining, BALANCE.pausePerCombo * this.combo)

    this.events.onMatch?.({ balls: removed, combo: this.combo, at })

    // Patlayan topların üzerindeki güçler. Bomba burada işlenir çünkü
    // zinciri değiştirir; diğerleri sahnenin sorumluluğunda.
    for (const ball of removed) {
      if (!ball.power) continue
      const where = this.path.pointAt(ball.d)
      this.events.onPower?.(ball.power, where)
      if (ball.power === 'bomb') this.detonate(ball.d, where)
      else if (ball.power === 'lightning') this.zap(ball.color, where)
      else if (ball.power === 'slow') this.slowUntil = this.time + POWER_CONFIG.slowSeconds
      else if (ball.power === 'backwards') {
        this.reverseUntil = this.time + POWER_CONFIG.backwardsSeconds
      }
    }

    // The golden marble: a lightning strike on its colour.
    const golden = removed.find((b) => b.golden)
    if (golden) {
      const where = this.path.pointAt(golden.d)
      this.events.onGolden?.(golden, where)
      this.zap(golden.color, where)
    }

    // A pop next to a locked marble cracks it; a freed marble may now
    // complete a run of its own colour (a chain reaction).
    for (const b of neighbours) if (this.crack(b)) this.matchAt(b)

    return true
  }

  /** Takes one hit off a lock. Returns true when the marble is now free. */
  private crack(ball: Ball): boolean {
    if (!ball.lock) return false
    if (ball.lock >= 2) ball.wasStone = true
    ball.lock--
    this.events.onCrack?.(ball, this.path.pointAt(ball.d))
    if (ball.lock > 0) return false
    delete ball.lock
    return true
  }

  /** Runs the match check at a marble wherever it now sits. */
  private matchAt(ball: Ball): boolean {
    for (let s = 0; s < this.segments.length; s++) {
      const i = this.segments[s].balls.indexOf(ball)
      if (i >= 0) return this.resolveMatch(s, i)
    }
    return false
  }

  /** Chameleon marbles take a new colour every few seconds. */
  private recolor(): void {
    const palette = this.opts.palette
    if (!palette || palette.length < 2 || this.time < this.nextRecolor) return
    this.nextRecolor = this.time + RULES.chameleonEvery
    for (const seg of this.segments) {
      for (const b of seg.balls) {
        if (!b.chameleon || b.lock || b.golden) continue
        const others = palette.filter((c) => c !== b.color)
        b.color = others[pick(this.rng, others.length)]
      }
    }
  }

  /** Zincirin tamamını kaydırır; öndeki top yolun başından geriye taşmasın. */
  private shiftAll(delta: number): void {
    for (const seg of this.segments) this.shift(seg, delta)

    const leader = this.segments[0]?.balls[0]
    if (leader && leader.d < 0) {
      for (const seg of this.segments) this.shift(seg, -leader.d)
    }
  }

  /** Süresi dolan güçleri topların üzerinden kaldırır. */
  private expirePowers(): void {
    for (const seg of this.segments) {
      for (const ball of seg.balls) {
        if (ball.power && ball.powerExpiresAt !== undefined && this.time > ball.powerExpiresAt) {
          delete ball.power
          delete ball.powerExpiresAt
        }
      }
    }
  }

  /** Lightning: removes every marble of `color` already out of the hole. */
  private zap(color: number, at: Vec2): void {
    const removed = this.removeBalls((b) => b.color === color && b.d >= 0)
    if (removed.length === 0) return
    this.knockbackRemaining += this.cfg.knockbackPerCombo * 2
    this.pauseRemaining = Math.max(this.pauseRemaining, BALANCE.pausePerCombo * 2)
    this.events.onLightning?.(removed, at)
  }

  /** Bomba: verilen mesafenin çevresindeki her rengi yok eder. */
  private detonate(centerD: number, at: Vec2): void {
    const radius = this.cfg.bombRadius
    const removed = this.removeBalls((b) => Math.abs(b.d - centerD) <= radius)
    if (removed.length === 0) return

    this.knockbackRemaining += this.cfg.knockbackPerCombo * 2
    this.pauseRemaining = Math.max(this.pauseRemaining, BALANCE.pausePerCombo * 2)
    this.events.onBomb?.(removed, at)
  }

  /**
   * Koşulu sağlayan topları siler ve kalanları bitişikliğe göre yeni
   * segmentlere böler. Bomba ve besleme kesme bunu kullanır.
   */
  private removeBalls(predicate: (b: Ball) => boolean): Ball[] {
    const removed: Ball[] = []
    const rebuilt: Segment[] = []

    for (const seg of this.segments) {
      let run: Ball[] = []
      for (const ball of seg.balls) {
        if (predicate(ball)) {
          removed.push(ball)
          if (run.length) rebuilt.push({ balls: run, speed: 0, retreating: false })
          run = []
        } else {
          run.push(ball)
        }
      }
      if (run.length) rebuilt.push({ balls: run, speed: 0, retreating: false })
    }

    this.segments.splice(0, this.segments.length, ...rebuilt)
    return removed
  }
}
