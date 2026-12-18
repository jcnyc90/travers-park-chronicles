#!/usr/bin/env node
/**
 * Travers Park Chronicles — Zero-Browser Headless Engine QA Suite (Gates 1-7)
 * Imports the real web/src/engine/ ES modules and real baked zone PNGs directly in Node.
 * Runs in < 1 second anywhere (Mac sandbox, Terminal, or CI) and outputs real rendered QA PNGs.
 * Usage: PATH="/opt/homebrew/bin:$PATH" node tests/run_engine_qa.mjs
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

import { IsoCamera25D } from "../web/src/engine/isoCamera.js";
import { WorldPhysics } from "../web/src/engine/worldPhysics.js";
import { CompanionAI } from "../web/src/engine/companionAI.js";
import {
  createDefaultSave,
  computeChecksum,
  validateAndSanitizeSave,
  exportSaveCode,
} from "../web/src/engine/saveSystem.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WEB_DIR = path.join(ROOT, "web");
const OUT_DIR = path.join(__dirname, "out");
const ZONE_ID = "z1_post_office_sandbox";
const ZONE_DIR = path.join(WEB_DIR, "assets/zones", ZONE_ID);
const FIXED_DT = 1 / 60;

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

/** Minimal lossless 8-bit RGBA PNG decoder (matches bake_sandbox_zone.py output) */
function decodePngRGBA(filePath) {
  const buf = fs.readFileSync(filePath);
  assert(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `Invalid PNG: ${filePath}`);
  let pos = 8;
  let w = 0, h = 0;
  const idatParts = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
    } else if (type === "IDAT") {
      idatParts.push(data);
    }
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const rgba = new Uint8ClampedArray(w * h * 4);
  const stride = w * 4;
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    assert(filter === 0, `Unsupported PNG filter ${filter} in ${filePath}`);
    rgba.set(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), y * stride);
  }
  return { w, h, rgba };
}

