# ARCHITECTURE.md — Travers Park Chronicles Technical Canon

> **Approved character architecture addendum (D01–D14):** The following [character contract](#character-animation-contract-d01d14) supersedes conflicting older sprite grounding and character acceptance instructions. D05 anatomical registration is implemented in the isolated M3 pilot (`?review=corner&pilot=m3`) awaiting explicit Director visual sign-off; default story sheets remain legacy until M3/M4 approval.

**Status:** Updated for the [Director decisions of December 20, 2026](docs/STUDIO_AUDIT_DECISIONS.md)
**Companion Docs:** `GAME_DESIGN.md` (story & Episode 1 scope), `AGENTS.md` (agent operating rules)  
**Rule:** Every agent (Gemini, OpenCode, local Qwen, Colab) MUST follow these contracts verbatim. No Phase 1A engine code may deviate from this specification without explicit Director sign-off.

---

## 1. Signed-Off Architectural Decisions (Locked)
1. **Depth16 Standard:** All zones use **V6.2 `uint16` Depth16 (`D = R * 256 + B`)**. The legacy 511px V2.0 encoding (`R * 2 + parity`) is permanently retired.
2. **iPhone Orientation Parity:** HUD, modals, and camera MUST work cleanly in **both Portrait and Landscape** on iPhone Safari (never landscape-only).
3. **Episode 1 Clock Scope:** Episode 1 uses **story-triggered time & lighting phases** (`sunny_morning` → `under_7_train` → `moody_grey` → `dim_interior`), while keeping the JSON schema forward-compatible for full Stardew-style daily NPC schedules in Episode 2+.
4. **Pixel Barista V6.2 production target** (Phase 1)
   - Use the same 32.0 ortho-px/m horizontal ruler at 30° elevation and 45° azimuth for indoor and outdoor assets. Export the camera projection to the bundle. Target 3× integer display and audit Jusselia’s 57 px sheet height, foot row and edges with Spencer at gameplay size. Recheck the art and depth together before replacing a bundle.
   - Keep both curbs full height, with a separate top overlay and a soft local roof reveal around the party. Preserve a north-up SE-to-NW outdoor compass without corner flips. Use aligned fixed indoor views and close-up landmark cards. Tree movement uses whole pixels. Use dithered lighting where appropriate.
   - Keep people, buildings, entrances and crossings at real scale and retain verified storefront order. Map repetitive mid-block residential stretches to about 1/2.2–1/2.5 of their length. Document the source-to-play mapping and apply it consistently before exporting geometry, triggers and navigation. Preserve the raw GIS. Target a 3.2–4.2 m/s brisk jog and 45–60 seconds of uninterrupted opening travel. Verify by playtest.
   - **Unified Realistic-Cozy Character Proportions:** Every human NPC (postal clerks, neighbors, shopkeepers) MUST match Jusselia's realistic-cozy proportions (`~5.5` heads tall, clean fine dark ink linework, warm gouache shading)—never mixing chibi/big-head NPCs with realistic-proportioned Jusselia.
   - **Soft Semi-Transparent Occlusion Fade (NO Green Dotted X-Ray):** Walking behind glass doors, awnings, or tree canopies (`G = 128` in `depth16.png`) renders a clean **42% soft semi-transparent fade** through the occluder—permanently retiring the retro green pixelated Bayer X-Ray.
5. **Repo Hygiene:** Unused `godot-*` skills are archived in `.agents/skills_archived_godot/`. All runtime code lives under `web/`.

---

## 2. Coordinate Systems & Single Source of Truth

### Strict 3-Space Separation (One-Way Pipeline)
1. **World Space `(u, v, z)` — ONLY Source of Truth (Meters)**
   - `u` = East-Southeast axis along the 45° room/street grid (meters).
   - `v` = South-Southwest axis along the 45° room/street grid (meters).
   - `z` = Elevation above ground floor in meters (`0.0` = main floor).
   - **Rule:** Physics, collision, A* pathfinding, Spencer's follow AI, interactable radii, doorway triggers, NPC positions, and save files operate **exclusively** in `(u, v, z)`. Never store or simulate physics in 2D screen pixels.
2. **Projection Space `(sx, sy)` — Pure Read-Only Rendering Math**
   - Converts World `(u, v, z)` to logical scene pixels `(sx, sy)` using exact constants loaded from `zone_meta.json`:
     ```text
     sx = originX + (u - v) * (tileW * 0.5)
     sy = originY + (u + v) * (tileH * 0.5) - z * zScalePxPerMeter
     ```
   - Derive `tileW`, `tileH` and `zScalePxPerMeter` from the same camera, including the diagonal basis. Verify the 2:1 ratio and projection of a one-meter step on each axis. The existing painted zones and corner still use legacy 96 × 48 tiles and 83.1384 px/m elevation. Keep those values for regression until the corresponding art, camera, fixtures and tests migrate together.
   - Screen taps convert `(clientX, clientY) → (sx, sy) → (u, v)` by intersecting the camera ray against the zone's World NavGrid heightmap, then pass `(u, v)` to World-Space A*.
3. **Baked 2D Art & Depth Space (Pixel Buffers)**
   - Used strictly for drawing and occlusion testing (`base.png`, `depth16.png`, `water.png`).
   - Every Three.js graybox export MUST emit `zone_meta.json` containing `{ sceneW, sceneH, originX, originY, tileW, tileH, zScalePxPerMeter, camForwardZ, worldBounds, navGrid }` so graybox and runtime remain locked `1:1` with zero drift.

---

## 3. Physics, Collision, Elevation & Companion AI

### World-Space Movement & Wall Sliding
- **8-Dir Keyboard Mapping:** Map screen-relative WASD/Arrows directly to World `(du, dv)` unit vectors:
  - Up (`W`): `(-1, -1)` | Down (`S`): `(+1, +1)` | Left (`A`): `(-1, +1)` | Right (`D`): `(+1, -1)`
  - Normalize vector length, multiply by `speedMetersPerSec * dt`.
- **Collision Capsule:** World-space circle in `(u, v)`: Jusselia `radius = 0.28m`, Spencer `radius = 0.20m`.
- **Separate-Axis + Doorway Corner-Assist Slide:** Resolve `u` movement first, then `v` independently. If an axis is blocked within `0.22m` of an open doorway edge perpendicular to the block, nudge gently toward the opening so characters never snag on corners or doorframes.
- **Tap-to-Walk A\*:** Run 8-direction A* on the `0.25m` World `(u, v)` NavGrid. Disallow diagonal corner-cutting if either adjacent cardinal cell is blocked; add a small wall-proximity cost bias so paths stay centered in hallways/sidewalks; apply line-of-sight string-pulling to smooth waypoints.

### Elevation & Stairs
- Each `0.25m` NavGrid cell stores `{ walkable: bool, floorZ: float, surfaceId: int }`.
- Stepping from cell A to cell B requires `|floorZ(B) - floorZ(A)| <= 0.32m` (climbs stairs/curbs smoothly, blocks walking off sheer ledges).
- Bilinearly interpolate `actor.z` across the 4 nearest walkable NavGrid cell centers so actors glide smoothly up stairs without vertical popping.

### Snag-Proof Companion AI (Spencer)
1. **Distance-Sampled Breadcrumbs:** Record Jusselia's `(u, v, z)` into a ring buffer only when she moves `>= 0.25m` from the previous breadcrumb (never frame-rate dependent).
2. **Smooth Follow, U-Turns & Side-Stepping:** Keep the `0.85m` leash start and `0.70m` stop buffer. Advance Spencer's paw phase from actual post-collision horizontal meters traveled (excluding snaps/loads). Match Jusselia's actual travel pace continuously once moving (up to `1.05×` her speed to catch up). Prune stale behind-companion breadcrumbs on reversals when clear walkable line-of-sight exists, waiting cleanly for her to pass rather than backtracking. Hold a persistent lateral sidewalk offset (`~0.49m` beside, `~0.55m` trailing) when wide open clearance (`>= 0.52m` capsule) exists, collapsing automatically to single-file through narrow doorways and stairs.
3. **Stuck Detection & Recovery:** If Spencer advances `< 0.05m` for `0.35s`, run World-Space A* to Jusselia's `(u, v)`. If separated `> 6.0m`, stuck `> 2.5s`, or after a zone transition, softly reposition him to Jusselia's last valid breadcrumb behind her.

---

## 4. 2.5D Rendering, Depth16 & Asset Pipeline Contract

### Per-Zone Asset Bundle (`web/assets/zones/<zone_id>/`)
All PNGs must be lossless (`imageSmoothingEnabled = false`, zero JPEG ringing):
- `base.png` — Painted `2:1` isometric pixel art (`1px` `#241d22` structural ink, neutral cool-grey ground albedo `R - B <= 18` for clean real-time lighting shifts).
- `depth16.png` — Lossless RGBA occluder buffer:
  - `A = 255`: vertical occluder (walls, counters, railings, tree trunks, canopies); `A = 0`: floors, stairs, rugs (zero foot clipping).
  - `D = R * 256 + B` (`uint16`, up to `65,535px`, zero overflow on multi-story zones).
  - `G = 0`: solid hard occlusion; `G = 128`: overhead canopy / awning / 7-train trestle or glazing (42% sprite opacity per §1).
- `water.png` *(optional)* — `pixel-water-and-25d-layers` channel contract (`R` water type, `G` shoreline SDF, `B` obstacle distance), stepped at `7 FPS` (or `3 FPS` calm puddles).
- `zone_meta.json` — Camera projection constants, `0.25m` World NavGrid, spawns, exits, interactables, NPC anchors, and lighting preset.
- **Route A 2.5D Trees:** Keep trees out of 3D grayboxes (`canopy_px == 0`); leave empty stone tree pits in `base.png` and render `1:1` 2.5D tree sprites sorted by trunk `(u, v)` with 42% soft-fade canopies.

### Runtime Rendering Performance Rules
- **Zero Per-Frame Canvas Allocations:** Load pre-baked sprite sheets (`jusselia_iso8.png`, `spencer_quad_iso8.png`) once at startup into cached offscreen `ImageData` buffers.
- **Explicit Foot Anchor:** Every character `sprite_meta.json` defines `anchorX = cellW / 2`, `anchorY = cellH - 4` so feet plant on exact projected `(sx, sy)`.
- **Fast Composite Buffer:** Composite the native logical frame into a single pre-allocated `Uint32Array` buffer (copy base pixels once, blit depth-sorted actors against `depth16` in tight integer loops—never call `getImageData` per actor on the live canvas).
- **Lighting & Mood Overlays:** Apply Zone 3's bright-sun-to-moody-grey transition via a lightweight color-grading + scrolling 7-train shadow-band pass driven by `zone_meta.json` triggers (`4×4` Bayer shadow dithering at dusk/indoors; clean `1.0` pass-through in bright daylight).

### Cross-Zone Style Lock & Zero Hand-Guessed Boxes Rule
- Store the canonical **Master Style Swatch (`C0`)** and **Cool-Grey Ground Craft Twin** in `references/style_lock/`. Every zone paint pass MUST reference these swatches and pass `audit_map_completeness.py` (`R - B <= 18`, `delta_rb <= 15`).
- **STRICT BAN ON HAND-GUESSED COLLISION / DEPTH BOXES:** Never hand-guess rough rectangular `(u, v)` boxes for `depth16.png` or `navGrid` on top of a freehand 2D image. For all new zones, export `depth16.png` and `navGrid` mathematically from the **3D Three.js graybox first** and paint locked `(+0, +0)` over it (`IoU >= 0.99`). When locking a Director-edited 2D image, extract **exact pixel-accurate foreground prop silhouettes** directly from the painted image (perimeter flood-fill over floor colors) and derive `navGrid` footprints from those exact silhouettes—guaranteeing **0 ghost-occlusion pixels** on open floor.

### Exterior World Build Instructions

- **Geospatial accuracy.** Start with the relevant block dossiers, GIS records, dated photos, the read-only `Jackson_Heights_World_Data_Vault` (`WORLD_DATA_POLICY.md` Photo-First Gate + 6 Zone 1 NYC Open Data streetscape layers, including Citi Bike `6365.10` on the 79th St east flank of `78-02` Post Office), and `/Users/computer/Desktop/Inspo/03_target_style_2_pixel_art_sidewalk.JPG` & `04_target_style_2_pixel_art_intersection.JPG`. Record each feature's source, date, stable ID where available, and which properties the source verifies. Convert map coordinates into the shared local metric frame once. Preserve scale and alignment through the Three.js graybox, NavGrid, and projection. Compare the walkable layout and landmarks with the source in plan view. Document discrepancies and approved gameplay exceptions. Label provisional geometry and omit unverified fixture placements pending evidence.
- **Geospatial fidelity.** Lay out the route in the real order of blocks, intersections, and crossings. Put each named building and storefront on its verified frontage. Treat each street sign's wording, support, position, and orientation as separate facts to verify against dated references. Review the route at player scale so the street sequence and sightlines read correctly.
- **Architectural fidelity.** Build each structure from its identified footprint and sourced roof height. Use the dossier and photos to check the number of stories, roof form, façade bays, entrances, and stairs. Model verified entrances at the correct building and elevation before locating interaction anchors. Export the approved geometry and its navigation and occlusion data together using the locked projection.
- **Spatial continuity.** Build connected outdoor paths in a shared `(u, v, z)` frame. Join sidewalk and crossing geometry and verify capsule clearance at every join. Keep the camera, player position, Spencer's follow state, and the active walking path continuous across exterior asset boundaries. Use the transition mode for doors into separate interiors. If exterior assets need partitioning for memory, keep their boundaries transparent to the player and test the production approach within the memory contract in §8.
- **Environmental animation and reactivity.** Keep pedestrians and animated or reactive props in separate world-anchored layers composited with the existing depth rules. Define routes, phases, triggers, and responses in content data and run gameplay state on the fixed timestep in §8. Use the Episode 1 story phases from §1 and the schedule-ready structure in §5. In the blockout, show one ambient routine while the player stands still and one visible response as the player approaches or interacts. Recheck the behavior on the return walk.

Review a source-aligned plan view and a continuous playable graybox before painting. The [opening route brief](docs/DIGITAL_TWIN_AND_OPENING_ROUTE_2026-12-13.md#exterior-blockout-approval) defines the Director's pass conditions. The [37th Avenue fixture](tests/street_review/README.md) demonstrates the blockout stage. Production exports and regression checks follow §11.

---

## 5. Data-Driven Game Systems (`web/data/`)

### Top-Level Mode State Machine
`EXPLORE` ↔ `TRANSITION` | `DIALOGUE` | `DOCUMENT_INSPECT` | `INVENTORY` | `ENCOUNTER` | `SAVE_MODAL`  
Only the active mode receives input; transitions clear held movement keys and active tap paths.

### Decoupled JSON Contracts (Episode 2+ = Data Only, Zero Engine Rewrites)
- **Zones (`web/data/zones/<zone_id>.json`):** `spawns`, `exits` (`boundsUV`, `targetZone`, `targetSpawnId`, `transitionStyle`, `requiresFlag`), `interactables`, `lighting` (`preset`, `triggers`).
- **Dialogue & Emotes (`web/data/dialogue/<id>.json`):** Node graph with `id`, `speaker`, `portrait`, `emote`, `text`, `choices[]`, `conditions` (`hasFlag`, `hasItem`), `effects` (`setFlag`, `addClue`, `giveItem`, `startEncounter`, `setLightingPreset`).
- **NPCs & Schedules (`web/data/npcs/<id>.json`):** `schedule: [ { phase, zoneId, u, v, facing, dialogueId, patrolWaypoints? } ]` — Episode 1 uses story-triggered phases; Episode 2+ can attach a daily clock without changing engine code.
- **Resident Evil Inventory, Redacted Documents & Puzzles (`items.json`, `documents.json`, `puzzles.json`):**
  - Inspectable redacted documents with per-line `redacted` flags, `revealConditionFlag`, and tappable `clueId` highlights that log into the Clue Notebook.
  - Declarative locked-door / keypad / key-item puzzles (`puzzleId`, `type`, `requiredItemId | solutionCode`, `unlocksExitId`, `onFailDialogueId`, `onSolveEffects`).
- **Episode 2+ only · EarthBound Encounters (`encounters/<id>.json`, `skills.json`):**
  - State machine: `PLAYER_MENU → TARGET_SELECT → ACTION_RESOLVE → ENEMY_TURN → VICTORY | REGROUP`.
  - Rolling Resolve odometer (`resolveCurrent` ticks smoothly toward `resolveTarget` at `~12 pts/sec`; healing or winning before it hits `0` saves the party member).

---

## 6. Save System, Versioning & Offline PWA

### Save Schema & Persistence
- **Primary Store:** IndexedDB (`tpc_saves_db`) with `localStorage` fallback mirror and `navigator.storage.persist()` requested on first user gesture.
- **Versioned World-Space Payload:**
  ```json
  {
    "schemaVersion": 1,
    "episode": 1,
    "savedAt": "2026-12-18T18:00:00Z",
    "checksum": "fnv1a-8hex",
    "zoneId": "z1_post_office",
    "clock": { "day": 1, "phase": "sunny_morning" },
    "party": {
      "jusselia": { "u": 4.5, "v": 6.0, "z": 0, "facing": "ne", "resolve": 40, "maxResolve": 40 },
      "spencer": { "u": 3.8, "v": 6.2, "z": 0, "facing": "ne" }
    },
    "inventory": [],
    "clues": [],
    "flags": {}
  }
  ```
- **Migrations & Safety:** Run sequential `MIGRATIONS[v → v+1]` on load; validate checksum, `zoneId`, and walkability of `(u, v)` (snap to zone `default` spawn if invalid). Support 1-tap `.json` file Export/Import + compact base64 Save Code copy/paste.

### Offline PWA (`manifest.json` + `sw.js`)
- Provide real `192×192` and `512×512` icons in `manifest.json` + `180×180` `apple-touch-icon` in `index.html`. Do NOT lock `"orientation": "landscape"`.
- Generate `asset-manifest.json` with a `buildVersion` stamp.
- `sw.js` caching policy: **Network-First** for `index.html`, `asset-manifest.json`, and `data/*.json`; **Cache-First** for versioned PNG/audio assets; precache **core engine + Episode 1 only** (lazy-cache Episode 2+ zones). Surface a non-blocking `"Update ready — Tap to refresh"` pill when a new version activates.

---

## 7. Input, UI & Cross-Device UX Parity

- **Integer Crisp Pixel Zoom:** Use integer scaling (`1×`, `2×`, `3×`, `4×`) calculated from `devicePixelRatio` so every pixel is razor-sharp with zero shimmering. Provide `Auto Crisp`, `Close`, and `Wide` presets.
- **Responsive Portrait & Landscape:** Use `100dvh` (not `100vh`) and `env(safe-area-inset-*)` on all HUD panels so iPhone Dynamic Island, notch, home indicator, and macOS Dock never clip UI.
- **Movement pad and speed** · A 360° pad maps a radial dead zone and proportional tilt through the inverse camera projection. Only sprite facing snaps to eight directions. Releasing or cancelling the pointer stops steering. Clear input on loss of focus and on mode changes. Tap 3× or press Shift to toggle three party movement steps per fixed tick. Check collisions, Spencer and exits at each step. Advance NPCs, signals, saves and camera once per tick. Speed mode is local to the current session. The street test uses 3.6 m/s normally and 10.8 m/s boosted. Other existing scenes use 2.6 and 7.8 m/s.
- **Touch & Keyboard Parity:**
  - Touch: Single tap ground = A* walk with ground-ring feedback; single tap interactable/NPC = walk to approach point and auto-trigger interaction on arrival; all buttons `>= 44×44px` CSS touch targets; `touch-action: none`.
  - Keyboard: WASD/Arrows, `E`/`Space`/`Enter` (interact), `I`/`Tab` (Inventory & Clue Notebook), `Esc` (close), `L` (dev-only debug overlay, disabled in production).
- **Readable Typography:** Render dialogue, Clue Notebook, redacted documents, and encounter menus in native HTML/CSS overlays (`>= 15px` body text, `>= 7:1` contrast, max 3 lines per dialogue page)—never on the low-res pixel canvas.

---

## 8. Simulation Determinism, Memory Lifecycle & iOS Audio

### Fixed-Timestep Simulation Loop
- Physics, Spencer AI, lighting timers and any future Episode 2 rolling-HP odometers MUST run on a **fixed timestep (`FIXED_DT = 1 / 60`, ~16.67ms)** inside a `requestAnimationFrame` accumulator loop (clamping incoming frame `dt <= 0.05s` to survive tab switches and Low Power Mode).
- Rendering reads interpolated positions; simulation logic never depends on variable monitor refresh rates (120Hz ProMotion vs. 60Hz vs. 30Hz).

### Active-Zone Memory Lifecycle (EarthBound-Scale Guardrail)
- Only **one** zone's decoded pixel buffers (`base`, `depth16`, `water`) may live in RAM at a time.
- Every zone transition MUST call `disposeZone(currentZone)` (clearing references to large `Uint32Array`/`ImageData` buffers and offscreen canvases) before allocating the next zone's buffers—keeping iPhone Safari well below its ~300–500 MB tab memory limit even at 50–100+ zones.

### iOS Safari Audio Contract (`web/src/engine/audioBus.js`)
- Use **Web Audio API** unlocked on the very first `pointerdown` / `keydown` user gesture.
- Maintain 3 independent gain buses: `music`, `ambience` (Queens street noise / 7-train rumble), and `sfx`, with smooth `linearRampToValueAtTime` crossfades on zone/mood transitions and a persistent HUD Mute toggle.
- **Format Lock:** Ship **`.mp3` or `.m4a` (AAC) only** (zero `.ogg` files, which break on iOS Safari).

---

## 9. Locked JSON Field-Name Contract (`zone_meta.json`)

Use these exact camelCase keys. Example values below describe the legacy painted lobby fixture. Read the projection from each export.

```json
{
  "schemaVersion": 1,
  "zoneId": "z1_post_office",
  "displayName": "US Post Office Lobby",
  "sceneW": 1920,
  "sceneH": 1080,
  "projection": {
    "originX": 958.5,
    "originY": 426.0,
    "tileW": 96,
    "tileH": 48,
    "zScalePxPerMeter": 83.1384,
    "camForwardZ": -0.5
  },
  "worldBounds": { "uMin": 0, "uMax": 10, "vMin": 0, "vMax": 10 },
  "navGrid": {
    "cellSizeMeters": 0.25,
    "cols": 40,
    "rows": 40,
    "walkable": [],
    "floorZ": [],
    "surfaceId": []
  },
  "spawns": {
    "default": { "u": 4.5, "v": 6.0, "facing": "ne" }
  },
  "exits": [
    {
      "id": "to_78th_st",
      "boundsUV": [4.0, 9.2, 6.0, 9.9],
      "targetZone": "z2_78th_77th_walk",
      "targetSpawnId": "from_post_office",
      "transitionStyle": "door",
      "requiresFlag": null
    }
  ],
  "interactables": [
    {
      "id": "redacted_mail",
      "label": "Redacted Mail Parcel",
      "u": 7.15,
      "v": 5.1,
      "approachU": 7.15,
      "approachV": 5.9,
      "radiusMeters": 1.4,
      "dialogueId": "z1_redacted_mail"
    }
  ],
  "lighting": {
    "preset": "sunny_morning",
    "triggers": []
  }
}
```

---

## 10. Repository Structure
```text
travers-park-chronicles/
├── GAME_DESIGN.md          # Story, Episode 1 scope & pillars
├── ARCHITECTURE.md         # Locked technical contracts (this file)
├── AGENTS.md               # Strict AI operating & anti-drift rules
├── docs/                   # Queens geography briefs, storefront rosters & 397 block dossiers (docs/dossiers/blocks/)
├── data/                   # Read-only GIS, digital_twin & local full_world_nyc/ (48,859 NYC Open Data records)
├── references/             # Real Queens photos, character refs, style_lock/
├── pipeline/               # Offline graybox exporter, asset bakers, NYC data & dossier scripts, QA runners
├── tools/director/         # Local Desk, outside the published game
├── web/                    # GitHub Pages deploy root (ONLY runtime files)
│   ├── index.html
│   ├── manifest.json
│   ├── sw.js
│   ├── assets/             # zones/, sprites/, audio/, icons/
│   ├── data/               # zones/, dialogue/, npcs/, items, documents, encounters
│   └── src/
│       ├── engine/         # Generic reusable systems (ZERO hardcoded story/zones)
│       ├── app/            # Session, party schema, input, zone loading and simulation
│       ├── ui/             # HUD, story, street and save controls
│       ├── review/         # Experimental pedestrian and signal presentation
│       └── main.js         # Thin bootstrapper (< 150 lines)
└── tests/                  # Automated Node + Playwright headless QA suite
```

---

## 11. Mandatory Pre-Handoff Automated QA Gates

*Local Mac Toolchain Note:* QA scripts MUST prepend `/opt/homebrew/bin` to `PATH` so Homebrew Node (`node`) and Google Chrome resolve consistently in non-login shells.

The seven gates provide the technical evidence for the [Episode 1 Definition of Done](GAME_DESIGN.md#episode-1-definition-of-done), which also requires a complete chapter playthrough, Director approval, physical iPhone verification, and publication.

The local [Director Desk](docs/DIRECTOR_COLLABORATION_LOG.md) records evidence for the exact game and test files. A corner-only lighting preview selects a tint from `web/data/episode.json` without changing the story phase. Phase 1 art and full streets remain pending.

### Engine verification before scene review

The plain test map is generated from world-space geometry under `tests/` and boots a temporary build of the shipping runtime. It has its own HTTP origin and save slot in the browser, two connected rooms, a narrow doorway, a blocker, stairs, a sheer ledge, and a checkpoint. The normal release manifest contains only shipped content. Plain geometry and actor markers are sufficient for this foundation stage.

Run `PATH="/opt/homebrew/bin:$PATH" node tests/run_foundation_qa.mjs`. It must pass the plain map first, including normalized eight-direction movement, wall sliding, touch routing, elevation, Spencer's follow, dialogue input ownership, positions and progress after reload, a failed transition, a failed update, and offline travel. Movement is also replayed with a changed Depth16 buffer to verify that rendering data leaves world state intact. The same core assertions then run against Zones 1 and 2 using scene-specific landmarks.

Run `PATH="/opt/homebrew/bin:$PATH" node tests/run_milestone_a_qa.mjs` for the full review gate. It runs the foundation command first, then checks each painted scene against the seven gates below. Diagnose failures in the engine fixture before tuning scene content. The Director reviews painted-scene fit and feel after both layers of verification are green. Zone 3 work follows that review.


Before any build is handed to the Director for review, `tests/` MUST pass all **7 headless automated checks**:
1. **Asset & Schema Integrity:** All zone files exist, match dimensions, pass the exact §9 JSON key-name schema, and have zero broken portal/dialogue/item IDs.
2. **Spawn & Anchor Validity:** Player spawn, Spencer spawn, NPCs, interactables, and exits sit on walkable `(u, v)` cells with valid `floorZ`.
3. **Graph Reachability:** BFS/A* confirms every interactable, stair/mezzanine area, and exit is reachable from default spawn.
4. **8-Dir Wall-Sliding & Elevation Stress Test:** Zero deadlocks, zero clipping into blocked cells, zero falling off ledges, zero double-counted `z` under fixed `1/60s` stepping.
5. **Companion Follow & Anti-Snag Test:** Spencer follows Jusselia around counters, up stairs, and through doorways without snagging.
6. **Depth16, Zero Ghost-Occlusion & Silhouette Audit:** Sweeps **every walkable NavGrid cell** to assert **0 ghost-occlusion pixels** sit over open floor tiles, verifies every foreground prop silhouette is blocked in `navGrid`, verifies solid counter/table occlusion and 42% soft fade behind glass/canopies with zero floor-leak foot clipping, and renders a multi-position visual proof PNG.
7. **Save/Reload & Zero Runtime Errors:** Save → reload restores exact `(u, v, z)` and clues; Export/Import roundtrips cleanly; **0 console errors, 0 uncaught exceptions, 0 404s**, and **0 HUD overlaps** at desktop (`1440×900`) and iPhone (`390×844` portrait + `844×390` landscape).

## Character animation contract (D01–D14)

- Retain Canvas2D, world-space meters, fixed projection, collision, navigation, saves and responsive controls. Physics owns actual post-collision displacement; animation never silently changes travel speed. Preserve distance-driven phase, excluding loads, teleports and recovery snaps.
- Each character has a versioned master model and editable pose source. Hybrid pose-guided production is the approved prototype direction, not a mandate to migrate the runtime or adopt a specific rig tool. Keep historical assets and metadata recoverable.
- Each clip declares character/model revision, heading, gait, frame timing, stride distance where applicable, registration origin, support surface, named limb contact intervals and points, authored lift, and approval status. Validate artwork and metadata together. Idle, walk and jog are independent; Spencer uses species-appropriate stand, walk and trot/run. No silent walk-as-jog substitution in accepted builds.
- Replace lowest-opaque-pixel-only registration with explicit anatomical body and ground origins, independently tracked supporting limbs, and authored vertical displacement distinct from terrain elevation. Shadows remain grounded; lifted feet/paws do not imply support. Preserve heel/toe roll and natural flight phases. Any correction must be bounded and must not move the collision capsule.
- Preserve phase across turns and gait changes where compatible; use interruptible transitions and independent idle. Measure stride against actual projection and support displacement; calibrate speed/cadence including 3× without silently changing controls.
- Keep generic animation logic in engine and character-specific choices in data. Preserve camera/scale compatibility and offline device budgets. Do not promote experimental assets to production before approval.
- Add C1–C10 from CHARACTER_MOTION.md to character acceptance, in addition to the existing seven gates. Record exact commit, dirty state, asset/manifest revision, pilot/config, test results, captures and device evidence. A previous pilot pass cannot certify a newer one. Missing evidence is pending, not pass.
- Freeze expansion/adoption until southeast proof passes Director visual review. Existing expanded Path A strips are unapproved comparison material, not a precedent. No runtime implementation or asset generation under the documentation-only approval.
