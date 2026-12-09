# Open user requests (2026-12-09), in priority order

Keep this list in sync. Each finished item = version bump + CHANGELOG + tag.

1. **Premium shop** (IN PROGRESS):
   - 💎 Gems, a second currency. Earned from: the first 3-star clear of a level (+1), the all-missions bonus (+1), daily day 7 (+5), each achievement (+1).
   - Premium frogs: king, galaxy, magma, crystal, cyber, prism (`src/game/frogStyles.ts`, painter hooked into `textures.ts` paintFrog).
     The user said they must look *really* premium. Add an in-game aura pulse and sparkles.
   - Premium marble sets: glass, metal, neon, gem, galaxy …
   - Shop: three tabs (boosters / frogs / marbles), premium badge, previews.
   - The server must also handle gems: a `users.gems` column, earning rules, buying with gems, equipping a marble set.
2. **Graphics "4K, 3D-like"**: the user says the graphics are not good. Needed:
   - Deeper 3D marble shading (specular highlight, reflection map, rim light, cast shadow on the track).
   - A 3D track with bevel and depth plus ambient occlusion; a 3D frog.
   - Lighting, bloom-like glow, depth of field in the background.
3. **Levels feel identical, so the game is not motivating**. Variety is needed:
   - Level goals/types: e.g. boss levels, timed levels, limited shots, stone or locked marbles, two tracks, moving holes, a reverse chain.
   - A world map with chapters and visible progress.
   - Rewards and unlocks along the way, and a new mechanic every few levels.
4. **Research competitors** (Zuma Deluxe/Revenge, Luxor, marble-shooter mobile hits): what is missing, what do others do, what did we forget? Write the findings to docs/RESEARCH.md and turn them into tasks.
5. Still unanswered: what "/us" meant.
