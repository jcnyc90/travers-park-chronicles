# 37th Avenue exterior review

This separate fixture tests the blockout from the Post Office frontage to the turn south at 77th Street. It uses the game's `WorldPhysics` and `CompanionAI` with a fixed 30° Three.js orthographic graybox. The live 3D view lets this review show a full metric street on a phone. A production zone still needs the locked Canvas2D export, Depth16 masks, and scene gates.

## Review

- Start at the Post Office frontage. Walk west across 78th Street, pass P.S. 69, and turn south on 77th Street. Use **Walk the route** and **Walk back** for guided travel or tap and drag for manual control.
- The pink neighbor walks without player input, pauses to speak when approached, and resumes as the player leaves. This behavior and the timing are fictional.
- Building colors, character blocks and the flat ground height are provisional. Foreground buildings switch to outlines around the active sidewalk. Actor markers use a dedicated final draw pass for this review. The two street-name labels are map annotations. The tan crossing is the playable envelope derived between a photographed crossing's mapped ramps, with width from the narrower surveyed ramp. Its markings and curb details await a source comparison. The Post Office starting point is a review point on the public sidewalk. Its door and sign hardware await verified anchors.

## Sources

- The project's `data/digital_twin/metric_world.json` supplies the origin and 37th Avenue axis. The fixture projects the city data into that shared frame. The exterior clip is a review boundary.
- NYC building footprint polygons and reported roof heights, 2022 planimetric sidewalks, and NYC DOT ramp survey points supply the visible and walkable geometry. The ramp IDs for the south crossing of 78th Street are 28433 and 28419. Input URLs and byte digests are in `geometry.json`. Dossiers 1288 and 1289 and the dated Post Office and Julio Rivera Corner photos are the frontage and sign references.
- Architectural review still needs dated checks of doors, façade bays, signs and street furniture. The building blocks show massing from footprint and roof-height records. The blockout claims no field survey or full digital-twin sign-off.

## Build

Install `three@0.165.0` and `esbuild@0.25.12` into a disposable npm prefix and run `node tests/street_review/build.mjs <empty-directory> <npm-prefix>`. Serve the result over HTTP. The build embeds its runtime and geometry in one page, including for Safari over Tailscale.

Run `node tests/street_review/verify.mjs <built-preview> <evidence-directory>` to check both guided directions and sample rendered Jusselia and Spencer pixels at each route checkpoint in desktop and both mobile viewports. The browser run also checks that the greeting clears and the party stays on valid ground.

To regenerate `geometry.json`, use a Python environment with NumPy and Shapely. Supply bounded Socrata JSON extracts named `buildings.json`, `sidewalk.json`, and `ramps.json` in the first argument to `derive_geometry.py`. Pass the project `metric_world.json` as the second argument and the extract date with `--extracted-on`. Use bounds west −73.88938, south 40.74830, east −73.88703, north 40.74982 for building footprints, and west −73.88934, south 40.74888, east −73.88708, north 40.74975 for sidewalks and ramps. Use polygon intersection for footprints and sidewalks and a bounding rectangle for ramp points.
