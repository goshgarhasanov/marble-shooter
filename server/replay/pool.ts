/**
 * Fixed pool of replay worker threads.
 *
 * Every finished run is replayed from its input log; the HTTP thread never
 * runs the simulation itself. A job that exceeds `timeoutMs` gets its
 * worker terminated and replaced, so a pathological log costs one thread
 * for at most that long. Jobs queue when every worker is busy, but the
 * queue is bounded (`maxQueue`) and a queued job waits at most
 * `queueTimeoutMs`: beyond either, the job is answered `busy` at once
 * (nothing simulated), and the API turns that into a 503 the client
 * retries. An unbounded queue let a few accounts keep every worker busy
 * while honest finishes waited past the proxy's timeout.
 */
import { Worker } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { runJob, type ReplayJob, type ReplayOutcome } from './job'

/** Anything that can replay a job (the pool, or an in-process fake in tests). */
export interface Replayer {
  run(job: ReplayJob): Promise<ReplayOutcome>
  close(): Promise<void>
}

interface Pending {
  id: number
  job: ReplayJob
  resolve: (o: ReplayOutcome) => void
  /** Gives up on a job still waiting in the queue. */
  wait: NodeJS.Timeout | null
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

/** `size` worker threads running `replayWorker.mjs`; a timed-out worker is killed and replaced. */
export class ReplayPool implements Replayer {
  private readonly slots: Slot[] = []
  private readonly queue: Pending[] = []
  private nextId = 1
  private closed = false

  constructor(
    readonly size = Math.max(1, Math.min(4, availableParallelism() - 1)),
    readonly timeoutMs = 2000,
    readonly maxQueue = 4 * size,
    readonly queueTimeoutMs = 4000,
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
      if (p.wait) clearTimeout(p.wait)
      p.wait = null
      slot.busy = p
      slot.timer = setTimeout(() => {
        if (slot.busy !== p) return
        slot.busy = null
        slot.timer = null
        this.replace(slot)
        p.resolve({ ok: false, error: 'timeout', detail: `> ${p.job.timeoutMs ?? this.timeoutMs} ms` })
      }, p.job.timeoutMs ?? this.timeoutMs)
      slot.worker.postMessage({ id: p.id, job: p.job })
    }
  }

  run(job: ReplayJob): Promise<ReplayOutcome> {
    if (this.closed) return Promise.resolve({ ok: false, error: 'crash', detail: 'pool closed' })
    if (this.queue.length >= this.maxQueue) return Promise.resolve({ ok: false, error: 'busy', detail: 'queue full' })
    return new Promise((resolve) => {
      const p: Pending = { id: this.nextId++, job, resolve, wait: null }
      p.wait = setTimeout(() => {
        const i = this.queue.indexOf(p)
        if (i < 0) return
        this.queue.splice(i, 1)
        resolve({ ok: false, error: 'busy', detail: `queued > ${this.queueTimeoutMs} ms` })
      }, this.queueTimeoutMs)
      p.wait.unref()
      this.queue.push(p)
      this.pump()
    })
  }

  /** Jobs waiting for a worker (tests, metrics). */
  get queued(): number {
    return this.queue.length
  }

  async close(): Promise<void> {
    this.closed = true
    for (const p of this.queue.splice(0)) {
      if (p.wait) clearTimeout(p.wait)
      p.resolve({ ok: false, error: 'crash', detail: 'pool closed' })
    }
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
