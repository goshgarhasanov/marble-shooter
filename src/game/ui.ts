/**
 * Shared UI kit for every scene: palette, fonts, panel/badge textures,
 * scene transitions, staggered entrances, count-ups, buttons, sliders,
 * toggles and the language picker.
 *
 * Use these instead of hand-built widgets so screens share one look and the
 * accessibility fixes (tap target sizes, readable disabled states, reduced
 * motion) apply everywhere. Sizes are device px; multiply design sizes by
 * `layout.ui` (src/game/layout.ts). Visual direction: docs/research/premium-look-and-feel.md.
 */
import Phaser from 'phaser'
import { Audio } from '../audio'
import { TEX } from './textures'
import { RS } from './dpr'
import { paintPlaque, plaqueCanvasSize } from './egyptPaint'
import { paintGildedPanel, toneOfAccent } from './gildedPaint'

/** Carved display face shared with the title screen (egyptMenu.ANCIENT_FONT). */
const ANCIENT_FONT = '"Cinzel Decorative", "Trajan Pro", Georgia, serif'

/** Body text font stack (the carved display face is `ANCIENT_FONT`). */
export const FONT = 'Trebuchet MS, Segoe UI, Verdana, sans-serif'

/** UI colours (numbers for Phaser fills, strings for text). */
export const PALETTE = {
  gold: '#f5d90a',
  goldInt: 0xf5d90a,
  text: '#eef2f8',
  dim: '#8b97ad',
  red: '#e5484d',
  green: '#30a46c',

  // --- UI surfaces ---
  // The old palette was only "gold + pale grey"; slider rails, off buttons
  // and unselected language badges all fell to the same dull grey and
  // vanished on dark floors. The tones below are GRADED: every interactive
  // element has a visible brightness difference between full/empty and
  // selected/unselected.

  /** Empty rail / off switch body: clearly LIGHTER than the floor. */
  surface: '#26324a',
  surfaceInt: 0x26324a,
  /** Raised badge (unselected language, behind value labels). */
  raised: '#2f3d59',
  raisedInt: 0x2f3d59,
  /** Surface edge: draws the border on a dark floor, the element looks "floating". */
  border: '#6a7ea6',
  borderInt: 0x6a7ea6,

  /** Secondary text: the old `dim` was too faint for body text. */
  muted: '#b6c2d9',
  mutedInt: 0xb6c2d9,

  /** On-switch fill. */
  on: '#2fbf71',
  onInt: 0x2fbf71,
  /** Text on an on-switch: DARK reads on green. */
  onText: '#06210f',
  /** Text on the selected gold badge. */
  goldText: '#171203',

  /** Light end of the slider fill, so it looks rounded instead of flat gold. */
  goldLightInt: 0xfff08a,
}

/**
 * True if the OS asks to "reduce motion". Entrances, counters and scene
 * transitions then complete instantly: the animation carries no
 * information, it is only decoration, and can be sacrificed for accessibility.
 */
export function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/**
 * Gilded framed panel texture. Generated in one place so the menu, the HUD
 * and the buttons share one visual language.
 */
export function panelTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  accent: number,
  opts: { radius?: number; alpha?: number } = {},
): void {
  if (scene.textures.exists(key)) return
  const tex = scene.textures.createCanvas(key, Math.round(w), Math.round(h))
  if (!tex) return

  paintGildedPanel(tex.getContext(), Math.round(w), Math.round(h), accent, opts)
  tex.refresh()
}

/**
 * Flat rounded badge texture. For small items like the language picker and
 * value labels, panelTexture's gradient is too heavy.
 */
export function pillTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  opts: { fill?: string; stroke?: string; lineWidth?: number; radius?: number } = {},
): void {
  if (scene.textures.exists(key)) return
  const tex = scene.textures.createCanvas(key, Math.round(w), Math.round(h))
  if (!tex) return

  const ctx = tex.getContext()
  const r = opts.radius ?? Math.round(h / 2)
  const lw = opts.lineWidth ?? 2

  ctx.fillStyle = opts.fill ?? PALETTE.raised
  ctx.beginPath()
  ctx.roundRect(lw, lw, w - lw * 2, h - lw * 2, r)
  ctx.fill()

  if (opts.stroke) {
    ctx.strokeStyle = opts.stroke
    ctx.lineWidth = lw
    ctx.beginPath()
    ctx.roundRect(lw, lw, w - lw * 2, h - lw * 2, r)
    ctx.stroke()
  }

  tex.refresh()
}

