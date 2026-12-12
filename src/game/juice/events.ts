/**
 * Game-feel events. Gameplay code only *announces* what happened
 * (`emitJuice(scene, {...})`); the effects layer (`Juice.ts`) decides how it
 * feels. Nothing here feeds back into the simulation, so replays and the
 * deterministic sim are untouched by screen shake, hit-stop or slow motion.
 */
import type Phaser from 'phaser'

export const JUICE_EVENT = 'juice'

export type JuiceEvent =
  /** A marble left the shooter's mouth at (x, y) heading `angle` (radians). */
  | { type: 'shot'; x: number; y: number; angle: number; color: number; sprite?: Phaser.GameObjects.Image }
  /** A shot marble joined the chain at (x, y) without a match. */
  | { type: 'hit'; x: number; y: number; color: number; fromX: number; fromY: number }
  /** A match popped `count` marbles; `combo` counts chain reactions (1 = plain). */
  | { type: 'match'; x: number; y: number; color: number; combo: number; count: number }
  /** A coin on the track was collected at (x, y). */
  | { type: 'coin'; x: number; y: number }
  | { type: 'win'; x: number; y: number }
  | { type: 'lose'; x: number; y: number }

export function emitJuice(scene: Phaser.Scene, event: JuiceEvent): void {
  scene.events.emit(JUICE_EVENT, event)
}
