#!/usr/bin/env node
/**
 * Isolated Offline 37th Ave Full-Height Modular Facade + Fence Graybox Baker
 * (Zero edits to default web/ story play or M3 character review)
 *
 * Ports 3 Tier-1 Blueprint Bin patterns onto real NYC GIS data + Jackson Heights block dossiers:
 *   1. Syomus/ProceduralToolkit (MIT)  -> Footprint-driven modular facades (north & south curbs, full roofM)
 *   2. maxliebscher/KonstruktJS (MIT)  -> Terrain-fitted path-drawn fences (P.S. 69Q schoolyard + gate)
 *   3. bridge-mind/leonida (MIT)       -> Orthogonal background lot filling + 3.0 m landmark exclusion buffer
 *
 * Outputs into references/graybox/37th_ave_v1/:
 *   - base_full_height.png     (Full-height 32.0 ortho-px/m 2:1 iso graybox, both curbs)
 *   - base_under_peel.png      (Base plate excluding south-curb roofs > 2.6 m for Roof-Peel halo)
 *   - 04_top_overlay_rgba.png  (South-curb upper massing > 2.6 m for local Roof-Peel)
 *   - depth16.png              (Exact V6.2 uint16 Depth16: D = R*256 + B, G = 128 awnings)
 *   - plan_audit.png           (Top-down metric audit map with landmark buffers, lots, and fence)
 *   - preview.html             (Interactive local Director viewer with live Roof-Peel cursor halo)
 *   - report.json              (Measured geometry, bay counts, exclusion proof, and cool-grey audit)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodePngRGBA } from "../tests/png.mjs";
import { buildModularBuilding } from "./graybox/facade_builder.mjs";
import { buildPathFence } from "./graybox/fence_builder.mjs";
import { fillBackgroundBlocks, aabbOfRing } from "./graybox/lot_filler.mjs";
import { IsoSceneBuffer, PROJECTION_32, projectUVZ } from "./graybox/iso_rasterizer.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "references", "graybox", "37th_ave_v1");

const SCENE_W = 2400;
const SCENE_H = 1440;
const PROJ = {
  ...PROJECTION_32,
  originX: -320.0,
  originY: 110.0,
};

function rectRing(u0, v0, u1, v1) {
  return [
    [u0, v1],
    [u1, v1],
    [u1, v0],
    [u0, v0],
  ];
}

// Verified building profiles from docs/dossiers/blocks/ (Blocks 1277, 1278, 1288, 1289)
// South-curb peelThresholdZ = 0.66 m (0.66 * tan(60°) = 1.14 m northward projection -> leaves entire
// south sidewalk v = 7.5..13.3 unobstructed when local Roof-Peel halo opens around Jusselia!)
const DOSSIER_PROFILES = {
  "4029915": {
    label: "78-02 37th Ave · US Post Office (1937, 1F)",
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
    label: "77-02 37th Ave · P.S. 69Q (1923, 5F)",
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
    label: "77-02 37th Ave · P.S. 69Q Annex (1F)",
    role: "school",
    floors: 1,
    southCurb: true,
    peelThresholdZ: 0.66,
    palette: { wall: [158, 124, 104], trim: [208, 200, 188], roof: [124, 128, 132] },
  },
  "4029588": {
    label: "77-01..77-19 37th Ave · North Retail (1937, 1F — Lety Bakery, Sister Pizza, Arepa Lady, Lemon Farm)",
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
      [148, 68, 60],  // brick red
      [64, 114, 92],  // market green
      [164, 114, 58], // warm ochre
      [66, 98, 134],  // classic blue
    ],
  },
  "4029655": {
    label: "78-01..78-17 37th Ave · North Retail (1941, 1F — American Chicken, Namaste Food Bazaar)",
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
    label: "78-19..78-27 37th Ave · North Mixed Retail (1947, 2F — Baht, Starbucks, JH Beautification)",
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
      [54, 102, 76],  // coffee green
      [134, 72, 68],
      [78, 96, 124],
    ],
  },
};

/** Render simple top-down metric plan audit image (pure Node RGBA, zero canvas dependency) */
function renderPlanAudit(w, h, { sidewalks, crossing, heroBuildings, bgLots, buffers, fencePts }) {
  const buf = new Uint8ClampedArray(w * h * 4);
  const uMin = 20, uMax = 170, vMin = -54, vMax = 56;
  const toPx = (u, v) => [
    Math.round(((u - uMin) / (uMax - uMin)) * (w - 40) + 20),
    Math.round(((v - vMin) / (vMax - vMin)) * (h - 40) + 20),
  ];

  // Base asphalt background
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = 88;
    buf[i * 4 + 1] = 96;
    buf[i * 4 + 2] = 104;
    buf[i * 4 + 3] = 255;
  }

  const blendPx = (x, y, r, g, b, a = 1) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const o = (y * w + x) * 4;
    buf[o] = Math.round(buf[o] * (1 - a) + r * a);
    buf[o + 1] = Math.round(buf[o + 1] * (1 - a) + g * a);
    buf[o + 2] = Math.round(buf[o + 2] * (1 - a) + b * a);
  };

  const fillPoly = (ring, rgb, a = 1) => {
    const pts = ring.map(([u, v]) => toPx(u, v));
    let minY = h, maxY = 0;
    for (const p of pts) {
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    for (let y = Math.max(0, minY); y <= Math.min(h - 1, maxY); y++) {
      const xs = [];
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        if ((pts[i][1] > y) !== (pts[j][1] > y)) {
          xs.push(pts[i][0] + ((y - pts[i][1]) * (pts[j][0] - pts[i][0])) / (pts[j][1] - pts[i][1]));
        }
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.max(0, Math.floor(xs[k])); x <= Math.min(w - 1, Math.ceil(xs[k + 1])); x++) {
          blendPx(x, y, rgb[0], rgb[1], rgb[2], a);
        }
      }
    }
  };

  const strokeLine = (a, b, rgb, thick = 1) => {
    const [x0, y0] = toPx(a[0], a[1]);
    const [x1, y1] = toPx(b[0], b[1]);
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / steps);
      const y = Math.round(y0 + ((y1 - y0) * s) / steps);
      for (let dy = -thick; dy <= thick; dy++) {
        for (let dx = -thick; dx <= thick; dx++) blendPx(x + dx, y + dy, rgb[0], rgb[1], rgb[2], 1);
      }
    }
  };

  const strokeBox = (box, rgb) => {
    const r = rectRing(box.uMin, box.vMin, box.uMax, box.vMax);
    for (let i = 0; i < 4; i++) strokeLine(r[i], r[(i + 1) % 4], rgb, 1);
  };

  // Sidewalks & crossing
  for (const sw of sidewalks) fillPoly(sw.rings[0], [202, 206, 210], 1);
  fillPoly(crossing.rings[0], [240, 198, 108], 1);

  // Leonida +3.0 m Landmark Exclusion Buffers (mint translucent halo + outline)
  for (const b of buffers) {
    fillPoly(rectRing(b.expanded.uMin, b.expanded.vMin, b.expanded.uMax, b.expanded.vMax), [90, 218, 181], 0.22);
    strokeBox(b.expanded, [56, 178, 146]);
  }

  // Accepted Leonida background filler lots (cool slate blue)
  for (const lot of bgLots) {
    fillPoly(lot.ring, [118, 144, 174], 0.9);
    strokeBox(lot.bounds, [42, 62, 86]);
  }

  // Verified NYC GIS Hero Buildings (terracotta = south landmarks, warm tan = north retail)
  for (const hb of heroBuildings) {
    const col = hb.bin === "4029915" ? [196, 108, 86] : hb.bin === "4029892" ? [174, 128, 92] : [214, 174, 128];
    fillPoly(hb.ring, col, 1);
    for (let i = 0; i < hb.ring.length; i++) strokeLine(hb.ring[i], hb.ring[(i + 1) % hb.ring.length], [36, 29, 34], 1);
  }

  // P.S. 69Q Schoolyard fence polyline (crisp dark teal line)
  for (let i = 0; i < fencePts.length - 1; i++) strokeLine(fencePts[i], fencePts[i + 1], [32, 224, 210], 2);

  return buf;
}

