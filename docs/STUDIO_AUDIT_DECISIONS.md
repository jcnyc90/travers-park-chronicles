# Travers Park Chronicles — Studio Foundation Audit & Locked Blueprint (`5 of 5` Locked)

**Last Updated:** 2026-12-24
**Status:** `/grill-me` Audit Complete — **All `5 of 5` Core Decisions LOCKED by Creative Director (Josh)**  
**Phase 0 complete locally.** See the [collaboration log](DIRECTOR_COLLABORATION_LOG.md) for backups, the Desk and verification. Phase 1 starts with the opening walk review. The audit and inventory below record conditions at decision time.

---

## 0. Handoff Banner for Any LLM (Gemini, Antigravity Desktop/iPhone, Codex, Claude, OpenCode, Qwen)

1. **All 5 Studio Audit decisions are LOCKED (§4 below).** Do **not** re-interview Josh on these 5 decisions unless he explicitly asks to revise one.
2. **Always follow Josh's Working-Style Protocol ("Anchor + Capture + Return"):**
   - Keep replies short and in plain-English bullets (zero developer jargon; never ask Josh to run terminal commands or review raw code).
   - When Josh shares stream-of-consciousness insights or new realizations mid-task, **capture every insight into §6 (Director Parking Lot), answer his concern plainly, and calmly return to the active step** without losing the blueprint.
3. **Strict Execution Sequence (§5 below):** Complete **Phase 0 (Studio Unification, Traffic Light & Director Desk)** first, then **Phase 1 ("Golden Slice" Feel, Physics, Living Neighborhood & Pixel Barista Cohesion Gate)**, before touching Zone 3/4 mystery rooms or Episode 2 battle menus.

---

## 1. Plain-English Audit Summary: What's Strong vs. What Held Your Studio Back

### What You Built That Is Already Strong (Keep 100%)
- **Extraordinary Real-World Queens Foundation:** 397 verified Jackson Heights block dossiers (`docs/dossiers/blocks/`), 48,859 local NYC Open Data records (`data/full_world_nyc/`), and dated street/character reference photos (`references/`).
- **Rock-Solid World-Space Math & Physics Core:** True 3D metric coordinates `(u, v, z)` in meters (`worldPhysics.js`), stair/curb elevation, 8-direction wall-sliding, tap-to-walk A* pathfinding, Spencer's anti-snag breadcrumb leash (`companionAI.js`), and `uint16` `Depth16` software occlusion (`renderer25d.js`).
- **Smart Delivery & Save Stack:** Free GitHub Pages HTML5/Canvas2D offline iPhone + Mac PWA with versioned IndexedDB/localStorage saves, 1-tap export/import backup codes (`saveSystem.js`), and a strict 7-Gate headless Playwright/Chrome QA runner (`tests/`).
- **Right Art Toolchain Identified:** Cayden's open-source **Pixel Barista V6.2** skills (`nb3-pixel-scene-craft`, `nb3-pixel-character-craft`, `pixel-water-and-25d-layers`).

### Five Root Causes That Held the Studio Back (Now Resolved by Decisions #1–#5)
1. **Two Unsynced Folders:** Codex smartly created the `travers-park-chronicles-milestone-a` Git worktree on Dec 18 to protect uncommitted files in `travers-park-chronicles`. Leaving it open long-term while `docs/dossiers/`, `references/photos/`, and `.agents/skills/` stayed uncommitted on `main` meant the active engine folder couldn't see your Queens data or skills, and now both folders hold uncommitted work.
2. **Four Conflicting Art Rules:** `ARCHITECTURE.md` locked oversized `96×48` Full HD single-shot paintings (~9× extra iPhone RAM, causing "Pixel Soup" and frozen painted props), `GAME_DESIGN.md` + NB3 skills demanded `32 px/m` pixel art, and legacy `visual-director-qa` still ordered agents to build *"Paseo Park Chronicles"* in Godot.
3. **37th Ave Camera & "Sawed-Off Building Stump" Bug:** Using a single `SE → NW` outdoor camera without a separate roof-peel layer forced the Zone 2 blockout to chop south-curb landmarks (US Post Office, P.S. 69) off at `0.66 m` ankle height, leave the north side of 37th Ave empty, and flip Zone 1's exit door 180°.
4. **Missing "Golden Slice" Feel, Living Neighborhood & Cohesion (Plus `main.js` Bloat):** `web/src/main.js` grew to 1,024 lines (~7× its 150-line cap), review helpers leaked into `web/src/engine/`, Zone 1 / Zone 2 / corner blockout look like three different games, audio is a `0.05s` synth beep, and tree breeze, real neighbor variety, 7-Train rumble/shadows, and mystery lock puzzles aren't wired yet.
5. **No Multi-AI Traffic Light & Too Much Developer Friction:** No lockfile stopped two LLMs from editing simultaneously, shared handoff docs (`GEMINI.md`, `DIRECTOR_COLLABORATION_LOG.md`) were missing, and tools like `QuickRun.swift` required terminal commands instead of a visual Creative Director desk.

