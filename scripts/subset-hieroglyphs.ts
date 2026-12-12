/**
 * Subsets Noto Sans Egyptian Hieroglyphs to the glyphs the game draws
 * (`npm run fonts`). The full face is ~400 kB of woff2 on the boot path for
 * two dozen glyphs; the subset is a few kB.
 *
 * Scans src/ for characters in the Egyptian Hieroglyphs blocks, runs
 * fonttools' `pyftsubset` (pip install fonttools brotli) on the @fontsource
 * woff2 and writes:
 *   src/fonts/hieroglyphs.woff2  the subset font (committed)
 *   src/fonts/hieroglyphs.txt    the glyphs it holds (checked by test/fonts.test.ts)
 *
 * Re-run after adding a new hieroglyph anywhere in src/: the test fails
 * until you do.
 */
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'

export const HIEROGLYPH_RANGE: readonly [number, number] = [0x13000, 0x1345f]

/** Every hieroglyph used in the .ts files under `dir`, sorted. */
export function usedHieroglyphs(dir: string): number[] {
  const found = new Set<number>()
  const walk = (d: string): void => {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (p.endsWith('.ts')) {
        for (const ch of readFileSync(p, 'utf8')) {
          const cp = ch.codePointAt(0) ?? 0
          if (cp >= HIEROGLYPH_RANGE[0] && cp <= HIEROGLYPH_RANGE[1]) found.add(cp)
        }
      }
    }
  }
  walk(dir)
  return [...found].sort((a, b) => a - b)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = join(import.meta.dirname, '..')
  const require = createRequire(import.meta.url)
  const source = require.resolve(
    '@fontsource/noto-sans-egyptian-hieroglyphs/files/noto-sans-egyptian-hieroglyphs-egyptian-hieroglyphs-400-normal.woff2',
  )
  const cps = usedHieroglyphs(join(root, 'src'))
  const out = join(root, 'src/fonts/hieroglyphs.woff2')
  execFileSync(
    process.env.PYFTSUBSET ?? 'pyftsubset',
    [
      source,
      `--unicodes=${cps.map((c) => `U+${c.toString(16).toUpperCase()}`).join(',')}`,
      '--flavor=woff2',
      '--layout-features=*',
      '--no-hinting',
      '--desubroutinize',
      '--name-IDs=*',
      `--output-file=${out}`,
    ],
    { stdio: 'inherit' },
  )
  writeFileSync(join(root, 'src/fonts/hieroglyphs.txt'), String.fromCodePoint(...cps) + '\n')
  console.log(`${cps.length} glyphs -> ${out} (${statSync(out).size} bytes)`)
}
