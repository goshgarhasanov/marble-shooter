/**
 * The hieroglyph font ships as a subset (scripts/subset-hieroglyphs.ts):
 * every hieroglyph the game draws must be in it, or it renders as tofu.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { usedHieroglyphs } from '../scripts/subset-hieroglyphs'

const root = join(import.meta.dirname, '..')

test('the subset hieroglyph font holds every glyph used in src/ (else: npm run fonts)', () => {
  const inFont = new Set([...readFileSync(join(root, 'src/fonts/hieroglyphs.txt'), 'utf8').trim()].map((c) => c.codePointAt(0)))
  const missing = usedHieroglyphs(join(root, 'src')).filter((cp) => !inFont.has(cp))
  assert.deepEqual(missing.map((cp) => String.fromCodePoint(cp)), [], 'glyphs missing from src/fonts/hieroglyphs.woff2')
})

test('the subset font stays small (the full face was ~400 kB)', () => {
  const size = statSync(join(root, 'src/fonts/hieroglyphs.woff2')).size
  assert.ok(size > 1000 && size < 40_000, `${size} bytes`)
})