/**
 * Scene transition. `scene.start` jumped in a single frame; here the camera
 * fades out briefly and hands over to the new scene.
 *
 * The camera event is NOT trusted: if an effect from a previous transition
 * is still around, Phaser ignores the new fadeOut and
 * 'camerafadeoutcomplete' never fires; the button would be dead on a black
 * screen. A timer works in every case.
 */
export function transitionTo(scene: Phaser.Scene, key: string, data?: object): void {
  const flag = scene as Phaser.Scene & { __leaving?: boolean }
  if (flag.__leaving) return
  flag.__leaving = true

  if (reducedMotion()) {
    scene.scene.start(key, data)
    return
  }

  scene.cameras.main.fadeOut(200, 4, 7, 14)
  scene.time.delayedCall(215, () => scene.scene.start(key, data))
}

/** Soft entrance when a scene opens; the counterpart of `transitionTo`. */
export function fadeInScene(scene: Phaser.Scene): void {
  const flag = scene as Phaser.Scene & { __leaving?: boolean }
  flag.__leaving = false
  if (reducedMotion()) return
  scene.cameras.main.fadeIn(240, 4, 7, 14)
}

/**
 * Brings items in one after another (stagger). Showing all at once "slaps"
 * the screen in one go; a staggered entrance also tells the eye the hierarchy.
 */
export function appear(
  scene: Phaser.Scene,
  targets: ReadonlyArray<{ x: number; y: number; setAlpha(value: number): unknown }>,
  opts: { delay?: number; step?: number; duration?: number; dy?: number } = {},
): void {
  if (reducedMotion()) return

  const step = opts.step ?? 70
  const base = opts.delay ?? 60
  const dy = opts.dy ?? 22

  targets.forEach((target, i) => {
    const toY = target.y
    target.setAlpha(0)
    target.y = toY + dy

    scene.tweens.add({
      targets: target,
      y: toY,
      alpha: 1,
      duration: opts.duration ?? 320,
      delay: base + i * step,
      ease: 'Back.easeOut',
    })
  })
}

/**
 * Counts a number up from 0 to the target, so profile stats feel "earned";
 * with reduced motion it is written directly.
 */
export function countUp(
  scene: Phaser.Scene,
  text: Phaser.GameObjects.Text,
  to: number,
  format: (v: number) => string,
  opts: { duration?: number; delay?: number } = {},
): void {
  if (reducedMotion() || to <= 0) {
    text.setText(format(to))
    return
  }

  const proxy = { v: 0 }
  text.setText(format(0))

  scene.tweens.add({
    targets: proxy,
    v: to,
    duration: opts.duration ?? 900,
    delay: opts.delay ?? 0,
    ease: 'Cubic.easeOut',
    onUpdate: () => text.setText(format(Math.round(proxy.v))),
    onComplete: () => text.setText(format(to)),
  })
}

/** What `makeButton` returns: the container plus label/enable controls. */
export interface ButtonHandle {
  container: Phaser.GameObjects.Container
  setLabel(text: string): void
  setEnabled(value: boolean): void
}

