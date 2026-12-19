# Milestone A status

**Goal** · Prove that the Post Office and Tree Walk can be played, saved, and reopened offline as one reliable foundation.  
**Status** · Implementation checkpoint. Six automated gates passed for both zones in the local suite. Gate 6 requires matching geometry and silhouette evidence. The build is pending Director review and real iPhone verification.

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
| 6. Full Depth16 and silhouette proof | Blocked | Blocked |
| 7. Live persistence, import, viewport checks, and release recovery | Pass | Pass |

The live browser run includes a parcel and clue roundtrip, touch inspection, desktop and both mobile-sized HUDs, actor position and story phase restore, JSON and code import, failed import preservation, both portal directions, failure recovery, and installation and update behavior. Mobile viewport screenshots come from headless Chrome. The screenshots and marked plates are engineering evidence for the current checkpoint.

## What remains for Gate 6

The sweep covered all **1,856** walkable Post Office cells and **4,809** walkable Tree Walk cells. The current Depth16 files mark **258** and **117** of those projected feet as solidly occluded, respectively. These are **overlap candidates**, including legitimate foreground overlap. The marker maps use pink for solid foot overlap, blue for soft foot overlap, and gold for body-only overlap. The maps are derived from the runtime masks and cannot independently prove that the masks match the paint.

The tracked Post Office graybox and bakers belong to the earlier 640×360 pipeline. The shipped plates are 1920×1080, and the current bundles lack matching independent scene geometry or extracted silhouette and footprint references. Restore the matching Three.js authoring sources and export references, or extract exact silhouettes and footprints from the current approved plates under the repository art contract. The QA runner looks for independently produced `zone_meta.json` and `depth16.png` under `tests/fixtures/zone_geometry/<zone_id>/`. Record their provenance with the references. It checks projection and nav agreement, silhouette overlap, and whether occlusion across each walkable cell matches the independent reference.

Finish the reproducible export and the remaining canon reconciliation with that evidence. The older baker overwrites the approved paint and shared manifest if run directly. The current runtime and reference checks use the scale and soft fade in the latest signed-off decision. Zone 3 is gated on the full two-zone pass and the Director's visual approval.
