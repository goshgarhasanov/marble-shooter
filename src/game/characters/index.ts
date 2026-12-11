import type { CharacterArt } from './kit'
import { anubis, bunny, cat, fox, kitsune, lion, panda, sphinx, unicorn } from './mammals'
import { axolotl, chameleon, cobra, dragon, octopus, owl, penguin, phoenix, robot, scarab, sobek, turtle } from './creatures'

export const CHARACTER_ART: Record<string, CharacterArt> = Object.fromEntries(
  [turtle, penguin, bunny, cat, panda, axolotl, fox, owl, chameleon, octopus, cobra, scarab, lion, unicorn, sphinx, sobek, anubis, robot, kitsune, phoenix, dragon].map((a) => [a.id, a]),
)
