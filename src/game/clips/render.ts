/**
 * Clip rendering: replays a run invisibly up to just before the moment,
 * plays the moment in a hidden Phaser game, composes each frame into a
 * 1080×1920 canvas, and records that canvas (plus the clip's own game
 * audio) with MediaRecorder.
 *
 * Runs only when the player asks (after the level, on the win screen or
 * from the Profile): the live game is never slowed. Memory stays bounded:
 * one hidden 1080×1710 game, one composition canvas, recorded chunks capped
 * at `CLIP.maxBytes`, and everything is torn down (WebGL context included)
 * when the clip is done or abandoned.
 *
 * Without MediaRecorder (or a recordable format), the same pipeline stops
 * at the moment and returns a still PNG share card instead.
 */
import Phaser from 'phaser'
import { CLIP, clipFileName, clipWindow, extensionOf, pickMime, type Highlight } from '../../core/clips'
import { fixWebmDuration } from '../../core/clips/webm'
import { LevelSim, type RunLog, type SimParams } from '../../core/sim'
import { BAND, drawCard, drawFrame, drawStill, H, W, type FrameInfo } from './compose'
import { ClipAudio } from './clipAudio'
import { ClipScene, type ClipJob } from './ClipScene'

export interface ClipRequest {
  params: SimParams
  log: RunLog
  highlight: Highlight
  aim: ReadonlyArray<[number, number, number]>
  levelLabel: string
  /** The chosen display name, or null (guests): nothing else personal is drawn. */
  name: string | null
  /** Shown on the end card (no scheme), e.g. "example.com/marble". */
  linkText: string
  linkNote: string
  /** The run's final level score (the end card's number); the live score if absent. */
  finalScore?: number
}

export interface ClipResult {
  blob: Blob
  kind: 'video' | 'image'
  mime: string
  fileName: string
  durationMs: number
}

export type ClipStage = 'prepare' | 'record' | 'finish'

export class ClipAbort extends Error {}

/** Where MediaRecorder can record the composition, and in which format. */
export function recordingSupport(): string | null {
  try {
    if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null
    return pickMime((m) => MediaRecorder.isTypeSupported(m))
  } catch {
    return null
  }
}

const yieldFrame = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

/**
 * Steps a fresh simulation to `tick` with the log's inputs (no events, no
 * picture), in slices so the page stays responsive. Returns the index of
 * the first record not applied yet.
 */
async function fastForward(sim: LevelSim, log: RunLog, tick: number, onSlice: (f: number) => void, signal?: AbortSignal): Promise<number> {
  sim.collectEvents = false
  let i = 0
  let sinceYield = 0
  while (sim.tick < tick) {
    while (i < log.records.length && log.records[i].tick === sim.tick) sim.apply(log.records[i++].input)
    sim.step()
    if (++sinceYield >= 1500) {
      sinceYield = 0
      onSlice(sim.tick / Math.max(1, tick))
      await yieldFrame()
      if (signal?.aborted) throw new ClipAbort('aborted')
    }
  }
  sim.collectEvents = true
  sim.drainEvents()
  return i
}

