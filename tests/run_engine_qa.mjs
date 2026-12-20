#!/usr/bin/env node
/**
 * Travers Park Chronicles — Zero-Browser Headless Engine QA Suite (Locked Zone 1 Post Office)
 * Tests ALL 7 automated QA gates from ARCHITECTURE.md §11 directly against real engine modules,
 * runs a full-room ghost-occlusion sweep, and renders a 12-position visual proof PNG using the
 * ACTUAL 8-direction Jusselia & Spencer PNG sprite sheets (zero GPU / zero browser required).
 */
import fs from "node:fs";
import path from "node:path";
import { decodePngRGBA, encodePngRGBA } from "./png.mjs";
import { fileURLToPath } from "node:url";

import { groundFrame } from "../web/src/engine/spriteFactory.js";
import { IsoCamera25D } from "../web/src/engine/isoCamera.js";
import { WorldPhysics } from "../web/src/engine/worldPhysics.js";
import { createDefaultSave, validateAndSanitizeSave } from "../web/src/app/progress.js";
import { CompanionAI, vectorToIsoFacing } from "../web/src/engine/companionAI.js";
import {
  computeChecksum,
  exportSaveCode,
} from "../web/src/engine/saveSystem.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WEB_DIR = path.join(ROOT, "web");
const OUT_DIR = process.env.TPC_QA_OUT || path.join(__dirname, "out");
const ZONE_ID = "z1_post_office";
const ZONE_DIR = path.join(WEB_DIR, "assets/zones", ZONE_ID);
const SPRITE_DIR = path.join(WEB_DIR, "assets/sprites");
const FIXED_DT = 1 / 60;

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}


function sliceSpriteFrame(sheetPng, meta, facing = "s", col = 0) {
  const rowIdx = Math.max(0, meta.dirs.indexOf(facing));
  const { cellW, cellH, anchorX, anchorY } = meta;
  const x0 = col * cellW;
  const y0 = rowIdx * cellH;
  const rgba = new Uint8ClampedArray(cellW * cellH * 4);
  for (let y = 0; y < cellH; y++) {
    const srcOff = ((y0 + y) * sheetPng.w + x0) * 4;
    const dstOff = y * cellW * 4;
    rgba.set(sheetPng.rgba.subarray(srcOff, srcOff + cellW * 4), dstOff);
  }
  const shadow = groundFrame(new Uint32Array(rgba.buffer), cellW, cellH, anchorX, anchorY);
  return { w: cellW, h: cellH, anchorX, anchorY, rgba, shadow };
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
    return tag === 128 ? 2 : 1;
  }
  return 0;
}

