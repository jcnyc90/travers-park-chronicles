# Milestone A status

> **Latest checkpoint (December 21, M2 locked — ready for M3 in ChatGPT/Codex):** Director approved **Jusselia `C1` (Storybook “On Twos”)** and **Spencer `S5` (Disney/Ghibli Fluid Stride)** after rejecting the external `SE 01`/`SE 02` procedural vector-IK studies. See [TPC-Studio-Handoff-v1.15.md](../references/characters/m2-2026-12-21/TPC-Studio-Handoff-v1.15.md) and [M2-C1-S5-Approved-Showroom.html](../references/characters/m2-2026-12-21/M2-C1-S5-Approved-Showroom.html). Next step (`M3`): clean production Southeast `C1` + `S5` hand-inked strips from M1 masters, `D05` anatomical grounding, and Southeast `C1–C10` QA before `M4` 8-direction expansion or physical iPhone 14 checks. `web/` runtime untouched; earlier links below are historical.

**Goal** · Prove that the Post Office and Tree Walk can be played, saved, and reopened offline as one reliable foundation.

**Status** · 7/7 automated gates passed for the plain-to-painted regressions and the new Zone 2 Canvas2D corner review on December 20, 2026. The Director confirmed the corrected 37th Avenue graybox worked on an iPhone. The production exterior still needs review, and installed offline testing on an iPhone remains pending.

## Resume here