/**
 * Pressable button.
 *
 * INPUT and VISUALS are deliberately on separate objects:
 *  - Input is on a `Zone`. A Zone's hit area is its own width/height, so the
 *    whole surface is clickable and the cursor turns into "pointer"
 *    everywhere, not just at the edge.
 *  - Animation is on the inner container. Scaling a Container with a custom
 *    hit area breaks hit testing in Phaser (the button grew but could not be
 *    clicked), so the object carrying input is never scaled.
 */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onClick: () => void,
  opts: { accent?: number; fontSize?: number } = {},
): ButtonHandle {
  const accent = opts.accent ?? PALETTE.goldInt
  // Gilded plaque, the same object as the main menu buttons: the accent
  // picks the inlaid stone (gold = lapis, green = turquoise, red = carnelian).
  const tone = toneOfAccent(accent)
  const cs = plaqueCanvasSize(w, h)
  const key = `btn_plq_${Math.round(w)}x${Math.round(h)}_${tone}`
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, Math.round(cs.w), Math.round(cs.h))
    if (tex) {
      paintPlaque(tex.getContext(), Math.round(cs.w), Math.round(cs.h), false, tone)
      tex.refresh()
    }
  }

  const bg = scene.add.image(0, 0, key)

  // An edge glow that keeps gently breathing: a static button looks lifeless.
  const glow = scene.add
    .image(0, 0, key)
    .setTint(tone === 'turquoise' || tone === 'malachite' ? 0x7affe0 : 0xffd060)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.04)

  // White flash at the moment of pressing. A scale-down alone stayed under
  // the finger on touch screens; the feedback was not visible.
  const flash = scene.add
    .image(0, 0, key)
    .setTint(0xffffff)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0)

  const fontSize = opts.fontSize ?? 26 * RS
  const text = scene.add
    .text(0, -h * 0.02, label, {
      fontFamily: ANCIENT_FONT,
      fontSize: `${fontSize}px`,
      fontStyle: '900',
      color: '#ffe9a8',
      stroke: '#1a0c02',
      strokeThickness: Math.max(2, fontSize * 0.14),
      shadow: { offsetX: 0, offsetY: fontSize * 0.07, color: 'rgba(0,0,0,0.8)', blur: fontSize * 0.12, fill: true, stroke: true },
      padding: { x: 2, y: 2 },
    })
    .setOrigin(0.5)
  const gold = (): void => {
    const grad = text.context.createLinearGradient(0, 0, 0, text.height)
    grad.addColorStop(0.2, '#fffbe6')
    grad.addColorStop(0.55, '#ffd25a')
    grad.addColorStop(0.85, '#c8801e')
    text.setFill(grad)
  }
  gold()
  // Long labels (translations, narrow side column) must not spill out of
  // the button: shrink to fit instead of clipping at the screen edge.
  // Wrap to two lines first (keeps the font readable), then shrink if needed.
  const fitText = (): void => {
    text.setScale(1)
    const maxW = w * 0.78
    if (text.width > maxW && !text.style.wordWrapWidth) {
      text.setWordWrapWidth(w * 0.76).setAlign('center').setLineSpacing(-4)
    }
    const fit = Math.min(maxW / Math.max(1, text.width), (h * 0.74) / Math.max(1, text.height))
    if (fit < 1) text.setScale(fit)
  }
  fitText()

  const visual = scene.add.container(0, 0, [bg, glow, flash, text])

  const idle = scene.tweens.add({
    targets: glow,
    alpha: 0.12,
    duration: 1500,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
    paused: reducedMotion(),
  })

  // Input layer: never scaled, its hit area covers the whole surface.
  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true })

  const container = scene.add.container(x, y, [visual, zone])

  let enabled = true

  zone.on('pointerover', () => {
    if (!enabled) return
    Audio.get().sfx.uiHover()
    idle.pause()
    scene.tweens.add({ targets: visual, scale: 1.06, duration: 140, ease: 'Back.easeOut' })
    scene.tweens.add({ targets: glow, alpha: 0.45, duration: 140 })
    sparkleBurst(scene, container.x, container.y, w, h, accent)
  })

  zone.on('pointerout', () => {
    scene.tweens.add({ targets: visual, scale: 1, duration: 150, ease: 'Quad.easeOut' })
    scene.tweens.add({
      targets: glow,
      alpha: 0.04,
      duration: 150,
      onComplete: () => {
        if (!reducedMotion()) idle.resume()
      },
    })
  })

  zone.on('pointerdown', () => {
    if (!enabled) return
    Audio.get().unlock()
    Audio.get().sfx.uiClick()

    pressBounce(scene, visual)
    scene.tweens.add({
      targets: flash,
      alpha: { from: 0.34, to: 0 },
      duration: 240,
      ease: 'Quad.easeOut',
    })
    // DETACH the callback from the tween's onComplete: if the tween was
    // destroyed by a scene change, the click was swallowed.
    scene.time.delayedCall(90, onClick)
  })

  return {
    container,
    setLabel: (value) => {
      text.setText(value)
      fitText()
      if (enabled) gold()
    },
    setEnabled: (value) => {
      enabled = value
      // A disabled button must stay DIM but READABLE: 0.55 alpha made the text
      // invisible on dark floors (the "ON" button vanished).
      if (value) gold()
      else text.setColor(PALETTE.muted)
      bg.setTint(value ? 0xffffff : 0x9a9aa6)
      container.setAlpha(value ? 1 : 0.85)
      glow.setAlpha(value ? 0.04 : 0)
      zone.input!.enabled = value
    },
  }
}

