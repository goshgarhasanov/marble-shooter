/**
 * The shooter's upcoming marbles, drawn ahead from a seeded source so the
 * Owl's Foresight can show them (and so shooter colours are replayable).
 *
 * A queued colour that has vanished from the board by the time it is due
 * is redrawn: the player is never handed a colour nothing can match.
 */
import { pick, type Rng } from '../rng'

/** FIFO of upcoming shooter colours; draws from the sim's `shooter` stream only. */
export class ColorQueue {
  private readonly buffer: number[] = []

  constructor(private readonly rng: Rng) {}

  private draw(active: readonly number[]): number {
    const pool = [...active].sort((a, b) => a - b)
    return pool[pick(this.rng, pool.length)]
  }

  /** Drops queued colours that are no longer on the board. */
  private prune(active: readonly number[]): void {
    if (active.length === 0) return
    for (let i = this.buffer.length - 1; i >= 0; i--) {
      if (!active.includes(this.buffer[i])) this.buffer.splice(i, 1)
    }
  }

  /** The next `n` colours (without taking them). */
  peek(n: number, active: readonly number[]): number[] {
    if (active.length === 0) return this.buffer.slice(0, n)
    this.prune(active)
    while (this.buffer.length < n) this.buffer.push(this.draw(active))
    return this.buffer.slice(0, n)
  }

  /** Takes the next colour. `active` must not be empty. */
  next(active: readonly number[]): number {
    this.peek(1, active)
    return this.buffer.shift() as number
  }

  /** Puts a colour back at the front (a stash retrieval pushes one back). */
  unshift(color: number): void {
    this.buffer.unshift(color)
  }
}
