# Post Office corner • Zone 2 exterior review

**Goal** · Walk west from the Post Office across 78th Street to the school side, then return with Spencer in one Canvas2D scene.

**Automated QA** · See [the milestone record](../MILESTONE_A_STATUS.md) and [desktop](desktop.png), [portrait](portrait.png) and [landscape](landscape.png) browser captures. Phone sizes use Chrome emulation. Safari, sustained device performance and visual approval are open.

**Pass or fail**

1. Stand still. Rosa should patrol. Approach, tap them to talk, walk away, then come back. They should greet you again and resume walking after you leave.
2. Tap **Map** and choose **Auto walk to school**. On red the guided walk should wait, keep its destination and continue on white. Watch the striped path and both actors. Pick up the page by the school, check **Clues** for the restored address and use **Map** to return to the Post Office.
3. Try tap, drag and WASD. Approach the curb away from the crossing, the empty pits and the steps. The curb and pits should block you. Check that Spencer follows up and down the steps.
4. Open the Director Desk block map to compare the street and the front entrance with the map. Check the order, distances, sightlines and readability in both orientations. Report unclear or misplaced features separately from control issues.

**Ignore** the block colors, recolored neighbor sprite, plan lettering and signal graphics for art approval. Their placement, the walking space and the characters' visibility still matter. The signal timing is fictional and the street grade is provisional.

## Open and reproduce

Serve the milestone worktree's `web/` over localhost. For example, run `python3 -m http.server 7837 --bind 127.0.0.1 --directory web` and open [the review](http://127.0.0.1:7837/?review=corner) on the same Mac. The normal URL opens the painted game. The approved list of story zones and the original autosave are unchanged. The review has its own IndexedDB key and localStorage mirror. There is no story exit, guessed doorway trigger or new zone transition. Both variants use the same bootstrapper, simulation, renderer, service worker and preloaded release.

- The [plan](../../web/assets/zones/z2_corner/plan.png) shows the actual 0.25 m grid, including the provisional stair extension. The playable limits are u 72–138, v 6–15.5. The rest of the frame gives camera context. The review ends on the west sidewalk. The earlier [Three.js proof](../../tests/street_review/README.md) is still the longer route to the turn at 77th Street.
- Rebuild from the repo root with `PATH="/opt/homebrew/bin:$PATH"`. Install `npm install --prefix <temporary-prefix> three@0.165.0 @napi-rs/canvas@0.1.80`, then run `node pipeline/bake_corner.mjs <temporary-prefix>` on the Mac (Helvetica for labels). Run `node pipeline/build_release_manifest.mjs` and `TPC_QA_OUT=<evidence-directory> node tests/run_milestone_a_qa.mjs`. Both dependencies are offline build tools only.
- The [scene input](../../web/data/zones/z2_corner.json) defines the two goals, cyclic signal and presentation. The [neighbor](../../web/data/npcs/morning_neighbor.json) uses the morning story phase. A 60 Hz simulation runs the patrol and response. Guided routes and ground taps wait on entry. Manual steering can override a wait. The two signal faces are annotations anchored to the ramp pair. There is no modeled pole.
- The renderer decodes one plate at a time through a 128-row scratch canvas and copies a reusable viewport window each frame. The 4,928 × 2,976 base and Depth16 arrays use 117,325,824 bytes together. The logical output adds about 5 MiB at 1440 × 900 and 2.84 MiB at 3× phone size. These figures exclude browser surfaces, decoding peaks and other memory. Keep one bundle for the proof. Decide on longer street packaging after physical iPhone measurements.

## Source comparison • 19 December 2026

The unified checkout contains the local dossiers, GIS and photos. The [metric export](../../tests/street_review/geometry.json) records the input URLs and SHA-256 digests. The three NYC extracts and the local `data/digital_twin/metric_world.json` matched those digests. The origin is OSM node 42816022, with u along 37th Avenue way 670330452 and v south. The projection uses the legacy proof’s 96 × 48 tiles and 83.1384 px/m elevation at 30°. No legacy hero-corner dimensions or door triggers were imported.

