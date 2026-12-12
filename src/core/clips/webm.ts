/**
 * Adds a Duration to a MediaRecorder WebM.
 *
 * Chrome and Firefox record WebM as a live stream: the Segment has an
 * unknown size and its Info element no duration. Players cope, but many
 * upload pipelines and messengers show 0:00, refuse to seek or reject the
 * file. The fix is small: insert a Duration (float64, in TimecodeScale
 * units) into Info and rewrite Info's size. The Segment's size is unknown,
 * so nothing else moves (live WebM has no SeekHead pointing past Info).
 *
 * Pure byte surgery on the file's first kilobytes; any surprise returns the
 * input unchanged.
 */

const ID_EBML = 0x1a45dfa3
const ID_SEGMENT = 0x18538067
const ID_INFO = 0x1549a966
const ID_TIMECODE_SCALE = 0x2ad7b1
const ID_DURATION = 0x4489

interface Vint {
  value: number
  length: number
  /** All value bits set: "unknown size". */
  unknown: boolean
}

function readVint(b: Uint8Array, at: number): Vint | null {
  const first = b[at]
  if (first === undefined || first === 0) return null
  let length = 1
  while (length <= 8 && !(first & (0x80 >> (length - 1)))) length++
  if (length > 8 || at + length > b.length) return null
  let value = first & (0xff >> length)
  let allOnes = value === 0xff >> length
  for (let i = 1; i < length; i++) {
    value = value * 256 + b[at + i]
    if (b[at + i] !== 0xff) allOnes = false
  }
  return { value, length, unknown: allOnes }
}

function readId(b: Uint8Array, at: number): { id: number; length: number } | null {
  const first = b[at]
  if (first === undefined || first === 0) return null
  let length = 1
  while (length <= 4 && !(first & (0x80 >> (length - 1)))) length++
  if (length > 4 || at + length > b.length) return null
  let id = 0
  for (let i = 0; i < length; i++) id = id * 256 + b[at + i]
  return { id, length }
}

/** An 8-byte size vint (always fits, keeps the maths simple). */
function size8(n: number): Uint8Array {
  const out = new Uint8Array(8)
  out[0] = 0x01
  let v = n
  for (let i = 7; i >= 1; i--) {
    out[i] = v % 256
    v = Math.floor(v / 256)
  }
  return out
}

function readUint(b: Uint8Array, at: number, len: number): number {
  let v = 0
  for (let i = 0; i < len; i++) v = v * 256 + b[at + i]
  return v
}

/** Returns a copy of `file` with Info/Duration = `durationMs`, or `file` itself. */
export function fixWebmDuration(file: Uint8Array, durationMs: number): Uint8Array {
  if (!(durationMs > 0)) return file
  // EBML header.
  const h = readId(file, 0)
  if (!h || h.id !== ID_EBML) return file
  const hs = readVint(file, h.length)
  if (!hs || hs.unknown) return file
  let at = h.length + hs.length + hs.value
  // Segment.
  const seg = readId(file, at)
  if (!seg || seg.id !== ID_SEGMENT) return file
  const segSize = readVint(file, at + seg.length)
  if (!segSize) return file
  at += seg.length + segSize.length
  // Segment children until Info (bounded walk).
  for (let guard = 0; guard < 16 && at < file.length; guard++) {
    const el = readId(file, at)
    if (!el) return file
    const sz = readVint(file, at + el.length)
    if (!sz || sz.unknown) return file
    const body = at + el.length + sz.length
    if (el.id !== ID_INFO) {
      at = body + sz.value
      continue
    }
    const end = body + sz.value
    if (end > file.length) return file
    let scale = 1_000_000
    for (let p = body; p < end; ) {
      const c = readId(file, p)
      if (!c) return file
      const cs = readVint(file, p + c.length)
      if (!cs || cs.unknown) return file
      const cb = p + c.length + cs.length
      if (c.id === ID_DURATION) return file
      if (c.id === ID_TIMECODE_SCALE && cs.value <= 8) scale = readUint(file, cb, cs.value) || scale
      p = cb + cs.value
    }
    const duration = new Uint8Array(2 + 1 + 8)
    duration[0] = 0x44
    duration[1] = 0x89
    duration[2] = 0x88
    new DataView(duration.buffer).setFloat64(3, (durationMs * 1_000_000) / scale, false)
    const newSize = sz.value + duration.length
    const head = file.subarray(0, at + el.length)
    const out = new Uint8Array(head.length + 8 + newSize + (file.length - end))
    let o = 0
    out.set(head, o)
    o += head.length
    out.set(size8(newSize), o)
    o += 8
    out.set(file.subarray(body, end), o)
    o += end - body
    out.set(duration, o)
    o += duration.length
    out.set(file.subarray(end), o)
    return out
  }
  return file
}

/** Reads Info/Duration in ms (tests and diagnostics), or null. */
export function webmDurationMs(file: Uint8Array): number | null {
  const h = readId(file, 0)
  if (!h || h.id !== ID_EBML) return null
  const hs = readVint(file, h.length)
  if (!hs) return null
  let at = h.length + hs.length + hs.value
  const seg = readId(file, at)
  if (!seg || seg.id !== ID_SEGMENT) return null
  const segSize = readVint(file, at + seg.length)
  if (!segSize) return null
  at += seg.length + segSize.length
  for (let guard = 0; guard < 16 && at < file.length; guard++) {
    const el = readId(file, at)
    const sz = el && readVint(file, at + el.length)
    if (!el || !sz || sz.unknown) return null
    const body = at + el.length + sz.length
    if (el.id === ID_INFO) {
      let scale = 1_000_000
      let dur: number | null = null
      for (let p = body; p < body + sz.value; ) {
        const c = readId(file, p)
        const cs = c && readVint(file, p + c.length)
        if (!c || !cs) return null
        const cb = p + c.length + cs.length
        if (c.id === ID_TIMECODE_SCALE) scale = readUint(file, cb, cs.value)
        if (c.id === ID_DURATION) {
          const dv = new DataView(file.buffer, file.byteOffset + cb, cs.value)
          dur = cs.value === 4 ? dv.getFloat32(0, false) : dv.getFloat64(0, false)
        }
        p = cb + cs.value
      }
      return dur === null ? null : (dur * scale) / 1_000_000
    }
    at = body + sz.value
  }
  return null
}