/** A hidden Phaser game the size of the clip's game view. */
function hiddenGame(job: ClipJob): { game: Phaser.Game; host: HTMLDivElement } {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:fixed;left:-${W * 4}px;top:0;width:${W}px;height:${H - BAND}px;pointer-events:none;overflow:hidden;`
  document.body.appendChild(host)
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: host,
    width: W,
    height: H - BAND,
    backgroundColor: '#070a12',
    banner: false,
    audio: { noAudio: true },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    render: { antialias: true, pixelArt: false, roundPixels: false, preserveDrawingBuffer: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
    scale: { mode: Phaser.Scale.NONE, width: W, height: H - BAND },
    scene: [],
  })
  game.events.once(Phaser.Core.Events.READY, () => game.scene.add('clip', ClipScene, true, job))
  return { game, host }
}

function destroyGame(game: Phaser.Game, host: HTMLDivElement): void {
  try {
    const gl = (game.renderer as Phaser.Renderer.WebGL.WebGLRenderer | undefined)?.gl
    // Phaser tears down on its next step; free the GPU context after that.
    game.events.once(Phaser.Core.Events.DESTROY, () =>
      setTimeout(() => {
        gl?.getExtension('WEBGL_lose_context')?.loseContext()
        host.remove()
      }, 0),
    )
    game.destroy(true)
  } catch {
    host.remove()
  }
}

/**
 * Renders the clip. `onProgress(0..1, stage)` drives the button label.
 * Rejects with ClipAbort when cancelled (signal) or the tab was hidden.
 */
export async function renderClip(req: ClipRequest, onProgress: (p: number, stage: ClipStage) => void, signal?: AbortSignal, opts: { forceStill?: boolean } = {}): Promise<ClipResult> {
  const mime = opts.forceStill ? null : recordingSupport()
  const win = clipWindow(req.highlight, req.log.endTick)
  const still = mime === null
  // A still card only needs the moment itself (plus a beat for the effects).
  const startAt = still ? Math.max(win.from, req.highlight.tick - 20) : win.from
  const sim = new LevelSim(req.params)
  onProgress(0, 'prepare')
  const next = await fastForward(sim, req.log, startAt, (f) => onProgress(f * 0.08, 'prepare'), signal)

  const audio = new ClipAudio()
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d context')

  let resolveReady: () => void = () => undefined
  const ready = new Promise<void>((r) => (resolveReady = r))
  const job: ClipJob = {
    sim,
    records: req.log.records,
    next,
    window: still ? { ...win, from: startAt } : win,
    highlight: req.highlight,
    aim: req.aim,
    audio,
    maxZoom: 1.28,
    onReady: () => resolveReady(),
  }
  const { game, host } = hiddenGame(job)
  let recorder: MediaRecorder | null = null
  const cleanup = (): void => {
    try {
      if (recorder && recorder.state !== 'inactive') recorder.stop()
    } catch {
      // ignore
    }
    destroyGame(game, host)
    audio.close()
  }

  try {
    await Promise.race([
      ready,
      new Promise((_, rej) => setTimeout(() => rej(new Error('clip scene timeout')), 15_000)),
    ])
    if (signal?.aborted) throw new ClipAbort('aborted')
    const scene = game.scene.getScene('clip') as ClipScene
    const view = game.canvas

    const frameInfo = (now: number, startedAt: number): FrameInfo => {
      const hud = scene.hud
      const tickMs = (sim.tick - win.peak) * (1000 / 60)
      return {
        highlight: req.highlight,
        levelLabel: req.levelLabel,
        name: req.name,
        score: hud.score,
        ms: now - startedAt,
        sincePeak: sim.tick >= win.peak ? tickMs : null,
        combo: hud.combo ? { n: hud.combo.n, age: now - hud.combo.at } : null,
        banner: hud.banner ? { text: hud.banner.text, age: now - hud.banner.at } : null,
      }
    }
    const card = (t: number) => ({
      highlight: req.highlight,
      levelLabel: req.levelLabel,
      name: req.name,
      score: Math.max(req.finalScore ?? 0, scene.hud.score),
      linkText: req.linkText,
      linkNote: req.linkNote,
      t,
    })

    if (still) {
      // Let the moment's effects bloom, then take one frame.
      await new Promise<void>((resolve, reject) => {
        const started = performance.now()
        const onFrame = (): void => {
          if (signal?.aborted) return reject(new ClipAbort('aborted'))
          const now = performance.now()
          onProgress(0.1 + Math.min(0.85, (now - started) / 1200), 'record')
          if (sim.tick >= req.highlight.tick + 12 || scene.hud.ended || now - started > 4000) {
            game.events.off('postrender', onFrame)
            drawStill(ctx, view, frameInfo(now, started - 99_999), card(1))
            resolve()
          }
        }
        game.events.on('postrender', onFrame)
      })
      onProgress(0.97, 'finish')
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
      if (!blob) throw new Error('toBlob failed')
      return { blob, kind: 'image', mime: 'image/png', fileName: clipFileName(req.params.level, req.highlight.kind, 'png'), durationMs: 0 }
    }

    await audio.start(req.params.level)
    const stream = canvas.captureStream(CLIP.fps)
    const track = audio.track
    if (track) stream.addTrack(track)
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: CLIP.videoBps, audioBitsPerSecond: CLIP.audioBps })
    const chunks: Blob[] = []
    let bytes = 0
    let overflow = false
    recorder.ondataavailable = (e) => {
      if (!e.data || e.data.size === 0) return
      bytes += e.data.size
      if (bytes > CLIP.maxBytes) overflow = true
      else chunks.push(e.data)
    }
    const stopped = new Promise<void>((r) => recorder && (recorder.onstop = () => r()))
    // First frame before the recorder starts: no black opening frame.
    drawFrame(ctx, view, frameInfo(performance.now(), performance.now()))
    recorder.start(250)
    const startedAt = performance.now()
    let hidden = false
    const onHidden = (): void => {
      if (document.hidden) hidden = true
    }
    document.addEventListener('visibilitychange', onHidden)

    await new Promise<void>((resolve, reject) => {
      let cardFrom = 0
      const linger = 700
      const onFrame = (): void => {
        const now = performance.now()
        if (signal?.aborted || hidden || overflow) {
          game.events.off('postrender', onFrame)
          return reject(new ClipAbort(overflow ? 'too big' : 'aborted'))
        }
        const elapsed = now - startedAt
        const ended = scene.hud.ended
        if (ended && !cardFrom) cardFrom = Math.max(now, (scene.hud.endedAt || now) + linger)
        if (!cardFrom || now < cardFrom) {
          drawFrame(ctx, view, frameInfo(now, startedAt))
        } else {
          drawCard(ctx, card((now - cardFrom) / 350))
          // A short run (little footage) holds the card longer: 8 s at least.
          const cardMs = Math.max(win.endCardMs, CLIP.minTotal * 1000 - (cardFrom - startedAt))
          if (now - cardFrom >= cardMs) {
            game.events.off('postrender', onFrame)
            resolve()
            return
          }
        }
        const expected = win.footageMs + linger + win.endCardMs
        onProgress(0.1 + 0.86 * Math.min(1, elapsed / expected), 'record')
        // Safety net: never record longer than the format allows.
        if (elapsed > (CLIP.maxTotal + 3) * 1000) {
          game.events.off('postrender', onFrame)
          resolve()
        }
      }
      game.events.on('postrender', onFrame)
    })
    document.removeEventListener('visibilitychange', onHidden)
    const durationMs = Math.round(performance.now() - startedAt)
    recorder.stop()
    await stopped
    if (overflow) throw new ClipAbort('too big')
    onProgress(0.98, 'finish')
    const type = mime.split(';')[0]
    let blob = new Blob(chunks, { type })
    if (type === 'video/webm') {
      const fixed = fixWebmDuration(new Uint8Array(await blob.arrayBuffer()), durationMs)
      blob = new Blob([fixed as BlobPart], { type })
    }
    return { blob, kind: 'video', mime: type, fileName: clipFileName(req.params.level, req.highlight.kind, extensionOf(type)), durationMs }
  } finally {
    cleanup()
  }
}
