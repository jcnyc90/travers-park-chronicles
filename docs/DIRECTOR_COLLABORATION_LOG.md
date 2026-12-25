# Director collaboration log

## December 25, 2026 · Pushed `87aa88d` & added verified perpendicular 37th Ave / 78th St corner street blades + Julio Rivera Corner sign

- **Agent & revision** · Gemini (Git author separate), pushed `87aa88d` to `origin/main`, then built on `87aa88d` under Gemini writer lease `a582ef4f-e763-4e12-a9e7-b90f8c5d3125` (released back to `green` after push).
- **Verified corner poles & perpendicular street blades (`pipeline/paint_37th_native_tiles.py`, 2024 NYC DOT inventory & field photos):**
  - **SW Corner (`S/W C`, P.S. 69):** brown Historic District `78 ST` (`SN-527HD`, N–S `-0.5` slope) + brown Historic District `37 AV` (`SN-524HD`, E–W `+0.5` slope) + green honorary `JULIO RIVERA / CORNER` (`SN-1601LL`, E–W `+0.5` slope) + black/white `R6-1` `← ONE WAY` pointing South along 78th St (`y0 = 740`, clear of the floating orange `WALK` icon).
  - **SE Corner (`S/E C`, Post Office):** green DOT `78 ST` (`SN-388OS`, N–S `-0.5` slope).
  - **NW Corner (`N/W C`, `77-17 AREPA LADY`):** green DOT `37 AV` (`SN-257OS`, E–W `+0.5` slope) + `R6-1` `← ONE WAY` South.
  - **NE Corner (`N/E C`, `78-01 APPLE BANK`):** green DOT `78 ST` + `37 AV` + `R6-1` `← ONE WAY` South.
- **Paint & geometry locks preserved:** No playable rebake run; `depth16.png`, all 7 shop signs, and Post Office limestone lettering untouched (`stitchMaxDelta: 0`, `bottomLeftRowhouseMaxDelta: 0`, `warmSidewalkPixels: 0`, `crosswalkMedianLuma: 229.0`, `sidewalkMedianLuma: 178.0`, `asphaltMedianLuma: 104.0`, `asphaltMedianBMinusR: 14.0`, `streetSignPixelsDrawn: 27324`).
- **Evidence & status:** Release `54d53a528fbc36e88f59` (`86` assets) passed `build_release_manifest.mjs --check`, `verify_37th_preview.mjs` 3-screen live Chrome PASS (`0` errors; desktop `1440×900`, portrait `390×844 @3x`, landscape `844×390 @3x`), and full `7/7` `tools/director/health.mjs` (`status: "passed"`, `.studio/qa-orxRKx`). Visually verified `live-desktop.png`, `live-portrait.png`, and `sw_pole.png` confirming zero `WALK` overlap and clean perpendicular blade orientation. Pushed to `origin/main`; physical iPhone Safari playtest & Director approval pending.

## December 25, 2026 · Restored storybook 4928 paint (fixed `53613b1` crosswalk bug) + added verified 37th Ave shop signs & Post Office lettering

- **Agent & revision** · Gemini (Git author separate), starting revision `1986980` → fast-forward pulled `53613b1` on `main`. Studio writer lease held as `Gemini` and released cleanly to `green` after commit.
- **`53613b1` Mac verification & visual root-cause diagnosis:** `node tests/verify_37th_preview.mjs` and `node tools/director/health.mjs` (`7/7` PASS, `.studio/qa-Dk27XT`) passed technically on `53613b1`, but inspecting the live Chrome captures revealed two regressions in `53613b1`'s procedural rewrite of `pipeline/paint_37th_native_tiles.py`: (1) signed `np.int16` overflow in `luma` turned sidewalks, crosswalk bars, yellow centerlines, and the Post Office roof/pediment solid pitch black (`#181216`), and (2) `glass` misclassified cool-grey asphalt `(104, 112, 118)`, painting all of 37th Ave & 78th St as a blue window-glass mullion grid over the discarded storybook art.
- **Root-cause fix & signage pass (`pipeline/paint_37th_native_tiles.py`):** Restored `5fb3f1e`'s locked `4928×2976` storybook base & roof-peel overlay (zero full playable rebake; `depth16.png` untouched at 0 bytes changed), switched luminance checks to `np.int32`, added hard crosswalk/sidewalk/asphalt regression guards (`crosswalkMedianLuma: 229.0`, `sidewalkMedianLuma: 178.0`, `asphaltMedianLuma: 104.0`, `asphaltMedianBMinusR: 14.0`), and kept exact `128 px` 4-tile stitch (`stitchMaxDelta: 0`, `bottomLeftRowhouseMaxDelta: 0`, `warmSidewalkPixels: 0`).
- **Verified Jackson Heights signage added (exact 2:1 iso shear, 2× supersampled premultiplied RGBA):**
  - `base.png`: `77-17 AREPA LADY`, `78-01 APPLE BANK`, `78-07 · THE ORIGINAL AMERICAN CHICKEN`, `78-09 · NAMASTE FOOD BAZAAR`, `78-15` historic address plaque (no unverified tenant invented), `78-23 · THAI / BAHT`, `78-25 STARBUCKS` (`100,719` signage pixels; exact door-bay mapping on `4029654` stays provisional per `docs/37th_avenue_roster_2026.md`).
  - `04_top_overlay_rgba.png`: carved limestone `UNITED STATES POST OFFICE` / `JACKSON HEIGHTS 11372` on the `78-02` pediment (`2,396` pixels, masked strictly to opaque stone).
- **Evidence & status:** Release `9d2a35427a7d38967d23` (`86` assets) passed `build_release_manifest.mjs --check`, `verify_37th_preview.mjs` across desktop (`1440×900`), portrait (`390×844 @3x`), and landscape (`844×390 @3x`) with `0` errors (`microShift: 0`, `walkShift: 118.3 / 197.6 / 147`), and full `7/7` `tools/director/health.mjs` (`status: "passed"`, `.studio/qa-PAmVaX`). Visually verified all 4 polished close-up crops and live Chrome captures. Status: **technically verified & Chrome-visually verified; physical iPhone Safari playtest and Director visual approval pending**.

## December 25, 2026 · Hand-inked pass on the four 4928 tiles, joins locked

- **Agent** · Grok, on top of `5fb3f1e`.
- Painted brick courses, stone, glass, awnings, sidewalk slabs, asphalt, and roof shingles directly on the graybox pixels. The four 2528×1552 tiles still overlap by 128 px. Stitch delta is 0, sidewalk `R − B > 18` count is 0, and every graybox ink pixel stayed on the ink color. `base.png` is the under-peel. `04_top_overlay_rgba.png` is the roof shingles.
- Live Chrome 3-screen and 7/7 still need the Mac.

## December 25, 2026 · `?review=37th` opens on the 78th St crosswalk, east Post Office railing in the depth