export function bake37thAveGraybox({ outDir = OUT_DIR, writeFiles = true } = {}) {
  const geom = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "street_review", "geometry.json"), "utf8"));
  const scene = new IsoSceneBuffer(SCENE_W, SCENE_H, PROJ, [138, 146, 150]);

  // 1. Neutral cool-grey ground layers (ARCHITECTURE.md §4: R - B <= 18!)
  // Roadbed asphalt (37th Ave + 77th/78th/79th St)
  scene.fillGroundPolygon(rectRing(-20, -60, 180, 100), [104, 112, 118]);

  // Verified NYC planimetric sidewalks (cool-grey concrete R=188, G=192, B=196 -> R - B = -8 <= 18)
  for (const sw of geom.sidewalks) {
    scene.fillGroundPolygon(sw.rings[0], [188, 192, 196]);
  }

  // Sidewalk expansion joint lines (subtle cool-grey grid along playable south & north sidewalks)
  for (let u = 40; u <= 156; u += 2.0) {
    scene.fillGroundPolygon(rectRing(u, 7.6, u + 0.06, 14.4), [168, 174, 180]);
    scene.fillGroundPolygon(rectRing(u, -11.0, u + 0.06, -4.8), [168, 174, 180]);
  }

  // P.S. 69Q schoolyard paved asphalt courtyard (u = 62.3..80.5, v = 13.5..58)
  scene.fillGroundPolygon(rectRing(62.2, 13.5, 80.5, 58.0), [150, 156, 160]);

  // 37th Ave center yellow double-stripe (eastbound/centerline markings)
  for (const vLine of [-0.4, -0.15]) {
    scene.fillGroundPolygon(rectRing(20, vLine, 77.5, vLine + 0.11), [196, 184, 142]);
    scene.fillGroundPolygon(rectRing(92.5, vLine, 164, vLine + 0.11), [196, 184, 142]);
  }

  // 78th St surveyed crosswalk envelope + crisp zebra stripes + ADA tactile pads
  const crossing = geom.crossings[0];
  scene.fillGroundPolygon(crossing.rings[0], [116, 124, 130]);
  for (let i = 0; i < 9; i++) {
    const x = 80.6 + i * 1.05;
    scene.fillGroundPolygon(rectRing(x, 9.45, x + 0.48, 10.85), [224, 226, 228]);
  }
  // North crosswalk across 78th St (connecting 77-19 & 78-01 north curbs)
  for (let i = 0; i < 9; i++) {
    const x = 80.6 + i * 1.05;
    scene.fillGroundPolygon(rectRing(x, -8.8, x + 0.48, -6.2), [220, 222, 226]);
  }

  // Route A empty stone tree pits (ARCHITECTURE.md §4: trees rendered as 1:1 2.5D sprites, canopy_px == 0)
  const treePits = [
    [105.417, 9.03],
    [118.218, 9.035],
    [133.702, 9.04],
    [68.5, 9.02],
    [104.0, -5.8],
    [122.0, -5.8],
    [142.0, -5.8],
  ];
  for (const [pu, pv] of treePits) {
    scene.fillGroundPolygon(rectRing(pu - 0.65, pv - 0.65, pu + 0.65, pv + 0.65), [114, 118, 120]);
    scene.fillGroundPolygon(rectRing(pu - 0.50, pv - 0.50, pu + 0.50, pv + 0.50), [94, 96, 98]);
  }

  // Provisional Post Office front steps (78-02 entrance plinth, u = 129.3..133.4, v = 12.0..14.6)
  for (let step = 0; step < 4; step++) {
    scene.fillGroundPolygon(
      rectRing(129.3, 12.1 + step * 0.55, 133.4, 14.6),
      [204 - step * 4, 206 - step * 4, 208 - step * 4],
      0.14 * (step + 1),
    );
  }

  // 2. Orthogonal background Queens blocks north of 37th Ave (Leonida + 3.0 m landmark exclusion buffer!)
  // Register ALL 25 real NYC GIS footprints + open civic yards (P.S. 69Q schoolyard & Post Office plaza)
  // as protected landmarks so background filler NEVER overwrites any real building or civic yard!
  const protectedLandmarks = [
    ...geom.buildings.map((b) => ({
      id: b.bin,
      bin: b.bin,
      ring: b.rings[0],
      bounds: aabbOfRing(b.rings[0]),
    })),
    { id: "ps69_schoolyard", bounds: { uMin: 61.5, uMax: 81.5, vMin: 12.5, vMax: 59.5 } },
    { id: "post_office_plaza", bounds: { uMin: 93.0, uMax: 108.5, vMin: 12.5, vMax: 49.0 } },
  ];

  // Real Queens orthogonal street grid around our 37th Ave corridor:
  // Streets: 77th St (u=0), 78th St (u=85.1), 79th St (u=164)
  // Avenues: 35th Ave (v=-58), 37th Ave (v=-2), mid-south line toward Roosevelt Ave (v=+54)
  // Leonida populates both sides of each block, while the +3.0 m landmark buffer rejects
  // every lot touching any of our 25 real NYC GIS footprints (Post Office, P.S. 69Q, north retail)!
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
    district: {
      minLotWidthM: 12.0,
      maxLotWidthM: 18.0,
      lotDepthM: 14.0,
      minFloors: 4,
      maxFloors: 6,
      floorHeightM: 3.2,
    },
  });

  // 3. Build modular 3D facades for background filler lots (Jackson Heights pre-war 5-6F apartment brick palette)
  let nextObjId = 1;
  const builtBackground = [];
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
    for (const tri of bld.triangles) scene.drawTriangle3D(tri, objId, true);
    builtBackground.push(bld);
  }

  // 4. Build full-height modular 3D facades for real NYC GIS footprints in the 37th Ave corridor
  const heroBins = ["4029588", "4029655", "4029654", "4029892", "4545703", "4029915", "4029967", "4029966", "4029916"];
  const builtHeroes = [];
  for (const bin of heroBins) {
    const rec = geom.buildings.find((b) => b.bin === bin);
    if (!rec) continue;
    const profile = DOSSIER_PROFILES[bin] ?? {
      label: `Historic Rowhouse BIN ${bin} (1927, 3F)`,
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
      peelThresholdZ: profile.peelThresholdZ ?? 2.6,
      palette: profile.palette,
      awningColors: profile.awningColors,
      seed: Number(bin) % 100000,
    });
    const objId = nextObjId++;
    for (const tri of bld.triangles) scene.drawTriangle3D(tri, objId, true);
    builtHeroes.push({ ...bld, label: profile.label });
  }

  // 5. Build terrain-fitted path-drawn fences (KonstruktJS pattern)
  // P.S. 69Q schoolyard perimeter iron fence along 37th Ave & 78th St with a 3.2 m entrance gate on 37th Ave!
  const ps69FencePts = [
    [62.4, 13.5],
    [80.4, 13.5],
    [80.4, 42.0],
  ];
  const ps69Fence = buildPathFence({
    id: "ps69_schoolyard_fence",
    points: ps69FencePts,
    heightM: 2.25,
    bayTargetM: 2.25,
    picketWidthM: 0.055,
    picketGapM: 0.16,
    gateIntervals: [[6.8, 10.0]], // 3.2 m wide schoolyard gate along 37th Ave
  });
  const fenceObjId = nextObjId++;
  for (const tri of ps69Fence.triangles) scene.drawTriangle3D(tri, fenceObjId, true);

  // Post Office side yard: avenue rail plus west return and the east return (u = 107.6).
  // Gate stays on the avenue rail. East leg is 8.6 m, so the old 5.2–7.6 m opening shifts by that length.
  const poRail = buildPathFence({
    id: "po_side_railing",
    points: [
      [107.6, 22.5],
      [107.6, 13.9],
      [94.2, 13.9],
      [94.2, 23.0],
    ],
    heightM: 1.25,
    bayTargetM: 2.2,
    picketWidthM: 0.045,
    picketGapM: 0.15,
    gateIntervals: [[13.8, 16.2]],
  });
  const railObjId = nextObjId++;
  for (const tri of poRail.triangles) scene.drawTriangle3D(tri, railObjId, true);

  // 6. Crisp 1px structural ink outlines & full-height composite
  scene.applyStructuralOutlines();
  const fullHeightRgba = scene.buildFullHeightComposite();

  // 7. Self-audit metrics (cool-grey walkable ground R - B <= 18, zero ghost occlusion on open sidewalk, non-empty Roof-Peel)
  const openSidewalkProbes = [
    [85.0, 10.2],  // 78th St crosswalk center
    [98.0, 11.0],  // south sidewalk west of Post Office
    [114.0, 11.0], // south sidewalk in front of Post Office
    [129.0, 11.0], // Post Office default spawn
    [74.0, 10.6],  // P.S. 69Q north sidewalk
    [108.0, -7.8], // north sidewalk in front of 78-07
  ];
  let maxRB = -Infinity;
  let ghostHits = 0;
  for (const [pu, pv] of openSidewalkProbes) {
    const [sx, sy] = projectUVZ(pu, pv, 0, PROJ);
    const ix = Math.round(sx), iy = Math.round(sy);
    if (ix < 0 || iy < 0 || ix >= SCENE_W || iy >= SCENE_H) continue;
    const o = (iy * SCENE_W + ix) * 4;
    const rb = scene.color[o] - scene.color[o + 2];
    if (rb > maxRB) maxRB = rb;
    // Note: south sidewalk behind full-height south buildings WILL have Depth16 > actorD from upper roof,
    // which is why 04_top_overlay_rgba.png peels it away! Check north sidewalk + crosswalk have 0 floor ghosting.
    if (pv < 10.5 && scene.depth16[o + 3] >= 128) ghostHits++;
  }

  let topOverlayPixels = 0;
  let softFadePixels = 0;
  for (let i = 0; i < SCENE_W * SCENE_H; i++) {
    if (scene.topColor[i * 4 + 3] >= 128) topOverlayPixels++;
    if (scene.depth16[i * 4 + 3] >= 128 && scene.depth16[i * 4 + 1] === 128) softFadePixels++;
  }

  const report = {
    generatedAt: new Date().toISOString(),
    projection: PROJ,
    sceneSize: { w: SCENE_W, h: SCENE_H },
    ramEstimateMiB: Number(((SCENE_W * SCENE_H * 4) / (1024 * 1024)).toFixed(2)),
    heroBuildings: builtHeroes.map((b) => ({
      bin: b.bin,
      label: b.label,
      roofM: Number(b.roofM.toFixed(2)),
      floors: b.floors,
      triangles: b.triangles.length,
      totalBays: b.edgeStats.reduce((s, e) => s + e.bays, 0),
    })),
    backgroundFill: {
      blocksDiscovered: bgFill.blocks.length,
      acceptedLots: bgFill.lots.length,
      rejectedByLandmarkBuffer: bgFill.rejectedLots.length,
      bufferMeters: 3.0,
    },
    fences: [
      { id: ps69Fence.id, lengthM: ps69Fence.totalLengthM, posts: ps69Fence.posts, pickets: ps69Fence.pickets, groundViolations: ps69Fence.groundViolations },
      { id: poRail.id, lengthM: poRail.totalLengthM, posts: poRail.posts, pickets: poRail.pickets, groundViolations: poRail.groundViolations },
    ],
    qaMetrics: {
      maxGroundRedMinusBlue: maxRB,
      openNorthAndCrosswalkGhostHits: ghostHits,
      topOverlayRoofPeelPixels: topOverlayPixels,
      softFadeAwningPixels: softFadePixels,
    },
  };

  if (writeFiles) {
    fs.mkdirSync(outDir, { recursive: true });
    encodePngRGBA(path.join(outDir, "base_full_height.png"), SCENE_W, SCENE_H, fullHeightRgba);
    encodePngRGBA(path.join(outDir, "base_under_peel.png"), SCENE_W, SCENE_H, scene.color);
    encodePngRGBA(path.join(outDir, "04_top_overlay_rgba.png"), SCENE_W, SCENE_H, scene.topColor);
    encodePngRGBA(path.join(outDir, "depth16.png"), SCENE_W, SCENE_H, scene.depth16);

    const planBuf = renderPlanAudit(1200, 880, {
      sidewalks: geom.sidewalks,
      crossing,
      heroBuildings: builtHeroes,
      bgLots: bgFill.lots,
      buffers: bgFill.buffers,
      fencePts: ps69FencePts,
    });
    encodePngRGBA(path.join(outDir, "plan_audit.png"), 1200, 880, planBuf);

    fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2) + "\n");
    fs.writeFileSync(path.join(outDir, "preview.html"), buildPreviewHtml(report));
  }

  return { report, scene, fullHeightRgba, bgFill, builtHeroes, ps69Fence, poRail };
}

