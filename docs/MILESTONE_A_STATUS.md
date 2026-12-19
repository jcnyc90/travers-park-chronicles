# Milestone A status

**Goal** · Prove that the Post Office and Tree Walk can be played, saved, and reopened offline as one reliable foundation.

**Status** · 7/7 automated gates pass for both zones. Ready for the Director’s visual review. Physical iPhone verification remains open.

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

## Depth16 source and verification

The existing paintings supplied the foreground and ground-contact evidence. The previous Depth16 data supplied initial object locations and established depth order. The extraction refines the perimeter from painted colors, isolates connected foliage, and records visible contacts separately from the full silhouettes. The checked-in references record the paint digest, silhouettes, contact masks, and labeled open-floor samples. The existing zone projection and authored elevation calibrate the flat images. Depth order in hidden 3D space is an interpretation of the artwork.

In the full sweep, the runtime matched the paint classification across all **1,853** walkable Post Office cells and **4,722** walkable Tree Walk cells, with 21 checks per cell. Projected prop contacts are checked separately against the world-space grid. The Roosevelt preview moved to adjacent open sidewalk after the tree pit was marked blocked.

### Rebuild the existing painted zones

Create a virtual environment and install `pipeline/painted_geometry/requirements.txt`. Run `python pipeline/bake_painted_zones.py --check` to verify regeneration or `python pipeline/bake_painted_zones.py --output <directory>` to stage a candidate. Use `--write` to publish the masks, contacts, and navigation to the worktree, then regenerate the release manifest and rerun QA. The older 640×360 baker belongs to the prior prototype. Use the Three.js export contract for new zones.

## Director review checklist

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