- **Agent** · Grok, starting from the same commit Gemini confirmed: `1986980` on `main` (`travers-park-chronicles`, not Linea 7).
- **Opening view:** Default spawn is now the crosswalk at `(82, 10.15)`, with Spencer at `(82.74, 10.15)`. Review slot is `review_37th_crosswalk`, so an old Post Office save does not pull the camera back. Roof peel is `radiusPx 340 / innerPx 130 / offsetY -48`. On the current paint, that frame is about 99% clear of roof on desktop and fully clear on the phone layouts.
- **East railing:** `po_side_railing` now runs `[107.6, 22.5] → [107.6, 13.9] → [94.2, 13.9] → [94.2, 23.0]`. The avenue gate stays put (`13.8–16.2 m` along the longer path). `depth16.png` gained 13,255 railing pixels. Those pixels are stamped onto `base.png`.
- **Native tiles:** `references/graybox/37th_ave_v1/native_4928/` has the exact 4928×2976 full-height, under-peel, and mask guides, cut into a 2×2 grid of 2528×1552 with 128 px overlap. The stitch matches the full plate by 0 levels. The bottom-left rowhouse block is byte-identical (`max delta 0`). Sidewalk pixels matched to the graybox ground colors have `R − B <= 18` (`warmSidewalkPixels: 0`).
- **Not run here:** This copy has no Chrome and no Director Desk, so the live 3-screen check and the 7/7 health check still need to be run on the Mac.

## December 25, 2026 · Director Desk updated to painted `?review=37th` primary + live Chrome verification recorded

- **Agent & revision** · Gemini (`Gemini Desktop`), starting revision `193fb0f` on `main`.
- **Evidence recorded from Josh's Mac Terminal:** `node tests/verify_37th_preview.mjs` passed across desktop (`1440×900`, `microShift: 0`, `walkShift: 118.3`), portrait (`390×844 @3x`, `microShift: 0`, `walkShift: 197.6`), and landscape (`844×390 @3x`, `microShift: 0`, `walkShift: 147`) with `0` errors; background `7/7` health check (`.studio/qa-eS1bMI`) passed at `2026-12-25T08:36:32.351Z` (`status: "passed"`). Visually inspected all three live screenshots.
- **Director Desk fix (`tools/director/`):** Repointed primary button **`▶ Play painted 37th Ave`**, iPhone Wi-Fi QR link, and Scene comparison captures (`/painted-{desktop,portrait,landscape}.png`) to the painted `?review=37th` Roof-Peel preview. Tucked the old brown/mint placeholder corner (`?review=corner`) into a secondary **`Old test corner ↗`** link so it is no longer the default entry point.
- **Restart note:** Restart Director Desk (`launchctl remove local.traverspark.director` then double-click `Director Desk.command`) so the updated `server.mjs` routes take effect.

## December 25, 2026 · Painted v1 3-layer Roof-Peel art wired into isolated `?review=37th` playable preview

- **Agent & revision** · Gemini (`Gemini Desktop`), starting revision `412dc24` on `main`. Default story play (`z1_post_office`, `z2_78th_77th_walk`), `?review=corner`, `?review=corner&pilot=m3`, and `pipeline/bake_37th_playable.mjs` remain completely untouched.
- **What changed:**
  - Added standalone `pipeline/bake_37th_painted.py` (re-runs `pipeline/bake_37th_playable.mjs` first so `depth16.png`, `navGrid`, `plan.png`, dialogue, and the bottom-edge `y=2590..2976` continuation stay locked at exact `4928×2976` `96×48 / 83.1384`, then projects `references/graybox/37th_ave_v1/painted_under_peel_v1.png` and `painted_top_overlay_rgba_v1.png` (`2720×1530`) via exact sub-pixel premultiplied-alpha Lanczos + gentle unsharp mask (`2.647×` X / `2.651×` Y, `0 px` drift) onto `web/assets/zones/z2_37th_preview/base.png` and `04_top_overlay_rgba.png` with a 10 px soft seam blend at `y=2580..2590`).
  - Updated `web/assets/zones/z2_37th_preview/zone_meta.json` display/preview labels to Painted v1 while keeping `projection`, `navGrid`, `cameraDeadzone`, and `topOverlay` locked.
  - Rebuilt `web/asset-manifest.json` and `web/release-version.js` (`Release 1933df3c8317361f8119`, `86` assets).
- **Evidence & sandbox boundary:**
  - **Verified offline & visually inspected at 1:1 desktop (`1440×900`):** `node pipeline/build_release_manifest.mjs --check` PASS; `node tests/graybox_37th_ave.mjs` PASS; all 3 plates verified `4928×2976 RGBA`; `04_top_overlay_rgba.png` `33.3%` opaque / `66.5%` transparent; walkable painted ground across all `4,911` NavGrid cells measured `median R-B = 1.0`, `p95 R-B = 5.0` (`<= 18` albedo lock). Visual inspection of 1:1 `1440×900` Roof-Peel and 78th St crossing crops confirmed crisp hand-inked linework, zero dark halos, and clean Roof-Peel transparency—sharp enough for `?review=37th` playable proof (native-res tiled paint pass remains optional for final shipping production).
  - **Pending outside Seatbelt sandbox:** Spawning `/Applications/Google Chrome.app` from this sandboxed terminal returned `spawn EPERM`, so live headless Chrome runs of `node tests/verify_37th_preview.mjs` (updating `live-{desktop,portrait,landscape}.png`) and `node tools/director/health.mjs` (`7/7 PASS` refresh) were NOT executed in this session and remain pending via Director Desk (**Run all 7 checks**) or an unsandboxed Mac Terminal. Status: **implemented & offline-visually verified; live Chrome QA (`verify_37th_preview.mjs` + `health.mjs`), physical iPhone Safari test, and Director approval pending**.

## December 25, 2026 · Isolated playable `?review=37th` Roof-Peel + Dead-Zone preview & full 7/7 studio QA restoration