function buildPreviewHtml(report) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>37th Ave Full-Height Modular Graybox Preview (Isolated)</title>
<style>
  :root { color-scheme: dark; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  body { margin: 0; background: #161a1e; color: #e8ecef; display: flex; flex-direction: column; min-height: 100dvh; }
  header { padding: 12px 18px; background: #1e242b; border-bottom: 1px solid #2e3742; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; }
  h1 { font-size: 16px; margin: 0; font-weight: 600; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  button { background: #2c3540; color: #eef2f5; border: 1px solid #445160; border-radius: 6px; padding: 6px 12px; cursor: pointer; font-size: 13px; }
  button.active { background: #2d8672; border-color: #4ec4a9; }
  main { flex: 1; display: grid; place-items: center; padding: 12px; overflow: auto; }
  canvas { max-width: 100%; height: auto; border: 1px solid #303a45; border-radius: 6px; cursor: crosshair; background: #222; }
  .bar { padding: 8px 18px; font-size: 12px; color: #b5c0c9; background: #1b2026; border-top: 1px solid #2a323c; }
</style>
</head>
<body>
<header>
  <h1>37th Ave &amp; 78th St · Isolated Full-Height Modular Facade + Fence Graybox (32 px/m)</h1>
  <div class="controls">
    <button id="m-peel" class="active">Interactive Roof-Peel Halo</button>
    <button id="m-full">Full-Height Both Curbs</button>
    <button id="m-under">Under-Peel Base Only</button>
    <button id="m-depth">Depth16 Occlusion</button>
    <button id="m-plan">Plan + Landmark Buffers</button>
  </div>
</header>
<main><canvas id="view" width="${SCENE_W}" height="${SCENE_H}"></canvas></main>
<div class="bar" id="status">Move cursor or tap anywhere along the south sidewalk (Post Office / P.S. 69Q) to test local Roof-Peel halo · ${report.heroBuildings.length} real NYC GIS buildings · ${report.backgroundFill.acceptedLots} background filler lots (${report.backgroundFill.rejectedByLandmarkBuffer} rejected by 3.0 m landmark buffer) · ${report.fences[0].pickets} fence pickets (${report.fences[0].groundViolations} violations)</div>
<script>
const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");
const off = document.createElement("canvas");
off.width = canvas.width; off.height = canvas.height;
const octx = off.getContext("2d");
const imgs = {};
let mode = "peel";
let cursor = { x: 1360, y: 1040 }; // Default on Post Office sidewalk

function load(key, src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => { imgs[key] = im; res(); };
    im.onerror = rej;
    im.src = src;
  });
}

function draw() {
  if (!imgs.full) return;
  if (mode === "plan") {
    canvas.width = imgs.plan.width; canvas.height = imgs.plan.height;
    ctx.drawImage(imgs.plan, 0, 0);
    return;
  }
  if (canvas.width !== ${SCENE_W}) { canvas.width = ${SCENE_W}; canvas.height = ${SCENE_H}; }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (mode === "full") { ctx.drawImage(imgs.full, 0, 0); return; }
  if (mode === "under") { ctx.drawImage(imgs.under, 0, 0); return; }
  if (mode === "depth") { ctx.drawImage(imgs.depth, 0, 0); return; }

  // Interactive Local Roof-Peel Halo (STUDIO_AUDIT_DECISIONS.md Locked Decision #2)
  ctx.drawImage(imgs.under, 0, 0);
  // Draw Jusselia stand-in marker at cursor
  ctx.fillStyle = "#ffe066";
  ctx.beginPath(); ctx.arc(cursor.x, cursor.y, 12, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#241d22"; ctx.lineWidth = 3; ctx.stroke();

  octx.clearRect(0, 0, off.width, off.height);
  octx.globalCompositeOperation = "source-over";
  octx.drawImage(imgs.top, 0, 0);
  octx.globalCompositeOperation = "destination-out";
  const grad = octx.createRadialGradient(cursor.x, cursor.y - 36, 48, cursor.x, cursor.y - 36, 210);
  grad.addColorStop(0, "rgba(0,0,0,0.94)");
  grad.addColorStop(0.62, "rgba(0,0,0,0.72)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  octx.fillStyle = grad;
  octx.beginPath(); octx.arc(cursor.x, cursor.y - 36, 210, 0, Math.PI * 2); octx.fill();
  octx.globalCompositeOperation = "source-over";
  ctx.drawImage(off, 0, 0);
}

for (const [id, m] of [["m-peel","peel"],["m-full","full"],["m-under","under"],["m-depth","depth"],["m-plan","plan"]]) {
  document.getElementById(id).onclick = () => {
    mode = m;
    document.querySelectorAll("button").forEach(b => b.classList.remove("active"));
    document.getElementById(id).classList.add("active");
    draw();
  };
}
canvas.addEventListener("pointermove", (e) => {
  if (mode !== "peel") return;
  const r = canvas.getBoundingClientRect();
  cursor.x = (e.clientX - r.left) * (canvas.width / r.width);
  cursor.y = (e.clientY - r.top) * (canvas.height / r.height);
  draw();
});
Promise.all([
  load("full", "base_full_height.png"),
  load("under", "base_under_peel.png"),
  load("top", "04_top_overlay_rgba.png"),
  load("depth", "depth16.png"),
  load("plan", "plan_audit.png"),
]).then(draw);
</script>
</body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t0 = performance.now();
  const { report } = bake37thAveGraybox({ writeFiles: true });
  const ms = Math.round(performance.now() - t0);
  console.log(JSON.stringify({ ok: true, elapsedMs: ms, outDir: OUT_DIR, ...report }, null, 2));
}
