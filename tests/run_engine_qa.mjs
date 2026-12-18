#!/usr/bin/env node
/**
 * Travers Park Chronicles — Zero-Browser Headless Engine QA Suite (Locked Zone 1 Post Office)
 * Tests ALL 7 automated QA gates from ARCHITECTURE.md §11 directly against real engine modules,
 * runs a full-room ghost-occlusion sweep, and renders a 12-position visual proof PNG using the
 * ACTUAL 8-direction Jusselia & Spencer pixel sprites (zero GPU / zero browser required).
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
const OUT_DIR = path.join(__dirname, "out");
const ZONE_ID = "z1_post_office";
const ZONE_DIR = path.join(WEB_DIR, "assets/zones", ZONE_ID);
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
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, png);
}

/** Pure-JS software sprite rasterizer matching web/src/engine/spriteFactory.js 1:1 */
function makePixelRectBuf(w, h) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  const fill = (x, y, rw, rh, hex) => {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    for (let yy = y; yy < y + rh; yy++) {
      if (yy < 0 || yy >= h) continue;
      for (let xx = x; xx < x + rw; xx++) {
        if (xx < 0 || xx >= w) continue;
        const i = (yy * w + xx) * 4;
        rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255;
      }
    }
  };
  return { w, h, rgba, fill };
}

function mirrorSpriteX(spr) {
  const out = new Uint8ClampedArray(spr.w * spr.h * 4);
  for (let y = 0; y < spr.h; y++) {
    for (let x = 0; x < spr.w; x++) {
      const si = (y * spr.w + x) * 4;
      const di = (y * spr.w + (spr.w - 1 - x)) * 4;
      out[di] = spr.rgba[si]; out[di + 1] = spr.rgba[si + 1]; out[di + 2] = spr.rgba[si + 2]; out[di + 3] = spr.rgba[si + 3];
    }
  }
  return { w: spr.w, h: spr.h, anchorX: spr.w - spr.anchorX, anchorY: spr.anchorY, rgba: out };
}

function rasterizeJusselia(facing = "s") {
  const mirrorMap = { sw: "se", w: "e", nw: "ne" };
  const dir = mirrorMap[facing] || facing;
  const b = makePixelRectBuf(18, 28);
  const isSide = dir === "e", isBack = dir === "n" || dir === "ne", isDiagFront = dir === "se", isDiagBack = dir === "ne";

  b.fill(isSide ? 6 : 5, 22, isSide ? 4 : 3, 5, "#241d22");
  b.fill(isSide ? 8 : 10, 22, isSide ? 4 : 3, 5, "#241d22");
  b.fill(isSide ? 6 : 5, 17, isSide ? 6 : 8, 6, "#3f5f87");
  if (isSide) { b.fill(3, 11, 4, 7, "#5c6a3c"); b.fill(3, 11, 1, 7, "#241d22"); }
  b.fill(isSide ? 6 : 4, 11, isSide ? 7 : 10, 7, "#25222b");

  if (dir === "n") { b.fill(5, 11, 8, 7, "#6c7a49"); b.fill(6, 14, 6, 3, "#4d5932"); }
  else if (isDiagBack) { b.fill(4, 11, 7, 7, "#6c7a49"); b.fill(5, 14, 5, 3, "#4d5932"); }
  else if (dir === "s") { b.fill(4, 12, 2, 5, "#6c7a49"); b.fill(12, 12, 2, 5, "#6c7a49"); }
  else if (isDiagFront) { b.fill(3, 12, 2, 6, "#6c7a49"); b.fill(11, 12, 2, 5, "#6c7a49"); }

  b.fill(isSide ? 5 : 6, 1, isSide ? 5 : 6, 4, "#2b1c18");
  b.fill(isSide ? 5 : 4, 4, isSide ? 8 : 10, 7, "#2b1c18");
  if (!isBack) {
    if (dir === "s") {
      b.fill(5, 6, 8, 5, "#c98f68"); b.fill(5, 7, 3, 2, "#b58546"); b.fill(10, 7, 3, 2, "#b58546");
      b.fill(6, 8, 1, 1, "#1b141a"); b.fill(11, 8, 1, 1, "#1b141a");
    } else if (isDiagFront) {
      b.fill(7, 6, 7, 5, "#c98f68"); b.fill(8, 7, 3, 2, "#b58546"); b.fill(12, 7, 2, 2, "#b58546");
      b.fill(9, 8, 1, 1, "#1b141a"); b.fill(13, 8, 1, 1, "#1b141a");
    } else if (isSide) {
      b.fill(9, 6, 5, 5, "#c98f68"); b.fill(11, 7, 3, 2, "#b58546"); b.fill(12, 8, 1, 1, "#1b141a");
    }
  } else {
    b.fill(6, 5, 6, 2, "#463029");
  }
  const spr = { w: 18, h: 28, anchorX: 9, anchorY: 26, rgba: b.rgba };
  return mirrorMap[facing] ? mirrorSpriteX(spr) : spr;
}