/**
 * Button press feel: a quick squash under the finger, then a springy
 * overshoot back (Back.easeOut). Reduced motion: a short, small dip only.
 */
export function pressBounce(scene: Phaser.Scene, target: Phaser.GameObjects.Container): void {
  scene.tweens.killTweensOf(target)
  if (reducedMotion()) {
    target.setScale(1)
    return
  }
  scene.tweens.chain({
    targets: target,
    tweens: [
      { scaleX: 0.9, scaleY: 0.86, duration: 60, ease: 'Quad.easeOut' },
      { scaleX: 1, scaleY: 1, duration: 260, ease: 'Back.easeOut', easeParams: [3] },
    ],
  })
}

/** Small sparkles shooting from the button edge. */
function sparkleBurst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
): void {
  if (reducedMotion()) return

  for (let i = 0; i < 7; i++) {
    const px = x + Phaser.Math.FloatBetween(-w / 2, w / 2)
    const py = y + (Math.random() > 0.5 ? -h / 2 : h / 2)

    const spark = scene.add
      .image(px, py, TEX.spark)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(14 * RS, 14 * RS)
      .setDepth(70)

    scene.tweens.add({
      targets: spark,
      y: py + Phaser.Math.Between(-26, -10) * RS,
      alpha: 0,
      scale: 0,
      duration: Phaser.Math.Between(320, 620),
      ease: 'Quad.easeOut',
      onComplete: () => spark.destroy(),
    })
  }
}

/** What `makeSlider` returns. */
export interface SliderHandle {
  container: Phaser.GameObjects.Container
  setValue(value: number): void
}

/**
 * Draggable setting bar, 0..1.
 *
 * In the old version rail and fill could not be told apart (both dark
 * grey), 70 and 80 looked the same. Now:
 *  - the empty rail is LIGHT navy with a clear edge,
 *  - the filled part is a gold gradient,
 *  - the handle is a white core + gold ring + dark outer ring (stands out on any floor),
 *  - while dragging the handle grows and a halo lights up behind it.
 */
export function makeSlider(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  value: number,
  onChange: (value: number) => void,
  opts: { ui?: number } = {},
): SliderHandle {
  const ui = opts.ui ?? 1
  const th = Math.max(12, Math.round(14 * ui))
  const r = th / 2
  const knobR = Math.max(12, Math.round(15 * ui))

  const bar = scene.add.graphics()

  // Halo behind the handle: glows while dragging, dim when idle.
  const halo = scene.add
    .image(0, 0, TEX.glow)
    .setDisplaySize(knobR * 5, knobR * 5)
    .setTint(PALETTE.goldInt)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.16)

  // Two-ring handle: the dark outer ring marks the handle's edge both over
  // the gold fill and over the light rail.
  const knobRing = scene.add.circle(0, 0, knobR + 3, 0x0a1020, 0.95)
  const knob = scene.add.circle(0, 0, knobR, 0xfffdf2)
  knob.setStrokeStyle(Math.max(3, Math.round(3.5 * ui)), PALETTE.goldInt)

  let current = Phaser.Math.Clamp(value, 0, 1)

  const draw = (): void => {
    bar.clear()

    // Empty rail.
    bar.fillStyle(0x1a2437, 1)
    bar.fillRoundedRect(0, -r, width, th, r)
    bar.lineStyle(2, PALETTE.borderInt, 0.9)
    bar.strokeRoundedRect(0, -r, width, th, r)

    // Filled part: gold body + a light highlight strip on top (sense of volume).
    const fw = Math.max(current * width, current > 0 ? th : 0)
    if (fw > 0) {
      bar.fillStyle(PALETTE.goldInt, 1)
      bar.fillRoundedRect(0, -r, fw, th, r)
      bar.fillStyle(PALETTE.goldLightInt, 0.75)
      bar.fillRoundedRect(2, -r + 2, Math.max(fw - 4, 1), th * 0.38, th * 0.19)
    }

    const kx = current * width
    halo.setPosition(kx, 0)
    knobRing.setPosition(kx, 0)
    knob.setPosition(kx, 0)
  }

  draw()

  // Input again on a separate Zone, so the bar can be pressed anywhere.
  const zone = scene.add
    .zone(width / 2, 0, width + 40 * ui, Math.max(46, 50 * ui))
    .setInteractive({ useHandCursor: true })

  const container = scene.add.container(x, y, [bar, halo, knobRing, knob, zone])

  let dragging = false

  const apply = (pointerX: number): void => {
    // The world matrix is used: when the slider sits INSIDE a row container,
    // `container.x` is a local coordinate and dragging drifted.
    const originX = container.getWorldTransformMatrix().tx
    const local = Phaser.Math.Clamp((pointerX - originX) / width, 0, 1)
    current = local
    draw()
    onChange(local)
  }

  const setDragging = (on: boolean): void => {
    dragging = on
    scene.tweens.killTweensOf([knob, knobRing, halo])
    scene.tweens.add({
      targets: [knob, knobRing],
      scale: on ? 1.28 : 1,
      duration: 130,
      ease: on ? 'Back.easeOut' : 'Quad.easeOut',
    })
    scene.tweens.add({ targets: halo, alpha: on ? 0.42 : 0.16, duration: 130 })
  }

  zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
    Audio.get().unlock()
    setDragging(true)
    apply(p.worldX)
  })
  scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
    if (dragging) apply(p.worldX)
  })
  scene.input.on('pointerup', () => {
    if (!dragging) return
    Audio.get().sfx.uiClick()
    setDragging(false)
  })

  return {
    container,
    setValue: (v) => {
      current = Phaser.Math.Clamp(v, 0, 1)
      draw()
    },
  }
}

