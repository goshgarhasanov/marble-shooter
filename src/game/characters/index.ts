/** Registry of the painted shop characters (heroes), keyed by catalog id. Add a new hero's art here. */
import type { CharacterArt } from './kit'
import { anubis, bunny, cat, fox, kitsune, lion, panda, sphinx, unicorn } from './mammals'
import { axolotl, chameleon, cobra, dragon, octopus, owl, penguin, phoenix, robot, scarab, sobek, turtle } from './creatures'

/** Painter per character id (see kit.ts `CharacterArt`). */
export const CHARACTER_ART: Record<string, CharacterArt> = Object.fromEntries(
  [turtle, penguin, bunny, cat, panda, axolotl, fox, owl, chameleon, octopus, cobra, scarab, lion, unicorn, sphinx, sobek, anubis, robot, kitsune, phoenix, dragon].map((a) => [a.id, a]),
)