---

## 2. Five World-Building Pillars + Game Feel Audit Scorecard

| Pillar | What's Strong Today | What Was Weak / Missing | Locked Fix |
| :--- | :--- | :--- | :--- |
| **1. Geospatial Accuracy** *(Real NYC map math)* | 397 block dossiers + GIS metric transform into `(u, v, z)` meters (`0.25 m` NavGrid). | Literal `1:1` walking across 10 Queens blocks (`~1,300 m`) takes `~8.5 min` nonstop one way. | Keep `1:1` human/building scale & true street math; condense only repetitive mid-block apartment bays `~2.2×–2.5×` + add brisk jog (`3.2–4.2 m/s`). |
| **2. Geospatial Fidelity** *(Real block, shop & sign order)* | Verified storefront rosters, street sign wording checks, and dated photo rules. | Old painted Zone 2 hallucinated buildings out of order; new blockout left north side of 37th Ave blank. | Populate *both* curbs from block dossiers in exact real-world sequence; verify sign wording + blade angle in Director Desk. |
| **3. Architectural Fidelity** *(True massing, stories & doors)* | Dossiers record exact floor counts, roof heights, year built, and historic district flags. | Post Office & P.S. 69 were chopped off at `0.66 m` ankle height; south-facing facades couldn't be admired. | Render full-height buildings on both curbs via `04_top_overlay_rgba.png` + local Roof-Peel halo around Jusselia + pop-up close-up cards on south-curb landmarks. |
| **4. Spatial Continuity** *(Seamless navigation)* | Continuous `(u, v, z)` outdoor path + breadcrumb companion follow across block joins. | Zone 1 Post Office interior exit flipped 180° relative to 37th Ave; risk of jarring corner camera cuts. | Lock **one unbroken North-Up (`SE → NW`) compass** across all outdoor Queens streets (zero corner flips); align interior doorway entry/exit vectors; use *Resident Evil* angles indoors only. |
| **5. Environmental Animation** *(Living neighborhood)* | Fixed-timestep loop + 1 prototype scheduled neighbor & crosswalk timer (`streetLife.js`). | Frozen painted trees, placeholder recolored sprite, no 7-Train shadow/rumble, `0.05s` beep audio. | Ship 4 living layers in Canvas2D: whole-pixel tree wind sway, varied scheduled neighbors + signals, 7-Train rumble/scrolling shadow + mood lighting shift, and real Queens street audio. |
| **6. Game Feel & Cohesion** *(The 3Cs & Golden Slice)* | Responsive tap-to-walk A*, wall-sliding, and crisp integer Retina scaling. | Flat `2.6 m/s` speed, untuned walk cycle at new scale, 3 mismatched visual styles across zones. | Make the **"Golden Slice Feel & Cohesion Gate"** (`Post Office ↔ 37th Ave & 78th–77th St`) mandatory before building later mystery rooms or Episode 2 battle menus. |

---

## 3. Original Audit Inventory: What to Keep, Edit, Create, Archive & Remove