- **Agent & revision** · Gemini (`Gemini Neon High`), starting revision `7486bc1` on `main`. Default story play (`z1_post_office`, `z2_78th_77th_walk`), `?review=corner`, and `?review=corner&pilot=m3` remain untouched.
- **Task #2 — Root-cause fixes restoring `7/7 PASS` (fixing pre-existing `3b95d5b` failures):**
  - `web/src/engine/spriteFactory.js` + `web/src/app/loop.js` — Fixed a stride-stretching bug from `702a9c3` where `loop.js` computed `motionBoost` but passed `state.boost` to `advanceActor()`, stretching stride length `2.2×` during `3.6 m/s` Run on `hasRunSpeed` zones. Added `scaleStride = boost` so `hasRunSpeed` zones only scale stride on `3×` fast-travel.
  - `web/src/engine/registeredMotion.js` — Fixed stationary `stop`/`idle` foot-lock reference (`refDx = !moving ? state.x - x : dx`) so a 1 px drawing difference (`brake` → `sniff` on Spencer) no longer breaks an active foot lock.
  - `web/data/episode.json` — Aligned `reviewPilots.m3.spencer` and `reviewPilots.se.spencer` to `{ u: 95.76, v: 11.22 }` (`1.032 m < leashStart 1.05 m`, matching `CompanionAI.sideOffset = 0.72` from `d92fff24`), eliminating Spencer's tick-0 East step in `run_m3_qa.mjs` and lateral paw slip in `run_motion_qa.mjs`.
  - `tests/movement_pad.mjs`, `tests/run_corner_qa.mjs`, `tests/run_motion_qa.mjs` — Aligned `z2_corner` pace assertions with `walkSpeed: 1.8 / runSpeed: 3.6` (`2×` ratio), permitted `worldPhysics.js`'s `0.75 * |du|` corner-assist nudge at `1.8 m/s`, and reset `btn-speed` in `replaySE` cleanup.
- **Task #1 — Isolated playable `?review=37th` preview (`z2_37th_preview`, save slot `review_37th_graybox`):**
  - `web/src/engine/isoCamera.js` — Added generic opt-in `cameraDeadzone` (`{ x: 0.10, y: 0.10 }` = `40%–60%` viewport hold box); `null` on all existing zones (zero behavior change elsewhere).
  - `web/src/engine/renderer25d.js` + `web/src/app/zones.js` + `pipeline/build_release_manifest.mjs` — Added generic opt-in `topOverlay` Roof-Peel halo compositing (soft radial `destination-out` around Jusselia & Spencer on `frameCtx` before integer blit, cleanly disposed on zone unload) and offline asset bundling.
  - `pipeline/graybox/iso_rasterizer.mjs` + `pipeline/bake_37th_playable.mjs` — Baked `web/assets/zones/z2_37th_preview/` (`4928×2976` at exact shipping `96×48 / 83.1384` projection so `jusselia_iso8`, `spencer_quad_iso8`, and `?review=37th&pilot=m3` match 1:1) with `skipTopOverlayDepth16` so peeled roofs never occlude characters in `depth16.png`, plus `web/data/dialogue/z2_37th_preview.json`.
  - `tests/verify_37th_preview.mjs` — Added headless Chrome verification across desktop (`1440×900`), iPhone portrait (`390×844` @ 3×), and iPhone landscape (`844×390` @ 3×) capturing `references/graybox/37th_ave_v1/live-{desktop,portrait,landscape}.png`.
- **Evidence & status** · Release `99ff6788378a96089d04` (`86` assets) passed the complete 7-gate studio health check via `node tools/director/health.mjs` (`status: "passed"`, `.studio/qa-BQGDXA`), `node tests/run_m3_qa.mjs` (`0.00 px` hold/handoff drift across all 3 viewports), `node tests/run_motion_qa.mjs`, `node tests/verify_37th_preview.mjs` (`microShift: 0` inside deadzone, `118–198 px` follow outside, `0` console/page/404 errors), and `node tests/graybox_37th_ave.mjs`. Live Chrome screenshots visually inspected. Status: **technically verified & Chrome-visually verified; physical iPhone Safari test and Director approval pending**.

## December 24, 2026 · Isolated 37th Ave full-height modular facade & fence graybox prototype (`references/graybox/37th_ave_v1/`)

- **Agent & revision** · Gemini (`Gemini Neon High`), starting revision `3b95d5b` on `main`. Zero edits to `web/`, default story play, or `M3` Southeast character review.
- **Scope & ported Blueprint Bin patterns** · Built an isolated, zero-dependency pure-Node offline `32.0 ortho-px/m` (`2400×1440`, `13.18 MiB` RGBA) 37th Ave & 78th St graybox baker combining three audited Blueprint Bin patterns on real NYC GIS footprints (`tests/street_review/geometry.json`) and block dossiers (`1277`, `1278`, `1288`, `1289`):
  - `pipeline/graybox/facade_builder.mjs` (`Syomus/ProceduralToolkit`, MIT) — full-height north & south curb modular facades (`4029915` Post Office `6.20 m` + pediment, `4029892` P.S. 69Q `23.20 m` 5F, north retail `4029588` `4.24 m`, `4029655` `4.79 m`, `4029654` `8.39 m` with recessed glazing, doors, and `G = 128` soft-fade awnings).
  - `pipeline/graybox/fence_builder.mjs` (`maxliebscher/KonstruktJS`, MIT) — `P.S. 69Q` schoolyard perimeter iron fence (`46.5 m`, `22` posts, `196` pickets, `3.2 m` gate, `0` ground violations) + Post Office side railing (`22.5 m`, `97` pickets, `0` violations).
  - `pipeline/graybox/lot_filler.mjs` (`bridge-mind/leonida`, MIT) — orthogonal background Queens apartment lots north of 37th Ave (`8` accepted lots) with strict `+3.0 m` landmark exclusion buffers protecting all 25 real NYC GIS footprints and open civic yards (`24` overlapping candidate lots rejected; `0` breaches).
  - `pipeline/graybox/iso_rasterizer.mjs` + `pipeline/bake_37th_ave_graybox.mjs` — emits `base_full_height.png`, `base_under_peel.png` (`0.66 m` south-curb plinth cut so south sidewalk stays 100% open under Roof-Peel), `04_top_overlay_rgba.png` (`805,123` roof-peel pixels), `depth16.png` (`42,026` soft-fade awning pixels, `0` open-sidewalk ghost hits), `plan_audit.png`, `report.json`, and interactive local Roof-Peel viewer `references/graybox/37th_ave_v1/preview.html`.
- **Evidence & open items** · New prototype QA (`node tests/graybox_37th_ave.mjs`) passed (`maxGroundRedMinusBlue = -4 <= 18`, `0` ghost hits, `0` buffer breaches, `0` fence violations; all 5 rendered PNGs visually inspected). Running `node tools/director/health.mjs` (`.studio/qa-9P1ruG`) confirmed `fixture_workroom`, `z1_post_office`, `z2_78th_77th_walk`, and `z2_corner` Depth16 (`IoU = 1`) pass, while flagging pre-existing `3b95d5b` failures on untouched `z2_corner` pace (`tests/movement_pad.mjs:52`, `tests/run_corner_qa.mjs:259`) and `tests/run_m3_qa.mjs:280`. Status: **prototype — technically & visually verified offline; Director visual sign-off pending** (no promotion into `web/`).

## December 20, 2026 · Path A hand-inked storybook walk & sprint pilot + Visual Glue rules

Josh rejected the 3D-to-pixel prototype because chunky pixel blocks clashed with the locked hand-inked storybook reference art (`foundation_scale_bible.jpg` and `master_style_swatch_c0.png`), and approved switching to **Path A** (hand-inked storybook sprite strips matching the scale bible 1-to-1).

