/**
 * TRY ON: the hero casts its power on the sample chain every few seconds,
 * with the same visuals as in play (powerFx), scaled to the little stage.
 * Purely a show: nothing here is game logic.
 */
import Phaser from 'phaser'
import type { Vec2 } from '../core'
import type { PowerId, ShotMod } from '../core/powers'
import { shopT } from '../i18n/shop'
import { POWER_COLOR, PowerFx, type HeroRef } from './powerFx'

export interface DemoStage {
  scene: Phaser.Scene
  layer: Phaser.GameObjects.Container
  /** Stage rectangle. */
  x: number
  y: number
  w: number
  h: number
  hero: Phaser.GameObjects.Image
  /** Mouth marble (its position is the mouth). */
  loaded: Phaser.GameObjects.Image
  /** Sample chain marbles, back to front (the last is nearest the "skull"). */
  chain: Phaser.GameObjects.Image[]
  /** Shoves the sample chain back by a fraction of the stage (Roar, Judgement). */
  nudge(by: number): void
  /** Points the hero at a stage point for the cast. */
  aim(p: Vec2): void
  reduced: boolean
}

const SHOT_MOD: Partial<Record<PowerId, ShotMod>> = {
  wildcard: 'wild',
  venom: 'venom',
  bombMarble: 'bomb',
  pounce: 'pierce',
  doubleShot: 'double',
  lockOn: 'lock',
  fireShot: 'fire',
}