/** What `makeToggle` returns. */
export interface ToggleHandle {
  container: Phaser.GameObjects.Container
  setValue(value: boolean): void
  setEnabled(value: boolean): void
}

/**
 * A real on/off switch.
 *
 * It used to be a `makeButton`: when off, a dark panel with a grey accent,
 * nearly invisible on a dark floor, and it was unclear whether it "is on now"
 * or "turns on when pressed". A switch reads its state from position (knob
 * left/right) and colour (green/grey) at once.
 */
export function makeToggle(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  value: boolean,
  onChange: (value: boolean) => void,
  labels: { on: string; off: string },
  opts: { fontSize?: number } = {},
): ToggleHandle {
  const r = h / 2
  const knobR = r - Math.max(4, h * 0.09)
  const pad = r - knobR

  const track = scene.add.graphics()
  const label = scene.add
    .text(0, 0, value ? labels.on : labels.off, {
      fontFamily: FONT,
      fontSize: `${opts.fontSize ?? Math.round(h * 0.36)}px`,
      fontStyle: 'bold',
      color: value ? PALETTE.onText : PALETTE.muted,
    })
    .setOrigin(0.5)

  const knob = scene.add.circle(0, 0, knobR, 0xffffff)
  knob.setStrokeStyle(2, 0x0a1020, 0.5)

  let on = value
  let enabled = true

  const onX = w / 2 - r
  const offX = -w / 2 + r

  // The text is centred in the half the knob LEAVES FREE. A fixed offset let
  // long translations ("KAPALI", "ВЫКЛ") spill outside the rail.
  const inset = pad * 1.2
  const offLabelX = (offX + knobR + (w / 2 - inset)) / 2
  const onLabelX = (-w / 2 + inset + (onX - knobR)) / 2
  const freeWidth = w / 2 - inset - (offX + knobR)

  const draw = (): void => {
    track.clear()
    track.fillStyle(on ? PALETTE.onInt : PALETTE.surfaceInt, 1)
    track.fillRoundedRect(-w / 2, -h / 2, w, h, r)
    track.lineStyle(2.5, on ? 0x7ff0b4 : PALETTE.borderInt, on ? 0.85 : 0.95)
    track.strokeRoundedRect(-w / 2, -h / 2, w, h, r)
  }

  const layout = (animate: boolean): void => {
    draw()
    label.setText(on ? labels.on : labels.off)
    label.setColor(on ? PALETTE.onText : PALETTE.muted)

    // If a long translation does not fit the gap the text shrinks: shrink rather than clip.
    label.setScale(1)
    if (label.width > freeWidth) label.setScale(freeWidth / label.width)

    const kx = on ? onX : offX
    const lx = on ? onLabelX : offLabelX

    if (animate && !reducedMotion()) {
      scene.tweens.add({ targets: knob, x: kx, duration: 180, ease: 'Back.easeOut' })
      scene.tweens.add({ targets: label, x: lx, alpha: { from: 0.4, to: 1 }, duration: 180 })
    } else {
      knob.x = kx
      label.x = lx
    }
  }

  layout(false)

  const zone = scene.add.zone(0, 0, w + 12, h + 12).setInteractive({ useHandCursor: true })
  const container = scene.add.container(x, y, [track, label, knob, zone])

  zone.on('pointerover', () => {
    if (!enabled) return
    Audio.get().sfx.uiHover()
    scene.tweens.add({ targets: knob, scale: 1.12, duration: 130, ease: 'Back.easeOut' })
  })
  zone.on('pointerout', () => {
    scene.tweens.add({ targets: knob, scale: 1, duration: 130 })
  })
  zone.on('pointerdown', () => {
    if (!enabled) return
    Audio.get().unlock()
    Audio.get().sfx.uiClick()
    on = !on
    layout(true)
    onChange(on)
  })

  return {
    container,
    setValue: (v) => {
      on = v
      layout(true)
    },
    setEnabled: (v) => {
      enabled = v
      // Even disabled it must stay READABLE; 0.5 alpha wiped the text out.
      container.setAlpha(v ? 1 : 0.72)
      zone.input!.enabled = v
    },
  }
}