- **Saved Visual Glue rules** · Added [docs/VISUAL_GLUE.md](VISUAL_GLUE.md) locking the five cohesion rules (one hand-inked storybook style, one real-world scale ruler, one 30° camera tilt, upper-left warm light + cool-grey sidewalks, and zero-halo ground contact / zero shape-shifting).
- **Wired isolated Path A pilot (`?review=corner&pilot=patha`)** · Extracted four clean transparent 8-frame southeast strips (`jusselia_se_patha_walk.png`, `jusselia_se_patha_jog.png`, `spencer_se_patha_walk.png`, `spencer_se_patha_jog.png`) with verified opaque foot/paw contacts, added `pathaClips` to both sprite metadata files and `reviewPilots.patha` to `web/data/episode.json`, and updated `web/src/main.js` so normal story play and `pilot=se` remain untouched. Rebuilt release manifest `876d082527b961be1c48`.
- **Next** · Josh tests the live `?review=corner&pilot=patha` corner street on Mac and iPhone and clicks **Run all 7 checks** in Director Desk. Once approved, generate the remaining 7 compass directions from these exact sheets.

## December 20, 2026 · Southeast walk rebuilt for both characters

Josh asked for the two southeast walks at unchanged speed and likeness, followed by a side-by-side review. [Comparison](corner/se-walk-rebuild.mp4) shows the rejected test from 534fd5c on the left and the rebuild on the right. Both characters’ world positions and the camera window matched on all 597 simulation ticks. The same original sheets supply both versions. The new review save is separate. Story, normal corner, other directions and jog drawings are unchanged.

