# Travers Park Chronicles — Game Design & Blueprint (Canon)

**Project Folder:** `/Users/computer/Projects/travers-park-chronicles`  
**Genre:** 2.5D Pre-Rendered Isometric Exploration, Cozy Routine & Mystery RPG  
**Protagonists:** Jusselia Molina (2L CUNY School of Law student) & Spencer (her poodle/doodle companion)  
**Setting:** Jackson Heights, Queens (grounded in real streets/landmarks in `data/digital_twin/` and `data/gis/`, with fictionalized characters, interiors, and cases)

---

## 1. Locked Tech, Camera & Physics Spec
- **Engine & Delivery:** **Web (HTML5 / Canvas2D + JavaScript)** hosted free on **GitHub Pages**, packaged as an **Offline iOS PWA** (*Add to Home Screen* full-screen app, zero \$99 Apple Developer fee).
- **Controls:** **Mac keyboard** (WASD/Arrows + E/Space) AND **iPhone touch** (tap-to-walk pathfinding + tap-to-inspect).
- **Save System:** Automatic local browser saves (`localStorage` / `IndexedDB`) + **1-tap Export / Import Save (.json / save code)** for full protection across Safari clears or phone resets.
- **Visual Style:** **2.5D Pre-Rendered 2:1 Isometric Pixel Art** (`1px` crisp outlines, warm painterly lighting).
- **Camera Orientation (Locked):** **Fixed 2:1 Orthographic Isometric** (45° diagonal grid, zero vanishing point, smooth follow-panning, integer/nearest-neighbor pixel scaling—no free 3D camera rotation).
- **Physics & Depth (Locked):** 2D character sprites moving on a baked **walkable elevation grid** (stairs/multi-level support + prop collision), paired with **Depth16 + foreground overlay PNGs** so Jusselia & Spencer walk cleanly behind railings, trees, counters, and walls.
- **Art Renderer (Locked):** **Gemini Neon** (quickest in browser) + **ComfyUI + Qwen-Image-Edit on Google Colab** (strictest Depth/Canny ControlNet lock) over Three.js orthographic 3D grayboxes (zero Blender).

---

## 2. Full-Game Vision & Core Pillars
- **Long-Term Scope:** A full, **EarthBound-scale** multi-episode RPG blending the best storytelling elements of **EarthBound** and **Resident Evil**. Jusselia (a 2L CUNY Law student) uncovers and tackles legal issues deeply intertwined with Jackson Heights history and cultures—spanning zoning laws, immigration policy, criminal legal systems, gentrification, community organizing, small businesses, real estate interests, and global politics.
- **Gameplay Mix (Episode 1 Target):** **~80% cozy exploration + Resident Evil clue/key-item puzzles**, **~20% EarthBound-style turn-based encounters** (1–2 encounters in Episode 1).
- **The 3 Pillars:**
  1. **Stardew Valley Layer:** Time-of-day lighting shifts, neighborhood NPC routines/banter, cozy errands, and local shops.
  2. **EarthBound Layer:** Quirky modern Queens humor, expressive dialogue/emotes, Spencer's comic-relief reactions, and punchy turn-based encounters (rolling HP/Resolve tension + Queens/legal-flavored skills).
  3. **Resident Evil Layer:** Interconnected zone-by-zone rooms and street blocks, inspectable redacted documents, key items, locked doors, and tense atmospheric mood shifts.

---

