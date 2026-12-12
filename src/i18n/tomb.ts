/**
 * Strings of the replay-backed modes: the Daily Tomb, friend ghost duels
 * and the run ticket. Own file (no merge hotspot), same four locales and
 * the same typed-dictionary rule as ./variety.ts.
 *
 * `{n}`-style placeholders are filled by `tt(key, { n: 3 })`.
 */
import { getLocale, type Locale } from './index'

const en = {
  openingTomb: 'Opening the tomb…',
} as const

type Keys = keyof typeof en

const STRINGS: Record<Locale, Record<Keys, string>> = {
  en,
  tr: {
    openingTomb: 'Mezar açılıyor…',
  },
  az: {
    openingTomb: 'Məzar açılır…',
  },
  ru: {
    openingTomb: 'Гробница открывается…',
  },
}

export function tt(key: Keys, vars: Record<string, string | number> = {}): string {
  const raw = STRINGS[getLocale()][key] ?? STRINGS.en[key]
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`))
}