| Feature | Evidence and limits |
| --- | --- |
| Post Office | Queens dossier 1289 and [NYC footprints](https://data.cityofnewyork.us/resource/5zhs-2jue) BIN 4029915, DoITT 171184. One reported floor, 6.20268 m roof. The northern edge runs from (107.838, 14.488) to (154.870, 14.792). The building is in the foreground from this camera. Export the full extrusion with a 0.66 m section cut in the visible and depth passes. |
| Entrance | Local 2011-07-10 avenue photo, 2019-11-22 Post Office photos 01, 03 and 07, and the year-only 2026 exterior photo in `references/photos/`. Brick, low parapet, central pediment, fanlight, paneled then glazed entrance and flanking windows are visible. Lettering reads UNITED STATES POST OFFICE and JACKSON HEIGHTS 11372. Four apparent rises in 2026. The midpoint at u 131.354, 4 m width, 0.14 m rises, landing, bay spacing and pediment profile are estimates. The diagram shows only the central bays. Verify entrance alignment, grade, railings and accessible approach before a portal or painting. |
| School | Dossier 1288, BIN 4029892, DoITT 148496, 23.201376 m, five reported floors. The footprint stops at u 62.291 on this frontage. The school yard is at the crossing, not the main school door. See the 2016 school-side corner and 2026-01-28 yard gate photos. Fence, gate and full school elevation remain outside this proof. |
| Sidewalk and ramps | [2022 sidewalk polygons](https://data.cityofnewyork.us/dataset/SIDEWALK/52n9-sdep) 9380000950.0 east and 9380000964.0 west. [DOT ramp survey](https://data.cityofnewyork.us/dataset/Pedestrian-Ramp-Locations/ufzp-rrqu), 2018-04-07, 28433 at (90.598, 10.375), 28419 at (79.742, 9.918). Travel width is the smaller reported width, 42.3 in or 1.07442 m. The street, sidewalk and ramp surfaces share one provisional grade. One millimetre-rounded polygon boundary disagrees at cell centre (93.375, 12.125). The original unrounded fixture mask takes precedence and blocks it. |
| Crossing comparison | Local `data/gis/osm_78th_79th_37th_ave_footprints.osm`, 2024-07-06 edits. Lowered tactile kerbs 10739428257 and 11697491957 at (80.909, 8.987) and (89.576, 9.123). Signalized zebra node 10739428239 at (85.205, 9.050) is about 1.10 m north of the DOT link. The 2019 photo 01 shows stripes, pedestrian heads and the corner ramp. The original DOT route is retained. Stripe count, pad size, marking extent, signal height and all timing are illustrative. |
| Street names | The 2016 Julio Rivera sign and school-side photos show a brown **37 AV** above green **JULIO RIVERA / CORNER** on a metal signal support. The 2019 photo 01 shows **78 St** suspended above the road. They do not establish the same pole for all three names. Exact support locations, blade bearings and current arrangement remain unresolved. Only street map labels are drawn. |
| Empty pits | `data/digital_twin/metric_street_props.json`, 2015 street-tree census 193436, 193435, 193434. Preserve metric centres. The 1.25 m square rims and height are provisional. Present survival and current pit outlines need verification. No canopy, street furniture or other guessed fixtures were added. |

The independent depth audit projects the source rings and sweeps their side faces. It compares the full mask with the exported triangle raster and tests 21 sprite offsets per walkable cell. Solid overlaps are expected on projected foreground geometry. The two painted regressions cover 42% fade because this blockout has no glazing or tree canopy. Re-run the full suite for any geometry or control change.

## Playback evidence

The [current measurements](corner-results.json) for `b1d297996bbf618249d0` include the torn-address task in both orders. Play corner from the [Director Desk](../DIRECTOR_COLLABORATION_LOG.md) for this build.

On the earlier release `65493088201dde18811c`, a real-time Chrome run with the QA API disabled used the two touch buttons and changed viewport orientation during travel. It reached the west end in 26.75 s and returned in 27.48 s with no browser errors. A prior short test timed out after about 28 s on return. Four additional immediate-turnaround round trips completed with the fixed-step API, including one 28.57 s return. Allow the signal cycle to finish before diagnosing a stopped walk. The current automated checks use fixed stepping between checkpoints and live rendering during the frame sample.