- Release `09f3021cf2261446d9ee` passed the plain map, painted scenes, all seven gates, manifest verification and live Desk verification. The Mac and Wi-Fi review links loaded in Chrome. [Desktop](corner/se-walk-desktop.png), [portrait](corner/se-walk-portrait.png) and [landscape](corner/se-walk-landscape.png) show the same walking tick. Phone sizes are emulated.
- The [walk test](CHARACTER_MOTION.md#resume-here) checks both shoes through heel and toe roll and all four paw plants, including overlap. See `.studio/qa-iNsFgs/motion.json`. Three separate targets remain per layout for idle motion, the original held drawing and the unmarked trot.
- Watch the video before further work. Await Josh’s decision on the sense of weight, strides and likeness. No expansion, Step 4, exterior art or Zone 3. Physical iPhone play remains untested for this walk.

## December 20, 2026 · Southeast contact review after Josh rejected the revised walk

Josh saw a robotic, horse-like or skating walk in the revision. We had measured only the flat middle of each step. [The frame review](SE_CONTACT_REVIEW.md) and [local viewer](corner/se-contact-review.html) cover the current southeast poses and the earlier 32 drawings. The current walking cycle has eight poses with neither foot supporting the body. The level left shoe moves 12 scene pixels right and 6 down from 20 to 35. The earlier Spencer walk switches paws at 5→6 under a single label.

- For future checks, trace each individual shoe from landing to release. Track the matching paw on transitions and allow multiple contacts or none. Check the knee, the heel roll and handoff by eye at gameplay speed. An opaque dot or a steady mid-step alone missed the problem.
- Review only. The original art, speed, inputs, save files and release remain unchanged. Plain foundation, 7/7 game checks in `.studio/qa-V9Vykk`, live Desk verification and manifest check passed. Verified the review viewer in Chrome, including a phone-size viewport, all 136 pose selections across eight tracks and tick playback. No physical phone or motion approval.
- Keep the revised walk out of normal play. Next proposal is a single southeast transfer using the original likenesses, with weight always on at least one shoe in the walk. No additional directions or Step 4.

## December 20, 2026 · Revised walk after Josh’s turn screenshots

Josh’s Mac screenshots at 12:21:14 and 12:21:19 showed a sudden change in character detail. He also saw fast marching and crossing legs outside sprint. The previous straight-line comparison missed the switch between the original sheet and the enlarged southeast drawings. Future motion reviews should include a turn toward the camera and back at the same zoom, slow walking, normal jogging and 3×.

- [Matched turn replay](corner/walk-turn-comparison.mp4) shows the previous test on the left and the revised walk on the right. All 629 ticks had matching party positions and camera windows. The revised `?review=corner&pilot=se` uses the original sheets and a fresh review save. The same leg and arm motion applies across existing headings so the direction change can be judged. No new artwork was generated. Story and regular corner play are unchanged.
- Release `b79adaa79db8f319d888` passed the plain map, 7/7 technical gates and the live Desk verification. Both Mac and Wi-Fi pilot URLs loaded the new data in Chrome. See `.studio/qa-Z5GJa4/motion.json` and the [desktop](corner/walk-desktop.png), [portrait](corner/walk-portrait.png) and [landscape](corner/walk-landscape.png) captures.
- [Motion results](CHARACTER_MOTION.md#revised-walk-measurements) cover 768 poses, original head pixels, front shoe separation, live direction changes, step rate and the flat sole on the southeast test lane. The separate `--targets` run remains red for the original northwest hold, idle variation and Spencer’s unmarked walk and trot contacts in each of three layouts.
- Next, wait for Josh’s visual review. Confirm weight transfer, the look of the clothing in motion and phone performance before considering adoption. Physical iPhone testing, Steps 4–7, exterior artwork and Zone 3 remain open.

## December 20, 2026 · Southeast pilot isolation and foot placement review

[Compare both versions](corner/motion-se-comparison.mp4) at gameplay size. The path and camera window matched on all 576 simulation ticks. The final 6.4 seconds show a walk and jog at quarter speed on fixed pavement. The larger Spencer and the change in face and clothing detail also merit review.

- The previous pilot link selected a separate spawn and save, but the game loaded the new southeast drawings and strides everywhere. The pilot now uses them only on `?review=corner&pilot=se`. Normal story and corner sessions keep the original animation. Travel speed, steering and artwork are unchanged.
- Release `befea878b42b6cb222d9` passed the plain map, all seven gates through `node tools/director/health.mjs` and the live Desk verification. Evidence is in `.studio/qa-0ohvTw` with [desktop](corner/se-desktop.png), [portrait](corner/se-portrait.png) and [landscape](corner/se-landscape.png) Chrome captures.
- The replay now opens the pilot URL, checks all eight drawings by pixel content and measures marked contacts on each layout. The separate `--targets` check failed with [six open issues per layout](CHARACTER_MOTION.md#southeast-pilot-measurements), including four previously unmeasured contact problems. Investigate Spencer’s walk columns 5 and 6 and the lifted jog poses first.
- Await Josh’s visual feedback before expanding directions or beginning Step 4. Physical iPhone testing and exterior approval are pending. Keep Zone 3 paused.

## December 20, 2026 · Character motion step 2 & step 3 Southeast 8-frame pilot

Josh reported the old 4-frame walk still felt like the Flintstones spinning in place, approved updating Spencer's follow rules (`ARCHITECTURE.md` §3), and approved 4 cloud image calls to prototype **Southeast (`se`) first** for both Jusselia and Spencer before expanding to the remaining 7 directions.

- **Step 2 committed (`e9f2d46`)** · Continuous speed-matched companion follow (up to `1.05×` catch-up), stale reversal breadcrumb pruning (`0` wrong-way ticks, `0` overlaps), open-sidewalk lateral offset (`0.49 m` beside, `0.55 m` behind when `0.52 m` capsule clear, collapsing single-file in narrow doorways/stairs), Spencer's distance-driven paw clock, and `boostStrideScale: 2.2` to calm `3×` turnover. Legacy `--targets` dropped from `12` to `6` open observations (`slow.starts === 1`, `reverse.backwards === 0`, `reverse.overlaps === 0` promoted into regular regression checks).
- **Step 3 Southeast pilot (`0e881321abcbf167fb0d`)** · Extracted 4 crisp `2×` nearest-neighbor 8-frame strips (`1024×128`, `128×128` cells, `anchorX=64, anchorY=124`) into `web/assets/sprites/*_se_{walk,jog}.png` plus native `1×` (`512×64`) masters in `pixel_chars/{jusselia,spencer}/strips/` via `pipeline/extract_nb3_2x4.mjs`. Verified all 32 shoe/paw contact coordinates opaque (`alpha >= 128`). Added `gaitClips.se` to sprite metadata (`jusselia se.jog.strideMeters: 1.88` to prevent float boundary straddling), moved `loadSpriteClips` into `web/src/app/assets.js`, exported `applyPilotSpawns` in `web/src/app/zones.js` (keeping `web/src/main.js` at `134` lines), and configured isolated `?review=corner&pilot=se` spawn at open sidewalk `(96.5, 10.5)` / `(95.95, 10.99)` (clear side-by-side across `u = 94..130`). Kept legacy 4-frame sheets intact for the other 7 directions and Gate 6 regressions.
- **Verified** · Release `0e881321abcbf167fb0d` passed `run_foundation_qa.mjs plain`, `run_motion_qa.mjs` (`SE 8-frame pilot proof`: Jusselia `8/8` and Spencer `8/8` unique moving frames in both slow walk and jog/trot, `starts: 1`, `backwards: 0`, `overlaps: 0`, `maxHoldPx: 10.30 px <= 12 px`, `6` remaining legacy `NW`/idle targets), full 7-gate suite via `node tools/director/health.mjs` (`.studio/qa-upfi5U`), and `node tools/director/verify.mjs` against the running Director Desk.
- **Recordings & sheet** · [motion-se-after.mp4](corner/motion-se-after.mp4) (`512×320`, `60 fps`, `11.00s`), [motion-se-after-slow.mp4](corner/motion-se-after-slow.mp4) (`480×320`, `15 fps` quarter-speed, `6.00s`, fixed-pavement `maxDiff=0`), and [se-pilot-contact-sheet.png](corner/se-pilot-contact-sheet.png).
- **Still open** · Josh's visual read on the Southeast pilot (Mac & iPhone Wi-Fi), generating the other 7 directions once approved, slight pixel bend on micro-lettering in 2 jog frames, legacy `NW`/idle targets (Steps 4–6), physical iPhone Safari testing, exterior final paint, and Zone 3.
- **Resume** · Hold for Josh's Southeast pilot feedback before expanding to the remaining 7 compass directions or starting Step 4.

## December 20, 2026 · Character motion step 1 — distance stride clock and foot contacts

Implemented [step 1 of the motion plan](CHARACTER_MOTION.md#resume-here) using the existing character sheets. Jusselia's animation now advances from actual post-collision horizontal distance (including all three 3× boost substeps) with walk/jog hysteresis (`1.20 m` walk / `1.38 m` jog stride cycles), 8-direction rolling `heel → flat → toe` contact records, lift tracking, and excluded teleports, loads, and blocked wall pushes. Spencer and Rosa keep their existing timing until later steps.

- **Verified** · Release `4bb2ddced29b30ea6cc4` passed `run_foundation_qa.mjs plain`, `run_motion_qa.mjs`, the full seven-gate suite via `node tools/director/health.mjs` (`.studio/qa-sxW7nJ`), and `node tools/director/verify.mjs` against the local Director Desk. Contact unit checks reject missing, empty, and shifted transparent contacts and verify zero drift on planted flat-foot/stair intervals while rejecting sliding samples. Equal-distance phase invariance, turn/gait continuity, wall-slide post-collision scaling, teleport/blocked exclusions, and stair foot-contact roll/lift checks passed across plain, lobby, Tree Walk, and corner (`5`–`11` lifts recorded per zone).
- **Measured improvement** · Corner replay (`1440`, `390`, `844`) moved from `16 / 16` to `13 / 21` slow/full pose runs, promoting cadence scaling into regular regression checks. Max full-tilt held-pose travel dropped from `23.3` to `16.6` scene pixels on the corner and from `16.6` to `14.3–14.8` indoors.
- **Still open** · `--targets` exited nonzero with `12` remaining observations (`4` targets × `3` corner viewports): Spencer slow-follow starts (`11`), U-turn wrong-way ticks (`4`), settle/idle variation, and `<= 12 px` frame hold on the 4-frame legacy sheet. Physical iPhone testing, visual approval, exterior painting, and Zone 3 remain open/paused.
- **Resume** · [Step 2 · Spencer's follow](CHARACTER_MOTION.md#work-and-acceptance-order), pending Director sign-off on any change to the locked follow rules in `ARCHITECTURE.md` §3.

## December 20, 2026 · Animation checkpoint before implementation

Josh approved pursuing the [full motion plan](CHARACTER_MOTION.md). This checkpoint adds tests, documentation and the two original recordings. Gameplay, character assets and sound are unchanged from `3e2722e`. The previous foot-placement check could pass while shoes slid along the ground. Future reviews must compare motion against a fixed patch of floor.

- **Verified** · The plain map, painted zones and corner passed the seven technical gates through `node tools/director/health.mjs`. The [regular motion replay](../tests/run_motion_qa.mjs) is now part of that run. Its measurements are in `motion.json` beside `checks.log` in the Desk's local QA output (this run used `.studio/qa-9VF5ji`).
- **Still open** · The separate `--targets` run correctly failed all five proposed motion goals at desktop, portrait and landscape sizes. These are 15 observations of five issues. The [baseline table](CHARACTER_MOTION.md#running-the-checks) explains the limits of the measurements. We have no cross-pose contact labels, physical phone result or visual approval yet.
- **Resume** · [Step 1](CHARACTER_MOTION.md#resume-here) begins with actual distance traveled after collision. Preserve the immediate input response. Keep Spencer's behavior change in the next tested commit. Leave exterior paint and Zone 3 paused.

## December 20, 2026 · Motion review remains open

Josh still saw floating after the shadow change. The previous check measured vertical contact in separate pictures. It missed whether the planted shoe stays over the same piece of pavement while her weight passes over it.

In the corner review on 52150d4, a Chrome test held the movement pad northwest for 30 fixed ticks at full and half strength. Jusselia covered 1.8 m and 0.9 m respectively with essentially the same four-pose cycle. On release she stopped in one tick and held one pose. Facing switched from northwest to southeast in one tick when reversing from rest.

For a fresh review, watch at gameplay size first. Compare stillness, slow steps, full pace, turns, stops, Spencer following, and 3×. Then inspect the planted foot against the pavement frame by frame. Suggested first proof is a short walk with weight transfer, a step rhythm tied to distance, and a natural settle into an animated idle. Keep input responsive. This is a diagnosis and proposal, with no gameplay changes or visual approval.

## December 20, 2026 · Foot placement

Josh spotted floating characters after the controls pass. The old check proved visibility but missed the frozen mid-stride pose and shadows that stopped short of the paws. Compare the same starting position [before](corner/feet-before.png) and [after](corner/feet-after.png).

Each direction now uses a steadier resting pose from the existing art. The loader aligns the lowest solid pixel with the projected foot and builds a soft shadow from the shoe or paw edges. Gate 6 checks all 64 frames across both sheets. For future characters, check the resting pose in every direction as well as the walk. Still check how the steps and turns feel on a physical iPhone.

## December 20, 2026 · First opening-walk controls pass

Josh wanted clearer instructions, shorter walks, a 360° pad and 3× speed. The game now labels this street as a test, and the gold action button walks to the next clue. The lower-left pad steers continuously and the lower-right 3× button or Shift toggles speed in the corner and the painted game.

The corner uses a brisker default pace and a shorter simulated wait. The real street layout, story saves and artwork remain unchanged. [Corner review and evidence](corner/README.md). Next check the pace and thumb placement in both orientations on a real iPhone. Exterior art, building visibility and the rest of the walk to 77th remain open. Keep Zone 3 paused.


## December 20, 2026 · Codex completed Phase 0 locally

One permanent project home on this Mac, on `main`. Read [AGENTS.md](../AGENTS.md) first. The [five creative decisions](STUDIO_AUDIT_DECISIONS.md) remain locked. Share this log when changing editors. The lock coordinates agents that follow the rulebook on this Mac. It cannot stop an editor that ignores it or reach independent copies on other computers.

- Backups in `~/Backups/TraversPark/20261220-024141/` include both complete folders, Git history and local-only data. Both archives were extracted, compared and checked against SHA256SUMS. Restore both together in a separate location for recovery. The linked checkout's Git pointer refers to the original Mac paths.
- Main checkpoint `5189e36` and milestone checkpoint `5130aca` joined at `4b0f992`. Only the operating rules and foundation audit needed reconciliation. The clean sibling worktree was retired after comparison. The branch remains for rollback. The three pixel skills retain their original repositories and revisions as submodules. On a fresh clone, initialize them with `git submodule update --init`. The full NYC dump stays local.
- Release `b1d297996bbf618249d0` passed all seven checks in Chrome. The [corner evidence](corner/README.md) includes both orders of Rosa's clue and the school scrap, notebook, routes, persistence and offline reload. The story still has a separate save. No art migration, device approval or online release is implied.
- The Desk initially detected an intermittent gap in the signal test. A controlled 340-tick interval reproduced a missed stop phase during profiling. The test now records every simulation step and checks stop, walk and clear on both legs. The game timing is unchanged.
- The old preview servers on ports 8787 and 8790 are separate snapshots. Use the Desk for the current build. Avoid sharing test results across builds.
- **Next** · [Phase 1 review](MILESTONE_A_STATUS.md#resume-here). Check controls and sightlines on an actual iPhone, reconcile the provisional entrance, crossing and street details, and check the route to 77th Street. Compare the actual characters at play size before committing to final paint. Keep Zone 3 paused. Turn-based showdowns begin in Episode 2.

## Director Desk on this Mac

Open **Director Desk.command** in the project folder or [open the running Desk](http://127.0.0.1:8796/studio.html). Use Play corner for the street investigation, Play story for the painted route. Lighting is a preview on the corner only. Use the photos and map for comparison. Open any image full size. The QR opens the game on the same Wi-Fi. The Mac must stay awake. This HTTP preview is for playtesting. Home Screen offline testing needs HTTPS.

The launcher starts a local login-session service. The Desk, checks, selected photo references and reports are restricted to loopback. The game under `/play/` is available to other devices on the same private Wi-Fi. Agent maintenance commands follow.

- Stop with `launchctl remove local.traverspark.director`. Relaunch after a Wi-Fi address or server code change. The QR encoder uses the offline JavaScript library bundled with this Mac's npm. The direct URL remains available if npm lacks that library.
- With the traffic light green, **Run all 7 checks** refreshes the build result. The active writer can use `node tools/director/health.mjs`. Results and captures live under the ignored `.studio/` folder. Changing game or test files invalidates a pass. Rebuild the release manifest after runtime changes.
- Run `node tools/director/verify.mjs` against the running Desk after a full pass. This checks desktop and phone layouts in Chrome, photo and scene controls, lighting links, local launches and the LAN game address when available. Test the lock separately with `node tests/studio_lock.mjs`. These checks do not establish physical iPhone performance or permission to ship.

## December 20, 2026 · ChatGPT — character foundation decision handoff

Director explicitly approved D01–D14 for drafting into canon only, prohibiting runtime and artwork changes. Starting revision 8c800a6, clean main. ChatGPT inspected eight Path A walking strips, southeast jog, original sheet and Spencer southeast walk; seven other jog definitions reuse walking artwork. Current dynamic playback, measured drift, full fresh QA and physical iPhone assessment remain pending. Updated existing design, architecture, visual glue, motion plan, agent rules, decision record and milestone checkpoint. Preserve prior assets and evidence; no visual approval inferred. Next: await separate implementation authorization, then canonical model and southeast hybrid proof before expansion. Documentation review only; no runtime QA claim.

## December 20, 2026 · M1 master art approval and external southeast study

The Creative Director answered “i approve” when asked about Jusselia’s curls, expressions and turnaround, Spencer’s muzzle, coat and anatomical proportions, and both characters’ appearances in all eight directions. Pages 1–5 of the [M1 master reference sheets](../references/characters/m1-2026-12-20/M1-character-references.pdf) are the approved visual references. PDF SHA-256 `12d649df40684622c50bc26dab4cfcc766c457a7a81a8da1f792acb3f668c4a4`. Preserve the complete book for context. The later decision supersedes the review-pending wording on page 8 for those drawings.

The Director separately chose camera B and the recalibrated pair on page 7. World references are 1.65 m for Jusselia, 0.62 m to Spencer’s crown, a 1.25 m mailbox and a 2.15 m door. CUNY goes only on Jusselia’s anatomical right outer leg. The screen heights in the book are reference silhouettes and include pose depth.

ChatGPT (Codex) used the studio writer lease on main, starting at 8c800a6. Commit e01cafc checkpoints the eight existing D01–D14 documentation changes. This entry and the archived PDF form the separate M1 reference checkpoint. Git authorship is independent of the reviewer and approval. The earlier untracked studio audit is preserved. Verification covers documentation scope, whitespace and the PDF checksum.

The Director authorized an external southeast-only idle, walk, start and stop study for both characters, with fixed pavement, 1× and 0.25× review. Motion approval, live integration, jog, seven other animated directions, device checks and release remain pending. No game files changed or game QA results claimed by this checkpoint.

## December 21, 2026 · Gemini Antigravity — M2 locomotion style lock (Jusselia C1 + Spencer S5) and handoff to ChatGPT / Codex

Starting revision `137ac6f4969746ce22d95c74cf6cff3adcdca6ce` on `main`. Actual contributor: **Gemini Antigravity** (writer lease acquired as `Gemini`, released back to `green` after committing). Preserved untracked `docs/studio-audit/` and left `web/` runtime completely untouched (no runtime QA claim).

- **Director rejected `SE 01` / `SE 02` procedural vector-limb IK (`08b`):** *“they still walk robotic. and rather than trying to make them walk like real humans and real dogs show me 3-4x ai indie game characer movements and pet movements so i could choose from one of those as how i want jusselia and spencer to move/walk/sprint.”*
- **Director approved and locked Jusselia `C1 · Storybook “On Twos”` (`09a`):** *“lets lock in and approve jusselia c1 on twos. i want 5 more variety/different types of walking styles for spencer. it doesnt have to be constrictred to indie ai games.”* Spec: full-body hand-inked frames stepped at `~8.5 FPS` walk (`Left-Contact → Left-Pass → Right-Contact → Right-Pass`) and `12 FPS` 3× sprint (`~10–12°` forward lean, `~7 px` airborne arc) over smooth `60 FPS` world travel, fixed `D05` anatomical grounding (no lowest-pixel `groundFrame()` auto-shift), `CUNY` right outer leg / `ESA` left leg.
- **Director approved and locked Spencer `S5 · Disney / Ghibli Feature-Film Fluid Stride` (`09b`):** *“lets approve and lock in s5 disney/ghibli for spencer. for whatever comes next, i need to do it on chatgpt/codex because we will hit usage limit here soon”*. Spec: full-body hand-inked frames running a `12 FPS` 6-pose walk loop (`reach → front-catch chest dip → coiled mid-stride gather → opposite extension → front-catch chest dip → weight transfer`) with visible S-curve spine wave (`+2.5°` chest dip, `-2°` rise on reach, `~3 px` coiled gather suspension) and `13 FPS` 4-phase rotary gallop on 3× sprint at `0.62 m` neutral crown scale (`37.6%` of Jusselia's `1.65 m`).
- **Prototype limitations disclosed:** Raw feel-test images in the showroom must not ship into `web/`. Jusselia's temporary `sprint_R` / `sprint_L` poses in `jusselia_c1_poses_audit.png` showed minor leg-text drift (`CDNY` / `WSA`) and a repeated arm swing on `sprint_L`.
- **Archived files:** Tracked M2 package under [references/characters/m2-2026-12-21/](../references/characters/m2-2026-12-21/) (`M2-C1-S5-Approved-Showroom.html`, `TPC-Studio-Handoff-v1.15.md`, `jusselia_c1_poses_audit.png`, `spencer_s5_poses_audit.png`, `SHA256SUMS`) and local gitignored M1 unpacked PNG convenience cache at `.studio/m1-unpacked-pngs/` (includes clean Jackson Heights Camera B plate).
- **Next (ChatGPT / Codex — `M3`):** Author clean production Southeast-only `C1` Jusselia and `S5` Spencer hand-inked strips (idle, walk, 3× jog/gallop, start/stop settle) from the approved M1 masters, implement `D05` anatomical grounding without breaking legacy sheets, verify Southeast `C1–C10` + `1×`/`0.25×` fixed-pavement drift, and obtain explicit Director approval before expanding to the other 7 directions (`M4`).

## December 21, 2026 · ChatGPT Codex · M3 southeast pilot and review

Josh authorized “Next authorized step — Milestone M3 (Southeast only, before any 8-direction expansion)” after the M2 lock. Actual contributor **ChatGPT Codex**, Git author **jcnyc90**. Started on `main` at `668ebfc1e864e7b0d56b88eef5cedccf74ea9185`. Checked the single worktree and acquired the shared Codex writer lease on green. Preserved the pre-existing untracked `docs/studio-audit/`. Rollback is available at the starting revision. No push, standard story replacement, M4 or new zone.

- Verified the M1 master and M2 archive, read the approved showroom and followed the written rates. Built the isolated `?review=corner&pilot=m3` review and D05 in `42c5145`. Full-body AI-assisted ink drawings use M1 references and seven original letter masks. No M2 prototype sprites, vector limbs or head composites were used. The default and legacy pilots remain available.
- The first replay exposed a trailing toe mismatch against the isometric pavement and a paw jump at the speed change. Revised the two contact drawings, authored a separate opening step, carried the loaded pad into the faster stride and added braking before sniffing. Tested source and assets end at `60816720f4e513f4bb49e7b78ab60872b3d3a26d`, release `51c0d6542c0332652527`. The documentation commit containing this entry adds the packet and pointers only.
- Changed `references/characters/m3-se/`, `pipeline/bake_m3.mjs`, `web/assets/sprites/m3/`, episode pilot data, app assets and loop, main, sprite factory, registered motion, renderer, manifest and release version. Added `tests/run_m3_qa.mjs` to the milestone runner. Updated the motion and milestone checkpoints, audit §6, this log and [handoff 1.16](../references/characters/m3-se/TPC-Studio-Handoff-v1.16.md).
- **7/7 PASS** via `node tools/director/health.mjs` after the final bake and manifest rebuild. Plain map first, painted and corner checks next. Local evidence in `.studio/qa-poIAm4/checks.log`. The check of the 80-asset manifest and Director Desk verification passed. Also opened the Mac pilot with QA disabled and verified the cast and ten strips loaded without console errors. The older motion suite still lists nine observations on earlier pilots.
- [Exact-build C1–C10 evidence](m3-se/README.md) includes both [normal](m3-se/southeast-1x.mp4) and [slow](m3-se/southeast-0.25x.mp4) fixed-pavement recordings, the [viewer](m3-se/index.html), three Chrome layouts, source hashes and the 390-tick input replay. Suite and capture reports and traces matched byte for byte. The largest marked displacement on the route was 2.00 px at 32 px/m. Jusselia’s walk toe roll dropped from 9.55 to 1.70 and the shared paw at boost from 8.43 to zero. This is a bounded replay measurement.
- **Open** · Josh to judge both actors in this exact southeast build. Check perceived weight, 3× stepping, muzzle overlap and lettering at game size. Other headings, full terrain and lighting coverage, physical iPhone performance and controls, and adoption remain open. No device was available. Keep M4 paused. Follow normal lease release on exit and check the live light before resuming.

## December 22, 2026 · Log catch-up (NW v2 pipeline, iPhone HUD fix, `.studio` cleanup)

Housekeeping and documentation sync on `main` (all commits already pushed to `origin/main`). Pre-existing untracked `docs/studio-audit/` preserved untouched.

- **Commits caught up since the December 21 M3 log entry:**
  - `5e829c0` — fixed iPhone portrait HUD button and hint clipping (`web/index.html`, manifest/release version).
  - `2f3e9ae` — added multi-heading motion wrapper for the remaining 7 compass directions (`web/src/engine/registeredMotion.js`, `spriteFactory.js`).
  - `10c5d49` — wired multi-heading loader (`web/src/app/assets.js`), added `tests/run_multiheading_smoke.mjs`, and staged NW prompt pack (`references/characters/m3-nw/prompts.json`).
  - `f2d249d` — added Colab `FLUX.1-Kontext-dev` notebook (`pipeline/tpc_nw_flux_kontext_colab.ipynb`).
  - `b0d29e0` — added standalone NW v2 GPU script (`pipeline/run_nw_v2.py`).
  - `18fc8d8` — added 20 Colab NW v2 candidate pose images under `references/characters/m3-nw/v2/` for visual audit.
- **`.studio/` cleanup:** Deleted 18 superseded `qa-*` capture directories (preserving `.studio/qa-poIAm4/`), reducing `.studio/` from **999 MB → 297 MB** (**~702 MB freed**).
- **Status:** `origin/main` is up to date for all commits above; `docs/DIRECTOR_COLLABORATION_LOG.md` now has this local catch-up entry ready to commit/push when convenient. M3 Southeast approval, physical iPhone QA, and NW v2 visual audit remain open.

## December 22, 2026 · NW v2 candidate poses visually REJECTED

Director reviewed the 10-pose checkerboard contact sheet (`.studio/nw_v2_contact_sheet.png`) for `references/characters/m3-nw/v2/`. Added `references/characters/m3-nw/v2/REJECTED.md` so no future agent imports `v2` into `web/`.

- **Jusselia NW v2:** Only `jusselia_nw_idle.png` nailed the true rear-3/4 NW angle (keep as angle reference only). `walk_1` turned slightly toward the camera; `walk_2` and `walk_4` dropped her glasses (pure side profile, `walk_4` also added an unapproved white pant stripe); `walk_3` shrank ~14% (`670 px` vs. `754–775 px`).
- **Spencer NW v2:** Only `spencer_nw_idle.png` nailed the true rear NW angle (keep as angle reference only). `walk_1`–`walk_4` all turned **toward** the camera (SW / front-left) with 4 mismatched fur textures.
- **Root cause & fix:** Updated `pipeline/run_nw_v2.py` to anchor walk frames on the approved rear-3/4 `idle` poses instead of side/front sheets, with explicit anti-front-face, glasses, and fur-style lock guardrails.

## December 22, 2026 · NW v3 visual verdict — Jusselia APPROVED & height-normalized

Director inspected `.studio/nw_v3_contact_sheet.png` (Colab `tpc_nw_v3` run anchored on the locked rear-3/4 idle poses). Recorded status in `references/characters/m3-nw/v3/REVIEW_STATUS.md`.

- **Jusselia NW v3 — APPROVED:** All 5 poses (`idle`, `walk_1`–`walk_4`) locked the rear-3/4 NW angle, olive backpack, curly hair, solid black hoodie/sweatpants (no white stripes), and `#181216` hand-inked linework. Normalized all 5 to an exact `750 px` height (`foot_y=900`, centered on `1024×1024` RGBA) under `references/characters/m3-nw/approved/` plus a 4-frame `jusselia_nw_walk_strip.png` (`1024×256`).
- **Spencer NW v3 — Partial pass:** Golden-tan curly fur and purple collar are now consistent across all 5 frames. Kept `idle` and `walk_3` (`approved/*_keeper.png`); `walk_4` is borderline (true angle, slightly upright); rejected `walk_1` (bipedal starfish/teddy-bear pose) and `walk_2` (sideways face/eye/snout, bipedal).
- **Next:** Re-roll just `spencer_nw_walk_1` and `walk_2` on all four paws before wiring both NW strips into `web/`. Commit/push `references/characters/m3-nw/v3/`, `references/characters/m3-nw/approved/`, and this log entry to `origin/main`.


## December 24, 2026 · Gemini Antigravity — Dec 20 audit institutionalization, World Data Vault & Inspo reference lock

Starting revision `b8d29db` on `main`. Actual contributor: **Gemini Antigravity** (writer lease `9430a7aa-19aa-4564-bbfd-f7b10aa71c3c` acquired as `Gemini` and released back to `green`). Documentation and reference-archive commit only; `web/` runtime untouched (no new runtime QA claim; refresh `node tools/director/health.mjs` on next runtime edit).

- **Clean working tree:** Verified `109/109` SHA-256 checksums in `docs/studio-audit/2026-12-20/SHA256SUMS` and committed both previously untracked folders (`docs/studio-audit/2026-12-20/` and `references/characters/m3-nw/spencer_reroll/` with `REVIEW_STATUS.md` marking rerolls unapproved).
- **Locked all hanging rules in one place (`docs/STUDIO_AUDIT_DECISIONS.md` §9, `AGENTS.md`, `ARCHITECTURE.md`):** Adopted the `M0–M6` milestone ladder, Jusselia + Spencer paired co-development, Director major-milestone vs. agent technical-detail split, AI roles (ChatGPT / Codex / Gemini), read-only `Jackson_Heights_World_Data_Vault` (`10Mx05yVeLkHMBCUCwOJRs_VUdmOa9lcC` / local Google Drive mount / 6 Zone 1 NYC Open Data layers including field-verified Citi Bike `6365.10` on the **79th St east flank** of `78-02` Post Office + `WORLD_DATA_POLICY.md` Photo-First rule), and `/Users/computer/Desktop/Inspo/03 & 04` outdoor pixel-art targets.
- **Next:** Director chooses **(A)** finish M3 Southeast review + Spencer NW 4-paw `walk_1` reroll (`walk_2_b` is ready on 4 paws) & remaining directions, OR **(B)** start the 1-block North-Up outdoor pixel-art rebuild (`78-02` Post Office & `37th Ave / 78th–79th St`) matching `Desktop/Inspo/03 & 04` + the 6 Vault streetscape layers.
