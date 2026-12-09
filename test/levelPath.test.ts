import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PathKind, Vec2 } from '../src/core'
import { buildLevelPath, spiralPath, type PathOptions } from '../src/game/levelPath'

/**
 * Yol üretimi Phaser'a dokunmadığı için burada, tarayıcı açmadan
 * doğrulanabiliyor. Ölçülen şeyler bölüm başına elle kontrol edilemeyecek
 * kadar sinsi: kutudan taşan bir eğri ekran dışında top biriktiriyor, kısa
 * bir eğri bölümü saniyeler içinde bitiriyor, seyrek örneklenen bir eğri de
 * çokgen gibi görünüyor.
 */

const KINDS: PathKind[] = [
  'spiral',
  'doubleSpiral',
  'serpentine',
  'figureEight',
  'labyrinth',
  'loop',
]

/** Ekran oranına göre yerleşimler: uzun telefondan geniş masaüstüne. */
const SQUASHES = [0.5, 1, 1.34, 1.9]

const OUTER = 244

function options(squash: number): PathOptions {
  return { cx: 500, cy: 400, outer: OUTER, inner: OUTER * 0.4, squash, turns: 2.45 }
}

function steps(points: Vec2[]): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY
  let max = 0
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
    min = Math.min(min, d)
    max = Math.max(max, d)
  }
  return { min, max }
}

test('her yol tipi sürekli bir geometri üretir', () => {
  for (const kind of KINDS) {
    const { points, geometry } = buildLevelPath(kind, options(1.34))
    assert.ok(points.length > 100, `${kind}: nokta dizisi dolu olmalı`)
    assert.ok(geometry.length > 0, `${kind}: yol uzunluğu pozitif olmalı`)
    for (const p of points) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${kind}: NaN nokta`)
    }
  }
})

test('tüm yollar oyun alanı kutusunda kalır', () => {
  for (const squash of SQUASHES) {
    const o = options(squash)
    for (const kind of KINDS) {
      const where = `${kind} (squash ${squash})`
      const limitX = o.outer * o.squash + 0.001
      for (const p of buildLevelPath(kind, o).points) {
        assert.ok(Math.abs(p.x - o.cx) <= limitX, `${where}: yatayda taştı`)
        assert.ok(Math.abs(p.y - o.cy) <= o.outer + 0.001, `${where}: dikeyde taştı`)
      }
    }
  }
})

test('noktalar eğriyi köşeli göstermeyecek sıklıkta', () => {
  for (const squash of SQUASHES) {
    for (const kind of KINDS) {
      const where = `${kind} (squash ${squash})`
      const { min, max } = steps(buildLevelPath(kind, options(squash)).points)
      assert.ok(min > 0.05, `${where}: üst üste binen nokta var`)
      // Referans sarmalın en seyrek adımı ~outer/25; onun ötesi gözle
      // görülür kırık çizgi demek.
      assert.ok(max < OUTER * 0.06, `${where}: adım çok büyük (${max})`)
    }
  }
})

test('yol uzunlukları sarmalın ±%40 bandında kalır', () => {
  for (const squash of SQUASHES) {
    const o = options(squash)
    const reference = buildLevelPath('spiral', o).geometry.length
    for (const kind of KINDS) {
      const ratio = buildLevelPath(kind, o).geometry.length / reference
      assert.ok(
        ratio > 0.6 && ratio < 1.4,
        `${kind} (squash ${squash}): uzunluk oranı bantta değil (${ratio.toFixed(2)})`,
      )
    }
  }
})

test('yollar atıcının durduğu yeri boş bırakır', () => {
  for (const squash of SQUASHES) {
    const o = options(squash)
    // Kurbağa layout.shooter ile aynı yerde duruyor.
    const shooter = { x: o.cx, y: o.cy - o.outer * 0.2 }
    for (const kind of KINDS) {
      let nearest = Number.POSITIVE_INFINITY
      for (const p of buildLevelPath(kind, o).points) {
        nearest = Math.min(nearest, Math.hypot(p.x - shooter.x, p.y - shooter.y))
      }
      assert.ok(
        nearest > o.outer * 0.15,
        `${kind} (squash ${squash}): yol kurbağanın üstünden geçiyor`,
      )
    }
  }
})

test('her yol tipi gerçekten farklı bir masa çiziyor', () => {
  const o = options(1.34)
  const spiral = buildLevelPath('spiral', o).points

  for (const kind of KINDS.filter((k) => k !== 'spiral')) {
    const points = buildLevelPath(kind, o).points
    // Aynı yay oranındaki noktaların ne kadar ayrıştığına bakıyoruz: iki
    // farklı isim altında aynı sarmalı üretmek bölümleri tekdüze bırakırdı.
    let biggest = 0
    for (let i = 0; i < points.length; i++) {
      const twin = spiral[Math.round((i / (points.length - 1)) * (spiral.length - 1))]
      biggest = Math.max(biggest, Math.hypot(points[i].x - twin.x, points[i].y - twin.y))
    }
    assert.ok(biggest > o.outer * 0.5, `${kind}: sarmaldan yeterince ayrışmıyor`)
  }
})

test('buildLevelPath sarmalda eski spiralPath ile aynı yolu verir', () => {
  const o = options(1.34)
  const fresh = buildLevelPath('spiral', o).points
  const legacy = spiralPath(o.cx, o.cy, {
    outer: o.outer,
    inner: o.inner,
    squash: o.squash,
    turns: o.turns,
  }).points

  assert.equal(fresh.length, legacy.length)
  assert.deepEqual(fresh[0], legacy[0])
  assert.deepEqual(fresh[fresh.length - 1], legacy[legacy.length - 1])
})