- **KEEP:** `data/digital_twin/`, `data/gis/`, `data/full_world_nyc/` (gitignored local), `docs/dossiers/blocks/` (397 dossiers), `references/photos/`, `references/characters/`, `.agents/skills/nb3-pixel-*`, `.agents/skills/pixel-water-and-25d-layers`, `web/src/engine/` core modules (`worldPhysics.js`, `companionAI.js`, `isoCamera.js`, `renderer25d.js`, `saveSystem.js`, `stateMachine.js`), and `tests/` 7-Gate QA suite.
- **EDIT / REFACTOR:**
  - `ARCHITECTURE.md` & `GAME_DESIGN.md` — Replace the conflicting `96×48` smooth-HD lock with Pixel Barista V6.2 (`32 px/m`, `3×` crisp zoom), Option A North-Up + local Roof-Peel + Landmark Postcards, `~2.2×–2.5×` mid-block signature pacing, and Episode 1 pure story/mystery scope (deferring turn-based showdowns to Episode 2).
  - `AGENTS.md` — Point to single unified folder, `.studio/ACTIVE_AGENT_LOCK.json` traffic-light check, `docs/STUDIO_AUDIT_DECISIONS.md`, and Josh's **"Anchor + Capture + Return"** rule.
  - `web/src/main.js` — Split the 1,024-line monolith back under clean modular controllers (`<= 200` lines per module) and move corner-review UI (`streetUI.js`) out of `web/src/engine/` into `web/src/ui/` or `web/src/review/` so `engine/` stays 100% content-free.
  - `web/src/engine/renderer25d.js` — Add `topOverlay` local Roof-Peel halo around Jusselia/Spencer, whole-pixel foliage wind sway, and dithered mood/lamp lighting.
- **CREATE:**
  - `.studio/ACTIVE_AGENT_LOCK.json` + `pipeline/studio_lock.mjs` — Multi-AI red/green traffic light so Codex, Gemini, and Claude never edit simultaneously.
  - `GEMINI.md`, `CLAUDE.md`, and `docs/DIRECTOR_COLLABORATION_LOG.md` — Cross-LLM startup pointers so any AI picks up seamlessly on Mac or iPhone even after usage limits.
  - `web/studio.html` (or local **Visual Director Desk** server mode) — Zero-code browser dashboard with 1-tap **Play**, **iPhone Wi-Fi QR code**, **Real Photo vs. Block Map vs. Game Scene** comparison, lighting mood buttons, and plain-English **7-Gate Green/Red Health Check**.
  - `pipeline/audit_sprites.mjs` — Automated `dotomata`-style sprite QA (`57px` Jusselia height ruler, exact foot row, zero blurry halo pixels).
  - `web/data/items.json` & `web/data/puzzles.json` + `web/src/engine/puzzleSystem.js` — Tactile *Resident Evil* key-item, code, and redacted-document clue locks (after Golden Slice approval).
- **ARCHIVE / REMOVE:**
  - Archive `.agents/skills/visual-director-qa/` into `.agents/skills_archived_godot/` (retiring legacy *"Paseo Park Chronicles"* Godot instructions).
  - After full safety backup + clean Git commit/merge into `travers-park-chronicles`, retire the permanent `travers-park-chronicles-milestone-a` worktree (allowing future AIs to use *temporary, short-lived* worktrees only during isolated engine tests that merge back immediately after QA).

---

## 4. The 5 Locked `/grill-me` Decisions (Canonical Record)

