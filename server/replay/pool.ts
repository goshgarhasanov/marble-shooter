/**
 * Fixed pool of replay worker threads.
 *
 * Every finished run is replayed from its input log; the HTTP thread never
 * runs the simulation itself. A job that exceeds `timeoutMs` gets its
 * worker terminated and replaced, so a pathological log costs one thread
 * for at most that long. Jobs queue when every worker is busy.
 */
import { Worker } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { runJob, type ReplayJob, type ReplayOutcome } from './job'

export interface Replayer {
  run(job: ReplayJob): Promise<ReplayOutcome>
  close(): Promise<void>
}

interface Pending {
  id: number
  job: ReplayJob
  resolve: (o: ReplayOutcome) => void
}

interface Slot {
  worker: Worker
  busy: Pending | null
  timer: NodeJS.Timeout | null
}

/**
 * Worker entry next to this module: worker.ts under tsx (dev, tests; the
 * thread needs the tsx loader too), replayWorker.mjs next to the bundle.
 */
function newWorker(): Worker {
  const self = import.meta.url
  if (self.endsWith('.ts')) {
    const entry = JSON.stringify(new URL('./worker.ts', self).href)
    const boot = `import('tsx/esm/api').then((m) => { m.register(); return import(${entry}) })`
    return new Worker(boot, { eval: true })
  }
  return new Worker(new URL('./replayWorker.mjs', self))
}

export class ReplayPool implements Replayer {
  private readonly slots: Slot[] = []
  private readonly queue: Pending[] = []
  private nextId = 1
  private closed = false

  constructor(
    readonly size = Math.max(1, Math.min(4, availableParallelism() - 1)),
    readonly timeoutMs = 2000,
  ) {
    for (let i = 0; i < size; i++) this.slots.push(this.spawn())
  }

  private spawn(): Slot {
    const slot: Slot = { worker: newWorker(), busy: null, timer: null }
    slot.worker.unref()
    slot.worker.on('message', (msg: { id: number; outcome: ReplayOutcome }) => {
      if (!slot.busy || slot.busy.id !== msg.id) return
      this.settle(slot, msg.outcome)
    })
    const died = (why: string): void => {
      if (this.closed) return
      const job = slot.busy
      if (slot.timer) clearTimeout(slot.timer)
      slot.busy = null
      slot.timer = null
      this.replace(slot)
      job?.resolve({ ok: false, error: 'crash', detail: why })
    }
    slot.worker.on('error', (err: Error) => died(err.message))
    slot.worker.on('exit', (code) => {
      if (slot.busy) died(`worker exit ${code}`)
    })
    return slot
  }

  private replace(old: Slot): void {
    const i = this.slots.indexOf(old)
    if (i < 0) return
    old.worker.removeAllListeners()
    void old.worker.terminate()
    this.slots[i] = this.spawn()
    this.pump()
  }

  private settle(slot: Slot, outcome: ReplayOutcome): void {
    const job = slot.busy
    if (slot.timer) clearTimeout(slot.timer)
    slot.busy = null
    slot.timer = null
    job?.resolve(outcome)
    this.pump()
  }

  private pump(): void {
    for (const slot of this.slots) {
      if (slot.busy || !this.queue.length) continue
      const p = this.queue.shift()!
      slot.busy = p
      slot.timer = setTimeout(() => {
        if (slot.busy !== p) return
        slot.busy = null
        slot.timer = null
        this.replace(slot)
        p.resolve({ ok: false, error: 'timeout', detail: `> ${this.timeoutMs} ms` })
      }, this.timeoutMs)
      slot.worker.postMessage({ id: p.id, job: p.job })
    }
  }

  run(job: ReplayJob): Promise<ReplayOutcome> {
    if (this.closed) return Promise.resolve({ ok: false, error: 'crash', detail: 'pool closed' })
    return new Promise((resolve) => {
      this.queue.push({ id: this.nextId++, job, resolve })
      this.pump()
    })
  }

  async close(): Promise<void> {
    this.closed = true
    for (const p of this.queue.splice(0)) p.resolve({ ok: false, error: 'crash', detail: 'pool closed' })
    await Promise.all(
      this.slots.map(async (s) => {
        if (s.timer) clearTimeout(s.timer)
        s.busy?.resolve({ ok: false, error: 'crash', detail: 'pool closed' })
        s.busy = null
        await s.worker.terminate()
      }),
    )
  }
}

/** Same contract, same thread: for tools and tests that need no isolation. */
export const inlineReplayer: Replayer = {
  run: async (job) => runJob(job),
  close: async () => undefined,
}