function rasterizeSpencer(facing = "se") {
  const mirrorMap = { sw: "se", w: "e", nw: "ne" };
  const dir = mirrorMap[facing] || facing;
  const b = makePixelRectBuf(18, 16);
  if (dir === "e") {
    b.fill(3, 5, 11, 7, "#241d22"); b.fill(4, 6, 9, 5, "#d9a76c");
    b.fill(11, 3, 5, 5, "#ebbf88"); b.fill(1, 5, 3, 3, "#ebbf88");
    b.fill(14, 4, 1, 1, "#1d1414"); b.fill(16, 5, 1, 1, "#1d1414");
    b.fill(5, 12, 2, 2, "#b5824c"); b.fill(10, 12, 2, 2, "#b5824c");
  } else if (dir === "se") {
    b.fill(4, 5, 10, 7, "#241d22"); b.fill(5, 6, 8, 5, "#d9a76c");
    b.fill(9, 3, 6, 5, "#ebbf88"); b.fill(2, 5, 3, 3, "#ebbf88");
    b.fill(11, 5, 1, 1, "#1d1414"); b.fill(14, 5, 1, 1, "#1d1414"); b.fill(13, 6, 1, 1, "#1d1414");
    b.fill(6, 12, 2, 2, "#b5824c"); b.fill(11, 12, 2, 2, "#b5824c");
  } else if (dir === "s") {
    b.fill(5, 5, 8, 7, "#241d22"); b.fill(6, 6, 6, 5, "#d9a76c"); b.fill(5, 3, 8, 5, "#ebbf88");
    b.fill(7, 5, 1, 1, "#1d1414"); b.fill(10, 5, 1, 1, "#1d1414"); b.fill(8, 6, 2, 1, "#1d1414");
    b.fill(6, 12, 2, 2, "#b5824c"); b.fill(10, 12, 2, 2, "#b5824c");
  } else if (dir === "ne") {
    b.fill(4, 5, 10, 7, "#241d22"); b.fill(5, 6, 8, 5, "#d9a76c");
    b.fill(10, 3, 5, 4, "#ebbf88"); b.fill(3, 6, 4, 4, "#ebbf88");
    b.fill(6, 12, 2, 2, "#b5824c"); b.fill(11, 12, 2, 2, "#b5824c");
  } else {
    b.fill(5, 5, 8, 7, "#241d22"); b.fill(6, 6, 6, 5, "#d9a76c");
    b.fill(6, 3, 6, 4, "#ebbf88"); b.fill(7, 6, 4, 4, "#ebbf88");
    b.fill(6, 12, 2, 2, "#b5824c"); b.fill(10, 12, 2, 2, "#b5824c");
  }
  const spr = { w: 18, h: 16, anchorX: 9, anchorY: 14, rgba: b.rgba };
  return mirrorMap[facing] ? mirrorSpriteX(spr) : spr;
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

function renderVerificationPng(outPath, basePng, depthPng, camera, actors) {
  const out = new Uint8ClampedArray(basePng.rgba);
  const w = basePng.w, h = basePng.h;
  const sorted = [...actors].sort((a, b) => (a.u + a.v) - (b.u + b.v));

  for (const a of sorted) {
    const { sx, sy } = camera.worldToScene(a.u, a.v, a.z);
    const fx = Math.round(sx);
    const fy = Math.round(sy);
    const d = actorDepth16(a.u, a.v);
    const spr = a.kind === "spencer" ? rasterizeSpencer(a.facing || "se") : rasterizeJusselia(a.facing || "s");
    const drawX = fx - spr.anchorX;
    const drawY = fy - spr.anchorY;

    // Ground contact shadow
    const rx = a.kind === "spencer" ? 5 : 6, ry = a.kind === "spencer" ? 2 : 3;
    for (let dy = -ry; dy <= ry; dy++) {
      const wy = fy + dy;
      if (wy < 0 || wy >= h) continue;
      for (let dx = -rx; dx <= rx; dx++) {
        const wx = fx + dx;
        if (wx < 0 || wx >= w) continue;
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) > 1) continue;
        if (sampleDepthOcclusion(depthPng, wx, wy, d) !== 0) continue;
        const idx = (wy * w + wx) * 4;
        out[idx] = (out[idx] * 170) >> 8;
        out[idx + 1] = (out[idx + 1] * 165) >> 8;
        out[idx + 2] = (out[idx + 2] * 178) >> 8;
      }
    }

    for (let sy2 = 0; sy2 < spr.h; sy2++) {
      const wy = drawY + sy2;
      if (wy < 0 || wy >= h) continue;
      for (let sx2 = 0; sx2 < spr.w; sx2++) {
        const wx = drawX + sx2;
        if (wx < 0 || wx >= w) continue;
        const si = (sy2 * spr.w + sx2) * 4;
        if (spr.rgba[si + 3] < 128) continue;
        const occ = sampleDepthOcclusion(depthPng, wx, wy, d);
        const di = (wy * w + wx) * 4;
        if (occ === 1) continue;
        if (occ === 2) {
          if (((wx + wy) & 1) === 0) {
            out[di] = 122; out[di + 1] = 224; out[di + 2] = 190; out[di + 3] = 255;
          }
          continue;
        }
        out[di] = spr.rgba[si]; out[di + 1] = spr.rgba[si + 1]; out[di + 2] = spr.rgba[si + 2]; out[di + 3] = 255;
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
  const dlgPath = path.join(WEB_DIR, "data/dialogue/z1_post_office.json");
  const docPath = path.join(WEB_DIR, "data/documents/z1_redacted_records.json");
  const manifestPath = path.join(WEB_DIR, "asset-manifest.json");

  for (const p of [metaPath, basePath, depthPath, dlgPath, docPath, manifestPath]) {
    assert(fs.existsSync(p), `Missing required file: ${p}`);
  }
  const zoneMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const dlgs = JSON.parse(fs.readFileSync(dlgPath, "utf8"));
  const docs = JSON.parse(fs.readFileSync(docPath, "utf8"));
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
  results.push("Gate 1 (Locked Zone 1 Asset, Dialogue, Redacted Doc & Schema Integrity): PASS");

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

  // --- GATE 6: Depth16, Full-Room Ghost-Occlusion Sweep & 12-Position Real-Sprite Proof ---
  const checkOcc = (u, v, z, offsetY) => {
    const pt = camera.worldToScene(u, v, z);
    return sampleDepthOcclusion(depthPng, Math.round(pt.sx), Math.round(pt.sy + offsetY), actorDepth16(u, v));
  };
  for (let oy = 0; oy >= -24; oy -= 2) {
    assert(checkOcc(7.8, 7.0, 0, oy) === 0, `Ghost occlusion at open floor (7.8, 7.0) oy=${oy}!`);
  }
  assert(!physics.canStandAt(6.6, 10.9, 0.28), "Player allowed to stand on top of lower-left parcel table!");

  let ghostHits = 0;
  for (let row = 10; row < 34; row++) {
    for (let col = 6; col < 34; col++) {
      if (!physics.isCellWalkable(col, row)) continue;
      const pt = physics.cellToWorld(col, row);
      const z = physics.getCellElevation(col, row);
      if (checkOcc(pt.u, pt.v, z, 0) === 1 || checkOcc(pt.u, pt.v, z, -12) === 1) ghostHits++;
    }
  }
  assert(ghostHits === 0, `Full-room sweep found ${ghostHits} solid ghost-occlusion cells on open lobby floor!`);
  assert(sampleDepthOcclusion(depthPng, 266, 276, actorDepth16(6.8, 9.2)) === 1, "Lower-left parcel table must SOLID-occlude (1)");
  assert(sampleDepthOcclusion(depthPng, 434, 250, actorDepth16(9.2, 3.8)) === 1, "Lower-right packing table must SOLID-occlude (1)");
  assert(checkOcc(11.3, 8.1, 0, -12) === 2, "Inside front EXIT glass doors must be BAYER X-RAY (2)");
  assert(checkOcc(3.6, 1.0, 0.44, 0) === 0, "Top marble step feet must have ZERO floor-leak occlusion (0)");

  // Render 12-position real-sprite visual proof across EVERY zone feature & 8-dir facing!
  renderVerificationPng(
    path.join(OUT_DIR, "qa_z1_locked_proof.png"),
    basePng,
    depthPng,
    camera,
    [
      { kind: "jusselia", u: 1.2, v: 8.4, z: 0.0, facing: "nw" },  // 1. At PARCELS clerk counter
      { kind: "spencer",  u: 1.9, v: 8.6, z: 0.0, facing: "nw" },  // 2. Spencer beside her
      { kind: "jusselia", u: 3.6, v: 1.0, z: 0.44, facing: "ne" }, // 3. Top marble P.O. Box step (z=0.44m)
      { kind: "spencer",  u: 4.3, v: 1.75, z: 0.22, facing: "ne" },// 4. Spencer climbing lower marble step (z=0.22m)
      { kind: "jusselia", u: 5.5, v: 5.8, z: 0.0, facing: "s" },   // 5. Open center lobby facing South (glasses)
      { kind: "jusselia", u: 7.8, v: 7.0, z: 0.0, facing: "e" },   // 6. Open floor near vestibule (regression check!)
      { kind: "jusselia", u: 6.8, v: 9.1, z: 0.0, facing: "sw" },  // 7. Behind lower-left red-stamped parcel table
      { kind: "spencer",  u: 9.6, v: 9.8, z: 0.0, facing: "se" },  // 8. Beside rolling package push cart
      { kind: "jusselia", u: 9.2, v: 3.8, z: 0.0, facing: "w" },   // 9. Behind lower-right packing table
      { kind: "jusselia", u: 10.1, v: 1.8, z: 0.0, facing: "n" },  // 10. Near DROP-OFF & self-service kiosk (back view)
      { kind: "jusselia", u: 10.7, v: 8.9, z: 0.0, facing: "se" }, // 11. Inside EXIT vestibule left glass pane (Bayer X-Ray)
      { kind: "spencer",  u: 11.4, v: 8.1, z: 0.0, facing: "se" }, // 12. Inside EXIT vestibule front glass doors (Bayer X-Ray)
    ]
  );
  results.push("Gate 6 (Pixel-Exact Depth16, Full-Room Ghost Sweep & 12-Pos Real-Sprite Proof): PASS");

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
  badSave.party.jusselia.v = 10.9; // inside lower-left table!
  badSave.checksum = computeChecksum(badSave);
  const rescued = validateAndSanitizeSave(badSave, zoneMeta, physics, true);
  assert(physics.canStandAt(rescued.party.jusselia.u, rescued.party.jusselia.v, 0.28), "Wall-spawn safety net failed");

  assert(camera.computeIntegerScale(1440, 900, 2) === 3, "Desktop integer scale wrong");
  assert(camera.computeIntegerScale(390, 844, 2) === 2, "iPhone Portrait integer scale wrong");
  assert(camera.computeIntegerScale(844, 390, 2) === 2, "iPhone Landscape integer scale wrong");
  results.push("Gate 7 (Save/Import Checksum, Wall-Safety & Viewport Scaling): PASS");

  console.log("\n=== TRAVERS PARK CHRONICLES — LOCKED ZONE 1 QA REPORT ===");
  for (const r of results) console.log("  [OK]", r);
  console.log("ALL 7/7 AUTOMATED QA GATES PASSED!\n");
}

main();