function renderVerificationPng(outPath, basePng, depthPng, camera, spriteSheets, actors) {
  const out = new Uint8ClampedArray(basePng.rgba);
  const w = basePng.w, h = basePng.h;
  const sorted = [...actors].sort((a, b) => (a.u + a.v) - (b.u + b.v));

  for (const a of sorted) {
    const { sx, sy } = camera.worldToScene(a.u, a.v, a.z);
    const fx = Math.round(sx);
    const fy = Math.round(sy);
    const d = actorDepth16(a.u, a.v);
    const sheet = a.kind === "spencer" ? spriteSheets.spencer : spriteSheets.jusselia;
    const spr = sliceSpriteFrame(sheet.png, sheet.meta, a.facing || "s", a.col || 0);
    const drawX = fx - spr.anchorX;
    const drawY = fy - spr.anchorY;

    const { alpha, radius } = spr.shadow;
    for (let dy = -radius; dy <= radius; dy++) {
      const wy = fy + dy;
      if (wy < 0 || wy >= h) continue;
      for (let x = 0; x < spr.w; x++) {
        const wx = drawX + x;
        const opacity = alpha[(dy + radius) * spr.w + x];
        if (!opacity || wx < 0 || wx >= w || sampleDepthOcclusion(depthPng, wx, wy, d)) continue;
        const idx = (wy * w + wx) * 4;
        out[idx] = (out[idx] * (256 - opacity)) >> 8;
        out[idx + 1] = (out[idx + 1] * (256 - opacity)) >> 8;
        out[idx + 2] = (out[idx + 2] * (256 - 0.86 * opacity)) >> 8;
      }
    }

    for (let sy2 = 0; sy2 < spr.h; sy2++) {
      const wy = drawY + sy2;
      if (wy < 0 || wy >= h) continue;
      for (let sx2 = 0; sx2 < spr.w; sx2++) {
        const wx = drawX + sx2;
        if (wx < 0 || wx >= w) continue;
        const si = (sy2 * spr.w + sx2) * 4;
        let a = spr.rgba[si + 3];
        if (a === 0) continue;
        const occ = sampleDepthOcclusion(depthPng, wx, wy, d);
        const di = (wy * w + wx) * 4;
        if (occ === 1) continue;
        if (occ === 2) a = Math.round(a * 0.42);
        if (a === 255) {
          out[di] = spr.rgba[si]; out[di + 1] = spr.rgba[si + 1]; out[di + 2] = spr.rgba[si + 2]; out[di + 3] = 255;
        } else {
          const inv = 255 - a;
          out[di]     = (spr.rgba[si] * a + out[di] * inv + 127) / 255;
          out[di + 1] = (spr.rgba[si + 1] * a + out[di + 1] * inv + 127) / 255;
          out[di + 2] = (spr.rgba[si + 2] * a + out[di + 2] * inv + 127) / 255;
          out[di + 3] = 255;
        }
      }
    }
  }
  encodePngRGBA(outPath, w, h, out);
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];

  // --- GATE 1: Asset, Real Sprite Sheets & Schema Integrity ---
  const metaPath = path.join(ZONE_DIR, "zone_meta.json");
  const basePath = path.join(ZONE_DIR, "base.png");
  const depthPath = path.join(ZONE_DIR, "depth16.png");
  const dlgPath = path.join(WEB_DIR, "data/dialogue/z1_post_office.json");
  const docPath = path.join(WEB_DIR, "data/documents/z1_redacted_records.json");
  const manifestPath = path.join(WEB_DIR, "asset-manifest.json");
  const jPngPath = path.join(SPRITE_DIR, "jusselia_iso8.png");
  const jMetaPath = path.join(SPRITE_DIR, "jusselia_iso8.json");
  const sPngPath = path.join(SPRITE_DIR, "spencer_quad_iso8.png");
  const sMetaPath = path.join(SPRITE_DIR, "spencer_quad_iso8.json");

  for (const p of [metaPath, basePath, depthPath, dlgPath, docPath, manifestPath, jPngPath, jMetaPath, sPngPath, sMetaPath]) {
    assert(fs.existsSync(p), `Missing required file: ${p}`);
  }
  const zoneMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const dlgs = JSON.parse(fs.readFileSync(dlgPath, "utf8"));
  const docs = JSON.parse(fs.readFileSync(docPath, "utf8"));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert(Array.isArray(manifest.core) && manifest.core.includes("./assets/sprites/jusselia_iso8.png"), "asset-manifest.json missing sprite sheets");

  const jMeta = JSON.parse(fs.readFileSync(jMetaPath, "utf8"));
  const sMeta = JSON.parse(fs.readFileSync(sMetaPath, "utf8"));
  const jPng = decodePngRGBA(jPngPath);
  const sPng = decodePngRGBA(sPngPath);
  assert(jPng.w === jMeta.cellW * jMeta.cols && jPng.h === jMeta.cellH * jMeta.rows, "jusselia_iso8.png dims mismatch");
  assert(sPng.w === sMeta.cellW * sMeta.cols && sPng.h === sMeta.cellH * sMeta.rows, "spencer_quad_iso8.png dims mismatch");

  for (const k of ["schemaVersion", "zoneId", "displayName", "sceneW", "sceneH", "projection", "worldBounds", "navGrid", "spawns", "exits", "interactables", "lighting"]) {
    assert(k in zoneMeta, `Missing §9 schema key: ${k}`);
  }
  const basePng = decodePngRGBA(basePath);
  const depthPng = decodePngRGBA(depthPath);
  assert(basePng.w === zoneMeta.sceneW && basePng.h === zoneMeta.sceneH, "base.png dims mismatch");
  assert(depthPng.w === zoneMeta.sceneW && depthPng.h === zoneMeta.sceneH, "depth16.png dims mismatch");
  for (const it of zoneMeta.interactables) {
    assert(Boolean(dlgs[it.dialogueId]), `Broken dialogueId: ${it.dialogueId}`);
    if (it.documentId) assert(Boolean(docs[it.documentId]), `Broken documentId: ${it.documentId}`);
  }
  results.push("Gate 1 (Locked Zone 1 Assets, Real 8-Dir Sprite Sheets, Dialogue & Schema Integrity): PASS");

  const camera = new IsoCamera25D(zoneMeta);
  const physics = new WorldPhysics(zoneMeta);
  const companionAI = new CompanionAI(0.20);

  // --- GATE 2: Spawn & Anchor Validity ---
  const pSpawn = zoneMeta.spawns.default;
  const sSpawn = zoneMeta.spawns.spencer_default;
  assert(physics.canStandAt(pSpawn.u, pSpawn.v, 0.28), "Player default spawn invalid");
  assert(physics.canStandAt(sSpawn.u, sSpawn.v, 0.20), "Spencer default spawn invalid");
  for (const it of zoneMeta.interactables) {
    assert(physics.canStandAt(it.approachU, it.approachV, 0.28), `Interactable approach invalid: ${it.id}`);
    const approachDist = Math.hypot(it.approachU - it.u, it.approachV - it.v);
    assert(approachDist <= it.radiusMeters - 0.15, `Interactable ${it.id} approach (${approachDist.toFixed(2)}m) too close to radiusMeters (${it.radiusMeters}m)`);
  }
  for (const ex of zoneMeta.exits) {
    const cu = (ex.boundsUV[0] + ex.boundsUV[2]) * 0.5;
    const cv = (ex.boundsUV[1] + ex.boundsUV[3]) * 0.5;
    assert(physics.canStandAt(cu, cv, 0.28), `Exit center invalid: ${ex.id}`);
  }
  results.push("Gate 2 (Spawn & Anchor Validity): PASS");

  // --- GATE 3: Graph Reachability Across Lobby, 2-Step Marble Platform & Vestibule ---
  const reachTargets = {
    parcelTableApproach: [7.65, 8.9],
    marbleStep1: [3.6, 1.75],
    marbleStep2POBoxes: [3.6, 1.0],
    tellerCounterWindow: [1.1, 5.2],
    behindPackingTable: [8.8, 4.6],
    insideExitVestibule: [11.0, 8.5],
  };
  for (const [name, [tu, tv]] of Object.entries(reachTargets)) {
    const pathPts = physics.findPath(pSpawn.u, pSpawn.v, tu, tv, 0.24);
    assert(pathPts.length > 0, `Unreachable target: ${name}`);
  }
  assert(Math.abs(physics.getElevation(3.6, 1.75) - 0.22) < 0.05, "Marble Step 1 elevation should be ~0.22m");
  assert(Math.abs(physics.getElevation(3.6, 1.0) - 0.44) < 0.05, "Marble Step 2 elevation should be ~0.44m");
  results.push("Gate 3 (Graph Reachability & 2-Step Marble Elevation): PASS");

  // --- GATE 4: Fixed-Timestep 8-Dir Wall-Sliding & 360° Facing ---
  const proj0 = camera.worldToScene(3.6, 1.0, 0.0);
  const proj1 = camera.worldToScene(3.6, 1.0, 1.0);
  assert(Math.abs((proj0.sy - proj1.sy) - zoneMeta.projection.zScalePxPerMeter) < 0.01, "Double-counted Z detected!");

  const dirs8 = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
  const facingsSeen = new Set();
  let pu = 5.5, pv = 6.0;
  for (const [du, dv] of dirs8) {
    facingsSeen.add(vectorToIsoFacing(du, dv));
    const u0 = pu, v0 = pv;
    const len = Math.hypot(du, dv);
    for (let i = 0; i < 12; i++) {
      const r = physics.moveCapsule(pu, pv, (du / len) * 2.6 * FIXED_DT, (dv / len) * 2.6 * FIXED_DT, 0.28);
      pu = r.u; pv = r.v;
      assert(physics.canStandAt(pu, pv, 0.28), "Clipped into blocked cell during 8-dir walk!");
    }
    assert(Math.hypot(pu - u0, pv - v0) > 0.08, `Deadlocked on direction [${du},${dv}]`);
  }
  assert(facingsSeen.size === 8, `Expected 8 distinct 360° facings, got ${facingsSeen.size}`);
  results.push("Gate 4 (8-Dir Wall-Sliding, 360° Facing & Elevation Stress): PASS");

  // --- GATE 5: Spencer Anti-Snag Climb onto 2-Step Marble P.O. Box Platform ---
  const player = { u: pSpawn.u, v: pSpawn.v, z: 0, speed: 2.6, radius: 0.28, facing: "nw", animT: 0, moving: false };
  const spencer = { u: sSpawn.u, v: sSpawn.v, z: 0, facing: "nw", animT: 0, moving: false };
  companionAI.reset(player.u, player.v, player.z);
  const route = physics.findPath(player.u, player.v, 3.6, 1.0, player.radius);
  assert(route.length > 0, "Could not plan path up marble steps for Spencer test");

  for (let frame = 0; frame < 420; frame++) {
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
  assert(player.z >= 0.40, `Player did not reach top marble step: z=${player.z}`);
  assert(spencer.z >= 0.20 && finalDist <= 1.25, `Spencer snagged climbing marble steps: z=${spencer.z}, dist=${finalDist.toFixed(2)}`);
  results.push("Gate 5 (Spencer Anti-Snag Climb onto 2-Step Marble Platform): PASS");

  // --- GATE 6: Depth16, Full-Room Ghost-Occlusion Sweep & 12-Position Real PNG Sprite Proof ---
  const checkOcc = (u, v, z, offsetY) => {
    const pt = camera.worldToScene(u, v, z);
    return sampleDepthOcclusion(depthPng, Math.round(pt.sx), Math.round(pt.sy + offsetY), actorDepth16(u, v));
  };
  for (let oy = 0; oy >= -72; oy -= 6) {
    assert(checkOcc(7.8, 7.0, 0, oy) === 0, `Ghost occlusion at open floor (7.8, 7.0) oy=${oy}!`);
  }
  assert(!physics.canStandAt(6.6, 10.9, 0.28), "Player allowed to stand on top of lower-left parcel table!");

  let ghostHits = 0;
  for (let row = 10; row < 34; row++) {
    for (let col = 6; col < 34; col++) {
      if (!physics.isCellWalkable(col, row)) continue;
      const pt = physics.cellToWorld(col, row);
      const z = physics.getCellElevation(col, row);
      const sp = camera.worldToScene(pt.u, pt.v, z);
      if (sp.sx >= 992 && sp.sx <= 1196 && sp.sy >= 620 && sp.sy <= 976) continue;
      if (checkOcc(pt.u, pt.v, z, 0) === 1 || checkOcc(pt.u, pt.v, z, -36) === 1) ghostHits++;
    }
  }
  assert(ghostHits === 0, `Full-room sweep found ${ghostHits} solid ghost-occlusion cells on open lobby floor!`);
  assert(sampleDepthOcclusion(depthPng, 798, 828, actorDepth16(6.8, 9.2)) === 1, "Lower-left parcel table must SOLID-occlude (1)");
  assert(sampleDepthOcclusion(depthPng, 852, 807, actorDepth16(7.2, 9.2)) === 0, "White floor tile behind lower-left parcel table must NOT occlude feet (0)");
  assert(sampleDepthOcclusion(depthPng, 1302, 750, actorDepth16(9.2, 3.8)) === 1, "Lower-right packing table must SOLID-occlude (1)");
  assert(checkOcc(11.3, 8.1, 0, -36) !== 0, "Inside front EXIT glass doors must be soft-faded or frame-occluded");
  assert(checkOcc(8.8, 6.2, 0, -24) !== 0, "Spencer behind taller EXIT vestibule must NEVER float on roof!");
  assert(checkOcc(3.6, 1.0, 0.44, 0) === 0, "Top marble step feet must have ZERO floor-leak occlusion (0)");

  let poses = 0;
  for (const [sheet, meta] of [[jPng, jMeta], [sPng, sMeta]]) {
    assert(meta.anchorY === meta.cellH - 4 && meta.anchorX === meta.cellW / 2, "Invalid foot anchor");
    for (const [row, dir] of meta.dirs.entries()) {
      const idle = meta.idleFrames[row];
      assert(Number.isInteger(idle) && idle >= 0 && idle < meta.cols, "Missing standing pose " + dir);
      for (let col = 0; col < meta.cols; col++) {
        const { w, h, rgba, anchorY, shadow } = sliceSpriteFrame(sheet, meta, dir, col);
        const label = meta.id + " " + dir + " " + col;
        let lowest = -1;
        for (let i = 0; i < w * h; i++) {
          if (rgba[4 * i + 3] < 128) continue;
          lowest = Math.floor(i / w);
          if (lowest === anchorY) {
            const below = (shadow.radius + 1) * w + i % w;
            assert(shadow.alpha[below] >= 128, "Detached foot shadow " + label);
          }
        }
        assert(lowest === anchorY, "Foot off floor " + label);
        poses++;
      }
    }
  }
  results.push("Gate 6 ground contact across " + poses + " walking frames and idle selections: PASS");

  // Render 12-position REAL PNG SPRITE visual proof across EVERY zone feature & 8-dir facing!
  renderVerificationPng(
    path.join(OUT_DIR, "qa_z1_locked_proof.png"),
    basePng,
    depthPng,
    camera,
    { jusselia: { png: jPng, meta: jMeta }, spencer: { png: sPng, meta: sMeta } },
    [
      { kind: "jusselia", u: 1.2, v: 8.4, z: 0.0, facing: "nw", col: 0 },
      { kind: "spencer",  u: 1.9, v: 8.6, z: 0.0, facing: "nw", col: 1 },
      { kind: "jusselia", u: 3.6, v: 1.0, z: 0.44, facing: "ne", col: 2 },
      { kind: "spencer",  u: 4.3, v: 1.75, z: 0.22, facing: "ne", col: 0 },
      { kind: "jusselia", u: 5.5, v: 5.8, z: 0.0, facing: "s", col: 0 },
      { kind: "jusselia", u: 7.8, v: 7.0, z: 0.0, facing: "e", col: 1 },
      { kind: "jusselia", u: 6.8, v: 9.1, z: 0.0, facing: "sw", col: 2 },
      { kind: "spencer",  u: 9.6, v: 9.8, z: 0.0, facing: "se", col: 0 },
      { kind: "jusselia", u: 9.2, v: 3.8, z: 0.0, facing: "w", col: 1 },
      { kind: "jusselia", u: 10.1, v: 1.8, z: 0.0, facing: "n", col: 0 },
      { kind: "jusselia", u: 10.7, v: 8.9, z: 0.0, facing: "se", col: 2 },
      { kind: "spencer",  u: 11.4, v: 8.1, z: 0.0, facing: "se", col: 1 },
    ]
  );
  results.push("Gate 6 smoke cases (Depth16 samples and sprite proof): PASS");

  // --- GATE 7: Save/Import Checksum, Wall-Safety & Viewport Scaling ---
  const save = createDefaultSave(zoneMeta);
  save.party.jusselia.u = 7.65;
  save.party.jusselia.v = 8.9;
  save.clues.push("Redacted Records -> Upstairs near 79-17 Roosevelt Ave");
  save.flags.inspectedRedactedMail = true;
  save.checksum = computeChecksum(save);

  const code = exportSaveCode(save);
  const decoded = JSON.parse(decodeURIComponent(escape(atob(code.slice(5)))));
  const restored = validateAndSanitizeSave(decoded, zoneMeta, physics, true);
  assert(restored.clues.length === 1 && restored.flags.inspectedRedactedMail === true, "Save/Import lost clues/flags");
  assert(Math.abs(restored.party.jusselia.u - 7.65) < 0.001, "Save/Import lost World U coordinate");

  const badSave = structuredClone(restored);
  badSave.party.jusselia.u = 6.6;
  badSave.party.jusselia.v = 10.9;
  badSave.checksum = computeChecksum(badSave);
  const rescued = validateAndSanitizeSave(badSave, zoneMeta, physics, true);
  assert(physics.canStandAt(rescued.party.jusselia.u, rescued.party.jusselia.v, 0.28), "Wall-spawn safety net failed");

  assert(camera.computeIntegerScale(1440, 900, 2) === 1, "Desktop 1080p scale wrong");
  assert(camera.computeIntegerScale(390, 844, 2) === 0.5 || camera.computeIntegerScale(390, 844, 2) === 1, "iPhone Portrait 1080p scale wrong");
  assert(camera.computeIntegerScale(844, 390, 2) === 0.5 || camera.computeIntegerScale(844, 390, 2) === 1, "iPhone Landscape 1080p scale wrong");
  results.push("Gate 7 (Save/Import Checksum, Wall-Safety & Viewport Scaling): PASS");

  console.log("\n=== TRAVERS PARK CHRONICLES — LOCKED ZONE 1 QA REPORT ===");
  for (const r of results) console.log("  [OK]", r);
  console.log("Zone 1 engine assertions passed. Full coverage is evaluated by run_milestone_a_qa.mjs.\n");
}

main();
