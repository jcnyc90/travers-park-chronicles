#!/usr/bin/env node
/**
 * Travers Park Chronicles — Zero-Browser Headless Engine QA Suite (Zone 2: 78th/77th St Tree Walk)
 * Tests ALL 7 automated QA gates from ARCHITECTURE.md §11 directly against real engine modules,
 * verifies cross-zone portal integrity (Zone 1 <-> Zone 2), runs a full-street ghost-occlusion sweep,
 * and confirms Bayer X-Ray tree canopies + solid prop occlusion + Post Office step elevation.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

import { IsoCamera25D } from "../web/src/engine/isoCamera.js";
import { WorldPhysics } from "../web/src/engine/worldPhysics.js";
import { CompanionAI, vectorToIsoFacing } from "../web/src/engine/companionAI.js";
import {
  createDefaultSave,
  computeChecksum,
  validateAndSanitizeSave,
  exportSaveCode,
} from "../web/src/engine/saveSystem.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WEB_DIR = path.join(ROOT, "web");
const ZONE_ID = "z2_78th_77th_walk";
const ZONE_DIR = path.join(WEB_DIR, "assets/zones", ZONE_ID);
const Z1_META_PATH = path.join(WEB_DIR, "assets/zones/z1_post_office/zone_meta.json");
const FIXED_DT = 1 / 60;

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function decodePngRGBA(filePath) {
  const buf = fs.readFileSync(filePath);
  assert(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `Invalid PNG: ${filePath}`);
  let pos = 8;
  let w = 0, h = 0, colorType = 6;
  const idatParts = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === "IDAT") {
      idatParts.push(data);
    }
    pos += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 4;
  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const stride = w * bpp;
  const recon = new Uint8Array(h * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x];
      const a = x >= bpp ? recon[rowOut + x - bpp] : 0;
      const b = y > 0 ? recon[rowOut - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[rowOut - stride + x - bpp] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 255;
      else if (filter === 2) out = (val + b) & 255;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 255;
      else if (filter === 4) out = (val + paeth(a, b, c)) & 255;
      recon[rowOut + x] = out;
    }
  }
  const rgba = new Uint8ClampedArray(w * h * 4);
  if (bpp === 4) rgba.set(recon);
  else {
    for (let i = 0, j = 0; i < w * h; i++, j += 3) {
      rgba[i * 4] = recon[j]; rgba[i * 4 + 1] = recon[j + 1]; rgba[i * 4 + 2] = recon[j + 2]; rgba[i * 4 + 3] = 255;
    }
  }
  return { w, h, rgba };
}

function actorDepth16(u, v) {
  return Math.max(0, Math.min(65535, Math.round(1000 + (u + v) * 16)));
}

function sampleDepthOcclusion(depthPng, wx, wy, actorD) {
  if (wx < 0 || wy < 0 || wx >= depthPng.w || wy >= depthPng.h) return 0;
  const i = (wy * depthPng.w + wx) * 4;
  if (depthPng.rgba[i + 3] < 128) return 0;
  const sceneD = (depthPng.rgba[i] << 8) | depthPng.rgba[i + 2];
  if (sceneD > actorD) {
    const tag = depthPng.rgba[i + 1];
    return tag >= 100 && tag <= 160 ? 2 : 1;
  }
  return 0;
}

function main() {
  const results = [];

  // --- GATE 1: Asset, Dialogue, Manifest & Cross-Zone Portal Integrity ---
  const metaPath = path.join(ZONE_DIR, "zone_meta.json");
  const basePath = path.join(ZONE_DIR, "base.png");
  const depthPath = path.join(ZONE_DIR, "depth16.png");
  const dlgPath = path.join(WEB_DIR, "data/dialogue/z2_78th_77th_walk.json");
  const manifestPath = path.join(WEB_DIR, "asset-manifest.json");
  for (const p of [metaPath, basePath, depthPath, dlgPath, manifestPath, Z1_META_PATH]) {
    assert(fs.existsSync(p), `Missing required file: ${p}`);
  }
  const zoneMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const z1Meta = JSON.parse(fs.readFileSync(Z1_META_PATH, "utf8"));
  const dlgs = JSON.parse(fs.readFileSync(dlgPath, "utf8"));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert(manifest.core.includes("./assets/zones/z2_78th_77th_walk/base.png"), "asset-manifest.json missing Zone 2 base.png");
  assert(manifest.core.includes("./data/dialogue/z2_78th_77th_walk.json"), "asset-manifest.json missing Zone 2 dialogue");

  for (const k of ["schemaVersion", "zoneId", "displayName", "sceneW", "sceneH", "projection", "worldBounds", "navGrid", "spawns", "exits", "interactables", "lighting"]) {
    assert(k in zoneMeta, `Missing §9 schema key: ${k}`);
  }
  assert(zoneMeta.sceneW === 1920 && zoneMeta.sceneH === 1080, "Zone 2 must be 1920x1080");
  assert(zoneMeta.projection.tileW === 96 && zoneMeta.projection.tileH === 48, "Zone 2 tileW/tileH must be 96x48");
  const basePng = decodePngRGBA(basePath);
  const depthPng = decodePngRGBA(depthPath);
  assert(basePng.w === 1920 && basePng.h === 1080, "Zone 2 base.png dims mismatch");
  assert(depthPng.w === 1920 && depthPng.h === 1080, "Zone 2 depth16.png dims mismatch");

  for (const it of zoneMeta.interactables) {
    assert(Boolean(dlgs[it.dialogueId]), `Broken Zone 2 dialogueId: ${it.dialogueId}`);
  }
  for (const ex of zoneMeta.exits) {
    if (ex.lockedDialogueId) assert(Boolean(dlgs[ex.lockedDialogueId]), `Broken lockedDialogueId: ${ex.lockedDialogueId}`);
  }
  // Cross-zone portal check: Zone 1 -> Zone 2 and Zone 2 -> Zone 1
  const z1Phys = new WorldPhysics(z1Meta);
  const z1Return = z1Meta.spawns.from_78th_st;
  assert(Boolean(z1Return) && z1Phys.canStandAt(z1Return.u, z1Return.v, 0.28), "Zone 1 return spawn from_78th_st invalid");
  results.push("Gate 1 (Zone 2 1080p Assets, Schema, Dialogue & Z1<->Z2 Portal Integrity): PASS");

  const camera = new IsoCamera25D(zoneMeta);
  const physics = new WorldPhysics(zoneMeta);
  const companionAI = new CompanionAI(0.20);

  // --- GATE 2: Spawn & Anchor Validity ---
  for (const [name, sp] of Object.entries(zoneMeta.spawns)) {
    const r = name.includes("spencer") ? 0.20 : 0.28;
    assert(physics.canStandAt(sp.u, sp.v, r), `Zone 2 spawn invalid: ${name} (${sp.u}, ${sp.v})`);
  }
  for (const it of zoneMeta.interactables) {
    assert(physics.canStandAt(it.approachU, it.approachV, 0.28), `Zone 2 interactable approach invalid: ${it.id}`);
    const d = Math.hypot(it.approachU - it.u, it.approachV - it.v);
    assert(d <= it.radiusMeters - 0.15, `Interactable ${it.id} approach (${d.toFixed(2)}m) too close to radius (${it.radiusMeters}m)`);
  }
  for (const ex of zoneMeta.exits) {
    const cu = (ex.boundsUV[0] + ex.boundsUV[2]) * 0.5;
    const cv = (ex.boundsUV[1] + ex.boundsUV[3]) * 0.5;
    assert(physics.canStandAt(cu, cv, 0.28), `Zone 2 exit center invalid: ${ex.id}`);
  }
  results.push("Gate 2 (Zone 2 Spawn, Interactable & Exit Anchor Validity): PASS");

  // --- GATE 3: Graph Reachability Across Sidewalks, Crosswalks, Post Office Steps & Corner Island ---
  const pSpawn = zoneMeta.spawns.from_post_office;
  const targets = {
    postOfficeTopStep: [4.1, 1.15],
    underTree2: [2.6, 5.2],
    underTree1: [2.6, 8.6],
    chhayaRowhouse: [2.2, 10.0],
    ps69Entrance: [8.4, 2.5],
    julioRiveraCorner: [9.45, 11.45],
    rooseveltExit: [11.9, 4.1],
  };
  for (const [name, [tu, tv]] of Object.entries(targets)) {
    const pathPts = physics.findPath(pSpawn.u, pSpawn.v, tu, tv, 0.24);
    assert(pathPts.length > 0, `Unreachable Zone 2 target: ${name}`);
  }
  assert(physics.getElevation(4.1, 1.15) >= 0.24, "Post Office top step elevation must be >= 0.24m");
  results.push("Gate 3 (Full Block Graph Reachability & Post Office Step Elevation): PASS");

  // --- GATE 4: Fixed-Timestep 8-Dir Wall-Sliding & 360° Facing ---
  const proj0 = camera.worldToScene(4.1, 1.15, 0.0);
  const proj1 = camera.worldToScene(4.1, 1.15, 1.0);
  assert(Math.abs((proj0.sy - proj1.sy) - zoneMeta.projection.zScalePxPerMeter) < 0.01, "Double-counted Z detected!");

  const dirs8 = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
  const facings = new Set();
  let pu = 7.0, pv = 7.0;
  for (const [du, dv] of dirs8) {
    facings.add(vectorToIsoFacing(du, dv));
    const u0 = pu, v0 = pv;
    const len = Math.hypot(du, dv);
    for (let i = 0; i < 12; i++) {
      const r = physics.moveCapsule(pu, pv, (du / len) * 2.6 * FIXED_DT, (dv / len) * 2.6 * FIXED_DT, 0.28);
      pu = r.u; pv = r.v;
      assert(physics.canStandAt(pu, pv, 0.28), "Clipped into blocked cell during Zone 2 8-dir walk!");
    }
    assert(Math.hypot(pu - u0, pv - v0) > 0.08, `Deadlocked on direction [${du},${dv}]`);
  }
  assert(facings.size === 8, `Expected 8 facings, got ${facings.size}`);
  results.push("Gate 4 (8-Dir Wall-Sliding, 360° Facing & Elevation Stress): PASS");

  // --- GATE 5: Spencer Anti-Snag Follow Around Trees, Bench & Up Post Office Steps ---
  const player = { u: 2.5, v: 9.2, z: 0, speed: 2.6, radius: 0.28, facing: "ne", animT: 0, moving: false };
  const spencer = { u: 2.5, v: 9.45, z: 0, facing: "ne", animT: 0, moving: false };
  companionAI.reset(player.u, player.v, player.z);
  const route = physics.findPath(player.u, player.v, 4.1, 1.15, player.radius);
  assert(route.length > 0, "Could not plan sidewalk-to-Post-Office-steps path");

  for (let frame = 0; frame < 600; frame++) {
    if (route.length > 0) {
      const wp = route[0];
      const vu = wp.u - player.u, vv = wp.v - player.v;
      const d = Math.hypot(vu, vv);
      if (d < 0.12) route.shift();
      else {
        const step = Math.min(d, player.speed * FIXED_DT);
        const r = physics.moveCapsule(player.u, player.v, (vu / d) * step, (vv / d) * step, player.radius);
        player.u = r.u; player.v = r.v; player.z = r.z;
      }
    }
    companionAI.update(spencer, player, physics, FIXED_DT);
  }
  const finalDist = Math.hypot(player.u - spencer.u, player.v - spencer.v);
  assert(player.z >= 0.24, `Player did not reach Post Office steps: z=${player.z}`);
  assert(finalDist <= 1.35, `Spencer snagged following along 77th St Tree Walk: dist=${finalDist.toFixed(2)}`);
  results.push("Gate 5 (Spencer Anti-Snag Follow Past Trees, Bench & Post Office Steps): PASS");

  // --- GATE 6: Depth16 Bayer X-Ray Tree Canopies, Solid Props & Zero Open-Street Ghost Occlusion ---
  const checkOcc = (u, v, z, offsetY) => {
    const pt = camera.worldToScene(u, v, z);
    return sampleDepthOcclusion(depthPng, Math.round(pt.sx), Math.round(pt.sy + offsetY), actorDepth16(u, v));
  };
  // Under Tree 1 & Tree 2 canopies -> MUST trigger Bayer X-Ray (2)!
  assert(checkOcc(2.5, 8.4, 0, -64) === 2, "Behind Tree 1 canopy must trigger BAYER X-RAY (2)");
  assert(checkOcc(2.6, 4.9, 0, -64) === 2, "Behind Tree 2 canopy must trigger BAYER X-RAY (2)");
  // Tree trunk & hydrant blocked in navGrid
  assert(!physics.canStandAt(3.65, 8.65, 0.28), "Tree 1 pit must be blocked in navGrid");
  assert(!physics.canStandAt(5.55, 3.95, 0.28), "Red hydrant must be blocked in navGrid");
  // Open street sweep (outside foreground corner lamppost column) -> 0 solid ghost hits!
  let ghostHits = 0;
  for (let row = 21; row < 40; row++) {
    for (let col = 21; col < 40; col++) {
      if (!physics.isCellWalkable(col, row)) continue;
      const pt = physics.cellToWorld(col, row);
      const sp = camera.worldToScene(pt.u, pt.v, 0);
      if (sp.sx >= 845 && sp.sx <= 985 && sp.sy >= 695) continue;
      if (checkOcc(pt.u, pt.v, 0, 0) === 1 || checkOcc(pt.u, pt.v, 0, -36) === 1) ghostHits++;
    }
  }
  assert(ghostHits === 0, `Open-street sweep found ${ghostHits} ghost-occlusion cells!`);
  results.push("Gate 6 (Pixel-Exact Depth16, Bayer X-Ray Tree Canopies & Zero Ghost-Occlusion): PASS");

  // --- GATE 7: Save/Reload Roundtrip in Zone 2 & Viewport Scaling ---
  const save = createDefaultSave(zoneMeta);
  save.zoneId = ZONE_ID;
  save.party.jusselia.u = 9.45;
  save.party.jusselia.v = 11.45;
  save.flags.inspectedRedactedMail = true;
  save.checksum = computeChecksum(save);

  const code = exportSaveCode(save);
  const decoded = JSON.parse(decodeURIComponent(escape(atob(code.slice(5)))));
  const restored = validateAndSanitizeSave(decoded, zoneMeta, physics, true);
  assert(restored.zoneId === ZONE_ID && Math.abs(restored.party.jusselia.u - 9.45) < 0.001, "Zone 2 save/import failed");

  assert(camera.computeIntegerScale(1440, 900, 2) === 1, "Desktop 1080p scale wrong");
  assert(camera.computeIntegerScale(390, 844, 2) === 0.5 || camera.computeIntegerScale(390, 844, 2) === 1, "iPhone Portrait 1080p scale wrong");
  assert(camera.computeIntegerScale(844, 390, 2) === 0.5 || camera.computeIntegerScale(844, 390, 2) === 1, "iPhone Landscape 1080p scale wrong");
  results.push("Gate 7 (Zone 2 Save/Import Roundtrip & Viewport Scaling): PASS");

  console.log("\n=== TRAVERS PARK CHRONICLES — ZONE 2 (78th/77th ST TREE WALK) QA REPORT ===");
  for (const r of results) console.log("  [OK]", r);
  console.log("ALL 7/7 AUTOMATED QA GATES PASSED FOR ZONE 2!\n");
}

main();
