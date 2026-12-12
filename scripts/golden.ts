/**
 * Writes the golden replay fixtures (test/replays/golden.json): bot runs on
 * levels covering every mechanic, recorded with the CURRENT simulation.
 *
 *   npx tsx scripts/golden.ts        # only after a deliberate SIM_VERSION bump
 *
 * test/sim.golden.test.ts replays them in Node and scripts/engines.ts in
 * real browsers; any hash change without a version bump is a regression.
 */
import { writeFileSync } from 'node:fs'
import { defaultParams, encodeLog, SIM_VERSION, toBase64, type SimParams } from '../src/core/sim'
import { HUMAN, PERFECT, WEAK, playLevel, type BotSkill } from './simBot'

interface Case {
  name: string
  level: number
  skill: BotSkill
  tweak?: (p: SimParams) => void
}

const CASES: Case[] = [
  { name: 'L1 perfect', level: 1, skill: PERFECT },
  { name: 'L1 human', level: 1, skill: HUMAN },
  { name: 'L3 ice', level: 3, skill: HUMAN },
  { name: 'L6 shot limit', level: 6, skill: HUMAN },
  { name: 'L10 boss', level: 10, skill: HUMAN },
  { name: 'L13 timer', level: 13, skill: HUMAN },
  { name: 'L16 stone', level: 16, skill: PERFECT },
  { name: 'L23 tide', level: 23, skill: HUMAN },
  { name: 'L27 twin', level: 27, skill: HUMAN },
  { name: 'L36 chameleon', level: 36, skill: HUMAN },
  { name: 'L40 boss stone', level: 40, skill: PERFECT },
  { name: 'L60 boss chameleon', level: 60, skill: HUMAN },
  { name: 'L100', level: 100, skill: HUMAN, tweak: (p) => (p.lives = 1) },
  {
    name: 'L20 boosters golden streak',
    level: 20,
    skill: HUMAN,
    tweak: (p) => {
      p.boosters = { startBomb: true, aimLine: true, extraLife: true }
      p.golden = true
      p.winStreak = 4
      p.assistFails = 2
    },
  },
  // An old client's portrait squash: ignored, the board is canonical.
  { name: 'L45 legacy squash', level: 45, skill: HUMAN, tweak: (p) => (p.squash32 = 17) },
  { name: 'L50 weak, lives lost', level: 50, skill: WEAK },
  { name: 'L77 weak', level: 77, skill: WEAK },
  // Hero powers, cast as soon as charged (every power family: timed, shot mods, strikes, stash).
  ...(
    [
      ['lion', 12], ['octopus', 14], ['phoenix', 18], ['robot', 21], ['owl', 25], ['fox', 30], ['panda', 33],
      ['scarab', 41], ['cobra', 44], ['dragon', 47], ['anubis', 52], ['sphinx', 55], ['pharaoh', 58],
      ['kitsune', 64], ['sobek', 70], ['unicorn', 73], ['chameleon', 80], ['cat', 85], ['turtle', 95], ['penguin', 7],
      ['bunny', 9], ['axolotl', 11], [null, 15],
    ] as const
  ).map(([hero, level]) => ({ name: `L${level} hero ${hero}`, level, skill: HUMAN, tweak: (p: SimParams) => (p.hero = hero) })),
  { name: 'L90 weak twin boss', level: 90, skill: WEAK },
]

export function goldenCases(): Array<{ name: string; params: SimParams; log: string; hash: number }> {
  return CASES.map((c, i) => {
    const params = defaultParams(c.level, 1000 + i * 7919)
    c.tweak?.(params)
    const { rec } = playLevel(params, c.skill, i + 1)
    return { name: c.name, params, log: toBase64(encodeLog(rec.log())), hash: rec.sim.hash() }
  })
}

if (process.argv[1]?.endsWith('golden.ts')) {
  const cases = goldenCases()
  writeFileSync('test/replays/golden.json', JSON.stringify({ simVersion: SIM_VERSION, cases }, null, 1) + '\n')
  console.log(`wrote ${cases.length} golden replays for SIM_VERSION ${SIM_VERSION}`)
}