Use `main` in the single project folder. Read the [operating rules](../AGENTS.md), [collaboration log](DIRECTOR_COLLABORATION_LOG.md), [game design](../GAME_DESIGN.md) and [exterior build instructions](../ARCHITECTURE.md#exterior-world-build-instructions). Check the shared writer lock before editing.

**Next · Review the southeast walk.** [Watch the side-by-side video](corner/se-walk-rebuild.mp4). The right side shows both rebuilt walks. [Try it on this Mac](http://127.0.0.1:8796/play/?review=corner&pilot=se) by holding the pad down-right at half tilt. See the [measurements and review questions](CHARACTER_MOTION.md#resume-here). Wait for Josh’s visual decision before other directions, adoption, Step 4 or Zone 3.

**Latest playtest.** The Director reached 77th Street in the standalone Three.js graybox. On the corrected preview, they confirmed that the blockout worked and showed Jusselia and Spencer visible at the turn. The fixed camera, mapped route, and neighbor response have a playable proof. The colored blocks and outlines are placeholders. The graybox lives under [`tests/street_review/`](../tests/street_review/README.md). The current painted game is the separate Canvas2D build under `web/`.

**Current build.** The [new resting poses and contact shadows](corner/feet-after.png) use the existing character art. Gate 6 checks the planted foot and shadow in all 64 frames. Open [the corner review](corner/README.md) using `?review=corner` on the shipping game. Tap the gold button to talk to Rosa, close the dialogue and follow the next gold button to the school page. Open the restored file. Drag the movement pad or toggle **3×** for faster travel. Use **Map** to walk back. The Director Desk shows the source plan. The opt-in review uses its own save slot. Normal story play still opens the painted game. The review ends at the school side of 78th Street.

**Exterior review after the motion proof.** Compare the [plan](../web/assets/zones/z2_corner/plan.png), [desktop](corner/desktop.png), [portrait](corner/portrait.png) and [landscape](corner/landscape.png) captures with the continuous walk. Follow the [exterior approval checks](DIGITAL_TWIN_AND_OPENING_ROUTE_2026-12-13.md#exterior-blockout-approval). Confirm the corner, controls and sightlines on a physical iPhone, resolve architectural estimates and review the remaining street to 77th before final paint or Zone 3. No new story zone has been started.

### Pending work in dependency order

| System | Status and next tasks | Evidence required |
| --- | --- | --- |
| **Character motion** | [Step 3](CHARACTER_MOTION.md) southeast walk rebuilt in the review slot only. Jog and trot unchanged. | [Matched comparison](corner/se-walk-rebuild.mp4). Visual feedback and physical iPhone testing pending. |
| **Continuous outdoor world** | **Canvas2D round trip passed in Chrome.** One continuous bundle, no exterior transition. Camera, walk path and Spencer’s breadcrumbs persist. Confirm on device before choosing longer street packaging. | A continuous, two-way walk through the corner in the shipping runtime on desktop and iPhone. |
| **Geography, buildings, and collision** | **Source comparison and plain export complete.** Three.js geometry supplies the 0.25 m NavGrid and Depth16. Verify the estimated door, steps, actual grade, sign supports, blades and marking limits in the [source notes](corner/README.md). | A source-aligned plan and an in-game walk that agrees with the reviewed building scale, features, and walkable surfaces. |
| **Street life** | **Shipping runtime behavior passed in both directions.** A scheduled neighbor walks, greets, talks and resumes. The simulated signal holds tap and guided routes on approach. Review the timing and visibility in person. | Observe movement while standing still, a response on approach, and a return to routine after walking away. |
| **Story and gameplay** | **Parcel clue and notebook work, Episode 1 loop pending.** After exterior approval, connect Zone 3 and the Zone 4 investigation. Finish key items, inventory, puzzle effects and the ending. Turn-based encounters move to Episode 2. | A fresh playthrough from parcel to ending, with the clue, item, and puzzle state surviving a reload. |
| **Sound, lighting, and release** | **Chrome offline tests and viewport profiles passed.** Measure sustained frame time and memory on a physical iPhone during the corner proof. Add neighborhood audio and the train lighting and sound beat as the route expands. Verify HTTPS Home Screen installation, cold offline launch, update recovery, and save backup on an iPhone before release. | Device results for both orientations and installed offline use, including progress restored after a cold launch and an update. |

**Phase gate.** The graybox pass records traversal feedback. Production visual approval for the existing route and the seven automated gates are still required before further final art or Zone 3. Keep the game’s architecture, story scope, and review order in the existing canon. Update this checklist as work is verified.

**Release finish line.** Follow the [Episode 1 Definition of Done](../GAME_DESIGN.md#episode-1-definition-of-done) to close and ship the chapter. The [full-game finish milestone](../GAME_DESIGN.md#full-game-finish-milestone) records the scope decisions that are still open.

## Implemented

- The episode catalog owns the existing zone list and flags the Roosevelt preview as unavailable. The catalog check verifies the one-meter projection used by both bundles, validates live portal endpoints, and checks routes from each player spawn to each interaction and exit.
- The save system serializes immutable snapshots, tries the newest valid IndexedDB or mirror copy, and preserves the v1 format. The runtime preserves story phase and validates import destinations before replacing progress. The save modal accepts pasted codes and JSON files.
- Zone loads stage metadata and compressed assets before releasing the active renderer. Invalid loads return to the preceding scene and leave the checkpoint intact. Both actors are validated after each real portal crossing.
- Release generation reads the shipped episode catalog. The service worker tries the network for HTML and gameplay data, accepts responses belonging to its own revision, and activates an update only after every required file is verified. Browser QA exercised a missing-file release update, retained the prior release, applied a complete update, disconnected the server, and traversed both portals offline.

## Automated evidence

Run `PATH="/opt/homebrew/bin:$PATH" node tests/run_milestone_a_qa.mjs` from the repo. Set `CHROME_PATH` for nonstandard Chrome installations. Set `TPC_QA_OUT` to keep the live captures and Depth16 coverage report in a specific directory. Run `node pipeline/build_release_manifest.mjs` after changing runtime or shipped assets. The QA command verifies that its generated files are current.

| Gate | Zone 1 | Zone 2 |
| --- | --- | --- |
| 1. Asset and schema | Pass | Pass |
| 2. Spawns and anchors | Pass | Pass |
| 3. Route reachability | Pass | Pass |
| 4. Fixed-step wall and elevation checks | Pass | Pass |
| 5. Spencer follow, stairs, and portal arrival | Pass | Pass |
| 6. Full Depth16 and silhouette proof | Pass | Pass |
| 7. Live persistence, import, viewport checks, and release recovery | Pass | Pass |

The live browser run includes a parcel and clue roundtrip, touch inspection, desktop and both mobile-sized HUDs, actor position and story phase restore, JSON and code import, failed import preservation, both portal directions, failure recovery, and installation and update behavior. Mobile viewport screenshots come from headless Chrome. The screenshots and marked plates accompany the visual review.

### Corner verification

Release `aeec0466fec876b9af06` passed the same ordered workflow plus `tests/run_foundation_qa.mjs corner`, `tests/audit_corner.mjs` and `tests/run_corner_qa.mjs`. See [recorded camera, timing and actor checks](corner/corner-results.json). The independent geometry sweep matched the complete mask (IoU 1.000), with 103,131 probes across 4,911 walkable cells and zero unexpected occlusions. The 20 centre-foot overlaps matched projected solids. The real browser checked the two scraps in both orders, the address reward, the notebook, both directions, interaction, touch, signal stops and releases, both character sprites, save isolation, import, offline reload, HUD and errors.

The desktop and 3× phone-sized Chrome runs sampled 180 frames each. The median and 95th percentile frame intervals both measured 16.7 ms across all three views. Decoded scene arrays took 111.9 MiB before output, browser or transient storage. These are short Mac browser samples. Physical Safari sustained memory, frame time, device controls, installed offline launch, update recovery and Director sign-off are still pending. The [Episode 1 release checklist](../GAME_DESIGN.md#episode-1-definition-of-done) remains open.

## Depth16 source and verification

The existing paintings supplied the foreground and ground-contact evidence. The previous Depth16 data supplied initial object locations and established depth order. The extraction refines the perimeter from painted colors, isolates connected foliage, and records visible contacts separately from the full silhouettes. The checked-in references record the paint digest, silhouettes, contact masks, and labeled open-floor samples. The existing zone projection and authored elevation calibrate the flat images. Depth order in hidden 3D space is an interpretation of the artwork.

In the full sweep, the runtime matched the paint classification across all **1,853** walkable Post Office cells and **4,722** walkable Tree Walk cells, with 21 checks per cell. Projected prop contacts are checked separately against the world-space grid. The Roosevelt preview moved to adjacent open sidewalk after the tree pit was marked blocked.

### Rebuild the existing painted zones

Create a virtual environment and install `pipeline/painted_geometry/requirements.txt`. Run `python pipeline/bake_painted_zones.py --check` to verify regeneration or `python pipeline/bake_painted_zones.py --output <directory>` to stage a candidate. Use `--write` to publish the masks, contacts, and navigation to the worktree, then regenerate the release manifest and rerun QA. The older 640×360 baker belongs to the prior prototype. Use the Three.js export contract for new zones.

## Existing painted build regression checklist

1. Collect the redacted parcel and log its clue. The Post Office exit should unlock after the clue is logged.
2. Walk around the parcel and packing tables and through the vestibule. Opaque furniture and frames should hide the appropriate portions of both characters, while the glass fades them.
3. On the Tree Walk, cross behind the leaves and beside the trunk, bench, and street furniture. Leaves should soften the sprite. Trunks should stay solid, and open sidewalk should never swallow a foot or body.
4. Return to the Post Office with Spencer, save, and reload. Both actors should resume on valid ground and the clue should remain logged.

During review, ignore the Roosevelt route preview dialogue and the debug button shown in QA captures. The local review build hides debug controls. Zone 3 begins after Director approval.

## Tree Walk review corrections

- Movement or a tap on open pavement dismisses the bench and rowhouse banter. Their tap targets follow the painted bench and plaque. Browser QA opens the bench dialogue from the reported position and taps the sidewalk beside the tree, then verifies Jusselia reaches it and the planter still blocks movement.
- The Tree Walk uses a thin warm outline where foliage fades the characters. The sprite interiors retain the 42% fade.
- The corner has a 78 ST blade and a 37 AV blade oriented along the Post Office side. The Julio Rivera memorial blade remains below them. The new street blades are a separate painted-scene layer with matching Depth16 coverage. [NYC corner designation](https://www.nyc.gov/html/om/html/2000a/pr136-00.html)


## Engine foundation checkpoint

The review order now starts in the generated Workroom and Annex. The test map runs the shipping runtime with plain world-space geometry, a narrow doorway, a solid blocker, stairs, a sheer ledge, and a locked returnable room connection. The same suite then runs with the Post Office and Tree Walk data. The stair test isolates locomotion from portal activation, which is important at the Tree Walk steps. The live portal and offline scenarios exercise the triggers separately.

Run `node tests/run_foundation_qa.mjs` for this ordered proof, or `node tests/run_milestone_a_qa.mjs` for the foundation and painted-scene gates together. Build a playable copy with `node tests/build_plain_map.mjs <empty-destination>` and serve that destination over localhost on its own port. The blue rectangle is the player, the yellow rectangle is the companion, the orange block is the checkpoint desk, and the green floor strip is the portal. The geometry and markers are verification aids. Mobile-sized captures use Chrome emulation.
