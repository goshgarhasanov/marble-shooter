/**
 * Abuse-limit helpers shared by the API: the per-client rate-limit key and
 * a small semaphore for CPU/memory-heavy work (scrypt).
 */
import { isIPv6 } from 'node:net'

/**
 * Rate-limit key of a client address. IPv4 is keyed per address; IPv6 per
 * /64, the smallest block a home line or a VPS is normally given (keying
 * the full address would hand every such client 2^64 fresh buckets).
 * IPv4-mapped IPv6 (`::ffff:1.2.3.4`) counts as the IPv4 address.
 */
export function ipKey(ip: string | undefined): string {
  const addr = (ip ?? '').trim().split('%')[0]
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(addr)
  if (mapped) return 'ip:' + mapped[1]
  if (!isIPv6(addr)) return 'ip:' + addr
  const groups = expandIPv6(addr)
  return 'ip6:' + groups.slice(0, 4).join(':') + '::/64'
}

/** The eight 16-bit groups of an IPv6 address, as lower-case hex without leading zeros. */
function expandIPv6(addr: string): string[] {
  const count = (part: string): string[] => {
    if (!part) return []
    const out: string[] = []
    for (const g of part.split(':')) {
      if (g.includes('.')) {
        // Embedded IPv4 in the last 32 bits.
        const [a, b, c, d] = g.split('.').map(Number)
        out.push(((a << 8) | b).toString(16), ((c << 8) | d).toString(16))
      } else out.push(parseInt(g, 16).toString(16))
    }
    return out
  }
  const [head, tail] = addr.toLowerCase().split('::')
  const h = count(head)
  if (tail === undefined) return h
  const t = count(tail)
  return [...h, ...Array<string>(8 - h.length - t.length).fill('0'), ...t]
}

/** Thrown by the semaphore when its queue is full; the route answers 503 with Retry-After. */
export class BusyError extends Error {
  constructor() {
    super('busy')
  }
}

/**
 * At most `size` holders at once, at most `maxWaiting` in line; a caller
 * beyond that is refused at once (BusyError) instead of piling up memory.
 */
export class Semaphore {
  private active = 0
  private readonly waiting: Array<() => void> = []

  constructor(
    readonly size: number,
    readonly maxWaiting: number,
  ) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.size) {
      if (this.waiting.length >= this.maxWaiting) throw new BusyError()
      await new Promise<void>((resolve) => this.waiting.push(resolve))
    } else this.active++
    try {
      return await fn()
    } finally {
      const next = this.waiting.shift()
      // Hand the slot straight to the next waiter (active stays the same).
      if (next) next()
      else this.active--
    }
  }

  /** Holders + waiters (tests). */
  get load(): number {
    return this.active + this.waiting.length
  }
}

/**
 * Wider block of a client address: IPv4 per /24, IPv6 per /48 (a site).
 * A second, larger budget on the block stops one network from rotating
 * through its neighbours' addresses for fresh per-address buckets.
 */
export function blockKey(ip: string | undefined): string {
  const key = ipKey(ip)
  if (key.startsWith('ip6:')) return 'blk6:' + key.slice(4).split(':').slice(0, 3).join(':') + '::/48'
  const v4 = /^ip:(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/.exec(key)
  return v4 ? 'blk:' + v4[1] + '.0/24' : 'blk:' + key
}

/**
 * Token buckets keyed by client: `capacity` tokens (the burst), refilled
 * continuously at `perHour`. In memory: a restart refills everyone, which
 * only ever errs on the generous side. Full buckets are dropped when the
 * map grows, so memory stays bounded by the clients active in the last
 * refill period.
 */
export class TokenBuckets {
  private readonly buckets = new Map<string, { tokens: number; at: number }>()

  constructor(
    readonly capacity: number,
    readonly perHour: number,
    private readonly maxKeys = 50_000,
  ) {}

  private level(key: string, nowMs: number): number {
    const b = this.buckets.get(key)
    if (!b) return this.capacity
    return Math.min(this.capacity, b.tokens + ((nowMs - b.at) * this.perHour) / 3_600_000)
  }

  /** Whether one token is available (nothing is taken). */
  has(key: string, nowMs: number): boolean {
    return this.level(key, nowMs) >= 1
  }

  /** Takes one token; false (and nothing taken) when the bucket is empty. */
  take(key: string, nowMs: number): boolean {
    const tokens = this.level(key, nowMs)
    if (tokens < 1) return false
    this.buckets.set(key, { tokens: tokens - 1, at: nowMs })
    if (this.buckets.size > this.maxKeys) this.prune(nowMs)
    return true
  }

  /** Seconds until the next token. */
  retryAfter(key: string, nowMs: number): number {
    const missing = 1 - this.level(key, nowMs)
    return missing <= 0 ? 0 : Math.ceil((missing * 3600) / this.perHour)
  }

  private prune(nowMs: number): void {
    for (const [key] of this.buckets) if (this.level(key, nowMs) >= this.capacity) this.buckets.delete(key)
  }
}