/**
 * Language picker row, in the same place on every screen.
 *
 * The selected language is a GOLD-FILLED badge with dark text; unselected
 * ones a light navy badge with light grey text. Unselected ones used to be
 * just faint grey text with no sign on the dark floor that they were clickable.
 */
export function makeLanguageRow(
  scene: Phaser.Scene,
  x: number,
  y: number,
  locales: readonly string[],
  active: string,
  onSelect: (code: string) => void,
  ui = 1,
): Phaser.GameObjects.Text[] {
  const pw = Math.round(48 * ui)
  const ph = Math.round(34 * ui)
  const step = pw + Math.round(8 * ui)

  const onKey = `lang_on_${pw}x${ph}`
  const offKey = `lang_off_${pw}x${ph}`
  pillTexture(scene, onKey, pw, ph, { fill: PALETTE.gold, stroke: '#fff6b0', lineWidth: 2 })
  pillTexture(scene, offKey, pw, ph, { fill: PALETTE.raised, stroke: PALETTE.border, lineWidth: 2 })

  return locales.map((code, i) => {
    // x,y is the row's TOP-LEFT corner (same as the old behaviour); the badge grows from there.
    const cxp = x + i * step + pw / 2
    const cyp = y + ph / 2
    const isActive = code === active

    const bg = scene.add.image(cxp, cyp, isActive ? onKey : offKey).setDepth(54)

    if (isActive && !reducedMotion()) {
      // The selected badge gently breathes: which one is active, at a glance.
      scene.tweens.add({
        targets: bg,
        scale: 1.06,
        duration: 1400,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    }

    const btn = scene.add
      .text(cxp, cyp, code.toUpperCase(), {
        fontFamily: FONT,
        fontSize: `${Math.round(17 * ui)}px`,
        fontStyle: 'bold',
        color: isActive ? PALETTE.goldText : PALETTE.text,
      })
      .setOrigin(0.5)
      .setDepth(55)

    // The touch target is NOT the text but a separate invisible rectangle.
    // Making the text itself interactive left a ~16x13 px target at ui=0.62;
    // the WCAG 2.5.8 minimum is 24x24, mobile guidelines 44x44.
    const hit = scene.add
      .rectangle(cxp, cyp, Math.max(pw, 44), Math.max(ph, 44), 0x000000, 0)
      .setDepth(56)
      .setInteractive({ useHandCursor: true })

    hit.on('pointerover', () => {
      if (isActive) return
      Audio.get().sfx.uiHover()
      btn.setColor(PALETTE.gold)
      scene.tweens.add({ targets: bg, scale: 1.09, duration: 120, ease: 'Back.easeOut' })
    })
    hit.on('pointerout', () => {
      if (isActive) return
      btn.setColor(PALETTE.text)
      scene.tweens.add({ targets: bg, scale: 1, duration: 120 })
    })
    hit.on('pointerdown', () => {
      Audio.get().unlock()
      Audio.get().sfx.uiClick()
      onSelect(code)
    })

    // Background and target follow the text, so the caller can move the row as one piece.
    btn.setData('bg', bg)
    btn.setData('hit', hit)
    return btn
  })
}