## 3. Episode 1 (v1.0 Ship Target — Anti-Drift Boundary)
Built episode-by-episode so every chapter ships playable to your friend. **Episode 1** covers the opening route from `docs/DIGITAL_TWIN_AND_OPENING_ROUTE_2026-12-13.md` across **4 interconnected zones**:
1. **Zone 1 — US Post Office Lobby (`78-02 37th Ave`):** Pick up long-awaited, heavily redacted records; learn movement, inspection, and inventory.
2. **Zone 2 — 78th St & 37th Ave → 77th St Tree Walk:** Sunny neighborhood stroll, NPC banter, Spencer interactions, and neighborhood context/clues.
3. **Zone 3 — Under the 7 Train (Roosevelt Ave):** Elevated-track shadows, passing train rumble, and dramatic lighting shift from bright sun to moody grey.
4. **Zone 4 — Upstairs at Solange's Spa (fictional interior near `79-17 Roosevelt Ave`):** Resident Evil-style room puzzle/investigation + climactic reveal—Jusselia uncovers an illegal sex work and human trafficking operation exploiting both undocumented migrant sex workers and U.S. citizen sex workers—plus 1–2 EarthBound-style encounters that launch the wider multi-episode story.

### Episode 1 Definition of Done

Episode 1 is finished when all of the following are true.

- [ ] A new player can collect the parcel, follow the clue through all four zones, solve the upstairs investigation, complete the one or two planned encounters, and reach a clear chapter ending without developer help.
- [ ] The Director approves the walk from the Post Office through the neighborhood, the exterior's geographic and architectural fidelity, the street activity, and the chapter's pacing and ending. Lighting and audio carry the in-scope story beats.
- [ ] Each shipped zone passes the [seven automated gates](ARCHITECTURE.md#11-mandatory-pre-handoff-automated-qa-gates). Mac keyboard and physical iPhone Safari playthroughs confirm the required controls and HUD. The installed iPhone Home Screen build opens offline in both orientations, restores progress after a cold launch, and passes save export, import, and update checks.
- [ ] The approved build is published on GitHub Pages and a friend can start it from the release link.

Treat a blocked required route or story action, an unapproved required exterior, a reproducible crash, loss of progress, or failure of a supported control or offline flow as a release blocker. Once the checklist passes, ship Episode 1. Additional blocks, optional systems, and polish beyond the approved chapter go into a later release backlog.

### Full-Game Finish Milestone

The full game is finished when the approved episodes and required locations within the documented world boundary are shipped, a new player can complete the story through its approved ending, and a save can carry progress across episodes on the supported platforms. The final episode list, case outcomes, ending, and required playable locations still need Director approval. Those decisions will set the finite full-game scope. Episode 1 is the current release commitment.

---

## 4. Phased Build Order (Camera & Physics First)
- **Phase 0 — Setup & Repo Lock:** Folder cleaned, 2.5D isometric skills installed, `GAME_DESIGN.md` & `AGENTS.md` locked, GitHub repo + GitHub Pages initialized.
- **Phase 1A — Engine Foundation:** Prove the reusable HTML5/Canvas2D runtime in the plain test map before painted-scene review. Run the common engine checks described in [ARCHITECTURE.md §11](ARCHITECTURE.md#11-mandatory-pre-handoff-automated-qa-gates):
  1. Exact 2:1 isometric coordinate projection & smooth panning camera.
  2. Walkable elevation grid, prop collision, keyboard + iPhone tap-to-walk pathfinding, and Spencer follow-AI.
  3. Dialogue input ownership, portal transitions, local progress, and offline recovery. The world remains driven by geometry as its presentation changes.
- **Phase 1B — Painted-Scene Regression & Director Review:** Run the same engine checks against each playable scene, then verify the painted geometry and occlusion with the seven gates. For the current foundation pass, Zones 1 and 2 both need fresh evidence and Director review before further art work or Zone 3.
- **Phase 2 — Episode 1 Skeleton (Zones 1–4):** Connect all 4 zones with exits, dialogue box, clue notebook, and local + 1-tap Export/Import saves.
- **Phase 3 — Gameplay Pillars:** Add sun-to-grey mood lighting shift, Resident Evil clue/key-item puzzle, and 1–2 EarthBound-style encounters.
- **Phase 4 — Audio, Offline PWA & Friend Ship:** Add Queens ambient audio, Offline PWA Service Worker + iPhone Home Screen icon, iPhone Safari QA, and publish Episode 1 live on GitHub Pages.
