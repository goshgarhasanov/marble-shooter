/**
 * Engine-free geometry types shared by the core rules, the simulation and
 * the renderers. Coordinates are canonical board px unless a caller says
 * otherwise.
 */

/** A 2D point or vector (px). */
export interface Vec2 {
  x: number
  y: number
}

/**
 * The track the chain moves along. The core layer does not know how the
 * track is drawn; it only asks "where is the point at distance d from the
 * start?". That keeps all game logic engine-independent and testable.
 */
export interface PathGeometry {
  /** Total arc length of the track (px). */
  readonly length: number
  /** Position `d` px along the track from the start. `d` is clamped to [0, length]. */
  pointAt(d: number): Vec2
  /** Unit direction of travel at `d`. */
  tangentAt(d: number): Vec2
  /** `pointAt` / `tangentAt` into a caller's object (optional; Polyline has them). */
  pointAtInto?(d: number, out: Vec2): Vec2
  tangentAtInto?(d: number, out: Vec2): Vec2
  /** Distance from a point to the path (optional; Polyline has it). */
  distanceTo?(p: Vec2, step?: number): number
}
