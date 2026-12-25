#!/usr/bin/env node
/**
 * Automated Verification Suite for Isolated 37th Ave Modular Facade + Fence Graybox Baker
 * Verifies every ported Blueprint Bin contract + Travers Park Chronicles ARCHITECTURE.md §4 rules.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildModularBuilding, packBays } from "../pipeline/graybox/facade_builder.mjs";
import { buildPathFence } from "../pipeline/graybox/fence_builder.mjs";
import { fillBackgroundBlocks, overlapsInclusive } from "../pipeline/graybox/lot_filler.mjs";
import { bake37thAveGraybox } from "../pipeline/bake_37th_ave_graybox.mjs";
import { decodePngRGBA } from "./png.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// 1. ProceduralToolkit Fixture: bay packing, winding rejection, roof height parity
{
  assert.deepEqual(packBays(6.0, 3.0, 2.5), [3.0, 3.0], "6.0 m capacity packs two 3.0 m bays");
  assert.deepEqual(packBays(8.5, 3.0, 2.5), [3.0, 3.0, 2.5], "8.5 m capacity packs two 3.0 m + one 2.5 m bay");
  assert.deepEqual(packBays(2.0, 3.0, 2.5), [], "below narrow bay width yields zero bays");

  // Reversed CCW winding must throw
  assert.throws(
    () => buildModularBuilding({ id: "bad_ccw", ring: [[0, 0], [9, 0], [9, 6], [0, 6]], roofM: 7.0, floors: 2 }),
    /expected CW negative signed area/,
  );

  // Valid CW negative-area ring in (+u East, +v South)
  const cwRing = [[0, 6], [9, 6], [9, 0], [0, 0]];
  const b = buildModularBuilding({ id: "fx_building", ring: cwRing, roofM: 7.0, floors: 2, role: "commercial" });
  const maxRoofZ = Math.max(...b.triangles.filter((t) => t.tag === "roof").flatMap((t) => [t.p0[2], t.p1[2], t.p2[2]]));
  assert.equal(maxRoofZ, 7.0, "Flat roof attaches exactly at roofM = 7.0 m");
  for (const t of b.triangles) {
    for (const p of [t.p0, t.p1, t.p2]) {
      assert(Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]), "All triangle coords finite");
    }
  }
}

// 2. KonstruktJS Fixture: path-drawn fence over sloped ground with gate interval & zero violations
{
  const fence = buildPathFence({
    id: "fx_sloped_fence",
    points: [[0, 0], [10, 0]],
    heightM: 1.8,
    bayTargetM: 2.0,
    gateIntervals: [[4.0, 6.0]],
    groundHeight: (u) => 0.15 * u,
  });
  assert(fence.posts >= 6, "Posts stationed along full span including gate flanks");
  assert(fence.pickets > 10, "Pickets generated on non-gate bays");
  assert.equal(fence.groundViolations, 0, "Zero ground-penetration violations on sloped terrain");
  assert(fence.minClearanceM >= 0.039, "Positive bottom clearance preserved");
  // Confirm zero pickets inside gate interval u in (4.1, 5.9)
  const gatePicketTris = fence.triangles.filter((t) => t.tag === "fence_picket" && t.p0[0] > 4.15 && t.p0[0] < 5.85);
  assert.equal(gatePicketTris.length, 0, "Gate opening remains completely unobstructed");
}

// 3. Leonida Fixture: orthogonal road-graph lot filling & strict +3.0 m landmark buffer exclusion
{
  const roads = [
    { axis: "v", fixed: 0, start: 0, end: 60, width: 10, sidewalk: 2 },
    { axis: "v", fixed: 80, start: 0, end: 60, width: 10, sidewalk: 2 },
    { axis: "u", fixed: 0, start: 0, end: 80, width: 10, sidewalk: 2 },
    { axis: "u", fixed: 60, start: 0, end: 80, width: 10, sidewalk: 2 },
  ];
  const landmark = { id: "hero_po", bounds: { uMin: 30, uMax: 42, vMin: 40, vMax: 52 } };
  const res = fillBackgroundBlocks({ roads, landmarks: [landmark], bufferM: 3.0, seed: 7 });
  assert.equal(res.blocks.length, 1, "Single enclosed block discovered");
  assert(res.rejectedLots.length >= 1, "Landmark +3.0 m buffer rejected overlapping lot(s)");
  const expanded = res.buffers[0].expanded;
  for (const lot of res.lots) {
    assert.equal(overlapsInclusive(lot.bounds, expanded), false, `Accepted lot ${lot.id} must not touch expanded landmark buffer`);
  }
}

// 4. Full Isolated 37th Ave Bake + Output Verification
{
  const { report, bgFill } = bake37thAveGraybox({ writeFiles: true });
  const outDir = path.join(ROOT, "references", "graybox", "37th_ave_v1");

  // Confirm all expected artifacts exist and decode cleanly
  for (const fname of ["base_full_height.png", "base_under_peel.png", "04_top_overlay_rgba.png", "depth16.png", "plan_audit.png", "preview.html", "report.json"]) {
    const fpath = path.join(outDir, fname);
    assert(fs.existsSync(fpath), `Missing artifact ${fname}`);
  }
  const fullPng = decodePngRGBA(path.join(outDir, "base_full_height.png"));
  const topPng = decodePngRGBA(path.join(outDir, "04_top_overlay_rgba.png"));
  const depthPng = decodePngRGBA(path.join(outDir, "depth16.png"));
  assert.equal(fullPng.w, 2400);
  assert.equal(fullPng.h, 1440);
  assert.equal(topPng.w, 2400);
  assert.equal(depthPng.w, 2400);

  // Confirm BOTH curbs represented at full dossier roof heights (Post Office 6.20m, P.S. 69Q 23.20m, North retail 4.24m/4.79m/8.39m)
  const bins = new Map(report.heroBuildings.map((b) => [b.bin, b]));
  assert.equal(bins.get("4029915")?.roofM, 6.2, "78-02 Post Office extruded to full 6.20 m");
  assert.equal(bins.get("4029892")?.roofM, 23.2, "P.S. 69Q extruded to full 23.20 m");
  assert.equal(bins.get("4029588")?.roofM, 4.24, "77-01..77-19 north retail extruded to 4.24 m");
  assert.equal(bins.get("4029655")?.roofM, 4.79, "78-01..78-17 north retail extruded to 4.79 m");
  assert.equal(bins.get("4029654")?.roofM, 8.39, "78-19..78-27 north retail extruded to 8.39 m");

  // Confirm zero background lots overlap any of the 25 real NYC GIS footprints (+3.0 m buffer)
  for (const lot of bgFill.lots) {
    for (const buf of bgFill.buffers) {
      assert.equal(overlapsInclusive(lot.bounds, buf.expanded), false, `Background lot ${lot.id} breached buffer of BIN ${buf.id}`);
    }
  }
  assert(report.backgroundFill.acceptedLots >= 4, "Surrounding north background lots generated");
  assert(report.backgroundFill.rejectedByLandmarkBuffer >= 1, "Hero footprints actively protected by exclusion buffer");

  // Confirm ARCHITECTURE.md §4 rules
  assert(report.qaMetrics.maxGroundRedMinusBlue <= 18, `Cool-grey ground R-B (${report.qaMetrics.maxGroundRedMinusBlue}) must be <= 18`);
  assert.equal(report.qaMetrics.openNorthAndCrosswalkGhostHits, 0, "Zero Depth16 ghost occlusion on open sidewalk/crosswalk");
  assert(report.qaMetrics.topOverlayRoofPeelPixels > 50000, "04_top_overlay_rgba.png contains full south-curb upper massing");
  assert(report.qaMetrics.softFadeAwningPixels > 500, "North commercial awnings tagged G=128 soft fade in Depth16");
  assert.equal(report.fences[0].groundViolations, 0, "P.S. 69Q schoolyard fence has 0 ground violations");

  console.log("ALL 37TH AVE GRAYBOX QA CHECKS PASSED:", JSON.stringify(report.qaMetrics));
}
