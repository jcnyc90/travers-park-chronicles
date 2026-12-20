---
name: visual-director-qa
description: Mandatory human-eye visual critic gate and Path B art-architecture contract for Paseo Park Chronicles. Load before generating, stitching, updating, or promoting any 2D background plate, sprite, prop, or Godot scene screenshot into game/.
---

# Visual Director QA & Path B Art Architecture (`visual-director-qa`)

## Locked Art Direction — Path B (16-Bit Gameplay + Hi-Bit Postcards)
1. **Playable Gameplay Layer (`1280×720` viewport, `2×` nearest-neighbor sprites):**
   - Classic 16-bit *EarthBound* / *Mother 3* 3/4 side-wall oblique pixel art anchored to `proofs/slice1/mother3_oblique_style_slice/street_source.png` (`78-02 US Post Office`) and Jusselia V3 (`106 px` displayed height, chili-red dress, `#FFC2D1` pink glasses).
   - **Close-up street-level camera distance:** Every standard 7–8 ft doorway must measure `~135–175 px` tall so `106 px` Jusselia fits naturally. Maintain that foreground scale when a multi-story building exceeds the frame. Tall wings extend **up past the top edge of the `720 px` frame**. Retain the receding side wall and visible lower roof planes or ledges. Complete roofs may appear when they fit the foreground scale. Work Order 2 uses cropped school wings, a lower entrance roof ledge, and a visible receding wall. Its apartment candidate has 144 px shop openings and a visible roof plane, pending visual review.
   - **Strict integer pixel grid:** `3–4 px` chunky art-pixel density with `#392E40` stepped outlines. Never blur or downscale high-res art with `LANCZOS` onto a final pixel plate (use nearest-neighbor / true-pixel grid snapping).
2. **Establishing Postcard Layer (UI Overlay `CanvasLayer` Only):**
   - Full-height Modern Hi-Bit (*Eastward*-style) landmark illustrations live strictly as non-interactive UI overlays (first-visit block title cards, optional `[E] Look Up` landmark inspections, chapter headers, and save-slot thumbnails).
   - Hi-Bit plates are **never** stitched directly beside close-up 16-bit playable plates.

Current audit status and candidate identity are in `docs/AUDIT_STATUS.md`. `.agents/verifier.md` defines the strict read-only review procedure.

## Mandatory Visual Critic Loop (Hard Promotion Gate)
Builders perform artwork changes and rendering. Independent reviewers inspect and report under the read-only verifier contract.

**NEVER promote a visual asset into `game/assets/` or report a visual task as "done / presentable" until you complete all 4 steps:**

1. **Render Live + Zoomed Proofs:**
   - During an authorized builder pass, run Godot `-- --verify` (or scene capture) to produce `1×` live viewport PNGs (`1280×720`) showing Jusselia V3 in-scene.
   - Generate `4×` nearest-neighbor zoomed crops showing Jusselia standing directly in front of each building's doorway and next to each material/brick transition.
2. **Open & Inspect Every Image Directly:**
   - Visually inspect every rendered image (using an available image viewer). Passing `art_lint.py` alone is **NOT** sufficient.
3. **Run the Human-Eye Checklist (Zero P0 Defects Allowed):**
   - [ ] **P0 — Doorway & Story Scale Parity:** Hero (`106 px`) is clearly shorter than every doorway (`~135–175 px`), and a 1-story building never looks taller than an adjacent 5-story building.
   - [ ] **P0 — Zero Mixels:** Background brick, window, and outline pixel block sizes match `street_source.png` and Jusselia's `2×` sprite (no soft/anti-aliased `LANCZOS` blur).
   - [ ] **P0 — Zero Baked-In People or Vehicles:** Walkable background plates contain **zero** painted pedestrians, children, dogs, buses, or parked cars on the sidewalk or street (all NPCs and vehicles must be live Godot nodes).
   - [ ] **P0 — Flat `0°` Curb & Zero Ghost-Fade Seams:** Sidewalk and curb lines stay strictly horizontal on flat corridors (e.g., `62.4–64.0 ft` 37th Ave), and block transitions use real crosswalks/architectural breaks—never semi-transparent alpha ghost-fades across mismatched skies.
   - [ ] **P0 — Photo-Anchored Digital Twin Fidelity:** NEVER generate a named Jackson Heights building from text alone when a real photo exists in `data_reference/photos/` or user uploads—always pass the real photo as a direct visual reference (`image_references`) so setbacks, fences, window counts, and front yards match the real building.
   - [ ] **P1 — Feet-on-Sidewalk & Sign Clearance:** Jusselia's feet sit squarely on concrete sidewalk slabs (never floating on steps or blocking shop signage).
   - [ ] **P1 — Active Default Wardrobe:** Live showcase captures show Jusselia's default **V3** outfit (red dress + `#FFC2D1` glasses) unless explicitly labeled as a V1 comparison shot.
   - [ ] **P1 — Real Curbside Street-Furniture Layer:** Curbside street trees, fire hydrants, and sidewalk fixtures must be driven by `data_reference/digital_twin/street_furniture.json` (`game/data/slice1_digital_twin_props.json`) as live Y-sorted Godot `fg_props` rather than invented or painted flat onto building walls.
4. **Fix-First Loop (or Explicit Blocker Handoff):**
   - If any **P0** defect is visible, fix the worst 1–2 defects and re-render before handing off to Director Josh.
   - If a P0 defect cannot be resolved automatically (e.g., requires a new source plate), state every remaining defect plainly upfront instead of marking the build ready.
