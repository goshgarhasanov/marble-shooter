# Open user requests (2026-12-09), in priority order

Keep this list in sync. Each finished item = version bump + CHANGELOG + tag.

1. **Premium shop** (IN PROGRESS):
   - 💎 Gems, a second currency. Earned from: the first 3-star clear of a level (+1), the all-missions bonus (+1), daily day 7 (+5), each achievement (+1).
   - Premium frogs: king, galaxy, magma, crystal, cyber, prism (`src/game/frogStyles.ts`, painter hooked into `textures.ts` paintFrog).
     The user said they must look *really* premium. Add an in-game aura pulse and sparkles.
   - Premium marble sets: pearl, chrome, neon, gem, galaxy, swirl (`src/game/marbleStyles.ts`, paintStyledMarble). DONE painter.
   - Shop: three tabs (boosters / frogs / marbles), premium badge, previews.
   - The server must also handle gems: a `users.gems` column, earning rules, buying with gems, equipping a marble set.
2. **100 unique, living backgrounds** (DONE on feat/backgrounds, with per-level music): the user wants a graveyard with burning flames, ruins, underwater, … with no repeats up to level 100.
   Plan: 20 scene archetypes × 5 variants (time of day / weather / palette / layout seed) = 100.
   - Archetypes: graveyard, ruins, underwater, volcano, haunted castle, jungle temple, desert pyramids, ice cave, night city, mushroom forest, sky islands, coral reef, crystal cave, steampunk factory, cherry-blossom Japan, aurora tundra, swamp, space station, candy land, pirate cove.
   - Each archetype has parallax silhouette layers plus animated life: flames, bubbles, fish, bats, fog, lightning, rain, snow, lava, fireflies, aurora.
   - `levelTheme` picks archetype and variant per level, so no two levels share both.
2b. **Main menu: Egyptian mood**: pyramids, mummies in the background, an ancient/hieroglyph-style title font (Greek/Egyptian feel), sand, torches, a sun disc. This is the first impression.
3. **Graphics "4K, 3D-like"**: the user says the graphics are not good. Needed:
   - Deeper 3D marble shading (specular highlight, reflection map, rim light, cast shadow on the track).
   - A 3D track with bevel and depth plus ambient occlusion; a 3D frog.
   - Lighting, bloom-like glow, depth of field in the background.
4. **Levels feel identical, so the game is not motivating**. Variety is needed:
   - Level goals/types: e.g. boss levels, timed levels, limited shots, stone or locked marbles, two tracks, moving holes, a reverse chain.
   - A world map with chapters and visible progress.
   - Rewards and unlocks along the way, and a new mechanic every few levels.
5. **Research competitors** (Zuma Deluxe/Revenge, Luxor, marble-shooter mobile hits): what is missing, what do others do, what did we forget? Write the findings to docs/RESEARCH.md and turn them into tasks.
6. Still unanswered: what "/us" meant.
