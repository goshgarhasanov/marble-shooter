export interface Vec2 {
  x: number
  y: number
}

/**
 * Zincirin üzerinde ilerlediği yol. Çekirdek katman yolun nasıl çizildiğini
 * bilmez — sadece "başlangıçtan d kadar uzaktaki nokta neresi" sorusunu sorar.
 * Bu sayede tüm oyun mantığı motordan bağımsız kalır ve test edilebilir.
 */
export interface PathGeometry {
  /** Yolun toplam yay uzunluğu (piksel). */
  readonly length: number
  /** Başlangıçtan `d` piksel ilerideki konum. `d` [0, length] aralığına kırpılır. */
  pointAt(d: number): Vec2
  /** `d` noktasındaki birim ilerleme yönü. */
  tangentAt(d: number): Vec2
  /** `pointAt` / `tangentAt` into a caller's object (optional; Polyline has them). */
  pointAtInto?(d: number, out: Vec2): Vec2
  tangentAtInto?(d: number, out: Vec2): Vec2
  /** Distance from a point to the path (optional; Polyline has it). */
  distanceTo?(p: Vec2, step?: number): number
}
