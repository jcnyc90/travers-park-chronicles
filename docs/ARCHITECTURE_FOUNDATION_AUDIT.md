# Travers Park Chronicles foundation audit

**Baseline** · `73e215a` plus the local operating rules and world inventory.

**Decision** · Keep the engine and qualify Zones 1 and 2 as the foundation for Episode 1. Zone 3 begins after both zones pass the seven gates and the Director approves the visual proof.

**Status** · Audit complete. The work below is proposed for Milestone A. The signed-off contracts remain in [ARCHITECTURE.md](../ARCHITECTURE.md) and the player experience in [GAME_DESIGN.md](../GAME_DESIGN.md).

## What the foundation has to support

Jusselia explores Jackson Heights with Spencer, learns something through the neighborhood or a set of records, uses that information to take an action, and sees its consequences persist. Neighborhood routines provide the setting and pacing. Clues and gates give exploration a purpose. Dialogue and turn-based encounters carry character and tension. Episode 1 tests this loop through the Post Office, the Tree Walk, the train passage, and the upstairs investigation. Later episodes expand the cases and territory using the same production workflow. [Opening route and world boundary](DIGITAL_TWIN_AND_OPENING_ROUTE_2026-12-13.md)

Keep Canvas2D and JavaScript, fixed-step simulation in world meters, V6.2 Depth16, the generic engine/content boundary, and offline GitHub Pages delivery with Mac keyboard and iPhone touch in both orientations. The approved direction in the latest technical decision is **hand-illustrated isometric 2.5D**, with smooth gouache-style shading, fine ink linework, and animated 2D sprites.

## Baseline evidence

The audit reviewed the design, operating rules, runtime, asset metadata, tracked bakers, release manifest, and seven-gate assertions. The existing scripts and targeted checks ran against the local game in disposable profiles with screenshots written outside the repo.

| Check | Observed result |
| --- | --- |
| Zone 1 and Zone 2 Node suites | Each reported seven passes for its assertions. |
| Unmodified live Chrome suite | Failed the parcel scenario with the document closed and zero clues. The preceding vestibule scenario had opened a locked-exit dialogue. |
| Browser rerun with the dialogue cleared in a disposable test copy | The parcel, clue, reload, and HUD checks reached the final zero-404 assertion. Two requests for `/favicon.ico` returned 404. Mobile viewport checks used Chrome emulation. |
| Parcel to Zone 2 | With the initial dialogue state cleared, keyboard interaction opened the parcel, recorded the clue, unlocked the exit, and entered Zone 2. |
| Story phase roundtrip | Saving `moody_grey` in Zone 2 and reloading restored the zone and clue, then replaced the saved phase with `sunny_morning`. |
| Failed transition | A missing destination depth image left the game in transition mode with the renderer unloaded and the fade covering the screen. |
| Offline install | With all 26 precache entries available, Chrome could cold reload and enter Zone 2 after the local server stopped. When the server returned 404 for one Zone 2 plate, the worker still took control with an empty precache and the cold offline boot failed. |
| Device and visual approval | Actual iPhone Safari and installed Home Screen behavior, representative street performance, and Director approval are open. |

Re-run the checked-in baselines with `PATH="/opt/homebrew/bin:$PATH" node tests/run_engine_qa.mjs`, then `tests/run_z2_qa.mjs` and `tests/run_qa.mjs` through Node the same way. Run from a disposable copy when generating evidence to keep tracked proof images separate from the run under review.

## Findings and work order

