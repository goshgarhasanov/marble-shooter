import type Phaser from 'phaser'

/**
 * Real HTML form fields over the canvas (name, player id, login code).
 *
 * Phaser's DOM container could not be trusted here: the canvas runs in
 * DEVICE pixels shown at CSS size through `zoom: 1/RS` (src/game/dpr.ts),
 * and on every HiDPI screen (all phones, retina laptops) the elements landed
 * in the top-left corner, half off-screen — a phone could neither type a
 * name nor log in. These fields live in a fixed-position box placed from the
 * canvas's on-screen rectangle instead, so the mapping holds for any DPR,
 * zoom or page offset: canvas point (x, y) → CSS `left/top`, and the field's
 * own sizes (written in canvas pixels like the rest of the layout) are
 * scaled by the same factor.
 */
export interface DomOverlay {
  readonly node: HTMLDivElement
  getChildByID(id: string): HTMLElement | null
  destroy(): void
}

/** Canvas pixel (x, y) → CSS position, and CSS pixels per canvas pixel. */
export function canvasToCss(
  rect: { left: number; top: number; width: number; height: number },
  canvas: { width: number; height: number },
  x: number,
  y: number,
): { left: number; top: number; k: number } {
  const k = canvas.width > 0 ? rect.width / canvas.width : 1
  return { left: rect.left + x * k, top: rect.top + y * k, k }
}

export function overlayDom(scene: Phaser.Scene, html: string, x: number, y: number): DomOverlay {
  const canvas = scene.game.canvas
  const node = document.createElement('div')
  node.innerHTML = html
  node.style.position = 'fixed'
  node.style.zIndex = '20'
  node.style.transformOrigin = '0 0'
  document.body.appendChild(node)

  const place = (): void => {
    const p = canvasToCss(canvas.getBoundingClientRect(), canvas, x, y)
    node.style.left = `${p.left}px`
    node.style.top = `${p.top}px`
    // Centred on (x, y), drawn at the canvas's scale.
    node.style.transform = `scale(${p.k}) translate(-50%, -50%)`
  }
  place()
  window.addEventListener('resize', place)
  scene.scale.on('resize', place)

  let gone = false
  const destroy = (): void => {
    if (gone) return
    gone = true
    window.removeEventListener('resize', place)
    scene.scale.off('resize', place)
    node.remove()
  }
  scene.events.once('shutdown', destroy)
  scene.events.once('destroy', destroy)
  return { node, getChildByID: (id) => node.querySelector<HTMLElement>(`#${CSS.escape(id)}`), destroy }
}
