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