/** Starts the loop; it stops by itself when the stage layer is destroyed. */
export function startPowerDemo(stage: DemoStage, id: PowerId, everyMs = 3600): void {
  const { scene, layer } = stage
  const m = stage.chain[0]?.displayWidth ?? 30
  const vis = new PowerFx(scene, null, m, stage.reduced, layer)
  const hero: HeroRef = {
    get x() {
      return stage.hero.x
    },
    get y() {
      return stage.hero.y
    },
    body: stage.hero,
    mouth: () => ({ x: stage.loaded.x, y: stage.loaded.y }),
    color: POWER_COLOR[id],
  }
  const pos = (img: Phaser.GameObjects.Image): Vec2 => ({ x: img.x, y: img.y })
  const front = (n: number): Phaser.GameObjects.Image[] => [...stage.chain].sort((a, b) => b.x - a.x).slice(0, n)
  /** "Pop": the marble flashes away and rolls back in a moment later. */
  const pop = (img: Phaser.GameObjects.Image, delay = 0): void => {
    scene.time.delayedCall(delay, () => {
      if (!img.active) return
      vis.popStyle(id, pos(img), 0xffffff)
      scene.tweens.add({ targets: img, alpha: 0, duration: 120, yoyo: true, hold: 900 })
    })
  }

  const cast = (): void => {
    if (!layer.active) return
    const target = front(3)[2] ?? stage.chain[0]
    if (target) stage.aim(pos(target))
    vis.heroCast(hero, id)
    vis.shout(`${shopT(`power_${id}`).toUpperCase()}!`, POWER_COLOR[id], stage.x + stage.w / 2, stage.y + stage.h * 0.18, Math.min(34, stage.h * 0.09))
    const ms = 1800
    const mod = SHOT_MOD[id]
    if (mod) {
      // A powered shot flies from the mouth to the target and lands.
      const from = hero.mouth()
      const to = target ? pos(target) : { x: stage.x + stage.w / 2, y: stage.y }
      const dirs: Vec2[] = mod === 'double' ? [{ x: -m * 1.4, y: 0 }, { x: m * 1.4, y: 0 }] : [{ x: 0, y: 0 }]
      for (const off of dirs) {
        const ball = scene.add.image(from.x, from.y, stage.loaded.texture.key).setDisplaySize(m, m)
        layer.add(ball)
        const extras: Phaser.GameObjects.GameObject[] = []
        const paint =
          mod === 'lock'
            ? vis.reticle(ball, extras, () => (target?.active ? pos(target) : null))
            : vis.decorate(mod, ball, extras)
        const st = { t: 0 }
        scene.tweens.add({
          targets: st,
          t: 1,
          duration: 420,
          onUpdate: () => {
            const x = from.x + (to.x + off.x - from.x) * st.t
            const y = from.y + (to.y - from.y) * st.t - (mod === 'lock' ? Math.sin(st.t * Math.PI) * m * 3 : 0)
            ball.setPosition(x, y)
            paint?.(x, y)
            if (mod === 'pierce' && st.t > 0.85 && !ball.getData('clawed')) {
              ball.setData('clawed', true)
              vis.pierce(x, y)
            }
          },
          onComplete: () => {
            const at = pos(ball)
            ball.destroy()
            for (const e of extras) e.destroy()
            if (mod === 'bomb') vis.explosion(at)
            else if (mod === 'fire') vis.fireBurst(at)
            else if (mod === 'venom') vis.venomSplash(at)
            if (target) pop(target)
            if (mod === 'bomb' || mod === 'fire' || mod === 'venom') {
              const i = stage.chain.indexOf(target as Phaser.GameObjects.Image)
              for (const j of [i - 1, i + 1]) if (stage.chain[j]) pop(stage.chain[j], 60)
            }
          },
        })
      }
      return
    }
    switch (id) {
      case 'colorPick':
      case 'riddle':
        vis.colorBeam(hero, target ? pos(target) : undefined, 0xffffff)
        break
      case 'slowdown':
        vis.slowdown(hero, ms)
        break
      case 'rapidFire':
        vis.rapidFire(hero, ms)
        break
      case 'foresight': {
        vis.foresight(hero)
        stage.chain.slice(0, 3).forEach((src, i) => {
          const img = scene.add.image(hero.x + m * (1.6 + i * 0.9), hero.y - m * (1.2 - i * 0.5), src.texture.key).setDisplaySize(m * (0.8 - i * 0.1), m * (0.8 - i * 0.1)).setAlpha(0)
          layer.add(img)
          scene.tweens.add({ targets: img, alpha: 1, duration: 200, delay: i * 120, hold: 1600, yoyo: true, onComplete: () => img.destroy() })
        })
        break
      }
      case 'stash':
        vis.stash(hero.mouth(), { x: hero.x - m * 2.6, y: hero.y + m * 0.6 }, 0xffffff)
        break
      case 'pickpocket':
        vis.pickpocket(hero, ms)
        for (let i = 0; i < 3; i++) {
          const c = { x: stage.x + stage.w * (0.2 + i * 0.3), y: stage.y + stage.h * 0.45 }
          scene.time.delayedCall(i * 140, () => layer.active && vis.coinGrab(c, hero))
        }
        break
      case 'dam': {
        const f = front(1)[0]
        if (f) vis.dam([{ at: { x: f.x + m, y: f.y }, angle: 0 }], ms)
        break
      }
      case 'bankShot': {
        const g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD)
        layer.add(g)
        g.lineStyle(6, 0x3fb8ff, 0.3).strokeRect(stage.x + 3, stage.y + 3, stage.w - 6, stage.h - 6)
        g.lineStyle(2, 0xd9f6ff, 0.9).strokeRect(stage.x + 3, stage.y + 3, stage.w - 6, stage.h - 6)
        const a = hero.mouth()
        const b = { x: stage.x + stage.w - 4, y: stage.y + stage.h * 0.35 }
        const c = { x: stage.x + stage.w * 0.55, y: stage.y + 4 }
        g.lineStyle(2.5, 0xd9f6ff, 0.9).lineBetween(a.x, a.y, b.x, b.y).lineBetween(b.x, b.y, c.x, c.y)
        scene.tweens.add({ targets: g, alpha: 0, delay: ms - 400, duration: 400, onComplete: () => g.destroy() })
        break
      }
      case 'chomp': {
        const f = front(1)[0]
        if (f) vis.chomp(pos(f), 0)
        front(4).forEach((img) => pop(img, 330))
        break
      }
      case 'roar':
        vis.roar(hero)
        stage.nudge(-0.12)
        break
      case 'judgement':
        vis.judgement(hero, stage.w, stage.h)
        stage.nudge(-0.25)
        break
      case 'colorPurge': {
        const picked = stage.chain.filter((_, i) => i % 3 === 0)
        vis.colorPurge(hero, picked.map(pos), 0xf6b8ff)
        picked.forEach((img, i) => pop(img, i * 45))
        break
      }
      case 'foxFire':
        front(5)
          .filter((_, i) => i % 2 === 0)
          .forEach((img, i) => {
            vis.wisp(hero, pos(img), 380 + i * 200, i)
            pop(img, 380 + i * 200)
          })
        break
      case 'fireBreath': {
        const to = target ? pos(target) : { x: hero.x, y: stage.y }
        const from = hero.mouth()
        vis.fireBreath(from, Math.atan2(to.y - from.y, to.x - from.x), Math.hypot(to.x - from.x, to.y - from.y) * 1.2, 800)
        front(5).forEach((img, i) => pop(img, 150 + i * 60))
        break
      }
      case 'sandstorm': {
        const set = front(6)
        vis.recolor(set.map(pos), 0xf5d90a)
        const key = stage.chain[3]?.texture.key ?? stage.chain[0].texture.key
        for (const img of set) {
          const old = img.texture.key
          img.setTexture(key)
          scene.time.delayedCall(ms, () => img.active && img.setTexture(old))
        }
        break
      }
    }
  }

  scene.time.delayedCall(900, cast)
  const ev = scene.time.addEvent({ delay: everyMs, loop: true, callback: cast })
  layer.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove())
}