| Order | Finding and consequence | Milestone A deliverable |
| --- | --- | --- |
| 1 | **The gate reports overstate coverage.** The Zone 1 Depth16 sweep checks a subset of cells and skips a rectangle. Zone 2 checks a sample of the intersection and a serialization roundtrip. The browser suite checks Zone 1 and shares state between scenarios. A green report can miss a regression in the actual route. [Zone 1 checks](../tests/run_engine_qa.mjs#L353) · [Zone 2 checks](../tests/run_z2_qa.mjs#L214) · [Browser checks](../tests/run_qa.mjs#L205) | Start with isolated scenarios, the favicon fix, and failing regression cases for the reproduced defects. Provide one command that reports all seven gates per zone, exercises registered portal pairs, and records screenshots from the live renderer. Add a portable CI entry point and document the local Mac runner. |
| 2 | **The visual contract and export path disagree.** Production zones use `96/48/83.1384`. The operating rules retain the `32.0` scale, and the technical canon contains both soft fade and Bayer X-ray wording. The tracked Zone 1 baker produces a `640×360` plate, overwrites `base.png`, and rewrites the shared manifest. The current assets have no repeatable tracked export demonstrated by this audit. [Operating rules](../AGENTS.md#1-non-negotiable-technical--anti-drift-rules) · [Visual decision](../ARCHITECTURE.md#1-signed-off-architectural-decisions-locked) · [Asset contract](../ARCHITECTURE.md#4-25d-rendering-depth16--asset-pipeline-contract) · [Baker writes](../pipeline/bake_z1_post_office.py#L394) | Recover and identify the source for each current zone. Compare the Three.js export and runtime on the same one-meter axes and anchors, then record the approved projection and occlusion policy in the canon. Stage generated outputs for comparison. Prove that a clean checkout can reproduce the derived production bundle from documented inputs while preserving the approved paint master. Keep captured asset provenance with the bundle. |
| 3 | **Progress and zone entry share mutable state.** A zone preset overwrites the story phase. Import writes before the destination is loaded and validated. Runtime writes can overlap, and the current save has an empty migration table. These paths become more consequential once puzzles, encounters, and later episodes depend on the save. [Zone entry](../web/src/main.js#L194) · [Autosave](../web/src/main.js#L420) · [Import](../web/src/engine/saveSystem.js#L200) | Give durable progress one owner. Serialize save writes, keep lighting presets separate from the story clock, and validate and stage an import before replacing the current save. Verify current v1 saves, both actor positions, clue and flag retention, recovery from a changed spawn, and preservation of the old save after a failed import or load. Keep migration fixtures as formats evolve. |
| 4 | **Zone changes dispose the working scene before a destination can succeed.** The current failure path leaves the scene faded and input disabled. The hardcoded zone list and permissive spawn fallback also make missing content easy to hide. [Loader](../web/src/main.js#L133) · [Exit dispatch](../web/src/main.js#L452) | Add a small catalog of shipped zones, published links, and their asset bundles. Validate destinations and spawn IDs, allow one transition at a time, and define recovery to the prior scene and checkpoint if loading fails. Keep peak decoded memory within the active-zone contract. Represent the Zone 3 preview as an intentional unavailable destination so shipped portals can require valid targets. |
| 5 | **Offline activation can accept an incomplete build.** A failed install still calls `skipWaiting()`. Network-first code and data can be fetched independently of cached art. A partial update can break traversal or the next offline launch. [Service worker](../web/sw.js#L9) · [Manifest](../web/asset-manifest.json) | Generate a release manifest from shipped files. Stage a complete revision before activating it and retain the last working revision through an incomplete update. Test cold offline boot, both portals offline, a missing required file, and update/reload with a prior save. Require real Home Screen verification on iPhone before release. |

Start QA and source recovery first. Save and transition work share a checkpoint boundary and should be reviewed together. Release packaging consumes the validated catalog after those paths are stable. Commit a scoped rollback snapshot before the next phase under the repository rules. The existing workspace includes unrelated local work, so stage only reviewed files from this effort. [Git and handoff rules](../AGENTS.md#4-mandatory-pre-handoff-verification-git-discipline--review-format)

## Proof required to finish Milestone A

The seven gates below supplement the [locked QA contract](../ARCHITECTURE.md#11-mandatory-pre-handoff-automated-qa-gates) with concrete evidence for both existing zones.

| Gate | Evidence |
| --- | --- |
| 1. Asset and schema integrity | Schema, dimensions, camera agreement, and valid IDs for shipped assets, dialogue, documents, spawns, and both ends of each live portal. |
| 2. Spawn and anchor validity | Walkable, correctly elevated party spawns and valid NPC, approach, and exit anchors. Arrival allows movement without immediate retriggering. |
| 3. Reachability | From each relevant entry, all intended interaction points, stair surfaces, and available exits are reachable with the correct actor clearance. Story-gated routes stay blocked until their conditions are met. |
| 4. Movement and elevation | Fixed-step keyboard and touch movement around doorframes, corners, walls, and stairs. No clipping, ledge falls, or double-applied elevation. |
| 5. Spencer follow and recovery | Spencer follows around representative obstacles and through the bidirectional route, arrives on valid ground, and recovers when blocked. |
| 6. Depth16 and visual proof | Every walkable cell is covered by a sweep with expected visibility derived from the approved geometry or silhouettes. Verify solid occlusion, feet on floors and stairs, and approved transparency using live rendered proof in both zones. |
| 7. Save, reload, and browser health | Full party coordinates and progress survive reload and save export/import in both zones. The portal failure and offline update cases recover. Desktop, iPhone-size portrait, and iPhone-size landscape show zero console errors, uncaught exceptions, 404s, and HUD overlaps. |

After the automated evidence is green, the Director should be able to play one short route: collect the parcel, log the clue, leave with Spencer, inspect a street landmark, return, and resume from a save. Supply desktop and iPhone proof and identify any deliberate temporary art in the build review. Record the Director decision separately from the automated result so the team can tell which approval is pending.

## How the foundation gets to the full game

| Stage | Proof before expanding |
| --- | --- |
| **A · Existing-zone foundation** | Close the findings above, pass the seven gates on both zones, and get Director visual approval. |
| **B · Four-zone route** | Build out the geographic route from the relevant block dossiers. Prove the train cue and story-driven light change, and the route to the upstairs entrance. Decide whether the staircase uses a portal to a separate interior or requires overlapping walkable surfaces. Today touch picking searches elevations only up to 2 m and navigation stores one elevation per grid cell. [Touch picking](../web/src/engine/isoCamera.js#L86) · [Navigation](../web/src/engine/worldPhysics.js#L12) |
| **C · Episode 1 release** | Ship the clue-to-puzzle-to-encounter loop, story ending, and ambient audio. Give dialogue, inventory, clues, phase changes and encounter outcomes a shared, validated effects contract. Test the complete new-player route and installed offline update on real iPhone hardware. |
| **D · Repeatable Episode 2** | Ship another district segment and case using the same content and export contracts. Bring an Episode 1 save into Episode 2 and preserve its consequences. Measure authored-block and interior throughput, install size, frame time, and repeated-transition memory on the oldest iPhone selected for support. |
| **Z · Final game** | Track the documented neighborhood boundary with stable block and place IDs and explicit coverage for exteriors, accessible locations, and story content. Ship district by district. Verify a complete opening-to-ending playthrough and compatible saves. Later episode count, case arcs, and ending are design decisions. [Full-world inventory](dossiers/blocks/INDEX.md) |

Profile before changing the rendering strategy. Zone 2 currently represents a 22 m × 22 m area. The renderer copies and uploads an entire scene each frame. At 3200 × 1800, its three main pixel buffers alone use about 66 MiB before canvas storage and decoded images. Use a representative street to choose practical zone sizes and whether viewport-sized compositing or render chunks are warranted. Keep world-space navigation local and connected through validated entrances and exits. [Current compositor](../web/src/engine/renderer25d.js#L21)

## Working with the Director

For each scene, record its purpose, the action the player should understand, and what the Director is being asked to judge. Review a rough playable route before committing to the final paint pass. The Director approves story, art, pacing, and player-facing changes. Development owns the export, runtime, and regression work. Record each approved change in the document that owns it and use the relevant tests to keep the decision verifiable.
