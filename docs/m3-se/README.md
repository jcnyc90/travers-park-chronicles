# M3 · Southeast motion review

**Goal** · Judge whether Jusselia and Spencer still look like the approved pair, carry their weight and stay on the same sidewalk as they start, walk, accelerate and stop.

**Automated scene QA · 7/7 PASS** on build `51c0d6542c0332652527`, December 21, 2026. See the actual game with its controls on [desktop](desktop.png), [phone portrait](portrait.png) and [phone landscape](landscape.png). Phone sizes use Chrome emulation. Physical iPhone and Director review remain open.

[Open the frame viewer](index.html) · [Normal speed, 6.5 s](southeast-1x.mp4) · [Quarter speed, 26 s](southeast-0.25x.mp4) · [Play on this Mac](http://127.0.0.1:8796/play/?review=corner&pilot=m3)

## Pass or fail

1. At normal speed, does Jusselia shift her weight as one heel lands and the other shoe leaves the ground? Use **Toe roll** and step back one frame.
2. Does Spencer reach, dip and gather like the same little dog, with his tail following his body? Check the muzzle when the two figures overlap.
3. At **3× start**, do the sprint and gallop read clearly without a distracting jump or slide? Check the gap between the shoes and their shadows in **Flight**.
4. Does releasing the controls feel immediate? Does Jusselia settle naturally while Spencer brakes, sniffs and looks up?
5. Do the faces, clothing, build and relative height still match [M1](../../references/characters/m1-2026-12-20/M1-character-references.pdf) at game size?

**Ignore** the test street colors, blank buildings, map labels and temporary objectives. The enlarged drawings help inspect individual poses. Judge movement in the game view. The other seven headings still switch to the earlier sprites and are outside this decision.

## Exact scope

The review uses `main` at `60816720f4e513f4bb49e7b78ab60872b3d3a26d`, including the registration work at `42c5145`. The packet is a separate documentation commit. On the Mac with Director Desk running, hold **S + D** in the linked corner pilot, toggle **3×** and release. The pilot uses save slot `corner_m3_se_v1`. The original story, collision, companion AI, normal controls and historical sheets remain in place. Assets are in the offline manifest. Loading the M3 drawings requires the pilot. For a local QA comparison, append `&qa=1&baseline=1` to disable them in a separate slot.

The [M2 showroom](../../references/characters/m2-2026-12-21/M2-C1-S5-Approved-Showroom.html) supplies the style. Its timer applies a half-rate multiplier. This implementation uses the Director’s written frame rates and actual movement distance. Movement remains at 60 simulation ticks per second. The southeast pilot selects walking at normal full input and the faster gait at 3×. Slower steering reduces the cadence. Held drawings stay planted, so the body moves in visible steps, especially during gallop. Watch for that at 1×.

## Southeast character checks

| Gate | Evidence and remaining limits |
| --- | --- |
| C1 · Identity | Compared the full-body drawings with M1 and inspected enlarged keys. Seven letter masks from the M1 standing master print CUNY on anatomical right and ESA on left. Overlap hides parts of ESA. Readability varies at phone size. No clipped cell borders or flagged translucent white edges in 28 drawings. Final likeness needs review. |
| C2 · Anatomy | Measured crown, pelvis and projected leg or forequarter segments per drawing. Neutral crowns are 138 and 52 scene pixels at 1.65 and 0.62 m. Joint marks are 2D estimates. Limb consistency, foreshortening and the precise spine angle need visual judgment. |
| C3 · Direction | All 390 samples for both actors use southeast. Verified switching to legacy northwest and returning. Seven new headings remain pending. |
| C4 · Contact | In this replay all tracked contacts stayed within the two-pixel diagnostic. See the table below. Raised floor travel and the deliberately displaced point were detected. Full per-paw stair tracking and other start phases remain unverified. |
| C5 · Gait | Jusselia cycles left contact, left pass, right contact, right pass at 8.5 fps. Contact drops from 138 to 133 px. Sprint measured 12 fps, 11.69–12.09° projected lean and 7 px lift. Spencer’s six-key walk averaged 12.15 fps during catch-up against a nominal 12. The four-key gallop measured 13 fps. Lift peaked at 3 and 11 px respectively. Review weight, compression, spine and tail in motion. |
| C6 · Transitions | Tested push-off, interrupted start, release, restart, reversal and return, blocked input, raised travel, both speed changes and settling. Jusselia covers 7.2 m in 120 walking ticks and 9.72 m in 54 boosted ticks. Release stops travel on the first tick. Tests sampled specific timings. |
| C7 · Completeness | The renderer reached all 13 Jusselia and 15 Spencer poses in ten separate strips. Each clip has distinct frames. Both actors have independent idle, start, walk, jog or gallop, and stop art. No M2 feel-test frames, vector limbs or attached heads. |
| C8 · Integration | Real corner renderer, ground shadows, actual projection and three HUD captures. The existing scene Depth16 regressions passed. Jusselia’s rear sneaker can overlap Spencer’s muzzle. Lighting and occlusion across every new pose and camera B framing still need review. |
| C9 · Performance | Desktop and simulated phone layouts ran with matching motion and zero recorded page errors. No physical iPhone was available to verify frame time, memory, Safari controls or installed offline play in both orientations. |
| C10 · Director | Pending explicit approval of this build and these southeast clips. M2 approval covers the styles. Hold M4 and production adoption. |

### Contact measurement

D05 registers each drawing to the ground projected below the pelvis or body midpoint, with separate visible heel, sole, toe or pad marks. [The renderer’s registration code](../../web/src/engine/registeredMotion.js) validates the landmarks and keeps flight separate from ground shadows. It bypasses the legacy lowest-pixel shift. It centers a planted drawing on its travel interval and permits up to five scene pixels of extra correction. At a change of pace a shared plant can carry over by at most half a new beat for that drawing. This does not move the collision body.

| Peak displacement at 32 px/m | Jusselia | Spencer |
| --- | ---: | ---: |
| Held walking or sprint drawing | 0.00 | 0.00 |
| Continuing heel to flat or same paw in walk | 0.00 | 0.00 |
| Trailing toe across a walking step | 1.70 | — |
| Starting movement, including opening toe roll | 2.00 | 2.00 |
| Same pad on the change to gallop | — | 0.00 |
| Returning to idle after stopping | 1.41 | 1.89 |

The test uses named landmarks from the submitted drawing and the rounded projected origin. It compares flat toe with trailing toe and tracks each continuing support independently. Scene distances use the corner’s 96 × 48 projection, adjusted for floor elevation and multiplied by 32√2/96 for the comparison. These values are independent of display zoom. A 16-scene-pixel error deliberately added to a copy of the trace exceeded seven comparison pixels. The two-pixel guard catches regression on this route. It does not measure unmarked pixels, an unsupported foot or subjective weight.

In the initial build, the trailing shoe was drawn too far behind and low for this perspective. Moving the whole body disturbed the new heel. The corrected drawing and a separate opening step reduced measured walking toe displacement from 9.55 to 1.70. Carrying the loaded paw into the faster beat reduced Spencer’s changeover from 8.43 to zero. He now transfers onto a front paw to brake before sniffing. The old direct jump into the four-paw sniff is gone. Inspect frames 121–135, 148–149, 240–245 and 306–329 in the viewer.

## Sources and reproduction

ChatGPT Codex used the built-in image generator with the approved M1 cache as reference for AI-assisted ink-style drawings. These are full-body raster drawings. [Generation prompts](../../references/characters/m3-se/prompts.json), [source plates](../../references/characters/m3-se/ink/), [registration and print positions](../../references/characters/m3-se/poses.mjs) and [game strips](../../web/assets/sprites/m3/) are preserved. The corrected contact plate `jc` came from `jw`. The corrected gallop plate `sg` followed the intermediate `sr` generation. The latter is unused. [The baker](../../pipeline/bake_m3.mjs) assembles the strips offline using the saved letter masks. Only re-extracting those masks with `--extract-type` requires the original local M1 cache.

The [report](m3.json) lists release hashes, viewport settings, contact maxima and anatomy. The [390-tick record](m3-trace.json) matched across desktop 1440 × 900 at DPR 1, portrait 390 × 844 and landscape 844 × 390 at DPR 3 in Headless Chrome 159. The phone camera used ⅔ scale. The normal HUD images are from tick 166, counting from zero. The movies use the same 390 frames of the real corner with a fixed 1152 × 768 camera and no HUD at 60 and 15 fps. The replay presses S + D at tick 120, enables boost at 240, disables it at 294 and releases at 306.

The full suite ran the plain map, existing painted zones and corner in order. Schema, spawns, reachability, movement, companion, Depth16 and save/HUD checks passed. The historical motion test separately reports nine open observations on older pilots. No historical target waiver is implied. The exact-build Desk fingerprint is `84979a68d2051963b4aae193f2d6c14201500cdce9b84ae345ebf4fda0e50839`. The local log is `.studio/qa-poIAm4/checks.log`. The capture and suite reports and traces matched byte for byte. The Mac Desk verification also passed.

After the repository preflight and writer lease, rebuild from the root on this Mac with Node, Chrome and FFmpeg available. The refresh step replaces the local review files only after matching the suite and capture data. Check the new evidence and update this record separately when changing builds.

```sh
export PATH="/opt/homebrew/bin:$PATH"
node pipeline/bake_m3.mjs
node pipeline/build_release_manifest.mjs
node tools/director/health.mjs
node tests/run_m3_qa.mjs --capture
node tools/director/verify.mjs
node docs/m3-se/refresh.mjs
(cd docs/m3-se && shasum -a 256 -c SHA256SUMS)
```
