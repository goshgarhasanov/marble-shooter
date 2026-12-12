/**
 * Display-name normalisation. Names are drawn on a canvas (never as HTML),
 * so the concern is impersonation on the boards, not injection:
 *  - NFKC folds compatibility forms (full-width letters, ligatures, styled
 *    maths letters) into the plain ones;
 *  - invisible characters (format controls, bidi marks and isolates, zero
 *    width joiners, Hangul and braille fillers) are removed;
 *  - runs of spaces collapse to one (control characters stay, and fail NAME_RE);
 *  - a name mixing Latin with Cyrillic or Greek look-alikes is folded into
 *    its majority script, so "Pаvel" with a Cyrillic "а" becomes "Pavel".
 * Pure Cyrillic, Greek, Turkish or Azerbaijani names are left as typed.
 * Boards also show the end of the player id, so two players can never
 * look the same even with identical names.
 */

const INVISIBLE = /[\p{Cf}\p{Zl}\p{Zp}\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180F\u2800\u3164\uFE00-\uFE0F\uFFA0]/gu

/** Cyrillic letters that are drawn like a Latin one. */
const CYRILLIC_LATIN: Record<string, string> = {
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ԛ: 'q', ԝ: 'w', һ: 'h', ӏ: 'l',
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X', У: 'Y', І: 'I', Ј: 'J', Ѕ: 'S',
}
/** Greek letters that are drawn like a Latin one. */
const GREEK_LATIN: Record<string, string> = {
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X', ο: 'o', ν: 'v',
}
const invert = (m: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(m)) if (!(v in out)) out[v] = k
  return out
}
const LATIN_CYRILLIC = invert(CYRILLIC_LATIN)
const LATIN_GREEK = invert(GREEK_LATIN)

type Script = 'latin' | 'cyrillic' | 'greek'
function scriptOf(ch: string): Script | null {
  if (/\p{Script=Latin}/u.test(ch)) return 'latin'
  if (/\p{Script=Cyrillic}/u.test(ch)) return 'cyrillic'
  if (/\p{Script=Greek}/u.test(ch)) return 'greek'
  return null
}

/** Folds look-alike letters of the minority scripts into the majority script. */
export function foldConfusables(name: string): string {
  const counts: Record<Script, number> = { latin: 0, cyrillic: 0, greek: 0 }
  const chars = [...name]
  for (const ch of chars) {
    const s = scriptOf(ch)
    if (s) counts[s]++
  }
  const used = (Object.keys(counts) as Script[]).filter((s) => counts[s] > 0)
  if (used.length < 2) return name
  // Ties go to Latin, then Cyrillic.
  const major: Script = counts.latin >= counts.cyrillic && counts.latin >= counts.greek ? 'latin' : counts.cyrillic >= counts.greek ? 'cyrillic' : 'greek'
  return chars
    .map((ch) => {
      const s = scriptOf(ch)
      if (!s || s === major) return ch
      if (major === 'latin') return (s === 'cyrillic' ? CYRILLIC_LATIN : GREEK_LATIN)[ch] ?? ch
      // Majority Cyrillic/Greek: a Latin look-alike goes to that script.
      if (s === 'latin') return (major === 'cyrillic' ? LATIN_CYRILLIC : LATIN_GREEK)[ch] ?? ch
      // Cyrillic inside Greek or the reverse: through Latin.
      const viaLatin = (s === 'cyrillic' ? CYRILLIC_LATIN : GREEK_LATIN)[ch]
      return (viaLatin && (major === 'cyrillic' ? LATIN_CYRILLIC : LATIN_GREEK)[viaLatin]) ?? ch
    })
    .join('')
}

/** The stored form of a display name (validate it with NAME_RE afterwards). */
export function normalizeName(raw: string): string {
  const s = raw.normalize('NFKC').replace(INVISIBLE, '').replace(/\p{Zs}+/gu, ' ').trim()
  return foldConfusables(s)
}

/** Board tag: the last four characters of the public player id. */
export const playerTag = (publicId: string | null | undefined): string => (publicId ?? '').slice(-4)
