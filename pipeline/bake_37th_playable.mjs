#!/usr/bin/env node
/**
 * Playable Isolated Review Bundle Baker: web/assets/zones/z2_37th_preview/ (?review=37th)
 *
 * Uses the exact shipping 96x48 / 83.1384 projection of z2_corner (so Jusselia, Spencer,
 * Rosa, and ?review=37th&pilot=m3 match building heights at exact 1:1 architectural scale)
 * while upgrading the street to:
 *   - Full-height north & south 37th Ave curbs (ProceduralToolkit modular facades)
 *   - P.S. 69Q schoolyard iron fence + Post Office side railing (KonstruktJS)
 *   - Landmark-protected Queens background apartments north of 37th Ave (Leonida +3.0 m buffer)
 *   - Separate 04_top_overlay_rgba.png for live Local Roof-Peel halo around Jusselia & Spencer
 *   - 40%-60% viewport cameraDeadzone in IsoCamera25D (raysan5/raylib pattern)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodePngRGBA } from "../tests/png.mjs";
import { buildModularBuilding } from "./graybox/facade_builder.mjs";
import { buildPathFence } from "./graybox/fence_builder.mjs";
import { fillBackgroundBlocks, aabbOfRing } from "./graybox/lot_filler.mjs";
import { IsoSceneBuffer } from "./graybox/iso_rasterizer.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ZONE_ID = "z2_37th_preview";
const OUT_DIR = path.join(ROOT, "web", "assets", "zones", ZONE_ID);

function rectRing(u0, v0, u1, v1) {
  return [
    [u0, v1],
    [u1, v1],
    [u1, v0],
    [u0, v0],
  ];
}

const DOSSIER_PROFILES = {
  "4029915": {
    role: "post_office",
    floors: 1,
    southCurb: true,
    peelThresholdZ: 0.66,
    palette: {
      wall: [176, 114, 92],
      socle: [192, 184, 172],
      trim: [232, 224, 206],
      glass: [82, 114, 134],
      door: [68, 52, 46],
      roof: [128, 130, 134],
      parapet: [212, 204, 188],
    },
  },
  "4029892": {
    role: "school",
    floors: 5,
    southCurb: true,
    peelThresholdZ: 0.66,
    palette: {
      wall: [166, 120, 96],
      socle: [162, 158, 150],
      trim: [216, 208, 194],
      glass: [78, 108, 128],
      roof: [120, 124, 128],
      parapet: [188, 178, 162],
    },
  },
  "4545703": {
    role: "school",
    floors: 1,
    southCurb: true,
    peelThresholdZ: 0.66,
    palette: { wall: [158, 124, 104], trim: [208, 200, 188], roof: [124, 128, 132] },
  },
  "4029588": {
    role: "commercial",
    floors: 1,
    southCurb: false,
    palette: {
      wall: [178, 146, 120],
      socle: [130, 132, 136],
      trim: [222, 214, 198],
      glass: [84, 122, 142],
      door: [62, 54, 52],
      roof: [122, 126, 130],
      parapet: [168, 156, 142],
    },
    awningColors: [
      [148, 68, 60],
      [64, 114, 92],
      [164, 114, 58],
      [66, 98, 134],
    ],
  },
  "4029655": {
    role: "commercial",
    floors: 1,
    southCurb: false,
    palette: {
      wall: [188, 156, 128],
      socle: [134, 136, 140],
      trim: [228, 220, 206],
      glass: [88, 124, 144],
      door: [64, 56, 52],
      roof: [126, 130, 134],
      parapet: [176, 166, 152],
    },
    awningColors: [
      [158, 82, 62],
      [74, 118, 96],
      [144, 96, 68],
    ],
  },
  "4029654": {
    role: "commercial",
    floors: 2,
    southCurb: false,
    palette: {
      wall: [168, 132, 114],
      socle: [128, 132, 136],
      trim: [224, 216, 202],
      glass: [80, 116, 138],
      door: [58, 52, 48],
      roof: [118, 122, 126],
      parapet: [172, 162, 148],
    },
    awningColors: [
      [54, 102, 76],
      [134, 72, 68],
      [78, 96, 124],
    ],
  },
};

export function bakePlayable37thPreview() {
  const t0 = performance.now();
  const geom = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "street_review", "geometry.json"), "utf8"));
  const cornerMeta = JSON.parse(fs.readFileSync(path.join(ROOT, "web", "assets", "zones", "z2_corner", "zone_meta.json"), "utf8"));

  const { sceneW, sceneH, projection } = cornerMeta;
  const scene = new IsoSceneBuffer(sceneW, sceneH, projection, [138, 146, 150]);

  // 1. Neutral cool-grey ground layers (R - B <= 18)
  scene.fillGroundPolygon(rectRing(-20, -60, 180, 100), [104, 112, 118]);
  for (const sw of geom.sidewalks) scene.fillGroundPolygon(sw.rings[0], [188, 192, 196]);
  for (let u = 40; u <= 156; u += 2.0) {
    scene.fillGroundPolygon(rectRing(u, 7.6, u + 0.06, 14.4), [168, 174, 180]);
    scene.fillGroundPolygon(rectRing(u, -11.0, u + 0.06, -4.8), [168, 174, 180]);
  }
  scene.fillGroundPolygon(rectRing(62.2, 13.5, 80.5, 58.0), [150, 156, 160]);
  for (const vLine of [-0.4, -0.15]) {
    scene.fillGroundPolygon(rectRing(20, vLine, 77.5, vLine + 0.11), [196, 184, 142]);
    scene.fillGroundPolygon(rectRing(92.5, vLine, 164, vLine + 0.11), [196, 184, 142]);
  }

  // Surveyed 78th St crosswalk + north crosswalk
  const crossing = geom.crossings[0];
  scene.fillGroundPolygon(crossing.rings[0], [116, 124, 130]);
  for (let i = 0; i < 9; i++) {
    const x = 80.6 + i * 1.05;
    scene.fillGroundPolygon(rectRing(x, 9.45, x + 0.48, 10.85), [224, 226, 228]);
    scene.fillGroundPolygon(rectRing(x, -8.8, x + 0.48, -6.2), [220, 222, 226]);
  }

  // Route A empty tree pits (matching z2_corner navGrid blocked pits)
  for (const [pu, pv] of [
    [105.417, 9.03],
    [118.218, 9.035],
    [133.702, 9.04],
    [68.5, 9.02],
    [104.0, -5.8],
    [122.0, -5.8],
    [142.0, -5.8],
  ]) {
    scene.fillGroundPolygon(rectRing(pu - 0.65, pv - 0.65, pu + 0.65, pv + 0.65), [114, 118, 120]);
    scene.fillGroundPolygon(rectRing(pu - 0.50, pv - 0.50, pu + 0.50, pv + 0.50), [94, 96, 98]);
  }

  // Post Office provisional steps (matching z2_corner floorZ steps)
  const post = geom.buildings.find((b) => b.bin === "4029915");
  const mid = (post.rings[0][0][0] + post.rings[0][1][0]) / 2;
  for (let step = 0; step < 4; step++) {
    scene.fillGroundPolygon(
      rectRing(mid - 2, 12 + step * 0.5, mid + 2, 14.58),
      [204 - step * 4, 206 - step * 4, 208 - step * 4],
      0.14 * (step + 1),
    );
  }

  // 2. Landmark-protected orthogonal background Queens blocks (Leonida)
  const protectedLandmarks = [
    ...geom.buildings.map((b) => ({ id: b.bin, bin: b.bin, ring: b.rings[0], bounds: aabbOfRing(b.rings[0]) })),
    { id: "ps69_schoolyard", bounds: { uMin: 61.5, uMax: 81.5, vMin: 12.5, vMax: 59.5 } },
    { id: "post_office_plaza", bounds: { uMin: 93.0, uMax: 108.5, vMin: 12.5, vMax: 49.0 } },
  ];
  const roads = [
    { axis: "v", fixed: 0.0, start: -60, end: 56, width: 14.0, sidewalk: 3.0 },
    { axis: "v", fixed: 85.1, start: -60, end: 56, width: 12.0, sidewalk: 3.0 },
    { axis: "v", fixed: 164.0, start: -60, end: 56, width: 12.0, sidewalk: 3.0 },
    { axis: "u", fixed: -58.0, start: -2, end: 166, width: 14.0, sidewalk: 3.0 },
    { axis: "u", fixed: -2.0, start: -2, end: 166, width: 12.0, sidewalk: 3.0 },
    { axis: "u", fixed: 54.0, start: -2, end: 166, width: 12.0, sidewalk: 3.0 },
  ];
  const bgFill = fillBackgroundBlocks({
    roads,
    landmarks: protectedLandmarks,
    bufferM: 3.0,
    seed: 1937,
    district: { minLotWidthM: 12.0, maxLotWidthM: 18.0, lotDepthM: 14.0, minFloors: 4, maxFloors: 6, floorHeightM: 3.2 },
  });

  let nextObjId = 1;
  for (const lot of bgFill.lots) {
    const bld = buildModularBuilding({
      id: lot.id,
      ring: lot.ring,
      roofM: lot.roofM,
      floors: lot.floors,
      role: "residential_bg",
      southCurb: false,
      seed: 2000 + nextObjId,
      palette: {
        wall: [152, 134, 126],
        socle: [132, 134, 138],
        trim: [194, 188, 180],
        glass: [88, 108, 124],
        roof: [116, 120, 124],
        parapet: [164, 158, 150],
      },
    });
    const objId = nextObjId++;
    for (const tri of bld.triangles) scene.drawTriangle3D(tri, objId, true, true);
  }

  // 3. Full-height real NYC GIS footprints (north & south curbs)
  // Pass skipTopOverlayDepth16 = true so south-curb roofs > 0.66 m peel via 04_top_overlay_rgba.png!
  for (const bin of ["4029588", "4029655", "4029654", "4029892", "4545703", "4029915", "4029967", "4029966", "4029916"]) {
    const rec = geom.buildings.find((b) => b.bin === bin);
    if (!rec) continue;
    const profile = DOSSIER_PROFILES[bin] ?? {
      role: "rowhouse",
      floors: 3,
      southCurb: true,
      peelThresholdZ: 0.66,
      palette: { wall: [168, 122, 104], trim: [216, 208, 196], glass: [82, 110, 128], roof: [120, 124, 128] },
    };
    const bld = buildModularBuilding({
      id: `bin_${bin}`,
      bin,
      ring: rec.rings[0],
      roofM: rec.roofM,
      floors: profile.floors,
      role: profile.role,
      southCurb: profile.southCurb,
      peelThresholdZ: profile.peelThresholdZ ?? 0.66,
      palette: profile.palette,
      awningColors: profile.awningColors,
      seed: Number(bin) % 100000,
    });
    const objId = nextObjId++;
    for (const tri of bld.triangles) scene.drawTriangle3D(tri, objId, true, true);
  }

  // 4. P.S. 69Q schoolyard fence & Post Office side railing
  for (const fence of [
    buildPathFence({ id: "ps69_schoolyard_fence", points: [[62.4, 13.5], [80.4, 13.5], [80.4, 42.0]], heightM: 2.25, bayTargetM: 2.25, picketWidthM: 0.055, picketGapM: 0.16, gateIntervals: [[6.8, 10.0]] }),
    buildPathFence({ id: "po_side_railing", points: [[107.6, 22.5], [107.6, 13.9], [94.2, 13.9], [94.2, 23.0]], heightM: 1.25, bayTargetM: 2.2, picketWidthM: 0.045, picketGapM: 0.15, gateIntervals: [[13.8, 16.2]] }),
  ]) {
    const objId = nextObjId++;
    for (const tri of fence.triangles) scene.drawTriangle3D(tri, objId, true, true);
  }

  scene.applyStructuralOutlines();

  const guidesOnly = process.argv.includes("--guides");
  if (guidesOnly) {
    const guideDir = path.join(ROOT, "references", "graybox", "37th_ave_v1", "native_4928");
    fs.mkdirSync(guideDir, { recursive: true });
    const full = scene.buildFullHeightComposite();
    const mask = new Uint8ClampedArray(sceneW * sceneH * 4);
    for (let i = 0; i < sceneW * sceneH; i++) {
      const o = i * 4;
      const peel = scene.topColor[o + 3] >= 128;
      const v = peel ? 255 : 0;
      mask[o] = v;
      mask[o + 1] = v;
      mask[o + 2] = v;
      mask[o + 3] = 255;
    }
    encodePngRGBA(path.join(guideDir, "full_height.png"), sceneW, sceneH, full);
    encodePngRGBA(path.join(guideDir, "under_peel.png"), sceneW, sceneH, scene.color);
    encodePngRGBA(path.join(guideDir, "mask.png"), sceneW, sceneH, mask);
    // Depth only. Leave the painted base and roof overlay untouched.
    encodePngRGBA(path.join(OUT_DIR, "depth16.png"), sceneW, sceneH, scene.depth16);
    const ms = Math.round(performance.now() - t0);
    console.log(JSON.stringify({ ok: true, guidesOnly: true, guideDir, sceneW, sceneH, elapsedMs: ms }));
    return;
  }

  // 5. Write playable bundle under web/assets/zones/z2_37th_preview/
  fs.mkdirSync(OUT_DIR, { recursive: true });
  encodePngRGBA(path.join(OUT_DIR, "base.png"), sceneW, sceneH, scene.color);
  encodePngRGBA(path.join(OUT_DIR, "depth16.png"), sceneW, sceneH, scene.depth16);
  encodePngRGBA(path.join(OUT_DIR, "04_top_overlay_rgba.png"), sceneW, sceneH, scene.topColor);
  fs.copyFileSync(path.join(ROOT, "web", "assets", "zones", "z2_corner", "plan.png"), path.join(OUT_DIR, "plan.png"));
  fs.copyFileSync(
    path.join(ROOT, "web", "data", "dialogue", "z2_corner.json"),
    path.join(ROOT, "web", "data", "dialogue", `${ZONE_ID}.json`),
  );

  const meta = {
    ...cornerMeta,
    zoneId: ZONE_ID,
    displayName: "37th Ave & 78th St · Painted v1 Roof-Peel Preview",
    spawns: {
      ...cornerMeta.spawns,
      default: { u: 82, v: 10.15, facing: "nw" },
      spencer_default: { u: 82.74, v: 10.15, facing: "nw" },
    },
    cameraDeadzone: { x: 0.10, y: 0.10 },
    topOverlay: { file: "04_top_overlay_rgba.png", radiusPx: 340, innerPx: 130, offsetY: -48 },
    street: {
      ...cornerMeta.street,
      preview: "Painted 37th Ave · opens on the 78th St crosswalk · wider Roof-Peel",
    },
  };
  fs.writeFileSync(path.join(OUT_DIR, "zone_meta.json"), JSON.stringify(meta) + "\n");

  const ms = Math.round(performance.now() - t0);
  console.log(JSON.stringify({ ok: true, zoneId: ZONE_ID, sceneW, sceneH, elapsedMs: ms, bgLots: bgFill.lots.length, rejectedLots: bgFill.rejectedLots.length }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  bakePlayable37thPreview();
}
