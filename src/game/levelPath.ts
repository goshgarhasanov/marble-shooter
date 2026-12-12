import type Phaser from 'phaser'
import { Polyline } from '../core'

/**
 * Track shapes now live in the deterministic core (`src/core/sim/paths.ts`)
 * so the server can replay a run on exactly the same geometry. This module
 * re-exports them for the game and keeps the Phaser-only bridge.
 */
export {
  buildLevelPath,
  buildTwinPaths,
  spiralPath,
  type LevelPath,
  type PathOptions,
} from '../core/sim/paths'
import type { LevelPath } from '../core/sim/paths'

/**
 * Phaser'ın eğri sisteminden köprü. Seviyeleri elle çizmeye başladığında
 * (örn. phaser3-plugin-pathbuilder ile) yol buradan geçer — çekirdek katman
 * yine Phaser'ı görmez.
 */
export function fromCurve(curve: Phaser.Curves.Path, samples = 720): LevelPath {
  const points = curve.getPoints(samples).map((p) => ({ x: p.x, y: p.y }))
  return { points, geometry: new Polyline(points) }
}