function encodePngRGBA(filePath, w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  function crc32(b) {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) {
      c ^= b[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(tag, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(tag, "ascii");
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, png);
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

/** Software-render a composite verification frame (exact Renderer25D Depth16 + Bayer X-Ray rules) */
function renderVerificationPng(outPath, basePng, depthPng, camera, actors) {
  const out = new Uint8ClampedArray(basePng.rgba);
  const w = basePng.w, h = basePng.h;
  const sorted = [...actors].sort((a, b) => (a.u + a.v) - (b.u + b.v));

  for (const a of sorted) {
    const { sx, sy } = camera.worldToScene(a.u, a.v, a.z);
    const fx = Math.round(sx);
    const fy = Math.round(sy);
    const d = actorDepth16(a.u, a.v);
    const sw = a.kind === "spencer" ? 12 : 14;
    const sh = a.kind === "spencer" ? 11 : 24;
    const col = a.kind === "spencer" ? [232, 188, 132] : [255, 215, 130];

    for (let dy = -sh; dy <= 0; dy++) {
      const wy = fy + dy;
      if (wy < 0 || wy >= h) continue;
      for (let dx = -Math.floor(sw / 2); dx <= Math.floor(sw / 2); dx++) {
        const wx = fx + dx;
        if (wx < 0 || wx >= w) continue;
        const occ = sampleDepthOcclusion(depthPng, wx, wy, d);
        const i = (wy * w + wx) * 4;
        if (occ === 1) continue;
        if (occ === 2) {
          if (((wx + wy) & 1) === 0) {
            out[i] = 122; out[i + 1] = 224; out[i + 2] = 190; out[i + 3] = 255;
          }
          continue;
        }
        const isEdge = dy === -sh || dy === 0 || dx === -Math.floor(sw / 2) || dx === Math.floor(sw / 2);
        out[i] = isEdge ? 36 : col[0];
        out[i + 1] = isEdge ? 29 : col[1];
        out[i + 2] = isEdge ? 34 : col[2];
        out[i + 3] = 255;
      }
    }
  }
  encodePngRGBA(outPath, w, h, out);
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];

  // --- GATE 1: Asset & Schema Integrity ---
  const metaPath = path.join(ZONE_DIR, "zone_meta.json");
  const basePath = path.join(ZONE_DIR, "base.png");
  const depthPath = path.join(ZONE_DIR, "depth16.png");
  const dlgPath = path.join(WEB_DIR, "data/dialogue/z1_sandbox.json");
  const manifestPath = path.join(WEB_DIR, "asset-manifest.json");

  for (const p of [metaPath, basePath, depthPath, dlgPath, manifestPath]) {
    assert(fs.existsSync(p), `Missing file: ${p}`);
  }
  const zoneMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const dlgs = JSON.parse(fs.readFileSync(dlgPath, "utf8"));
  for (const k of ["schemaVersion", "zoneId", "displayName", "sceneW", "sceneH", "projection", "worldBounds", "navGrid", "spawns", "exits", "interactables", "lighting"]) {
    assert(k in zoneMeta, `Missing §9 schema key: ${k}`);
  }
  const basePng = decodePngRGBA(basePath);
  const depthPng = decodePngRGBA(depthPath);
  assert(basePng.w === zoneMeta.sceneW && basePng.h === zoneMeta.sceneH, "base.png dims mismatch");
  assert(depthPng.w === zoneMeta.sceneW && depthPng.h === zoneMeta.sceneH, "depth16.png dims mismatch");
  for (const it of zoneMeta.interactables) assert(Boolean(dlgs[it.dialogueId]), `Broken dialogueId: ${it.dialogueId}`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  for (const rel of manifest.core) {
    if (rel === "./") continue;
    assert(fs.existsSync(path.join(WEB_DIR, rel.replace(/^\.\//, ""))), `Missing manifest asset: ${rel}`);
  }
  results.push("Gate 1 (Asset & Schema Integrity): PASS");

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
  }
  for (const ex of zoneMeta.exits) {
    const cu = (ex.boundsUV[0] + ex.boundsUV[2]) * 0.5;
    const cv = (ex.boundsUV[1] + ex.boundsUV[3]) * 0.5;
    assert(physics.canStandAt(cu, cv, 0.28), `Exit center invalid: ${ex.id}`);
  }
  results.push("Gate 2 (Spawn & Anchor Validity): PASS");

  // --- GATE 3: Graph Reachability Across Floors & Stairs ---
  const reachTargets = {
    parcelApproach: [zoneMeta.interactables[0].approachU, zoneMeta.interactables[0].approachV],
    mezzanineTop: [2.0, 2.5],
    behindCounter: [7.0, 3.8],
    behindTree: [3.4, 6.6],
    exitDoor: [5.0, 9.1],
  };
  for (const [name, [tu, tv]] of Object.entries(reachTargets)) {
    const pathPts = physics.findPath(pSpawn.u, pSpawn.v, tu, tv, 0.24);
    assert(pathPts.length > 0, `Unreachable target: ${name}`);
  }
  assert(physics.getElevation(2.0, 2.5) >= 0.99, "Mezzanine elevation should be 1.0m");
  results.push("Gate 3 (Graph Reachability Across Floors & Stairs): PASS");

  // --- GATE 4: Fixed-Timestep 8-Dir Wall-Sliding & Elevation Stress Test ---
  const proj0 = camera.worldToScene(2.0, 2.5, 0.0);
  const proj1 = camera.worldToScene(2.0, 2.5, 1.0);
  assert(Math.abs((proj0.sy - proj1.sy) - zoneMeta.projection.zScalePxPerMeter) < 0.01, "Double-counted Z detected!");

  // Push straight into mezzanine front railing/drop-off for 60 fixed frames
  let pu = 2.0, pv = 4.4, pz = physics.getElevation(2.0, 4.4);
  for (let i = 0; i < 60; i++) {
    const r = physics.moveCapsule(pu, pv, 0, 2.6 * FIXED_DT, 0.28);
    pu = r.u; pv = r.v; pz = r.z;
  }
  assert(pz >= 0.95 && physics.canStandAt(pu, pv, 0.28), "Player fell off mezzanine ledge or clipped railing!");

  // Test all 8 directions in open lobby + diagonal sliding along counter wall
  const dirs8 = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
  pu = 5.0; pv = 6.8;
  for (const [du, dv] of dirs8) {
    const u0 = pu, v0 = pv;
    const len = Math.hypot(du, dv);
    for (let i = 0; i < 15; i++) {
      const r = physics.moveCapsule(pu, pv, (du / len) * 2.6 * FIXED_DT, (dv / len) * 2.6 * FIXED_DT, 0.28);
      pu = r.u; pv = r.v;
      assert(physics.canStandAt(pu, pv, 0.28), "Clipped into blocked cell during 8-dir walk!");
    }
    assert(Math.hypot(pu - u0, pv - v0) > 0.1, `Deadlocked on direction [${du},${dv}]`);
  }
  results.push("Gate 4 (8-Dir Wall-Sliding & Elevation Stress): PASS");

  // --- GATE 5: Spencer Companion Follow & Anti-Snag Test ---
  const player = { u: 7.2, v: 6.2, z: 0, speed: 2.6, radius: 0.28, facing: "ne", animT: 0, moving: false };
  const spencer = { u: 6.5, v: 6.5, z: 0, facing: "ne", animT: 0, moving: false };
  companionAI.reset(player.u, player.v, player.z);
  const stairPath = physics.findPath(player.u, player.v, 2.2, 2.8, player.radius);
  assert(stairPath.length > 0, "Could not plan path to mezzanine for Spencer test");

  for (let frame = 0; frame < 420; frame++) {
    if (stairPath.length > 0) {
      const wp = stairPath[0];
      const vu = wp.u - player.u, vv = wp.v - player.v;
      const d = Math.hypot(vu, vv);
      if (d < 0.12) {
        stairPath.shift();
      } else {
        const step = Math.min(d, player.speed * FIXED_DT);
        const r = physics.moveCapsule(player.u, player.v, (vu / d) * step, (vv / d) * step, player.radius);
        player.u = r.u; player.v = r.v; player.z = r.z;
      }
    }
    companionAI.update(spencer, player, physics, FIXED_DT);
  }
  const finalDist = Math.hypot(player.u - spencer.u, player.v - spencer.v);
  assert(player.z >= 0.95, `Player did not reach mezzanine: z=${player.z}`);
  assert(spencer.z >= 0.85 && finalDist <= 1.2, `Spencer snagged on stairs/counter: z=${spencer.z}, dist=${finalDist.toFixed(2)}`);
  results.push("Gate 5 (Companion Follow & Anti-Snag): PASS");

  // --- GATE 6: Depth16 Occlusion & Visual Verification PNGs ---
  const checkOcc = (u, v, z, offsetY) => {
    const pt = camera.worldToScene(u, v, z);
    return sampleDepthOcclusion(depthPng, Math.round(pt.sx), Math.round(pt.sy + offsetY), actorDepth16(u, v));
  };
  assert(checkOcc(7.0, 4.1, 0, -10) === 1, "Behind counter torso must be SOLID occluded (1)");
  assert(checkOcc(7.0, 6.1, 0, -10) === 0, "In front of counter torso must be VISIBLE (0)");
  assert(checkOcc(2.0, 4.4, 1.0, -8) === 1, "On mezzanine behind railing must be SOLID occluded (1)");
  assert(checkOcc(2.4, 6.6, 0, -20) === 2, "Behind tree canopy must be BAYER X-RAY (2)");
  assert(checkOcc(2.0, 2.5, 1.0, 0) === 0, "Mezzanine floor feet must have ZERO floor-leak occlusion (0)");

  // Render composite visual proof PNG showing all 4 test positions at once!
  renderVerificationPng(
    path.join(OUT_DIR, "qa_depth16_proof.png"),
    basePng,
    depthPng,
    camera,
    [
      { kind: "jusselia", u: 7.0, v: 4.1, z: 0.0 },   // behind Post Office counter (solid occlusion)
      { kind: "jusselia", u: 2.0, v: 4.4, z: 1.0 },   // on mezzanine behind wooden railing (solid occlusion + exact z=1m)
      { kind: "jusselia", u: 2.4, v: 6.6, z: 0.0 },   // behind potted tree canopy (2x2 Bayer X-Ray)
      { kind: "spencer", u: 6.4, v: 6.2, z: 0.0 },    // in front of counter (fully visible)
    ]
  );
  results.push("Gate 6 (Depth16 Occlusion & Visual Proof PNG): PASS");

  // --- GATE 7: Save Schema, Checksum, Wall-Safety & Export/Import Roundtrip ---
  const save = createDefaultSave(zoneMeta);
  save.party.jusselia.u = 7.15;
  save.party.jusselia.v = 6.15;
  save.party.jusselia.z = 0;
  save.clues.push("Redacted Records -> 79-17 Roosevelt Ave");
  save.flags.inspectedRedactedMail = true;
  save.checksum = computeChecksum(save);

  const code = exportSaveCode(save);
  assert(code.startsWith("TPC1:"), "Save code missing TPC1 prefix");
  const decoded = JSON.parse(decodeURIComponent(escape(atob(code.slice(5)))));
  const restored = validateAndSanitizeSave(decoded, zoneMeta, physics, true);
  assert(restored.clues.length === 1 && restored.flags.inspectedRedactedMail === true, "Save/Import lost clues/flags");
  assert(Math.abs(restored.party.jusselia.u - 7.15) < 0.001, "Save/Import lost World U coordinate");

  // Verify corrupted wall-spawn safety net snaps back to default spawn
  const badSave = structuredClone(restored);
  badSave.party.jusselia.u = 7.0;
  badSave.party.jusselia.v = 5.0; // inside counter obstacle!
  badSave.checksum = computeChecksum(badSave);
  const rescued = validateAndSanitizeSave(badSave, zoneMeta, physics, true);
  assert(physics.canStandAt(rescued.party.jusselia.u, rescued.party.jusselia.v, 0.28), "Wall-spawn safety net failed");

  // Verify integer crisp zoom across Desktop, iPhone Portrait, and iPhone Landscape
  assert(camera.computeIntegerScale(1440, 900, 2) === 3, "Desktop integer scale wrong");
  assert(camera.computeIntegerScale(390, 844, 2) === 2, "iPhone Portrait integer scale wrong");
  assert(camera.computeIntegerScale(844, 390, 2) === 2, "iPhone Landscape integer scale wrong");
  results.push("Gate 7 (Save/Import Checksum, Wall-Safety & Viewport Scaling): PASS");

  console.log("\n=== TRAVERS PARK CHRONICLES — PHASE 1A AUTOMATED QA REPORT ===");
  for (const r of results) console.log("  [OK]", r);
  console.log("ALL 7/7 AUTOMATED QA GATES PASSED!\n");
}

main();
