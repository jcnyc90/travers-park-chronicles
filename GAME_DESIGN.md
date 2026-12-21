# Travers Park Chronicles — Game Design & Blueprint (Canon)

> **Character canon update (D01–D14, December 20):** Preserve Jusselia's recognizable face, curls, glasses, clothing, lettering, backpack and sneakers in the hand-inked storybook aesthetic. Reconstruct the anatomical and motion foundation, not her identity. Establish an approved canonical turnaround and prototype pose-guided artwork before expanding animation directions. Apply the same identity and construction discipline to NPCs and species-appropriate standards to Spencer. Retain the existing Canvas2D game, world scale, camera, controls and story scope. Character production approval requires the ten character gates and explicit Director sign-off in addition to existing release gates. See [approved decisions](docs/STUDIO_AUDIT_DECISIONS.md#7-director-approved-character-foundation-decisions--december-20-2026) and [motion contract](docs/CHARACTER_MOTION.md). Earlier character plans are historical where they conflict. No runtime or art change authorized yet.

**Project Folder:** `/Users/computer/Projects/travers-park-chronicles`  
**Genre:** 2.5D Pre-Rendered Isometric Exploration, Cozy Routine & Mystery RPG  
**Protagonists:** Jusselia Molina (2L CUNY School of Law student) & Spencer (her poodle/doodle companion)  
**Setting:** Jackson Heights, Queens (grounded in real streets/landmarks in `data/digital_twin/` and `data/gis/`, with fictionalized characters, interiors, and cases)

---

## 1. Locked Tech, Camera & Physics Spec
- **Engine & Delivery:** **Web (HTML5 / Canvas2D + JavaScript)** hosted free on **GitHub Pages**, packaged as an **Offline iOS PWA** (*Add to Home Screen* full-screen app, zero \$99 Apple Developer fee).
- **Controls:** **Mac keyboard** (WASD/Arrows + E/Space) AND **iPhone touch** (tap to walk, tap to inspect or drag the 360° pad). Tap 3× or press Shift to toggle faster travel. The opening street test includes a gold button that guides the player to the next clue.
- **Save System:** Automatic local browser saves (`localStorage` / `IndexedDB`) + **1-tap Export / Import Save (.json / save code)** for full protection across Safari clears or phone resets.
- **Visual Style:** **2.5D Pre-Rendered 2:1 Isometric Pixel Art** (`1px` crisp outlines, warm painterly lighting).
- **Camera Orientation (Locked):** **Fixed 2:1 Orthographic Isometric** (45° diagonal grid, zero vanishing point, smooth follow-panning, integer/nearest-neighbor pixel scaling—no free 3D camera rotation).
- **Physics & Depth (Locked):** 2D character sprites moving on a baked **walkable elevation grid** (stairs/multi-level support + prop collision), paired with **Depth16 + foreground overlay PNGs** so Jusselia & Spencer walk cleanly behind railings, trees, counters, and walls.
- **Art pipeline** · Pixel Barista V6.2 storybook ink, native 32 ortho-px/m, crisp 3× target and eight-direction sheets. Use the Three.js graybox and the shared projection in [architecture](ARCHITECTURE.md). Keep one outdoor compass through corners. Indoors, use fixed views with consistent doorway directions. Reveal the party through nearby roofs and show close-up cards for landmarks.

---

## 2. Full-Game Vision & Core Pillars
- **Long-Term Scope:** A full, **EarthBound-scale** multi-episode RPG blending the best storytelling elements of **EarthBound** and **Resident Evil**. Jusselia (a 2L CUNY Law student) uncovers and tackles legal issues deeply intertwined with Jackson Heights history and cultures—spanning zoning laws, immigration policy, criminal legal systems, gentrification, community organizing, small businesses, real estate interests, and global politics.
- **Episode 1** · Explore the neighborhood, inspect documents, follow clues and solve key-item puzzles. Turn-based verbal showdowns start in Episode 2.
- **The 3 Pillars:**
  1. **Stardew Valley Layer:** Time-of-day lighting shifts, neighborhood NPC routines/banter, cozy errands, and local shops.
  2. **EarthBound Layer:** Quirky modern Queens humor, expressive dialogue/emotes, Spencer's comic-relief reactions, and, from Episode 2, turn-based encounters (rolling HP/Resolve tension + Queens/legal-flavored skills).
  3. **Resident Evil Layer:** Interconnected zone-by-zone rooms and street blocks, inspectable redacted documents, key items, locked doors, and tense atmospheric mood shifts.