1. **Visual Style & Pipeline (`LOCKED`):** Cayden's **Pixel Barista V6.2** at native `32.0 ortho-px/m` `2:1` isometric `storybook-ink` pixel art (`3×` crisp integer zoom in HTML5/Canvas2D offline iPhone PWA, ~9× lower RAM) + automated `57px` sprite QA + Canvas2D whole-pixel tree wind sway & dithered lighting.
2. **Camera & Spatial Continuity (`LOCKED`):** **Option A Outdoors** (one unbroken North-Up `SE → NW` compass across all Queens streets, zero 180° corner flips, full-height buildings on both curbs + soft local Roof-Peel halo around Jusselia) + ***Resident Evil* Fixed-Camera Indoors & Pop-Up Landmark Close-Up Cards** for south-facing facades like the Post Office.
3. **Street Scale & Walking Pacing (`LOCKED`):** ***EarthBound* "Signature Block" Proportion** — 100% real human/building scale and 100% real street, corner, landmark, courtyard, and named storefront order, with `~2.2×–2.5×` mid-block compression on repetitive residential bays + walk/brisk-jog (`3.2–4.2 m/s`) so `74th St ↔ 80th & Northern` takes `~1.5–2 min` one way (and Episode 1's opening route takes `~45–60 sec` pure walk / `5–8 min` exploring).
4. **Gameplay, Feel & Episode 1 Scope (`LOCKED`):** **"Golden Slice Feel & Cohesion First" → Pure Story, Living Neighborhood & *Resident Evil* Mystery in Episode 1.** Nail Game Feel (3Cs), Physics + Roof-Peel, Living Neighborhood (tree breeze, varied neighbors, signals, 7-Train rumble/shadows, real Queens audio), and Pixel Barista cohesion across `Post Office ↔ 37th Ave / 78th–77th St` *first*; finish Episode 1 with redacted documents, locked-door puzzles, and clue-driven dialogue upstairs at `79-17`, saving turn-based *EarthBound* verbal showdowns for Episode 2.
5. **Studio Setup, Multi-AI Safety & Director Workflow (`LOCKED`):** **One Permanent Unified Home Folder (`travers-park-chronicles`) + Multi-AI Traffic Light Lock + 1-Click Visual "Director Desk" Browser Page** (full backup first; temporary short-lived AI worktrees permitted only for isolated engine experiments that merge back immediately after QA).

---

## 5. Ordered Execution Roadmap (Zero-Code Creative Director Milestones)

- **Phase 0 — Safe Backup, Folder Unification, Multi-AI Traffic Light & Visual Director Desk *(Completed locally on December 20)*:**
  1. Create a timestamped safety backup archive of both folders before touching Git.
  2. Commit uncommitted work cleanly on both branches, merge `codex/milestone-a` into `travers-park-chronicles` (`main`) with zero lost files, and clean up the permanent duplicate worktree.
  3. Update `ARCHITECTURE.md`, `GAME_DESIGN.md`, `AGENTS.md`, and add `GEMINI.md`, `CLAUDE.md`, `docs/DIRECTOR_COLLABORATION_LOG.md`, and the `.studio/ACTIVE_AGENT_LOCK.json` Traffic Light; archive legacy `visual-director-qa`.
  4. Split `web/src/main.js` cleanly, purify `web/src/engine/`, keep `7/7` automated QA gates green, and launch Josh's **Visual Director Desk** (`studio.html` with 1-tap Play, iPhone Wi-Fi QR code, Photo/Map/Scene compare, lighting toggles, and Green/Red Health Check).
- **Phase 1 — The "Golden Slice" Feel, Physics, Living Street & Cohesion Gate (`Post Office ↔ 37th Ave & 78th–77th St`):**
  - Build the unified `32 px/m` Pixel Barista `C0` style lock, Jusselia (`57px`) & Spencer 8-dir sheets, local Roof-Peel halo, Pop-Up Post Office facade card, tuned walk/brisk-jog feel, tree wind sway, varied neighbors, crosswalk signals, and real Queens street audio—pausing for Josh's physical iPhone sign-off.
- **Phase 2 — Roosevelt Ave Under the 7 Train (`Zone 3` Living Atmosphere):**
  - Extend the continuous North-Up outdoor walk down 77th St onto Roosevelt Ave with passing 7-Train steel rumble, scrolling track shadows, and the `sunny_morning → under_7_train → moody_grey` mood shift.
- **Phase 3 — Upstairs at Solange's Spa (`Zone 4` *Resident Evil* Investigation & Episode 1 Ending):**
  - Wire `items.json` + `puzzles.json` locked doors/buzzers, redacted mail + Legal Pad clue payoffs, clue-gated dialogue climax at `79-17`, and Episode 1 ending.
- **Phase 4 — Physical iPhone Offline PWA Sign-Off & Friend Release Link:**
  - Verify Home Screen offline cold-launch, portrait + landscape HUD, save export/import, and publish Episode 1 live on GitHub Pages.

---

## 6. Captured Director Insights / Parking Lot

- December 21 · Stylized animation breakthrough (`M2` locked). Josh rejected ChatGPT's external SE 01/02 procedural vector-IK walk because both characters still walked robotically, noting that clinical human/dog biomechanics feel stiff in a cozy game. After comparing 4 character styles and 9 pet styles across indie, Nintendo, Pixar, AAA, and feature animation on a fixed Camera B Jackson Heights sidewalk, Josh explicitly approved and locked **Jusselia `C1` (Storybook "On Twos" — 8.5 FPS stepped walk / 12 FPS leaning run)** and **Spencer `S5` (Disney/Ghibli Feature-Film Fluid Stride — 12 FPS 6-pose spine-wave walk with coiled gather & chest-dip catch / 13 FPS rotary gallop)**.

- December 20 · Josh authorized the southeast walk rebuild for both characters, preserving likenesses and travel speed. Show a side-by-side video before any other direction. [Comparison](corner/se-walk-rebuild.mp4). Visual approval is pending.

- December 20 · Josh says the revised motion looks worse. He describes robotic, horse-like legs and fast skating. He requested a southeast-only review of existing shoe and paw contacts on fixed pavement, preserving likenesses and speed. [Review findings](SE_CONTACT_REVIEW.md). The revision is rejected.

- December 20 · Josh’s screenshots at 12:21:14 and 12:21:19 show Jusselia changing from her detailed appearance to a chunky pixelated one. He also reports rapid, military-looking steps and crossing legs outside sprint. Treat the southeast pilot as rejected. Compare ordinary walking, jogging and a change of direction at the same zoom. Preserve her recognizable face, proportions, clothing and normal travel pace. “Sprint” is interpreted here as the 3× control.

- December 20 Flintstones walk diagnosis & Step 2/3 approval. After playtesting Step 1 (`600fdba`), Josh reported Jusselia's walk still felt like the Flintstones legs spinning in place. Pixel/timing measurements found two root causes: (1) 6 of 8 directions (`se, e, ne, nw, w, sw`) in the legacy `jusselia_iso8.png` sheet duplicate the same right leg in Col 0 and Col 2 (`open → shut → open → shut` with zero left-leg alternation or knee-bend passing), and (2) `3.6 m/s` (`10.8 m/s` on `3×`) without `3×` stride scaling forced `313–939` leg snaps/min. Josh approved both fixes via choice cards: (a) Step 2 smooth speed-matched Spencer follow with clean U-turns and open-sidewalk side-stepping (single-file in narrow doors/stairs), and (b) Step 3 four-call Pixel Barista Southeast `2×4` walk & jog pilot (`jusselia` walk/jog, `spencer` walk/trot) before expanding to the remaining 7 directions.

- December 20 animation decision. Josh wants the full [character motion plan](CHARACTER_MOTION.md), including Jusselia's weight and personality, Spencer's natural movement, Rosa's reactions and contact sounds. Prepare the plan, tests and checkpoint now. Start gameplay changes in the next implementation session. Keep the existing controls and travel pace. Visual approval remains open.

- December 20 motion review. After the foot placement pass, Josh still sees floating and wants Jusselia to feel alive and fluid. Character motion is an open visual issue. Review actual play at gameplay size, including time spent standing still, before judging the result.

- December 20 follow-up. Josh said everything looked good except that the characters seemed to float. Keep the controls and pace. Check the contact of shoes and paws with the sidewalk, both at rest and in motion.

- December 20 street test. Josh found the temporary scenery and objective confusing and the blocks felt long. Put the next action in the game, make the test art explicit, support continuous thumb steering and provide a 3× speed toggle. Review the new pace on a phone before changing any mapped distances.

- All items captured during the 2026-12-20 `/grill-me` session (Mac + iPhone continuity, cross-LLM quota handoff, Multi-AI Traffic Light, "Anchor + Capture + Return" working style, "Golden Slice Feel & Cohesion First" gate, and Codex's Git-worktree safety rule) have been promoted into **§0–§5** above.

- December 21, 2026 · Josh authorized M3 on main from `668ebfc1` for southeast only. Use M1 masters to produce independent C1 and S5 clips, implement D05 while keeping legacy sheets working, record fixed-pavement playback at 1× and 0.25×, and report C1–C10 and the seven scene gates. Keep M2 prototype pixels and rejected vector rigs out of the game. [The M3 review](m3-se/README.md) still needs an explicit Director decision before expanding to M4.

## 7. Director-approved character foundation decisions — December 20, 2026

Approved by the Director in ChatGPT; documentation authorization only. Implementation, artwork and runtime changes are not authorized by this approval. No character prototype or current build is visually approved by this record.

- D01 — Preserve Jusselia's identity and storybook aesthetic.
- D02 — Reconstruct her anatomical and animation foundation.
- D03 — Prototype a hybrid pose-guided animation pipeline.
- D04 — Establish a canonical character model sheet.
- D05 — Replace lowest-pixel-only grounding with explicit anatomical registration.
- D06 — Require independent idle, walk and jog animations.
- D07 — Require anatomically correct support and flight phases.
- D08 — Freeze animation expansion until one direction passes visual review.
- D09 — Introduce ten dedicated character QA gates.
- D10 — Require exact-build QA evidence and explicit Director approval.
- D11 — Strengthen shared AI coordination and attribution rules.
- D12 — Apply the new character standards to future NPCs and Spencer.
- D13 — Retain the existing Canvas2D engine and world-space architecture.
- D14 — Preserve historical assets for comparison and rollback.

These decisions supersede conflicting character-production instructions, not the existing story, camera, scale, controls or release scope. Detailed contracts: [motion](CHARACTER_MOTION.md), [visual glue](VISUAL_GLUE.md), [architecture](../ARCHITECTURE.md), [agent rules](../AGENTS.md). Numerical tolerances, rig tooling and final master artwork remain subject to calibration and approval.

## 8. Director-approved M2 locomotion style direction — December 21, 2026

Approved by the Director in Gemini Antigravity after rejecting the external `SE 01` / `SE 02` procedural vector-limb + pasted-head studies (*“they still walk robotic”*). Visual reference: [M2-C1-S5-Approved-Showroom.html](../references/characters/m2-2026-12-21/M2-C1-S5-Approved-Showroom.html). Complete continuity record: [TPC-Studio-Handoff-v1.15.md](../references/characters/m2-2026-12-21/TPC-Studio-Handoff-v1.15.md).

- **Jusselia (`C1 · Storybook “On Twos”`):** Full-body hand-inked storybook frames (zero procedural vector limbs or pasted cutout heads), stepped at **`~8.5 FPS` walk** (`Left-Contact → Left-Pass → Right-Contact → Right-Pass`) and **`12 FPS` 3× sprint** (`~10–12°` lean, `~7 px` airborne arc) over smooth `60 FPS` world-space travel, with fixed `D05` anatomical sole/pelvis grounding (no lowest-pixel `groundFrame()` auto-shift). `CUNY` stays strictly on her anatomical right outer leg and `ESA` on her left.
- **Spencer (`S5 · Disney / Ghibli Feature-Film Fluid Stride`):** Full-body hand-inked storybook frames (zero 4-leg procedural spider-IK tubes), running a **`12 FPS` 6-pose hand-drawn walk loop** (`reach → front-catch chest dip → coiled mid-stride gather → opposite extension → front-catch chest dip → weight transfer`) with visible S-curve spine wave (`+2.5°` chest dip absorbing weight as tail curves high, `-2°` rise on reach, `~3 px` coiled gather suspension) and **`13 FPS` 4-phase rotary gallop on 3× sprint** at `0.62 m` neutral crown scale (`37.6%` of Jusselia's `1.65 m`).

**Scope boundary:** This locks **M2 locomotion style direction only**. Raw feel-test images in the showroom must not ship directly into `web/` (Jusselia's temporary sprint poses showed minor `CDNY` / `WSA` leg-text drift and a repeated arm swing on `sprint_L`). Production `M3` Southeast sprite sheets, `D05` runtime grounding registration, `C1–C10` Southeast QA, `M4` 8-direction expansion, and `C9` physical iPhone 14 checks remain pending.


## 9. Institutionalized Dec 20 Master Roadmap (M0–M6), World Data Vault & Outdoor Style References — December 24, 2026

- **Dec 20 Audit Archived & Adopted:** [docs/studio-audit/2026-12-20/MASTER_ROADMAP.md](studio-audit/2026-12-20/MASTER_ROADMAP.md), `CODEX_REVIEW.md`, `GEMINI_REVIEW.md`, and `SHA256SUMS` (`109/109` verified).
- **Five Confirmed Governance Principles:** (1) lock governance/audit rules before rebuilding; (2) preserve Jusselia's identity while refining anatomy/proportions; (3) compare methods with quality over speed; (4) Creative Director approves major milestones while agents own low-level technical details; (5) co-develop Jusselia and Spencer together as an inseparable lead pair at every milestone.
- **Canonical Milestone Ladder (`M0–M6`) & Parallelism Rule:** `M0` Audit/Roadmap (adopted) → `M1` 8-Dir Masters (`137ac6f`, Director approved) → `M2` SE Locomotion Styles (`C1 + S5`, `668ebfc`, Director approved) → `M3` SE Gameplay Clips + `D05` Registration (`?review=corner&pilot=m3`, build `51c0d6542c0332652527`, `7/7` pass, awaiting explicit Director visual sign-off) → `M4` Remaining 7 Directions (`NW` Batch 1 staged in `references/characters/m3-nw/`: Jusselia NW v3 approved `b8d29db`, Spencer NW rerolls unapproved candidates; zero promotion into `web/` default play before M3 SE approval) → `M5` Golden Slice Outdoor & Interior Integration (`Post Office ↔ 37th Ave` + physical iPhone sign-off) → `M6` Reusable NPC Standards & Episode 1 Zones 3–4 Release. Prep may parallelize under `references/` or isolated pilots without bypassing Director gates.
- **Studio Roles & Gate Thresholds:** Director = major creative/visual/scope sign-off; ChatGPT = planning/audit/coordination; Codex = engineering/runtime/QA; Gemini/Antigravity = visual direction/art/anatomy/world craft. `7/7` scene + `C1–C10` character gates mandatory; `<= 2 px` marked flat-contact drift (`32 px/m` eq.) and `<= 12` scene-px hold are active diagnostics; `1 px` drift, `3%` limb, and `2%` scale remain calibration candidates alongside mandatory `1×` + `0.25×` visual review.
- **Shared Read-Only `Jackson_Heights_World_Data_Vault` (`WORLD_DATA_POLICY.md`):** Google Drive ID `10Mx05yVeLkHMBCUCwOJRs_VUdmOa9lcC` (local Mac read-only sync `/Users/computer/Library/CloudStorage/GoogleDrive-jcnyc90@gmail.com/My Drive/Jackson_Heights_World_Data_Vault/`). Strictly read-only (zero game code, saves, or project names inside). Enforces the **3-Step Digital Twin Standard** (Flat Grid & Open Data first [`37th Ave` even = south, odd = north]; **Mandatory Photo-First Reference Gate** [3–5 yr public photos + June 2025 `78-02` ADA ramp; flag unverified facades]; **80–85% Playable Digital Twin Art** skipping duplicate curb clutter) and provides 6 verified Zone 1 NYC Open Data layers: `citi_bike_stations_zone1.json` (**station `6365.10`, 21 docks, field-confirmed by Josh on the 79th St east flank / SW corner of 37th Ave & 79th St of `78-02` Post Office**), `linknyc_kiosks_zone1.json`, `ers_alarm_boxes_zone1.json`, `dot_traffic_signals_zone1.json`, `dep_catch_basins_manholes_zone1.json`, and `street_directions_and_sign_rules_zone1.json`.
- **Locked Outdoor Pixel-Art Style Targets (Read-Only):** `/Users/computer/Desktop/Inspo/03_target_style_2_pixel_art_sidewalk.JPG` and `/Users/computer/Desktop/Inspo/04_target_style_2_pixel_art_intersection.JPG` set the target North-Up scrolling pixel-art streetscape look; align camera/projection with character rendering before replacing shipped outdoor bundles.