---

## 3. Episode 1 (v1.0 Ship Target — Anti-Drift Boundary)
Built episode-by-episode so every chapter ships playable to your friend. **Episode 1** covers the opening route from `docs/DIGITAL_TWIN_AND_OPENING_ROUTE_2026-12-13.md` across **4 interconnected zones**:
1. **Zone 1 — US Post Office Lobby (`78-02 37th Ave`):** Pick up long-awaited, heavily redacted records; learn movement, inspection, and inventory.
2. **Zone 2 — 78th St & 37th Ave → 77th St Tree Walk:** Sunny neighborhood stroll, NPC banter, Spencer interactions, and neighborhood context/clues.
3. **Zone 3 — Under the 7 Train (Roosevelt Ave):** Elevated-track shadows, passing train rumble, and dramatic lighting shift from bright sun to moody grey.
4. **Zone 4 — Upstairs at Solange's Spa (fictional interior near `79-17 Roosevelt Ave`):** Resident Evil-style room puzzle/investigation + climactic reveal—Jusselia uncovers an illegal sex work and human trafficking operation exploiting both undocumented migrant sex workers and U.S. citizen sex workers and opens the wider investigation.

### Episode 1 Definition of Done

Episode 1 is finished when all of the following are true.

- [ ] A new player can collect the parcel, follow the clue through all four zones, solve the upstairs investigation, and reach a clear chapter ending without developer help.
- [ ] The Director approves the walk from the Post Office through the neighborhood, the exterior's geographic and architectural fidelity, the street activity, and the chapter's pacing and ending. Lighting and audio carry the in-scope story beats.
- [ ] Each shipped zone passes the [seven automated gates](ARCHITECTURE.md#11-mandatory-pre-handoff-automated-qa-gates). Mac keyboard and physical iPhone Safari playthroughs confirm the required controls and HUD. The installed iPhone Home Screen build opens offline in both orientations, restores progress after a cold launch, and passes save export, import, and update checks.
- [ ] The approved build is published on GitHub Pages and a friend can start it from the release link.

Treat a blocked required route or story action, an unapproved required exterior, a reproducible crash, loss of progress, or failure of a supported control or offline flow as a release blocker. Once the checklist passes, ship Episode 1. Additional blocks, optional systems, and polish beyond the approved chapter go into a later release backlog.

### Full-Game Finish Milestone

The full game is finished when the approved episodes and required locations within the documented world boundary are shipped, a new player can complete the story through its approved ending, and a save can carry progress across episodes on the supported platforms. The final episode list, case outcomes, ending, and required playable locations still need Director approval. Those decisions will set the finite full-game scope. Episode 1 is the current release commitment.

---

## 4. Phased Build Order

- **Phase 0 — Studio.** Combine both local histories, synchronize instructions, coordinate writers and launch the [Director Desk](docs/DIRECTOR_COLLABORATION_LOG.md).
- **Phase 1 — Opening walk.** Prove movement on the plain map, then test the Post Office and both existing street builds. Review geography and controls before new paint. Bring the Post Office through 78th and 77th Streets to one standard for art, full-height buildings, roof visibility, walk and jog, Spencer, tree movement, neighbors, signals and Queens audio. Obtain physical iPhone approval before expanding.
- **Phase 2 — Roosevelt Avenue.** Bring the seamless walk under the 7 train with moving shadows, rumble and the story lighting shift.
- **Phase 3 — Upstairs mystery.** Connect the four zones, resolve the records through key items, locked doors and clue-driven conversations, and finish Episode 1.
- **Phase 4 — Release.** Verify the installed iPhone game, both orientations, offline cold start, backups and updates. Publish the approved chapter.

## Decisions

December 20, 2026 · The [character motion plan](docs/CHARACTER_MOTION.md) sets the order for the Phase 1 walk, companion behavior, expressions and sound. Keep the existing controls and travel pace. Judge the result in motion at gameplay size. Implementation and visual approval are pending.

On December 20, 2026, the [five Director decisions](docs/STUDIO_AUDIT_DECISIONS.md) superseded the previous HD art and Episode 1 combat targets. This keeps the first release focused on exploration, neighborhood detail and the investigation. The art conversion and street pacing changes belong to Phase 1.
